import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "jeongcheogi-note-stateless-local-key-change-in-production",
)

DEBUG = os.environ.get("DJANGO_DEBUG", "").lower() in ("1", "true", "yes")

ALLOWED_HOSTS = [
    h.strip()
    for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "*").split(",")
    if h.strip()
]

INSTALLED_APPS = [
    "note.apps.NoteConfig",
]

MIDDLEWARE = [
    "note.middleware.SecurityAndErrorMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = []

WSGI_APPLICATION = "config.wsgi.application"

# Catalog and practice data are managed via dedicated read-only / in-memory SQLite
# in note.catalog; Django ORM database is kept minimal for test runner compatibility.
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

LANGUAGE_CODE = "ko-kr"
TIME_ZONE = "Asia/Seoul"
USE_I18N = False
USE_TZ = True

# Match Kestrel's 11MB max request body limit (for base64 PDF/image imports).
DATA_UPLOAD_MAX_MEMORY_SIZE = 11_000_000

APPEND_SLASH = False

# Trust proxy headers (Render TLS termination) so request.scheme is accurate.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
        },
    },
    "loggers": {
        "note": {
            "handlers": ["console"],
            "level": "INFO",
        },
    },
}
