import json
import uuid

from django.db import transaction
from django.utils import timezone

from api.errors import ApiError, api_endpoint, iso_utc, json_response, parse_json_body, require_auth
from api.models import EMPTY_NOTEBOOK_PAYLOAD, Notebook

MAX_PAYLOAD_BYTES = 5_242_880


def _validate_and_serialize(payload) -> str:
    if (
        not isinstance(payload, dict)
        or not isinstance(payload.get("bank"), dict)
        or not isinstance(payload.get("records"), dict)
        or not isinstance(payload.get("studyHistory"), dict)
    ):
        raise ApiError(400, "학습 기록 형식이 올바르지 않아요.", "invalid_notebook")
    serialized = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    if len(serialized.encode("utf-8")) > MAX_PAYLOAD_BYTES:
        raise ApiError(413, "학습 기록 저장 용량(5MB)을 초과했어요.", "notebook_too_large")
    return serialized


def _to_response(saved: bool, row: Notebook) -> dict:
    return {
        "saved": saved,
        "payload": json.loads(row.payload),
        "revision": row.revision,
        "generation": str(row.generation),
        "updatedAt": iso_utc(row.updated_at),
    }


def _get_or_create_for_update(user) -> Notebook:
    row = Notebook.objects.select_for_update().filter(user=user).first()
    if row is None:
        row, _ = Notebook.objects.get_or_create(user=user)
        row = Notebook.objects.select_for_update().get(user=user)
    return row


@api_endpoint
def notebook(request):
    user = require_auth(request)

    if request.method == "GET":
        row, _ = Notebook.objects.get_or_create(user=user)
        return json_response(_to_response(True, row), status=200)

    if request.method == "PUT":
        body = parse_json_body(request)
        expected = body.get("expectedRevision")
        if isinstance(expected, bool) or not isinstance(expected, int) or expected < 0:
            raise ApiError(400, "리비전 정보를 확인해 주세요.", "invalid_revision")

        serialized = _validate_and_serialize(body.get("payload"))

        with transaction.atomic():
            row = _get_or_create_for_update(user)
            if row.revision != expected:
                return json_response(_to_response(False, row), status=409)
            row.payload = serialized
            row.revision += 1
            row.updated_at = timezone.now()
            row.save(update_fields=["payload", "revision", "updated_at"])
            return json_response(_to_response(True, row), status=200)

    raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")


@api_endpoint
def notebook_reset(request):
    user = require_auth(request)
    if request.method != "POST":
        raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")

    with transaction.atomic():
        row = _get_or_create_for_update(user)
        row.payload = EMPTY_NOTEBOOK_PAYLOAD
        row.revision += 1
        row.generation = uuid.uuid4()
        row.updated_at = timezone.now()
        row.save(update_fields=["payload", "revision", "generation", "updated_at"])
        return json_response(_to_response(True, row), status=200)
