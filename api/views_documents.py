import os
import re
import uuid
from pathlib import Path
from urllib.parse import quote

from django.conf import settings
from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone

from api.errors import ApiError, api_endpoint, iso_utc, json_response, require_auth
from api.models import StudyDocument

MAX_DOCUMENT_BYTES = 8_000_000
ALLOWED_MIMES = frozenset({"application/pdf", "image/png", "image/jpeg", "image/webp"})
SAFE_KEY_RE = re.compile(r"^[a-zA-Z0-9._-]{1,120}$")


def valid_magic_bytes(data: bytes, mime: str) -> bool:
    if not data:
        return False
    if mime == "application/pdf":
        return len(data) >= 5 and data[:5] == b"%PDF-"
    if mime == "image/png":
        return len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n"
    if mime == "image/jpeg":
        return len(data) >= 3 and data[:3] == b"\xff\xd8\xff"
    if mime == "image/webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False


def _resolve_mime(declared: str | None, filename: str | None) -> str:
    if declared:
        normalized = declared.split(";")[0].strip().lower()
        if normalized == "image/jpg":
            return "image/jpeg"
        if normalized in ALLOWED_MIMES:
            return normalized
    if filename:
        lower = filename.lower()
        if lower.endswith(".pdf"):
            return "application/pdf"
        if lower.endswith(".png"):
            return "image/png"
        if lower.endswith(".jpg") or lower.endswith(".jpeg"):
            return "image/jpeg"
        if lower.endswith(".webp"):
            return "image/webp"
    return ""


def _sanitize_filename(raw: str | None, mime: str) -> str:
    if not raw or not raw.strip():
        return {
            "application/pdf": "document.pdf",
            "image/png": "image.png",
            "image/jpeg": "image.jpg",
            "image/webp": "image.webp",
        }.get(mime, "attachment")
    base = raw.replace("\\", "/").rsplit("/", 1)[-1]
    base = re.sub(r'[\r\n\t"]', "", base).strip()
    if not base:
        return "attachment"
    return base[:200]


def _resolve_safe_path(relative_path: str) -> Path:
    root = Path(settings.DOCUMENTS_DIR).resolve()
    target = (root / relative_path).resolve()
    try:
        target.relative_to(root)
    except ValueError as exc:
        raise ApiError(400, "잘못된 파일 경로예요.", "invalid_path") from exc
    return target


def _write_bytes_atomic(relative_path: str, data: bytes) -> None:
    target = _resolve_safe_path(relative_path)
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f"{target.name}.{uuid.uuid4().hex}.tmp")
        tmp.write_bytes(data)
        os.replace(tmp, target)
    except OSError as exc:
        raise ApiError(500, "원본 파일을 저장하지 못했어요.", "document_write_failed") from exc


def _resolve_owned_document(user, id_or_key: str) -> StudyDocument:
    if not id_or_key or not SAFE_KEY_RE.match(id_or_key):
        raise ApiError(400, "문서 식별자가 올바르지 않아요.", "invalid_document_id")

    by_client_key = StudyDocument.objects.filter(user=user, client_key=id_or_key).first()
    if by_client_key is not None:
        return by_client_key

    by_id = StudyDocument.objects.filter(pk=id_or_key).first()
    if by_id is None:
        raise ApiError(404, "원본 파일을 찾을 수 없어요.", "document_not_found")
    if by_id.user_id != user.pk:
        raise ApiError(403, "본인이 저장한 원본 파일만 접근할 수 있어요.", "forbidden")
    return by_id


def _to_meta(doc: StudyDocument) -> dict:
    return {
        "id": doc.id,
        "clientKey": doc.client_key,
        "name": doc.file_name,
        "contentType": doc.content_type,
        "byteSize": doc.byte_size,
        "updatedAt": iso_utc(doc.updated_at),
    }


