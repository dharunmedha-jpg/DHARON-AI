import csv
from io import BytesIO, StringIO
from pathlib import Path
import re

import numpy as np
from docx import Document
from pypdf import PdfReader
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from backend.config import MAX_FILE_SIZE, MAX_UPLOAD_MB

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".csv"}
MAX_EXTRACTION_CHARS = 250000
MAX_CONTEXT_CHARS = 24000
CHUNK_SIZE = 900
CHUNK_OVERLAP = 180

SUMMARY_QUERY_KEYWORDS = (
    "summarize",
    "summary",
    "overview",
    "main point",
    "key point",
    "tl;dr",
    "explain this document",
    "what is this document about",
    "read the attached",
)


def _decode_text_bytes(file_bytes):
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return file_bytes.decode(encoding)
        except UnicodeDecodeError:
            continue
    return file_bytes.decode("utf-8", errors="replace")


def _extract_csv_text(raw_text):
    try:
        rows = list(csv.reader(StringIO(raw_text)))
    except csv.Error:
        return raw_text

    if not rows:
        return ""

    formatted_lines = []
    for index, row in enumerate(rows):
        cells = [cell.strip() for cell in row]
        if not any(cells):
            continue
        prefix = "Columns: " if index == 0 else f"Row {index}: "
        formatted_lines.append(prefix + " | ".join(cells))
    return "\n".join(formatted_lines)


