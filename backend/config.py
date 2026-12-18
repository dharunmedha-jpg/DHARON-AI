import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

if not GEMINI_API_KEY:
    raise ValueError(
        "GEMINI_API_KEY missing. Please check your .env file."
    )

# Model configuration
GEMINI_CHAT_MODEL = os.getenv("GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite")
GEMINI_VISION_MODEL = os.getenv("GEMINI_VISION_MODEL", "gemini-3.5-flash-lite")

CLOUDFLARE_ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID")
CLOUDFLARE_API_TOKEN = os.getenv("CLOUDFLARE_API_TOKEN")
CLOUDFLARE_IMAGE_MODEL = os.getenv(
    "CLOUDFLARE_IMAGE_MODEL",
    "@cf/black-forest-labs/flux-1-schnell",
)

# Directory configuration
FRONTEND_DIR = BASE_DIR / "frontend"
REACT_DIST_DIR = BASE_DIR / "frontend-react" / "dist"
DATABASE_DIR = BASE_DIR / "database"
DATABASE_PATH = DATABASE_DIR / "dharon_ai.db"
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DATABASE_PATH.as_posix()}")

UPLOAD_DIR = BASE_DIR / "backend" / "uploads"
CHAT_IMAGE_DIR = UPLOAD_DIR / "chat_images"
IMAGE_DIR = BASE_DIR / "backend" / "generated_images"
AUDIO_DIR = BASE_DIR / "backend" / "generated_audio"

for folder in [DATABASE_DIR, UPLOAD_DIR, CHAT_IMAGE_DIR, IMAGE_DIR, AUDIO_DIR]:
    folder.mkdir(parents=True, exist_ok=True)

# Limits
MAX_UPLOAD_MB = 25
MAX_FILE_SIZE = MAX_UPLOAD_MB * 1024 * 1024
MAX_IMAGE_SIZE = 10 * 1024 * 1024
MAX_CONTENT_LENGTH = 100 * 1024 * 1024

print("CF ACCOUNT:", bool(CLOUDFLARE_ACCOUNT_ID))
print("CF TOKEN:", bool(CLOUDFLARE_API_TOKEN))
print("CF MODEL:", CLOUDFLARE_IMAGE_MODEL)