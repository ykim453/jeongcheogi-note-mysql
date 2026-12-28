from __future__ import annotations

import base64
import gzip
import json
import os
import tempfile
import threading
from pathlib import Path
from unittest.mock import MagicMock, patch

import requests
from django.conf import settings
from django.core.management import call_command
from django.test import Client, SimpleTestCase

from note.api_utils import valid_document
from note.catalog import ExamCatalog, public_https_url
from note.crawler import CrawlPage, CrawlSource, parse_question_html, plan_pages
from note.lookup import CbtQuestionLookup
from note.static_exporter import export_static_site
from note.views import get_runtime, reset_runtime


def _mock_requests_response(status_code: int, payload: bytes | str, content_type: str = "application/json"):
    data = payload.encode("utf-8") if isinstance(payload, str) else payload
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = {"Content-Type": content_type}
    resp.encoding = "utf-8"
    resp.iter_content.return_value = [data]
    resp.close.return_value = None
    return resp


class EndpointsAndSecurityTests(SimpleTestCase):
    def setUp(self):
        reset_runtime()
        self.client = Client()

    def test_healthz_and_security_headers(self):
        resp = self.client.get("/healthz")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.content, b"ok")
        self.assertEqual(resp["Cache-Control"], "no-store")
        self.assertEqual(resp["X-Content-Type-Options"], "nosniff")
        self.assertEqual(resp["Referrer-Policy"], "strict-origin-when-cross-origin")
        self.assertIn("default-src 'self'", resp["Content-Security-Policy"])
        self.assertIn("https://mwkkfscqeedodbihzhnh.supabase.co", resp["Content-Security-Policy"])

    def test_index_and_bundled_app_js_caching_and_304(self):
        html_resp = self.client.get("/")
        self.assertEqual(html_resp.status_code, 200)
        self.assertIn("text/html", html_resp["Content-Type"])
        html = html_resp.content.decode("utf-8")
        rt = get_runtime()
        self.assertIn(f'<script src="{rt.assets.script_path}" defer></script>', html)

        # Without version param -> public, no-cache
        js_no_v = self.client.get("/app.js")
        self.assertEqual(js_no_v.status_code, 200)
        self.assertEqual(js_no_v["Cache-Control"], "public, no-cache")
        self.assertEqual(js_no_v["Vary"], "Accept-Encoding")
        etag = js_no_v["ETag"]
        self.assertTrue(etag.startswith('W/"') and etag.endswith('"'))

        # With exact version param + gzip -> immutable & compressed
        js_v = self.client.get(
            f"/app.js?v={rt.assets.script_response.version}",
            HTTP_ACCEPT_ENCODING="gzip",
        )
        self.assertEqual(js_v.status_code, 200)
        self.assertEqual(js_v["Cache-Control"], "public, max-age=31536000, immutable")
        self.assertEqual(js_v["Content-Encoding"], "gzip")
        decompressed = gzip.decompress(js_v.content).decode("utf-8")
        self.assertIn("const exams =", decompressed)
        self.assertIn("const practiceVersion =", decompressed)

        # Conditional GET with If-None-Match -> 304
        js_304 = self.client.get(
            f"/app.js?v={rt.assets.script_response.version}",
            HTTP_IF_NONE_MATCH=etag,
        )
        self.assertEqual(js_304.status_code, 304)
        self.assertEqual(js_304.content, b"")

        # HEAD request returns headers with empty body
        head_resp = self.client.head(f"/app.js?v={rt.assets.script_response.version}")
        self.assertEqual(head_resp.status_code, 200)
        self.assertEqual(head_resp.content, b"")
        self.assertGreater(int(head_resp["Content-Length"]), 0)

    def test_catalog_and_practice_endpoints(self):
        resp = self.client.get("/api/catalog")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["database"], "SQLite")
        self.assertEqual(data["total"], 21)
        self.assertEqual(data["originalPracticeCount"], 2100)
        self.assertEqual(len(data["rounds"]), 21)
        self.assertEqual(data["rounds"][0]["id"], "2026-03")
        self.assertEqual(data["rounds"][-1]["id"], "2020-12")
        self.assertEqual(data["rounds"][-1]["ref"], 12564)

        rt = get_runtime()
        prac = self.client.get(f"/api/practice/2025-01?v={rt.assets.practice_version}")
        self.assertEqual(prac.status_code, 200)
        self.assertEqual(prac["Cache-Control"], "public, max-age=31536000, immutable")
        items = prac.json()
        self.assertEqual(len(items), 100)
        self.assertEqual(items[0]["exam"], "original-2025-01")
        self.assertEqual(items[0]["number"], 1)

        missing = self.client.get("/api/practice/1999-01")
        self.assertEqual(missing.status_code, 404)

    def test_origin_enforcement_on_api_post(self):
        resp = self.client.post(
            "/api/tutor",
            data=json.dumps({"question": {}, "message": "hi"}),
            content_type="application/json",
            HTTP_ORIGIN="https://evil.example.com",
        )
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(resp.json()["code"], "invalid_origin")


