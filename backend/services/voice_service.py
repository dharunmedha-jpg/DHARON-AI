import re
from uuid import uuid4

from gtts import gTTS
import speech_recognition as sr

from backend.config import AUDIO_DIR

AUDIO_DIR.mkdir(parents=True, exist_ok=True)


def _detect_tts_language(text, requested_language="en"):
    supported_languages = {"en", "ta", "ml", "hi"}
    if requested_language in supported_languages and requested_language != "en":
        return requested_language

    # Auto-switch when Tamil/Malayalam/Hindi script is present.
    if re.search(r"[\u0B80-\u0BFF]", text):
        return "ta"
    if re.search(r"[\u0D00-\u0D7F]", text):
        return "ml"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"

    return requested_language if requested_language in supported_languages else "en"


def _sanitize_tts_text(text):
    cleaned = re.sub(r"#{1,6}\s*", "", text)
    cleaned = re.sub(r"\*{1,2}|`{1,3}", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip()


def speech_to_text(audio_path, language="en-IN"):
    """Convert an uploaded WAV audio file into text."""
    recognizer = sr.Recognizer()
    selected_lang = (language or "en-IN").strip() or "en-IN"

    try:
        with sr.AudioFile(str(audio_path)) as source:
            audio = recognizer.record(source)

        text = recognizer.recognize_google(
            audio,
            language=selected_lang,
        )
        text = (text or "").strip()
        if not text:
            raise ValueError("No speech was detected in the recording.")
        return text

    except sr.UnknownValueError as error:
        raise ValueError(
            "Could not clearly understand the audio. Please try speaking again."
        ) from error

    except sr.RequestError as error:
        raise RuntimeError(
            f"Speech recognition service unavailable: {error}"
        ) from error


def text_to_speech(text, language="en"):
    """Convert DHARON's text response into an MP3 file."""
    cleaned_text = _sanitize_tts_text(text or "")
    if not cleaned_text:
        raise ValueError("Text cannot be empty.")

    resolved_language = _detect_tts_language(cleaned_text, language)
    filename = f"{uuid4().hex}.mp3"
    output_path = AUDIO_DIR / filename

    try:
        tts = gTTS(
            text=cleaned_text,
            lang=resolved_language,
            slow=False,
        )
        tts.save(str(output_path))

        return {
            "filename": filename,
            "path": str(output_path),
            "language": resolved_language,
        }

    except Exception as error:
        raise RuntimeError(f"Text-to-speech failed: {error}") from error
