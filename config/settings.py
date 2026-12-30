import os
import ssl
import sys
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent.parent


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


def _env_list(name: str) -> list[str]:
    raw = os.environ.get(name, "")
    return [item.strip() for item in raw.split(",") if item.strip()]


IS_TEST = "test" in sys.argv
HAS_REMOTE_DB = bool(os.environ.get("MYSQL_HOST") or os.environ.get("DATABASE_URL"))
IS_RENDER = _env_bool("RENDER", default=False)

DEBUG = _env_bool("DJANGO_DEBUG", default=not (IS_RENDER or HAS_REMOTE_DB))
SECRET_KEY = (
    os.environ.get("DJANGO_SECRET_KEY")
    or os.environ.get("SECRET_KEY")
    or "dev-only-jeongcheogi-secret-key-change-in-production"
)

PUBLIC_ORIGIN = os.environ.get("PUBLIC_ORIGIN", "").strip().rstrip("/")
RENDER_EXTERNAL_HOSTNAME = os.environ.get("RENDER_EXTERNAL_HOSTNAME", "").strip()
RENDER_EXTERNAL_URL = os.environ.get("RENDER_EXTERNAL_URL", "").strip().rstrip("/")

ALLOWED_HOSTS: list[str] = _env_list("ALLOWED_HOSTS")
if not ALLOWED_HOSTS:
    ALLOWED_HOSTS = ["localhost", "127.0.0.1", "[::1]", "testserver"]
    if RENDER_EXTERNAL_HOSTNAME:
        ALLOWED_HOSTS.append(RENDER_EXTERNAL_HOSTNAME)
    if IS_RENDER:
        ALLOWED_HOSTS.append(".onrender.com")
    for origin in (PUBLIC_ORIGIN, RENDER_EXTERNAL_URL):
        if origin:
            host = urlparse(origin).hostname
            if host and host not in ALLOWED_HOSTS:
                ALLOWED_HOSTS.append(host)
if IS_TEST and "testserver" not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append("testserver")

CSRF_TRUSTED_ORIGINS: list[str] = _env_list("CSRF_TRUSTED_ORIGINS")
for origin in (PUBLIC_ORIGIN, RENDER_EXTERNAL_URL):
    if origin and origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(origin)
if RENDER_EXTERNAL_HOSTNAME:
    render_origin = f"https://{RENDER_EXTERNAL_HOSTNAME}"
    if render_origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(render_origin)
if DEBUG or IS_TEST:
    for dev_origin in (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ):
        if dev_origin not in CSRF_TRUSTED_ORIGINS:
            CSRF_TRUSTED_ORIGINS.append(dev_origin)

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.staticfiles",
    "api.apps.ApiConfig",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "api.middleware.ApiSecurityHeadersMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = []
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"


def _build_mysql_ssl_option(enabled: bool, ca_path: str = "") -> dict | ssl.SSLContext | None:
    if not enabled:
        return None
    if ca_path:
        return {"ca": ca_path}
    for candidate in (
        "/etc/ssl/certs/ca-certificates.crt",
        "/etc/pki/tls/certs/ca-bundle.crt",
    ):
        if Path(candidate).exists():
            return {"ca": candidate}
    return ssl.create_default_context()