def _ascii_fallback_filename(name: str) -> str:
    cleaned = "".join(ch if 32 <= ord(ch) < 127 and ch not in {'"', "\\", ";"} else "_" for ch in name).strip()
    return cleaned or "attachment"


@api_endpoint
def documents_collection(request):
    user = require_auth(request)
    if request.method != "POST":
        raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")

    uploaded = request.FILES.get("file")
    if uploaded is None or uploaded.size == 0:
        raise ApiError(400, "파일을 선택해 주세요.", "empty_file")
    if uploaded.size > MAX_DOCUMENT_BYTES:
        raise ApiError(413, "8MB 이하의 파일을 선택해 주세요.", "file_too_large")

    data = uploaded.read(MAX_DOCUMENT_BYTES + 1)
    if not data:
        raise ApiError(400, "파일을 선택해 주세요.", "empty_file")
    if len(data) > MAX_DOCUMENT_BYTES:
        raise ApiError(413, "8MB 이하의 파일을 선택해 주세요.", "file_too_large")

    content_type = _resolve_mime(uploaded.content_type, uploaded.name)
    if content_type not in ALLOWED_MIMES or not valid_magic_bytes(data, content_type):
        raise ApiError(400, "8MB 이하의 PDF, PNG, JPG, WEBP 파일을 선택해 주세요.", "invalid_document")

    raw_key = request.POST.get("id")
    normalized_key = None
    if raw_key is not None and raw_key.strip():
        normalized_key = raw_key.strip()
        if not SAFE_KEY_RE.match(normalized_key):
            raise ApiError(400, "문서 식별자 형식이 올바르지 않아요.", "invalid_document_id")

    file_name = _sanitize_filename(uploaded.name, content_type)
    now = timezone.now()

    with transaction.atomic():
        existing = (
            StudyDocument.objects.filter(user=user, client_key=normalized_key).first()
            if normalized_key
            else None
        )
        if existing is not None:
            existing.file_name = file_name
            existing.content_type = content_type
            existing.byte_size = len(data)
            existing.updated_at = now
            _write_bytes_atomic(existing.storage_path, data)
            existing.save(update_fields=["file_name", "content_type", "byte_size", "updated_at"])
            doc = existing
        else:
            doc_id = str(uuid.uuid4())
            relative_path = f"{user.pk}/{doc_id}.bin"
            _write_bytes_atomic(relative_path, data)
            doc = StudyDocument.objects.create(
                id=doc_id,
                user=user,
                client_key=normalized_key,
                file_name=file_name,
                content_type=content_type,
                byte_size=len(data),
                storage_path=relative_path,
                updated_at=now,
            )

    return json_response(_to_meta(doc), status=201)


@api_endpoint
def document_detail(request, doc_id: str):
    user = require_auth(request)

    if request.method == "GET":
        doc = _resolve_owned_document(user, doc_id)
        target = _resolve_safe_path(doc.storage_path)
        if not target.is_file():
            raise ApiError(404, "원본 파일을 찾을 수 없어요.", "document_not_found")
        try:
            data = target.read_bytes()
        except OSError as exc:
            raise ApiError(500, "원본 파일을 불러오지 못했어요.", "document_read_failed") from exc

        encoded_name = quote(doc.file_name, safe="")
        ascii_name = _ascii_fallback_filename(doc.file_name)
        response = HttpResponse(data, content_type=doc.content_type, status=200)
        response["Content-Length"] = str(len(data))
        response["Content-Disposition"] = f'inline; filename="{ascii_name}"; filename*=UTF-8\'\'{encoded_name}'
        response["X-Document-Name"] = encoded_name
        return response

    if request.method == "DELETE":
        with transaction.atomic():
            doc = _resolve_owned_document(user, doc_id)
            target = _resolve_safe_path(doc.storage_path)
            doc.delete()
        try:
            target.unlink(missing_ok=True)
        except OSError:
            pass
        return HttpResponse(status=204)

    raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")
