import functools
import json
import logging
from datetime import datetime, timezone as dt_timezone

from django.core.exceptions import RequestDataTooBig
from django.http import JsonResponse

logger = logging.getLogger(__name__)


class ApiError(Exception):
    def __init__(self, status: int, message: str, code: str = "error", extra: dict | None = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code
        self.extra = extra or {}


def json_response(data: dict, status: int = 200) -> JsonResponse:
    return JsonResponse(data, status=status, json_dumps_params={"ensure_ascii": False})


def json_error(status: int, message: str, code: str = "error", extra: dict | None = None) -> JsonResponse:
    body = {"error": message, "code": code}
    if extra:
        body.update(extra)
    return json_response(body, status=status)


def iso_utc(dt: datetime) -> str:
    return dt.astimezone(dt_timezone.utc).isoformat().replace("+00:00", "Z")


def parse_json_body(request, required_object: bool = True):
    try:
        raw = request.body
    except RequestDataTooBig as exc:
        raise ApiError(413, "요청 용량이 너무 커요.", "payload_too_large") from exc
    if not raw:
        if required_object:
            raise ApiError(400, "입력을 확인해 주세요.", "invalid_request")
        return None
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ApiError(400, "입력을 확인해 주세요.", "invalid_request") from exc
    if required_object and not isinstance(parsed, dict):
        raise ApiError(400, "입력을 확인해 주세요.", "invalid_request")
    return parsed


def require_auth(request):
    if not request.user.is_authenticated:
        raise ApiError(401, "로그인이 필요해요.", "authentication_required")
    return request.user


def api_endpoint(view_func):
    @functools.wraps(view_func)
    def wrapped(request, *args, **kwargs):
        try:
            return view_func(request, *args, **kwargs)
        except ApiError as exc:
            return json_error(exc.status, exc.message, exc.code, exc.extra)
        except RequestDataTooBig:
            return json_error(413, "8MB 이하의 파일을 선택해 주세요.", "payload_too_large")
        except Exception:
            logger.exception("Unhandled API error on %s %s", request.method, request.path)
            return json_error(500, "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.", "internal_error")

    return wrapped


def csrf_failure(request, reason=""):
    return json_error(403, "이 사이트에서 다시 시도해 주세요.", "csrf_failed")
