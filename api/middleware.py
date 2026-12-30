from django.conf import settings

from api.errors import json_error

CSP_POLICY = (
    "default-src 'self'; "
    "connect-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' blob: data: https://img.comcbt.com https://img.gichulkok.com; "
    "frame-src 'self' blob:; "
    "base-uri 'none'; "
    "object-src 'none'; "
    "form-action 'self'"
)


class ApiSecurityHeadersMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path or ""
        method = (request.method or "GET").upper()

        if path.startswith("/api/") and method not in ("GET", "HEAD", "OPTIONS"):
            origin = (request.META.get("HTTP_ORIGIN") or "").strip().rstrip("/")
            if origin and not self._is_allowed_origin(request, origin):
                response = json_error(403, "이 사이트에서 다시 시도해 주세요.", "invalid_origin")
                response["Cache-Control"] = "no-store"
                return response

        response = self.get_response(request)

        if path.startswith("/api/"):
            response["Cache-Control"] = "no-store"

        response.setdefault("Content-Security-Policy", CSP_POLICY)
        response.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.setdefault("X-Content-Type-Options", "nosniff")
        response.setdefault("X-Frame-Options", "SAMEORIGIN")
        return response

    @staticmethod
    def _is_allowed_origin(request, origin: str) -> bool:
        expected = f"{request.scheme}://{request.get_host()}".rstrip("/")
        allowed = {expected.lower()}
        public_origin = getattr(settings, "PUBLIC_ORIGIN", "")
        if public_origin:
            allowed.add(public_origin.rstrip("/").lower())
        for trusted in getattr(settings, "CSRF_TRUSTED_ORIGINS", []):
            allowed.add(trusted.rstrip("/").lower())
        return origin.lower() in allowed
