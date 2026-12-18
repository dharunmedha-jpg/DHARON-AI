import base64
from uuid import uuid4

import requests
from google import genai
from google.genai import types

from backend.config import (
    CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN,
    CLOUDFLARE_IMAGE_MODEL,
    GEMINI_API_KEY,
    GEMINI_VISION_MODEL,
    IMAGE_DIR,
    MAX_IMAGE_SIZE,
)
from backend.services.chat_service import clean_response

gemini_client = genai.Client(api_key=GEMINI_API_KEY)

VISION_MODEL = GEMINI_VISION_MODEL
IMAGE_MODEL = CLOUDFLARE_IMAGE_MODEL
GENERATED_DIR = IMAGE_DIR
GENERATED_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
}

VISION_SYSTEM_PROMPT = (
    "You are DHARON AI analyzing an image provided by the user. "
    "Answer in clean plain text without Markdown symbols like #, *, or backticks. "
    "Support English and Tamil naturally based on the user's prompt. "
    "Describe only what is visible in the image accurately and concisely."
)


def normalize_image_mime_type(mime_type, filename=""):
    normalized = (mime_type or "").lower().strip()
    if normalized == "image/jpg":
        return "image/jpeg"
    if normalized in ALLOWED_IMAGE_TYPES:
        return normalized

    ext = filename.lower().rsplit(".", 1)[-1] if "." in (filename or "") else ""
    ext_map = {
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "png": "image/png",
        "webp": "image/webp",
        "gif": "image/gif",
    }
    return ext_map.get(ext, normalized)


def analyze_image(image_bytes, mime_type, prompt="Describe this image in detail.", filename=""):
    """Analyze an uploaded or camera-captured image using Gemini Vision."""
    resolved_mime = normalize_image_mime_type(mime_type, filename=filename)

    if resolved_mime not in ALLOWED_IMAGE_TYPES:
        raise ValueError("Unsupported image format. Please use JPEG, PNG, WEBP, or GIF.")

    if not image_bytes:
        raise ValueError("No image data was provided.")

    if len(image_bytes) > MAX_IMAGE_SIZE:
        raise ValueError("Image must be smaller than 10 MB.")

    clean_prompt = (prompt or "").strip() or "Describe this image in detail."

    try:
        response = gemini_client.models.generate_content(
            model=VISION_MODEL,
            contents=[
                clean_prompt,
                types.Part.from_bytes(
                    data=image_bytes,
                    mime_type=resolved_mime,
                ),
            ],
            config=types.GenerateContentConfig(
                system_instruction=VISION_SYSTEM_PROMPT,
            ),
        )
        return clean_response(response.text or "") or "I couldn't understand this image."
    except Exception as error:
        print("Gemini Vision Error:", repr(error))
        raise RuntimeError(
            "Unable to analyze the image right now. Please check your connection and try again."
        ) from error


def generate_image(prompt):
    """Generate an image via Cloudflare Workers AI and store it locally."""
    if not prompt or not prompt.strip():
        raise ValueError("Please enter an image description.")

    if not CLOUDFLARE_ACCOUNT_ID or not CLOUDFLARE_API_TOKEN:
        raise RuntimeError("Image generation service is not configured on the server.")

    if len(prompt.strip()) > 2048:
        raise ValueError("Image prompt must be 2048 characters or less.")

    url = (
        "https://api.cloudflare.com/client/v4/accounts/"
        f"{CLOUDFLARE_ACCOUNT_ID}/ai/run/{IMAGE_MODEL}"
    )

    headers = {
        "Authorization": f"Bearer {CLOUDFLARE_API_TOKEN}",
        "Content-Type": "application/json",
    }

    payload = {
        "prompt": prompt.strip(),
        "steps": 4,
    }

    try:
        response = requests.post(
            url,
            headers=headers,
            json=payload,
            timeout=180,
        )

        if response.status_code == 429:
            raise RuntimeError(
                "Image generation quota or rate limit reached. Please try again shortly."
            )

        if response.status_code in (401, 403):
            raise RuntimeError(
                "Image generation service authentication failed. Check server configuration."
            )

        if not response.ok:
            error_detail = f"status {response.status_code}"
            try:
                error_data = response.json()
                errors = error_data.get("errors")
                if isinstance(errors, list) and errors and isinstance(errors[0], dict):
                    error_detail = errors[0].get("message") or error_detail
            except ValueError:
                pass
            raise RuntimeError(f"Image generation failed ({error_detail}).")

        result = response.json()
        image_base64 = result.get("result", {}).get("image")

        if not image_base64:
            raise RuntimeError("Image generation service did not return an image.")

        image_bytes = base64.b64decode(image_base64)
        filename = f"{uuid4().hex}.jpg"
        output_path = GENERATED_DIR / filename
        output_path.write_bytes(image_bytes)

        return {
            "text": "Image generated successfully.",
            "filename": filename,
            "path": str(output_path),
        }

    except requests.Timeout as error:
        raise RuntimeError("Image generation timed out. Please try again.") from error
    except requests.RequestException as error:
        raise RuntimeError(
            "Unable to reach the image generation service. Check your internet connection."
        ) from error
