import sys
from pathlib import Path
from uuid import uuid4

# PROJECT PATH
BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from werkzeug.exceptions import RequestEntityTooLarge

from backend.config import (
    AUDIO_DIR,
    CHAT_IMAGE_DIR,
    FRONTEND_DIR,
    IMAGE_DIR,
    MAX_CONTENT_LENGTH,
    MAX_IMAGE_SIZE,
    REACT_DIST_DIR,
    UPLOAD_DIR,
)
from backend.database import (
    add_message,
    create_conversation,
    delete_conversation,
    ensure_conversation,
    get_conversation,
    get_recent_history,
    init_db,
    list_conversations,
    update_conversation_title,
)
from backend.services.chat_service import generate_response
from backend.services.document_service import process_documents
from backend.services.image_service import (
    ALLOWED_IMAGE_TYPES,
    analyze_image,
    generate_image,
    normalize_image_mime_type,
)
from backend.services.voice_service import speech_to_text, text_to_speech

for folder in [UPLOAD_DIR, CHAT_IMAGE_DIR, IMAGE_DIR, AUDIO_DIR]:
    folder.mkdir(parents=True, exist_ok=True)

init_db()

app = Flask(
    __name__,
    static_folder=str(FRONTEND_DIR),
    static_url_path="",
)

app.config["MAX_CONTENT_LENGTH"] = MAX_CONTENT_LENGTH

CORS(app)

MIME_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


@app.errorhandler(RequestEntityTooLarge)
@app.errorhandler(413)
def handle_large_request(_error):
    return jsonify({
        "error": "Uploaded content exceeds the maximum allowed request size."
    }), 413


@app.route("/")
def home():
    react_index = REACT_DIST_DIR / "index.html"
    if react_index.is_file():
        return send_from_directory(REACT_DIST_DIR, "index.html")
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/legacy")
def legacy_home():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/static/<path:filename>")
def serve_react_static(filename):
    react_static_dir = REACT_DIST_DIR / "static"
    if react_static_dir.is_dir():
        return send_from_directory(react_static_dir, filename)
    return jsonify({"error": "Static asset not found."}), 404


@app.route("/api/status")
def status():
    return jsonify({
        "name": "DHARON AI",
        "status": "online",
        "message": "Your AI assistant is ready.",
        "database": "connected",
    })


# ==========================================
# CONVERSATION HISTORY (SQLITE / SQLALCHEMY)
# ==========================================


@app.route("/api/conversations", methods=["GET"])
def get_conversations():
    try:
        conversations = list_conversations()
        return jsonify({"conversations": conversations})
    except Exception as error:
        print("List conversations error:", repr(error))
        return jsonify({"error": "Unable to load conversation history."}), 500


@app.route("/api/conversations", methods=["POST"])
def create_new_conversation():
    data = request.get_json(silent=True) or {}
    title = data.get("title", "New Chat")
    try:
        conversation = create_conversation(title=title)
        return jsonify({"conversation": conversation}), 201
    except Exception as error:
        print("Create conversation error:", repr(error))
        return jsonify({"error": "Unable to create conversation."}), 500


@app.route("/api/conversations/<conversation_id>", methods=["GET"])
def read_conversation(conversation_id):
    try:
        conversation = get_conversation(conversation_id)
        if not conversation:
            return jsonify({"error": "Conversation not found."}), 404
        return jsonify({"conversation": conversation})
    except Exception as error:
        print("Read conversation error:", repr(error))
        return jsonify({"error": "Unable to load conversation."}), 500


@app.route("/api/conversations/<conversation_id>", methods=["PATCH"])
def rename_conversation(conversation_id):
    data = request.get_json(silent=True) or {}
    title = data.get("title", "")
    try:
        updated = update_conversation_title(conversation_id, title)
        if not updated:
            return jsonify({"error": "Conversation not found."}), 404
        return jsonify({"conversation": updated})
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except Exception as error:
        print("Rename conversation error:", repr(error))
        return jsonify({"error": "Unable to rename conversation."}), 500