class AiServiceEndpointTests(SimpleTestCase):
    def setUp(self):
        reset_runtime()
        self.client = Client()

    def test_tutor_status_and_post_success(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": ""}, clear=False):
            resp = self.client.get("/api/tutor")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.json(), {"enabled": False, "provider": "gemini", "label": "Gemini"})

        fake_gemini = {
            "candidates": [
                {
                    "finishReason": "STOP",
                    "content": {
                        "parts": [
                            {"thought": True, "text": "internal thought"},
                            {"text": "핵심 개념은 결합도와 응집도입니다."},
                        ]
                    },
                }
            ]
        }
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key", "GEMINI_MODEL": "gemini-2.5-flash"}, clear=False):
            rt = get_runtime()
            with patch.object(rt.ai._session, "post", return_value=_mock_requests_response(200, json.dumps(fake_gemini))):
                resp = self.client.post(
                    "/api/tutor",
                    data=json.dumps(
                        {
                            "question": {
                                "subject": "소프트웨어 설계",
                                "title": "2025년 1회",
                                "number": 1,
                                "stem": "결합도가 가장 약한 것은?",
                                "options": ["내용", "공통", "제어", "자료"],
                                "selected": 2,
                                "answer": 4,
                            },
                            "history": [
                                {"role": "user", "text": "힌트 주세요"},
                                {"role": "assistant", "text": "파라미터로만 통신하는 형태를 생각해 보세요."},
                            ],
                            "message": "왜 4번이 정답인가요?",
                        }
                    ),
                    content_type="application/json",
                    HTTP_ORIGIN="https://jeongcheogi-study.onrender.com",
                )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"answer": "핵심 개념은 결합도와 응집도입니다."})

    def test_tutor_validation_and_rate_limit(self):
        # Non-JSON content-type -> 415
        resp_415 = self.client.post(
            "/api/tutor",
            data="plain",
            content_type="text/plain",
            HTTP_ORIGIN="https://jeongcheogi-study.onrender.com",
        )
        self.assertEqual(resp_415.status_code, 415)

        # Empty message -> 400
        resp_400 = self.client.post(
            "/api/tutor",
            data=json.dumps({"question": {"stem": "q"}, "message": "   "}),
            content_type="application/json",
            HTTP_ORIGIN="https://jeongcheogi-study.onrender.com",
        )
        self.assertEqual(resp_400.status_code, 400)

        # Exhaust all 4 concurrency slots -> 429
        rt = get_runtime()
        for _ in range(4):
            self.assertTrue(rt.ai._semaphore.acquire(blocking=False))
        try:
            resp_429 = self.client.post(
                "/api/tutor",
                data=json.dumps({"question": {"stem": "q"}, "message": "hello"}),
                content_type="application/json",
                HTTP_ORIGIN="https://jeongcheogi-study.onrender.com",
            )
            self.assertEqual(resp_429.status_code, 429)
            self.assertEqual(resp_429.json()["code"], "over_request_rate_limit")
        finally:
            for _ in range(4):
                rt.ai._semaphore.release()

    def test_import_magic_bytes_and_success(self):
        # Verify magic byte helper
        self.assertTrue(valid_document(b"%PDF-1.7\n", "application/pdf"))
        self.assertTrue(valid_document(bytes([137, 80, 78, 71, 13, 10, 26, 10]) + b"rest", "image/png"))
        self.assertTrue(valid_document(bytes([255, 216, 255, 224]), "image/jpeg"))
        self.assertTrue(valid_document(b"RIFF\x00\x00\x00\x00WEBP", "image/webp"))
        self.assertFalse(valid_document(b"not a pdf", "application/pdf"))

        # Invalid signature -> 400
        bad_resp = self.client.post(
            "/api/import",
            data=json.dumps(
                {
                    "mimeType": "application/pdf",
                    "data": base64.b64encode(b"FAKE_DATA").decode("ascii"),
                    "startPage": 1,
                    "endPage": 1,
                }
            ),
            content_type="application/json",
            HTTP_ORIGIN="https://jeongcheogi-study.onrender.com",
        )
        self.assertEqual(bad_resp.status_code, 400)

        # Valid PNG extraction
        png_bytes = bytes([137, 80, 78, 71, 13, 10, 26, 10]) + b"\x00\x00\x00\x0dIHDR"
        extracted_json = {
            "title": "2025년 기출 스캔",
            "notice": "",
            "questions": [
                {
                    "number": 1,
                    "page": 1,
                    "subject": "소프트웨어 설계",
                    "stem": "UML 다이어그램 중 행위 다이어그램은?",
                    "options": ["클래스", "객체", "시퀀스", "컴포넌트"],
                    "answer": 3,
                    "explanation": "시퀀스 다이어그램은 행위 다이어그램입니다.",
                    "warning": "",
                    "needsVisual": False,
                }
            ],
        }
        fake_gemini = {
            "candidates": [
                {
                    "finishReason": "STOP",
                    "content": {"parts": [{"text": json.dumps(extracted_json, ensure_ascii=False)}]},
                }
            ]
        }
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}, clear=False):
            rt = get_runtime()
            with patch.object(rt.ai._session, "post", return_value=_mock_requests_response(200, json.dumps(fake_gemini))):
                ok_resp = self.client.post(
                    "/api/import",
                    data=json.dumps(
                        {
                            "mimeType": "image/png",
                            "data": base64.b64encode(png_bytes).decode("ascii"),
                        }
                    ),
                    content_type="application/json",
                    HTTP_ORIGIN="https://jeongcheogi-study.onrender.com",
                )
        self.assertEqual(ok_resp.status_code, 200)
        body = ok_resp.json()
        self.assertEqual(body["title"], "2025년 기출 스캔")
        self.assertEqual(len(body["questions"]), 1)
        self.assertEqual(body["questions"][0]["answer"], 3)


