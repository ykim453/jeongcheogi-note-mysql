from __future__ import annotations

import logging
import os

from django.core.exceptions import RequestDataTooBig
from django.http import HttpRequest, HttpResponse, JsonResponse

from note.api_utils import ApiError

logger = logging.getLogger("note")

CSP_HEADER = (
    "default-src 'self'; "
    "connect-src 'self' https://mwkkfscqeedodbihzhnh.supabase.co; "
    "script-src 'self'; "
    "style-src 'unsafe-inline'; "
    "img-src 'self' blob: https://img.comcbt.com https://img.gichulkok.com; "
    "frame-src blob:; "
    "base-uri 'none'; "
    "object-src 'none'; "
    "form-action 'self'; "
    "frame-ancestors 'none'"
)


def _apply_security_headers(response: HttpResponse) -> HttpResponse:
    if not response.has_header("Cache-Control"):
        response["Cache-Control"] = "no-store"
    response["X-Content-Type-Options"] = "nosniff"
    response["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response["Content-Security-Policy"] = CSP_HEADER
    return response


class SecurityAndErrorMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        try:
            if (request.path == "/api" or request.path.startswith("/api/")) and request.method not in ("GET", "HEAD"):
                default_origin = (
                    os.environ.get("PUBLIC_ORIGIN")
                    or os.environ.get("RENDER_EXTERNAL_URL")
                    or f"{request.scheme}://{request.get_host()}"
                )
                allowed_origins = {
                    default_origin.rstrip("/").lower(),
                    "https://jeongcheogi-study.onrender.com",
                }
                req_origin = (request.headers.get("Origin") or "").strip().lower()
                if req_origin not in allowed_origins:
                    raise ApiError(403, "이 사이트에서 다시 시도해 주세요.", "invalid_origin")

            response = self.get_response(request)
        except ApiError as exc:
            response = JsonResponse({"error": exc.message, "code": exc.code}, status=exc.status)
        except RequestDataTooBig:
            response = JsonResponse(
                {"error": "파일이나 입력 내용이 너무 커요.", "code": "request_failed"},
                status=413,
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("Request failed (%s)", type(exc).__name__)
            response = JsonResponse(
                {
                    "error": "서버 연결을 확인하고 있어요. 잠시 후 다시 시도해 주세요.",
                    "code": "service_unavailable",
                },
                status=503,
            )

        return _apply_security_headers(response)

    def process_exception(self, request: HttpRequest, exception: Exception) -> HttpResponse:
        if isinstance(exception, ApiError):
            response = JsonResponse({"error": exception.message, "code": exception.code}, status=exception.status)
        elif isinstance(exception, RequestDataTooBig):
            response = JsonResponse(
                {"error": "파일이나 입력 내용이 너무 커요.", "code": "request_failed"},
                status=413,
            )
        else:
            logger.warning("Request failed (%s)", type(exception).__name__)
            response = JsonResponse(
                {
                    "error": "서버 연결을 확인하고 있어요. 잠시 후 다시 시도해 주세요.",
                    "code": "service_unavailable",
                },
                status=503,
            )
        return _apply_security_headers(response)