@app.route("/api/conversations/<conversation_id>", methods=["DELETE"])
def remove_conversation(conversation_id):
    try:
        deleted = delete_conversation(conversation_id)
        if not deleted:
            return jsonify({"error": "Conversation not found."}), 404
        return jsonify({"deleted": True, "id": conversation_id})
    except Exception as error:
        print("Delete conversation error:", repr(error))
        return jsonify({"error": "Unable to delete conversation."}), 500


# ==========================================
# CHAT + DOCUMENT READING (TF-IDF)
# ==========================================


@app.route("/api/chat", methods=["POST"])
def chat():
    try:
        if request.is_json:
            data = request.get_json(silent=True) or {}
            message = (data.get("message") or "").strip()
            conversation_id = data.get("conversation_id")
            uploaded_files = []
        else:
            message = (request.form.get("message") or "").strip()
            conversation_id = request.form.get("conversation_id")
            uploaded_files = request.files.getlist("files")

        valid_files = [f for f in uploaded_files if f and f.filename]
        if not message and not valid_files:
            return jsonify({
                "error": "Enter a question or upload a document."
            }), 400

        conv_id = ensure_conversation(conversation_id)
        history = get_recent_history(conv_id, limit=16)

        doc_result = process_documents(valid_files, query=message) if valid_files else None
        doc_attachments = doc_result["attachments"] if doc_result else []

        if doc_result:
            user_question = message or "Summarize the uploaded documents."
            full_message = (
                "Read the extracted excerpts from the uploaded documents below and answer the user's question "
                "using only their actual contents. If the documents do not contain the answer or pages were unreadable, "
                "clearly say so without guessing.\n\n"
                + doc_result["context_text"]
                + "\n\nUSER QUESTION:\n"
                + user_question
            )
        else:
            full_message = message

        answer = generate_response(full_message, history=history)

        saved_user_text = message or "Please read the attached document."
        user_msg = add_message(
            conv_id,
            role="user",
            content=saved_user_text,
            message_type="document" if doc_attachments else "text",
            attachments=doc_attachments or None,
        )
        assistant_msg = add_message(
            conv_id,
            role="assistant",
            content=answer,
            message_type="document" if doc_attachments else "text",
        )

        return jsonify({
            "response": answer,
            "conversation_id": conv_id,
            "attachments": doc_attachments,
            "user_message": user_msg,
            "assistant_message": assistant_msg,
        })

    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    except RuntimeError as error:
        return jsonify({"error": str(error)}), 503

    except Exception as error:
        print("CHAT ERROR:", repr(error))
        return jsonify({
            "error": "Unable to process your request."
        }), 500


# ==========================================
# IMAGE UNDERSTANDING
# ==========================================


@app.route("/api/analyze-image", methods=["POST"])
def image_analysis():
    uploaded = request.files.get("image")
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "Please upload an image."}), 400

    prompt = (request.form.get("prompt") or "Describe this image.").strip() or "Describe this image."
    conversation_id = request.form.get("conversation_id")

    try:
        image_bytes = uploaded.read()
        resolved_mime = normalize_image_mime_type(uploaded.mimetype, filename=uploaded.filename)

        if resolved_mime not in ALLOWED_IMAGE_TYPES:
            return jsonify({"error": "Unsupported image format. Please use JPEG, PNG, WEBP, or GIF."}), 400

        if not image_bytes:
            return jsonify({"error": "Uploaded image is empty."}), 400

        if len(image_bytes) > MAX_IMAGE_SIZE:
            return jsonify({"error": "Image must be smaller than 10 MB."}), 400

        answer = analyze_image(
            image_bytes,
            resolved_mime,
            prompt=prompt,
            filename=uploaded.filename,
        )

        ext = MIME_TO_EXT.get(resolved_mime, ".jpg")
        saved_filename = f"{uuid4().hex}{ext}"
        (CHAT_IMAGE_DIR / saved_filename).write_bytes(image_bytes)
        image_url = f"/uploads/chat_images/{saved_filename}"

        conv_id = ensure_conversation(conversation_id)
        user_msg = add_message(
            conv_id,
            role="user",
            content=prompt,
            message_type="image_analysis",
            image_url=image_url,
            attachments=[{"name": Path(uploaded.filename).name, "size": len(image_bytes)}],
        )
        assistant_msg = add_message(
            conv_id,
            role="assistant",
            content=answer,
            message_type="image_analysis",
        )

        return jsonify({
            "response": answer,
            "conversation_id": conv_id,
            "image_url": image_url,
            "user_message": user_msg,
            "assistant_message": assistant_msg,
        })

    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    except RuntimeError as error:
        return jsonify({"error": str(error)}), 503

    except Exception as error:
        print("IMAGE ANALYSIS ERROR:", repr(error))
        return jsonify({"error": "Unable to analyze the image."}), 500


