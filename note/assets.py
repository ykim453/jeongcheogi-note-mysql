from __future__ import annotations

import gzip
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

from django.http import HttpRequest, HttpResponse

from note.catalog import ExamCatalog

CLIENT_FILES = [
    "catalog.js",
    "cbt-button.js",
    "gichulkok-button.js",
    "capture.js",
    "study-history.mjs",
    "original-practice.js",
    "backend.js",
    "app.js",
    "import.js",
    "cbt-paste.js",
    "share.js",
    "local-start.js",
    "reset.js",
    "migration.js",
]

ROUTING_SCRIPT = """const studyStaticSiteOrigin = "https://jeongcheogi-study.onrender.com";
const studyLegacyOrigin = "https://jeongcheogi-note-mysql.onrender.com";
const practiceUrl = roundId => isStaticStudySite
  ? `/practice/${practiceVersion}/${encodeURIComponent(roundId)}.json`
  : `/api/practice/${encodeURIComponent(roundId)}?v=${encodeURIComponent(practiceVersion)}`;"""


def content_hash(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _safe_utf8_json(obj) -> str:
    """Serialize to compact UTF-8 JSON while escaping HTML-sensitive characters."""
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    return text.replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e")


class PublicAssetResponse:
    """Public, startup-built bytes with content-based caching, revalidation, and selective gzip."""

    def __init__(self, content: bytes, content_type: str, version: str):
        self.content = content
        self.content_type = content_type
        self.version = version
        self.entity_tag = f'W/"{content_hash(content)}"'
        self._gzip_content = gzip.compress(content, compresslevel=6)

    def build_response(self, request: HttpRequest) -> HttpResponse:
        requested_versions = request.GET.getlist("v")
        exact_version = len(requested_versions) == 1 and requested_versions[0] == self.version
        cache_control = "public, max-age=31536000, immutable" if exact_version else "public, no-cache"

        if_none_match = request.headers.get("If-None-Match", "")
        unchanged = False
        if if_none_match:
            strong_tag = self.entity_tag[2:]
            for part in if_none_match.split(","):
                candidate = part.strip()
                if candidate in ("*", self.entity_tag, strong_tag):
                    unchanged = True
                    break

        if unchanged:
            response = HttpResponse(status=304)
            response["Cache-Control"] = cache_control
            response["ETag"] = self.entity_tag
            response["Vary"] = "Accept-Encoding"
            return response

        accept_encoding = request.headers.get("Accept-Encoding", "").lower()
        use_gzip = "gzip" in accept_encoding and len(self._gzip_content) < len(self.content)
        payload = self._gzip_content if use_gzip else self.content

        body = b"" if request.method == "HEAD" else payload
        response = HttpResponse(body, content_type=self.content_type)
        response["Cache-Control"] = cache_control
        response["ETag"] = self.entity_tag
        response["Vary"] = "Accept-Encoding"
        response["Content-Length"] = str(len(payload))
        if use_gzip:
            response["Content-Encoding"] = "gzip"
        return response


class ClientAssets:
    def __init__(self, root: str | Path, catalog: ExamCatalog, static_site: bool = False):
        client_dir = Path(root) / "Client"

        def read_client(name: str) -> str:
            return (client_dir / name).read_text(encoding="utf-8")

        questions = sorted(catalog.practice_questions, key=lambda q: (q.exam, q.number))
        all_practice_bytes = _safe_utf8_json([q.to_dict() for q in questions]).encode("utf-8")
        self.practice_version = content_hash(all_practice_bytes)

        by_exam: dict[str, list[dict]] = {}
        for q in questions:
            by_exam.setdefault(q.exam, []).append(q.to_dict())

        self.practice_json: dict[str, bytes] = {
            r.id: _safe_utf8_json(by_exam.get(f"original-{r.id}", [])).encode("utf-8")
            for r in catalog.rounds
        }
        self._practice_responses: dict[str, PublicAssetResponse] = {
            round_id: PublicAssetResponse(data, "application/json; charset=utf-8", self.practice_version)
            for round_id, data in self.practice_json.items()
        }

        rounds_json = _safe_utf8_json([r.to_dict() for r in catalog.rounds])
        practice_counts = Counter(q.exam for q in catalog.practice_questions)
        practice_counts_json = _safe_utf8_json(dict(practice_counts))

        bundled_modules = "\n".join(
            re.sub(r"^export ", "", read_client(f), flags=re.MULTILINE)
            for f in CLIENT_FILES
        )
        static_flag = "true" if static_site else "false"
        self.script = (
            "(()=>{\n"
            f"const exams = {rounds_json};\n"
            f"const practiceCounts = {practice_counts_json};\n"
            f"const practiceVersion = {json.dumps(self.practice_version)};\n"
            f"const isStaticStudySite = {static_flag};\n"
            f"{ROUTING_SCRIPT}\n"
            f"{read_client('visits.js')}\n"
            f"{read_client('insights.js')}\n"
            f"{read_client('visit-start.js')}\n"
            f"{bundled_modules}\n"
            "})();"
        )
        script_bytes = self.script.encode("utf-8")
        self.script_response = PublicAssetResponse(
            script_bytes, "text/javascript; charset=utf-8", content_hash(script_bytes)
        )
        self.script_path = (
            f"/assets/app.{self.script_response.version}.js"
            if static_site
            else f"/app.js?v={self.script_response.version}"
        )
        self.html = read_client("index.html").replace(
            "<!-- APP_SCRIPT -->", f'<script src="{self.script_path}" defer></script>'
        )

    def find_practice(self, round_id: str) -> PublicAssetResponse | None:
        return self._practice_responses.get(round_id)
