from __future__ import annotations

import os
import threading
from dataclasses import dataclass

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.views.decorators.http import require_GET, require_http_methods

from note.ai_service import AiService
from note.assets import ClientAssets
from note.catalog import ExamCatalog
from note.lookup import CbtQuestionLookup


@dataclass
class AppRuntime:
    catalog: ExamCatalog
    assets: ClientAssets
    lookup: CbtQuestionLookup
    ai: AiService


_runtime_lock = threading.Lock()
_runtime: AppRuntime | None = None


def get_runtime() -> AppRuntime:
    global _runtime
    if _runtime is None:
        with _runtime_lock:
            if _runtime is None:
                root = settings.BASE_DIR
                catalog = ExamCatalog(root)
                assets = ClientAssets(root, catalog, static_site=False)
                lookup = CbtQuestionLookup(catalog, os.environ.get("CBT_LIVE_SOURCES_JSON"))
                ai = AiService(root)
                _runtime = AppRuntime(catalog=catalog, assets=assets, lookup=lookup, ai=ai)
    return _runtime


def reset_runtime() -> None:
    """Clear cached runtime singletons (useful in tests)."""
    global _runtime
    with _runtime_lock:
        _runtime = None


@require_GET
def index(request: HttpRequest) -> HttpResponse:
    return HttpResponse(get_runtime().assets.html, content_type="text/html; charset=utf-8")


@require_http_methods(["GET", "HEAD"])
def app_script(request: HttpRequest) -> HttpResponse:
    return get_runtime().assets.script_response.build_response(request)


@require_GET
def healthz(request: HttpRequest) -> HttpResponse:
    return HttpResponse("ok", content_type="text/plain; charset=utf-8")


@require_GET
def catalog(request: HttpRequest) -> JsonResponse:
    rt = get_runtime()
    return JsonResponse(
        {
            "database": "SQLite",
            "packagedDatabase": rt.catalog.packaged_database,
            "total": len(rt.catalog.rounds),
            "questionCount": rt.catalog.question_count,
            "originalPracticeCount": len(rt.catalog.practice_questions),
            "liveQuestionCount": rt.lookup.configured_question_count,
            "rounds": [r.to_dict() for r in rt.catalog.rounds],
        }
    )


@require_http_methods(["GET", "HEAD"])
def practice(request: HttpRequest, round_id: str) -> HttpResponse:
    asset = get_runtime().assets.find_practice(round_id)
    if asset is None:
        return HttpResponse(status=404)
    return asset.build_response(request)


@require_GET
def cbt_question(request: HttpRequest, exam_ref: int, number: int) -> HttpResponse:
    result = get_runtime().lookup.lookup(exam_ref, number)
    if result.question is not None:
        return JsonResponse(result.question.to_dict())
    return HttpResponse(status=503 if result.unavailable else 404)


@require_http_methods(["GET", "POST"])
def tutor(request: HttpRequest) -> HttpResponse:
    ai = get_runtime().ai
    if request.method == "GET":
        return JsonResponse({"enabled": ai.enabled, "provider": "gemini", "label": "Gemini"})
    return ai.tutor(request)


@require_http_methods(["POST"])
def import_questions(request: HttpRequest) -> HttpResponse:
    return get_runtime().ai.extract(request)