def _extract_file_payload(file):
    filename = Path(file.filename or "").name
    extension = Path(filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported file format: {extension or 'unknown'}")

    file_bytes = file.read()

    if not file_bytes:
        raise ValueError(f"The uploaded file '{filename}' is empty.")

    if len(file_bytes) > MAX_FILE_SIZE:
        raise ValueError(f"'{filename}' exceeds the {MAX_UPLOAD_MB} MB limit.")

    warnings = []
    page_count = None
    unreadable_pages = 0

    try:
        if extension == ".pdf":
            reader = PdfReader(BytesIO(file_bytes))
            if reader.is_encrypted:
                raise ValueError(f"'{filename}' is password-protected and cannot be read.")

            page_count = len(reader.pages)
            page_texts = []
            for page_idx, page in enumerate(reader.pages, start=1):
                extracted = (page.extract_text() or "").strip()
                if extracted:
                    page_texts.append(f"[Page {page_idx}]\n{extracted}")
                else:
                    unreadable_pages += 1

            text = "\n\n".join(page_texts)
            if unreadable_pages > 0 and page_texts:
                warnings.append(
                    f"{unreadable_pages} of {page_count} pages contained no extractable text (possibly scanned images)."
                )

        elif extension == ".docx":
            document = Document(BytesIO(file_bytes))
            sections = [p.text.strip() for p in document.paragraphs if p.text and p.text.strip()]

            for table in document.tables:
                for row in table.rows:
                    row_text = " | ".join(cell.text.strip() for cell in row.cells)
                    if row_text.strip(" |"):
                        sections.append(row_text)

            text = "\n".join(sections)

        elif extension == ".csv":
            raw_text = _decode_text_bytes(file_bytes)
            text = _extract_csv_text(raw_text)

        else:
            text = _decode_text_bytes(file_bytes)

    except ValueError:
        raise
    except Exception as error:
        raise ValueError(f"Cannot read '{filename}': {error}") from error

    text = text.strip()
    if not text:
        raise ValueError(
            f"No readable text could be extracted from '{filename}'. "
            "If it is a scanned PDF or image-only document, text extraction is unavailable."
        )

    truncated = False
    if len(text) > MAX_EXTRACTION_CHARS:
        text = text[:MAX_EXTRACTION_CHARS]
        truncated = True
        warnings.append(f"Document text was capped at {MAX_EXTRACTION_CHARS:,} characters.")

    return {
        "filename": filename,
        "extension": extension,
        "size_bytes": len(file_bytes),
        "text": text,
        "char_count": len(text),
        "page_count": page_count,
        "unreadable_pages": unreadable_pages,
        "truncated": truncated,
        "warnings": warnings,
    }


def extract_document_text(file):
    """Extract readable plain text from an uploaded PDF, DOCX, TXT, or CSV file."""
    payload = _extract_file_payload(file)
    return payload["text"]


def chunk_text(text, chunk_size=CHUNK_SIZE, overlap=CHUNK_OVERLAP):
    """Split document text into overlapping chunks for TF-IDF retrieval."""
    cleaned = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not cleaned:
        return []

    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks = []
    start = 0
    length = len(cleaned)

    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            boundary = max(
                cleaned.rfind("\n\n", start + chunk_size // 2, end),
                cleaned.rfind("\n", start + chunk_size // 2, end),
                cleaned.rfind(". ", start + chunk_size // 2, end),
            )
            if boundary > start:
                end = boundary + 1

        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= length:
            break
        start = max(end - overlap, start + 1)

    return chunks


def _is_summary_query(query):
    lowered = (query or "").strip().lower()
    if not lowered:
        return True
    return any(keyword in lowered for keyword in SUMMARY_QUERY_KEYWORDS)


def retrieve_relevant_chunks(documents, query="", top_k=12, max_context_chars=MAX_CONTEXT_CHARS):
    """Select the most relevant document chunks via scikit-learn TF-IDF cosine similarity."""
    all_chunks = []
    for doc_idx, doc in enumerate(documents):
        doc_chunks = chunk_text(doc["text"])
        doc["chunk_count"] = len(doc_chunks)
        for chunk_idx, text in enumerate(doc_chunks):
            all_chunks.append({
                "doc_idx": doc_idx,
                "chunk_idx": chunk_idx,
                "filename": doc["filename"],
                "text": text,
                "score": 0.0,
            })

    if not all_chunks:
        return []

    total_chars = sum(len(item["text"]) for item in all_chunks)
    if total_chars <= max_context_chars:
        return all_chunks

    selected_indices = set()

    # Always anchor each document with its first chunk for context.
    seen_docs = set()
    for idx, chunk in enumerate(all_chunks):
        if chunk["doc_idx"] not in seen_docs:
            selected_indices.add(idx)
            seen_docs.add(chunk["doc_idx"])

    clean_query = (query or "").strip()
    scores = np.zeros(len(all_chunks), dtype=float)

    if clean_query and not _is_summary_query(clean_query):
        try:
            corpus = [c["text"] for c in all_chunks]
            vectorizer = TfidfVectorizer(
                stop_words="english",
                ngram_range=(1, 2),
                max_features=10000,
            )
            matrix = vectorizer.fit_transform(corpus)
            query_vec = vectorizer.transform([clean_query])
            scores = cosine_similarity(query_vec, matrix).flatten()
        except ValueError:
            scores = np.zeros(len(all_chunks), dtype=float)

    for idx, score in enumerate(scores):
        all_chunks[idx]["score"] = float(score)

    if np.any(scores > 0):
        ranked = np.argsort(scores)[::-1]
        for idx in ranked:
            if len(selected_indices) >= top_k:
                break
            if scores[idx] > 0:
                selected_indices.add(int(idx))

    # Fill remaining budget with evenly spaced chunks for broad coverage.
    if len(selected_indices) < min(top_k, len(all_chunks)):
        step = max(1, len(all_chunks) // top_k)
        for idx in range(0, len(all_chunks), step):
            selected_indices.add(idx)
            if len(selected_indices) >= top_k:
                break

    ordered = [all_chunks[idx] for idx in sorted(selected_indices)]

    # Respect max_context_chars budget.
    chosen = []
    running_chars = 0
    for chunk in ordered:
        chunk_len = len(chunk["text"])
        if chosen and running_chars + chunk_len > max_context_chars:
            break
        chosen.append(chunk)
        running_chars += chunk_len

    return chosen


def process_documents(files, query=""):
    """Extract uploaded files and build TF-IDF retrieved context + metadata."""
    documents = []
    for uploaded_file in files:
        if not uploaded_file or not uploaded_file.filename:
            continue
        documents.append(_extract_file_payload(uploaded_file))

    if not documents:
        return None

    selected_chunks = retrieve_relevant_chunks(documents, query=query)

    grouped = {}
    for chunk in selected_chunks:
        grouped.setdefault(chunk["doc_idx"], []).append(chunk)

    context_blocks = []
    attachments_meta = []

    for doc_idx, doc in enumerate(documents):
        doc_chunks = grouped.get(doc_idx, [])
        header_notes = [f"Extracted characters: {doc['char_count']:,}"]
        if doc["page_count"] is not None:
            header_notes.append(f"Pages: {doc['page_count']}")
        if doc["warnings"]:
            header_notes.append("Notes: " + " ".join(doc["warnings"]))

        body = "\n\n---\n\n".join(c["text"] for c in doc_chunks)
        context_blocks.append(
            f"DOCUMENT: {doc['filename']} ({'; '.join(header_notes)})\n{body}"
        )

        attachments_meta.append({
            "name": doc["filename"],
            "size": doc["size_bytes"],
            "char_count": doc["char_count"],
            "chunk_count": doc.get("chunk_count", len(doc_chunks)),
            "selected_chunks": len(doc_chunks),
            "truncated": doc["truncated"],
            "warnings": doc["warnings"],
        })

    return {
        "context_text": "\n\n====================================\n\n".join(context_blocks),
        "attachments": attachments_meta,
    }
