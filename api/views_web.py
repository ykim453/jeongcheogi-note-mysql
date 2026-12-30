from pathlib import Path

from django.conf import settings
from django.http import HttpResponse
from django.views.decorators.csrf import ensure_csrf_cookie

FALLBACK_HTML = (
    '<!doctype html>\n'
    '<html lang="ko">\n'
    '<head><meta charset="utf-8"><title>정처기 오답노트</title></head>\n'
    '<body><div id="root">정처기 오답노트 프론트엔드 빌드가 필요합니다.</div></body>\n'
    '</html>\n'
).encode("utf-8")


def healthz(request):
    if request.method not in ("GET", "HEAD"):
        return HttpResponse(status=405)
    body = b"" if request.method == "HEAD" else b"ok"
    response = HttpResponse(body, content_type="text/plain; charset=utf-8", status=200)
    response["Cache-Control"] = "no-store"
    return response


@ensure_csrf_cookie
def spa_index(request):
    if request.method not in ("GET", "HEAD"):
        return HttpResponse(status=405)
    index_path = Path(settings.FRONTEND_DIST_DIR) / "index.html"
    content = index_path.read_bytes() if index_path.is_file() else FALLBACK_HTML
    response = HttpResponse(
        b"" if request.method == "HEAD" else content,
        content_type="text/html; charset=utf-8",
        status=200,
    )
    response["Cache-Control"] = "no-cache"
    return response
