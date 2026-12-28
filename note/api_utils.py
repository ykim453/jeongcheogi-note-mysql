import hashlib
import json
import unicodedata
from typing import Any


class ApiError(Exception):
    def __init__(self, status: int, message: str, code: str = "request_failed"):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code


def sha256_bytes(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def text_value(node: Any, max_len: int | None = None) -> str:
    if isinstance(node, str):
        value = node.strip()
        return value[:max_len] if max_len is not None else value
    return ""


def number_value(node: Any) -> int | None:
    if isinstance(node, bool):
        return None
    if isinstance(node, int):
        return node
    return None


def raw_string(node: Any) -> str | None:
    return node if isinstance(node, str) else None


def bool_value(node: Any) -> bool:
    return node is True


def read_body(request, limit: int) -> bytes:
    content_length = request.META.get("CONTENT_LENGTH")
    if content_length:
        try:
            if int(content_length) > limit:
                raise ApiError(413, "파일이나 입력 내용이 너무 커요.")
        except ValueError:
            pass
    body = request.body
    if len(body) > limit:
        raise ApiError(413, "파일이나 입력 내용이 너무 커요.")
    return body


def read_json(request, limit: int) -> dict[str, Any]:
    content_type = request.content_type or ""
    if not content_type.lower().startswith("application/json"):
        raise ApiError(415, "요청 형식이 올바르지 않아요.")
    raw = read_body(request, limit)
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ApiError(400, "입력을 확인해 주세요.") from exc
    if not isinstance(parsed, dict):
        raise ApiError(400, "입력을 확인해 주세요.")
    return parsed


def normalize_id(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value).strip().lower()
    if not normalized:
        raise ApiError(400, "아이디를 입력해 주세요.", "invalid_account_id")
    return normalized


def valid_document(data: bytes, mime: str) -> bool:
    if mime == "application/pdf":
        return data.startswith(b"%PDF-")
    if mime == "image/png":
        return data.startswith(bytes([137, 80, 78, 71, 13, 10, 26, 10]))
    if mime == "image/jpeg":
        return data.startswith(bytes([255, 216, 255]))
    if mime == "image/webp":
        return len(data) >= 12 and data[0:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False