# ==========================================
# IMAGE GENERATION
# ==========================================


@app.route("/api/generate-image", methods=["POST"])
def image_generation():
    data = request.get_json(silent=True) or {}
    prompt = (data.get("prompt") or "").strip()
    conversation_id = data.get("conversation_id")

    if not prompt:
        return jsonify({"error": "Image prompt is required."}), 400

    try:
        result = generate_image(prompt)
        image_url = f"/generated_images/{result['filename']}"

        conv_id = ensure_conversation(conversation_id)
        user_msg = add_message(
            conv_id,
            role="user",
            content=f"Create an image: {prompt}",
            message_type="image_generation",
        )
        assistant_msg = add_message(
            conv_id,
            role="assistant",
            content=result["text"],
            message_type="image_generation",
            image_url=image_url,
            metadata={"prompt": prompt},
        )

        return jsonify({
            "message": result["text"],
            "image_url": image_url,
            "conversation_id": conv_id,
            "user_message": user_msg,
            "assistant_message": assistant_msg,
        })

    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    except RuntimeError as error:
        return jsonify({"error": str(error)}), 503

    except Exception as error:
        print("IMAGE GENERATION ERROR:", repr(error))
        return jsonify({"error": "Unable to generate the image."}), 500


# ==========================================
# SPEECH TO TEXT
# ==========================================


@app.route("/api/speech-to-text", methods=["POST"])
def speech_recognition():
    uploaded = request.files.get("audio")
    if not uploaded:
        return jsonify({"error": "Please upload audio."}), 400

    language = (request.form.get("language") or "en-IN").strip() or "en-IN"
    filename = f"{uuid4().hex}.wav"
    audio_path = UPLOAD_DIR / filename

    try:
        uploaded.save(audio_path)
        if audio_path.stat().st_size == 0:
            return jsonify({"error": "Audio recording is empty."}), 400
        if audio_path.stat().st_size > 25 * 1024 * 1024:
            return jsonify({"error": "Audio recording exceeds 25 MB limit."}), 400

        result = speech_to_text(audio_path, language=language)
        return jsonify({"text": result})

    except ValueError as error:
        return jsonify({"error": str(error)}), 422

    except RuntimeError as error:
        return jsonify({"error": str(error)}), 503

    except Exception as error:
        print("STT ERROR:", repr(error))
        return jsonify({"error": "Unable to transcribe audio."}), 500

    finally:
        audio_path.unlink(missing_ok=True)


# ==========================================
# TEXT TO SPEECH
# ==========================================


@app.route("/api/text-to-speech", methods=["POST"])
def speech_generation():
    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip()
    language = (data.get("language") or "en").strip()

    if not text:
        return jsonify({"error": "Text is required."}), 400

    try:
        result = text_to_speech(text, language)
        return jsonify({
            "audio_url": f"/generated_audio/{result['filename']}",
            "language": result.get("language", language),
        })

    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    except RuntimeError as error:
        return jsonify({"error": str(error)}), 503

    except Exception as error:
        print("TTS ERROR:", repr(error))
        return jsonify({"error": "Unable to generate speech."}), 500


# ==========================================
# SERVE GENERATED & UPLOADED FILES
# ==========================================


@app.route("/generated_images/<path:filename>")
def serve_image(filename):
    return send_from_directory(IMAGE_DIR, filename)


@app.route("/generated_audio/<path:filename>")
def serve_audio(filename):
    return send_from_directory(AUDIO_DIR, filename)


@app.route("/uploads/chat_images/<path:filename>")
def serve_chat_image(filename):
    return send_from_directory(CHAT_IMAGE_DIR, filename)


# ==========================================
# START SERVER
# ==========================================

if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5000,
        debug=True,
    )