def _build_database_config() -> dict:
    database_url = os.environ.get("DATABASE_URL", "").strip()
    mysql_host = os.environ.get("MYSQL_HOST", "").strip()

    if database_url:
        parsed = urlparse(database_url)
        scheme = parsed.scheme.lower()
        if scheme in {"mysql", "mysql2", "tidb"}:
            query = parse_qs(parsed.query)
            host = parsed.hostname or "127.0.0.1"
            default_port = "4000" if "tidbcloud.com" in host.lower() else "3306"
            port = str(parsed.port or default_port)
            name = unquote(parsed.path.lstrip("/")) or "jeongcheogi_note"
            user = unquote(parsed.username or "")
            password = unquote(parsed.password or "")

            ssl_query = (query.get("ssl-mode") or query.get("sslmode") or query.get("ssl") or [""])[0].lower()
            ssl_default = "tidbcloud.com" in host.lower() or port == "4000"
            ssl_enabled = (
                ssl_query in {"1", "true", "required", "verify_ca", "verify_identity"}
                if ssl_query
                else _env_bool("MYSQL_SSL", default=ssl_default)
            )
            ca_path = (query.get("ssl-ca") or [os.environ.get("MYSQL_SSL_CA", "").strip()])[0]

            options: dict = {
                "charset": "utf8mb4",
                "init_command": "SET sql_mode='STRICT_TRANS_TABLES'",
            }
            ssl_opt = _build_mysql_ssl_option(ssl_enabled, ca_path)
            if ssl_opt is not None:
                options["ssl"] = ssl_opt

            return {
                "ENGINE": "django.db.backends.mysql",
                "NAME": name,
                "USER": user,
                "PASSWORD": password,
                "HOST": host,
                "PORT": port,
                "CONN_MAX_AGE": _env_int("DB_CONN_MAX_AGE", 60),
                "CONN_HEALTH_CHECKS": True,
                "OPTIONS": options,
            }
        if scheme == "sqlite":
            sqlite_path = unquote(parsed.path)
            if sqlite_path.startswith("/") and len(sqlite_path) > 2 and sqlite_path[2] == ":":
                sqlite_path = sqlite_path[1:]
            return {
                "ENGINE": "django.db.backends.sqlite3",
                "NAME": sqlite_path or str(BASE_DIR / "db.sqlite3"),
            }

    if mysql_host:
        default_port = "4000" if "tidbcloud.com" in mysql_host.lower() else "3306"
        port = os.environ.get("MYSQL_PORT", "").strip() or default_port
        ssl_default = "tidbcloud.com" in mysql_host.lower() or port == "4000"
        ssl_enabled = _env_bool("MYSQL_SSL", default=ssl_default)
        ca_path = os.environ.get("MYSQL_SSL_CA", "").strip()

        options = {
            "charset": "utf8mb4",
            "init_command": "SET sql_mode='STRICT_TRANS_TABLES'",
        }
        ssl_opt = _build_mysql_ssl_option(ssl_enabled, ca_path)
        if ssl_opt is not None:
            options["ssl"] = ssl_opt

        return {
            "ENGINE": "django.db.backends.mysql",
            "NAME": os.environ.get("MYSQL_DATABASE", "jeongcheogi_note").strip() or "jeongcheogi_note",
            "USER": os.environ.get("MYSQL_USER", "").strip(),
            "PASSWORD": os.environ.get("MYSQL_PASSWORD", ""),
            "HOST": mysql_host,
            "PORT": port,
            "CONN_MAX_AGE": _env_int("DB_CONN_MAX_AGE", 60),
            "CONN_HEALTH_CHECKS": True,
            "OPTIONS": options,
        }

    return {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": str(BASE_DIR / "db.sqlite3"),
    }


DATABASES = {"default": _build_database_config()}

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher",
]

LANGUAGE_CODE = "ko-kr"
TIME_ZONE = "Asia/Seoul"
USE_I18N = False
USE_TZ = True

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Static & React SPA assets via WhiteNoise
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
WHITENOISE_ROOT = FRONTEND_DIST_DIR if FRONTEND_DIST_DIR.exists() else None
WHITENOISE_INDEX_FILE = False
WHITENOISE_MAX_AGE = 31536000

# Request upload limits (accommodates 5MB notebook JSON and base64-encoded 8MB files for /api/import)
DATA_UPLOAD_MAX_MEMORY_SIZE = 16 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 9 * 1024 * 1024

# Session & CSRF cookie security
IS_SECURE_ENV = _env_bool("COOKIE_SECURE", default=not (DEBUG or IS_TEST))
SESSION_ENGINE = "django.contrib.sessions.backends.db"
SESSION_COOKIE_NAME = "jeongcheogi_session"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = IS_SECURE_ENV
SESSION_COOKIE_AGE = 60 * 60 * 24 * 30

CSRF_COOKIE_NAME = "csrftoken"
CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = IS_SECURE_ENV
CSRF_FAILURE_VIEW = "api.errors.csrf_failure"

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "SAMEORIGIN"

# Application-specific settings
DOCUMENTS_DIR = Path(
    os.environ.get("DOCUMENTS_DIR", str(BASE_DIR / "media" / "documents"))
).resolve()

AI_PROVIDER = (os.environ.get("AI_PROVIDER", "gemini").strip().lower() or "gemini")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-5-mini").strip() or "gpt-5-mini"
AI_DAILY_LIMIT = _env_int("AI_DAILY_LIMIT", 30)
AI_REQUIRE_AUTH = _env_bool("AI_REQUIRE_AUTH", default=False)

VISITS_READ_CODE = os.environ.get("VISITS_READ_CODE", "").strip()

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {
        "console": {"class": "logging.StreamHandler"},
    },
    "root": {
        "handlers": ["console"],
        "level": os.environ.get("LOG_LEVEL", "INFO"),
    },
}