class CbtCrawlerAndLookupTests(SimpleTestCase):
    def setUp(self):
        reset_runtime()
        self.catalog = ExamCatalog(settings.BASE_DIR)

    def test_public_https_url_validation(self):
        self.assertTrue(public_https_url("https://example.com/q/1"))
        self.assertFalse(public_https_url("http://example.com/q/1"))
        self.assertFalse(public_https_url("https://localhost/q/1"))
        self.assertFalse(public_https_url("https://127.0.0.1/q/1"))
        self.assertFalse(public_https_url("https://user:pass@example.com/q/1"))
        self.assertFalse(public_https_url("https://example.com:8443/q/1"))

    def test_parse_html_and_live_lookup_with_cache(self):
        manifest = {
            "sources": [
                {
                    "title": "허용된 공개 출처",
                    "licenseUrl": "https://example.com/license",
                    "stemSelector": ".question",
                    "choiceSelector": ".choices > li",
                    "answerSelector": ".choices > .correct",
                    "pages": [{"url": "https://example.com/q/1", "examRef": 15337, "number": 1}],
                }
            ]
        }
        pages = plan_pages(json.dumps(manifest), self.catalog)
        self.assertEqual(len(pages), 1)

        html = """
        <html><body>
          <div class="question">다음 중 <br>정답은?</div>
          <ul class="choices">
            <li>보기 1</li>
            <li class="correct">보기 2</li>
            <li>보기 3</li>
            <li>보기 4</li>
          </ul>
        </body></html>
        """
        target = pages[(15337, 1)]
        parsed = parse_question_html(html, target.source, target.page)
        self.assertEqual(parsed.answer, 2)
        self.assertEqual(parsed.stem, "다음 중 \n정답은?")
        self.assertEqual(parsed.options, ["보기 1", "보기 2", "보기 3", "보기 4"])

        # Reject unsupported tags (img)
        img_html = html.replace("보기 1", '<img src="a.png">보기 1')
        with self.assertRaises(ValueError):
            parse_question_html(img_html, target.source, target.page)

        # Live lookup caches result for 15 minutes
        mock_session = MagicMock(spec=requests.Session)
        mock_session.get.return_value = _mock_requests_response(200, html, content_type="text/html; charset=utf-8")
        lookup = CbtQuestionLookup(self.catalog, json.dumps(manifest), session=mock_session)
        first = lookup.lookup(15337, 1)
        second = lookup.lookup(15337, 1)
        self.assertIsNotNone(first.question)
        self.assertEqual(first.question, second.question)
        self.assertEqual(mock_session.get.call_count, 1)

        # Unconfigured question -> None, not unavailable
        missing = lookup.lookup(15337, 99)
        self.assertIsNone(missing.question)
        self.assertFalse(missing.unavailable)


class ManagementCommandsAndStaticExportTests(SimpleTestCase):
    def test_export_static_site_and_safety_checks(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            out = Path(tmpdir) / "dist-static"
            summary = export_static_site(settings.BASE_DIR, out)
            self.assertIn("Exported 21 rounds / 2100 questions as 23 public files", summary)
            self.assertTrue((out / "index.html").is_file())
            js_files = list((out / "assets").glob("app.*.js"))
            self.assertEqual(len(js_files), 1)
            json_files = list((out / "practice").glob("*/*.json"))
            self.assertEqual(len(json_files), 21)

            # Reject non-generated stray file in output directory
            (out / "unexpected.txt").write_text("stray", encoding="utf-8")
            with self.assertRaises(RuntimeError):
                export_static_site(settings.BASE_DIR, out)

        # Reject exporting into repo root
        with self.assertRaises(RuntimeError):
            export_static_site(settings.BASE_DIR, settings.BASE_DIR)

    def test_export_static_management_command(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            out = Path(tmpdir) / "static-out"
            call_command("export_static", str(out))
            self.assertTrue((out / "index.html").is_file())
