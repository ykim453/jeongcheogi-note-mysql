import base64
import json
import os
import ssl
import tempfile
import uuid
from datetime import datetime, timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings

from api.models import AiDailyUsage, StudyVisit
from config.settings import _build_database_config, _build_mysql_ssl_option

KST = ZoneInfo("Asia/Seoul")


class JeongcheogiApiTests(TestCase):
    def test_verified_tls_context_is_preserved_by_the_driver_without_connecting(self):
        import pymysql
        context = _build_mysql_ssl_option(True)
        self.assertTrue(context.check_hostname)
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
        self.assertGreaterEqual(context.minimum_version, ssl.TLSVersion.TLSv1_2)
        connection = pymysql.connections.Connection(host='offline.example.test', ssl=context, defer_connect=True)
        self.assertIs(connection.ctx, context)
        self.assertTrue(connection.ctx.check_hostname)
        with self.assertRaises(OSError):
            _build_mysql_ssl_option(True, '/definitely-missing-offline-ca.pem')

    def test_sqlite_container_path_is_explicit_and_does_not_create_a_database(self):
        with patch.dict(os.environ, {'MYSQL_HOST':'', 'DATABASE_URL':'', 'SQLITE_PATH':'/app/data/isolated.sqlite3'}):
            cfg = _build_database_config()
        self.assertEqual(cfg['ENGINE'], 'django.db.backends.sqlite3')
        self.assertEqual(cfg['NAME'], '/app/data/isolated.sqlite3')

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmpdir.cleanup)
        self.override_docs = override_settings(DOCUMENTS_DIR=self.tmpdir.name)
        self.override_docs.enable()
        self.addCleanup(self.override_docs.disable)

    def _register_client(self, username: str, password: str = "pw1234") -> Client:
        client = Client()
        res = client.post(
            "/api/auth/register",
            data=json.dumps({"username": username, "password": password}),
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 201)
        return client

    def test_healthz_and_spa_routes(self):
        res_get = self.client.get("/healthz")
        self.assertEqual(res_get.status_code, 200)
        self.assertEqual(res_get.content, b"ok")
        self.assertEqual(res_get["Cache-Control"], "no-store")

        res_head = self.client.head("/healthz")
        self.assertEqual(res_head.status_code, 200)

        for route in ("/", "/practice", "/review", "/library", "/insights"):
            res = self.client.get(route)
            self.assertEqual(res.status_code, 200, route)
            self.assertIn("text/html", res["Content-Type"])
            self.assertIn("csrftoken", res.cookies)
            self.assertIn("Content-Security-Policy", res)

    def test_auth_register_login_logout_and_protected_routes(self):
        username = f"User_{uuid.uuid4().hex[:8]}"

        # Unauthenticated /me and protected routes
        res_me = self.client.get("/api/auth/me")
        self.assertEqual(res_me.status_code, 200)
        self.assertEqual(res_me.json(), {"authenticated": False, "user": None})

        res_nb = self.client.get("/api/notebook")
        self.assertEqual(res_nb.status_code, 401)
        self.assertEqual(res_nb.json()["code"], "authentication_required")

        # Register normalizes NFKC + lowercase
        reg = self.client.post(
            "/api/auth/register",
            data=json.dumps({"username": f"  {username}  ", "password": "pw1234"}),
            content_type="application/json",
        )
        self.assertEqual(reg.status_code, 201)
        reg_json = reg.json()
        self.assertTrue(reg_json["authenticated"])
        self.assertEqual(reg_json["user"]["username"], username.lower())
        self.assertIn("jeongcheogi_session", self.client.cookies)

        # Duplicate registration rejected with 409
        dup = self.client.post(
            "/api/auth/register",
            data=json.dumps({"username": username.lower(), "password": "other"}),
            content_type="application/json",
        )
        self.assertEqual(dup.status_code, 409)
        self.assertEqual(dup.json()["code"], "user_already_exists")

        # Session authenticated on /me
        me_authed = self.client.get("/api/auth/me")
        self.assertEqual(me_authed.status_code, 200)
        self.assertTrue(me_authed.json()["authenticated"])
        self.assertEqual(me_authed.json()["user"]["username"], username.lower())

        # Logout clears session
        out = self.client.post("/api/auth/logout")
        self.assertEqual(out.status_code, 200)
        self.assertEqual(out.json(), {"authenticated": False, "user": None})

        self.assertEqual(self.client.get("/api/notebook").status_code, 401)

        # Wrong password -> 401
        bad_login = self.client.post(
            "/api/auth/login",
            data=json.dumps({"username": username, "password": "wrong"}),
            content_type="application/json",
        )
        self.assertEqual(bad_login.status_code, 401)
        self.assertEqual(bad_login.json()["code"], "invalid_credentials")

        # Case-insensitive login succeeds
        good_login = self.client.post(
            "/api/auth/login",
            data=json.dumps({"username": username.upper(), "password": "pw1234"}),
            content_type="application/json",
        )
        self.assertEqual(good_login.status_code, 200)
        self.assertTrue(good_login.json()["authenticated"])

        nb_after = self.client.get("/api/notebook")
        self.assertEqual(nb_after.status_code, 200)
        self.assertEqual(nb_after.json()["revision"], 0)

    def test_csrf_protection_enforced_with_cookie_and_header(self):
        csrf_client = Client(enforce_csrf_checks=True)
        # Missing CSRF token -> 403 JSON
        denied = csrf_client.post(
            "/api/auth/register",
            data=json.dumps({"username": "csrf_user", "password": "pw1234"}),
            content_type="application/json",
        )
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(denied.json()["code"], "csrf_failed")

        # Fetch CSRF cookie from /api/auth/me then send X-CSRFToken
        csrf_client.get("/api/auth/me")
        token = csrf_client.cookies["csrftoken"].value
        allowed = csrf_client.post(
            "/api/auth/register",
            data=json.dumps({"username": "csrf_user", "password": "pw1234"}),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(allowed.status_code, 201)

    def test_notebook_save_cas_conflict_and_reset(self):
        client = self._register_client(f"nb_{uuid.uuid4().hex[:8]}", "secret")

        initial = client.get("/api/notebook")
        self.assertEqual(initial.status_code, 200)
        initial_json = initial.json()
        self.assertEqual(initial_json["revision"], 0)
        initial_gen = initial_json["generation"]
        self.assertTrue(initial_gen)

        # Save rev 0 -> 1
        save_payload = {
            "expectedRevision": 0,
            "payload": {
                "bank": {"2022-01:1": {"id": "2022-01:1", "stem": "테스트 문제"}},
                "records": {"2022-01:1": {"review": "pending", "memo": "핵심 정리"}},
                "studyHistory": {},
            },
        }
        saved = client.put(
            "/api/notebook",
            data=json.dumps(save_payload),
            content_type="application/json",
        )
        self.assertEqual(saved.status_code, 200)
        saved_json = saved.json()
        self.assertTrue(saved_json["saved"])
        self.assertEqual(saved_json["revision"], 1)
        self.assertEqual(saved_json["payload"]["records"]["2022-01:1"]["memo"], "핵심 정리")

        # Stale expectedRevision 0 -> 409 Conflict with latest server state
        stale = client.put(
            "/api/notebook",
            data=json.dumps(
                {
                    "expectedRevision": 0,
                    "payload": {"bank": {}, "records": {}, "studyHistory": {}},
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(stale.status_code, 409)
        stale_json = stale.json()
        self.assertFalse(stale_json["saved"])
        self.assertEqual(stale_json["revision"], 1)
        self.assertEqual(stale_json["payload"]["records"]["2022-01:1"]["memo"], "핵심 정리")

        # Invalid payload -> 400
        bad = client.put(
            "/api/notebook",
            data=json.dumps({"expectedRevision": 1, "payload": {"bank": {}}}),
            content_type="application/json",
        )
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(bad.json()["code"], "invalid_notebook")

        # Reset rotates generation UUID and clears payload
        reset = client.post("/api/notebook/reset")
        self.assertEqual(reset.status_code, 200)
        reset_json = reset.json()
        self.assertEqual(reset_json["revision"], 2)
        self.assertEqual(reset_json["payload"], {"bank": {}, "records": {}, "studyHistory": {}})
        self.assertNotEqual(reset_json["generation"], initial_gen)

    def test_documents_upload_download_delete_and_owner_isolation(self):
        owner = self._register_client(f"doc_owner_{uuid.uuid4().hex[:6]}", "pass")
        other = self._register_client(f"doc_other_{uuid.uuid4().hex[:6]}", "pass")

        pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"

        # Unauthenticated upload rejected
        anon_res = self.client.post(
            "/api/documents",
            {"file": SimpleUploadedFile("sample.pdf", pdf_bytes, content_type="application/pdf")},
        )
        self.assertEqual(anon_res.status_code, 401)

        # Invalid magic bytes rejected
        fake_res = owner.post(
            "/api/documents",
            {"file": SimpleUploadedFile("fake.pdf", b"NOT_A_PDF", content_type="application/pdf")},
        )
        self.assertEqual(fake_res.status_code, 400)
        self.assertEqual(fake_res.json()["code"], "invalid_document")

        # Valid upload with Korean filename & clientKey succeeds
        uploaded = owner.post(
            "/api/documents",
            {
                "file": SimpleUploadedFile("정보처리기사_기출.pdf", pdf_bytes, content_type="application/pdf"),
                "id": "file-test-1-2",
            },
        )
        self.assertEqual(uploaded.status_code, 201)
        meta = uploaded.json()
        doc_id = meta["id"]
        self.assertEqual(meta["clientKey"], "file-test-1-2")
        self.assertEqual(meta["contentType"], "application/pdf")

        # Owner downloads by id and by clientKey
        dl_id = owner.get(f"/api/documents/{doc_id}")
        self.assertEqual(dl_id.status_code, 200)
        self.assertEqual(dl_id.content, pdf_bytes)
        self.assertIn("X-Document-Name", dl_id)

        dl_key = owner.get("/api/documents/file-test-1-2")
        self.assertEqual(dl_key.status_code, 200)
        self.assertEqual(dl_key.content, pdf_bytes)

        # Other user blocked with 403 Forbidden
        self.assertEqual(other.get(f"/api/documents/{doc_id}").status_code, 403)
        self.assertEqual(other.delete(f"/api/documents/{doc_id}").status_code, 403)

        # Owner deletes cleanly
        self.assertEqual(owner.delete(f"/api/documents/{doc_id}").status_code, 204)
        self.assertEqual(owner.get(f"/api/documents/{doc_id}").status_code, 404)

    @override_settings(AI_PROVIDER="gemini", GEMINI_API_KEY="", OPENAI_API_KEY="", AI_DAILY_LIMIT=30, AI_REQUIRE_AUTH=False)
    def test_ai_unconfigured_returns_503(self):
        status_res = self.client.get("/api/tutor")
        self.assertEqual(status_res.status_code, 200)
        self.assertEqual(status_res.json()["enabled"], False)
        self.assertEqual(status_res.json()["provider"], "gemini")
        self.assertEqual(status_res.json()["label"], "Gemini")

        tutor_res = self.client.post(
            "/api/tutor",
            data=json.dumps({"question": {"stem": "테스트"}, "message": "힌트"}),
            content_type="application/json",
        )
        self.assertEqual(tutor_res.status_code, 503)
        self.assertEqual(tutor_res.json()["code"], "ai_not_configured")

        import_res = self.client.post(
            "/api/import",
            data=json.dumps({"mimeType": "application/pdf", "data": "", "startPage": 1, "endPage": 1}),
            content_type="application/json",
        )
        self.assertEqual(import_res.status_code, 503)
        self.assertEqual(import_res.json()["code"], "ai_not_configured")

    @override_settings(AI_PROVIDER="gemini", GEMINI_API_KEY="test-key", AI_DAILY_LIMIT=2, AI_REQUIRE_AUTH=False)
    def test_ai_daily_limit_returns_429(self):
        fake_gemini = {"candidates": [{"content": {"parts": [{"text": "핵심 힌트입니다."}]}}]}
        body = json.dumps({"question": {"stem": "정규화 문제"}, "message": "힌트만 알려줘"})

        with patch("api.views_ai._send_gemini", return_value=fake_gemini):
            r1 = self.client.post("/api/tutor", data=body, content_type="application/json")
            self.assertEqual(r1.status_code, 200)
            self.assertEqual(r1.json()["answer"], "핵심 힌트입니다.")

            r2 = self.client.post("/api/tutor", data=body, content_type="application/json")
            self.assertEqual(r2.status_code, 200)

            r3 = self.client.post("/api/tutor", data=body, content_type="application/json")
            self.assertEqual(r3.status_code, 429)
            self.assertEqual(r3.json()["code"], "ai_daily_limit_exceeded")
            self.assertIn("한도", r3.json()["error"])

        self.assertEqual(AiDailyUsage.objects.count(), 1)
        self.assertEqual(AiDailyUsage.objects.first().count, 2)

    @override_settings(AI_PROVIDER="gemini", GEMINI_API_KEY="test-key", AI_DAILY_LIMIT=5, AI_REQUIRE_AUTH=True)
    def test_ai_require_auth_blocks_guests_and_allows_signed_in_user(self):
        fake_gemini = {"candidates": [{"content": {"parts": [{"text": "정답 힌트"}]}}]}
        body = json.dumps({"question": {"stem": "SQL 문제"}, "message": "설명해줘"})

        guest_res = self.client.post("/api/tutor", data=body, content_type="application/json")
        self.assertEqual(guest_res.status_code, 401)
        self.assertEqual(guest_res.json()["code"], "authentication_required")

        user_client = self._register_client(f"ai_user_{uuid.uuid4().hex[:6]}", "pw")
        with patch("api.views_ai._send_gemini", return_value=fake_gemini):
            ok_res = user_client.post("/api/tutor", data=body, content_type="application/json")
            self.assertEqual(ok_res.status_code, 200)
            self.assertEqual(ok_res.json()["answer"], "정답 힌트")

    @override_settings(AI_PROVIDER="gemini", GEMINI_API_KEY="test-key", AI_DAILY_LIMIT=5, AI_REQUIRE_AUTH=False)
    def test_ai_import_validation_and_extraction(self):
        png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16
        b64_png = base64.b64encode(png_bytes).decode("ascii")
        extracted_json = json.dumps(
            {
                "title": "2024 1회 샘플",
                "notice": "",
                "questions": [
                    {
                        "number": 1,
                        "page": 1,
                        "subject": "소프트웨어 설계",
                        "stem": "UML 다이어그램 중 정적 모델링은?",
                        "options": ["클래스", "시퀀스", "활동", "상태"],
                        "answer": 1,
                        "explanation": "클래스 다이어그램은 정적 구조 모델링입니다.",
                        "warning": "",
                        "needsVisual": False,
                    }
                ],
            },
            ensure_ascii=False,
        )
        fake_gemini = {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": extracted_json}]}}]}

        with patch("api.views_ai._send_gemini", return_value=fake_gemini):
            res = self.client.post(
                "/api/import",
                data=json.dumps({"mimeType": "image/png", "data": b64_png}),
                content_type="application/json",
            )
            self.assertEqual(res.status_code, 200)
            data = res.json()
            self.assertEqual(data["title"], "2024 1회 샘플")
            self.assertEqual(len(data["questions"]), 1)
            self.assertEqual(data["questions"][0]["answer"], 1)

    @override_settings(VISITS_READ_CODE="0123456789abcdef0123456789abcdef")
    def test_visits_recording_purge_and_protected_report(self):
        visitor = str(uuid.uuid4())
        today = datetime.now(KST).date()

        # Seed a visit older than 90 days and a returning visitor from yesterday
        StudyVisit.objects.create(site="note", visit_day=today - timedelta(days=95), visitor_id=str(uuid.uuid4()))
        StudyVisit.objects.create(site="note", visit_day=today - timedelta(days=2), visitor_id=visitor)

        # Invalid site -> 400
        bad = self.client.post(
            "/api/visits",
            data=json.dumps({"site": "invalid", "visitor": visitor}),
            content_type="application/json",
        )
        self.assertEqual(bad.status_code, 400)

        # Duplicate same-day visits deduplicated
        for _ in range(2):
            ok = self.client.post(
                "/api/visits",
                data=json.dumps({"site": "note", "visitor": visitor}),
                content_type="application/json",
            )
            self.assertEqual(ok.status_code, 204)

        # Old (>89 days) record purged
        self.assertFalse(StudyVisit.objects.filter(visit_day__lt=today - timedelta(days=89)).exists())

        # Wrong code -> 403
        denied = self.client.get("/api/visits/report", {"code": "ffffffffffffffffffffffffffffffff"})
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(denied.json()["code"], "denied")

        # Valid code -> 200
        report = self.client.get("/api/visits/report", {"code": "0123456789abcdef0123456789abcdef"})
        self.assertEqual(report.status_code, 200)
        body = report.json()
        self.assertEqual(body["today"], today.isoformat())
        self.assertEqual(len(body["sites"]), 1)
        site_note = body["sites"][0]
        self.assertEqual(site_note["site"], "note")
        self.assertEqual(len(site_note["daily"]), 30)
        self.assertGreaterEqual(site_note["periods"][0]["visitors"], 1)
        self.assertGreaterEqual(site_note["periods"][0]["returning"], 1)

    def test_mysql_and_tidb_database_config_builder(self):
        with patch.dict(
            os.environ,
            {
                "DATABASE_URL": "",
                "MYSQL_HOST": "gateway01.ap-southeast-1.prod.aws.tidbcloud.com",
                "MYSQL_PORT": "4000",
                "MYSQL_DATABASE": "jeongcheogi_note",
                "MYSQL_USER": "root.user",
                "MYSQL_PASSWORD": "secret",
                "MYSQL_SSL": "true",
            },
            clear=False,
        ):
            cfg = _build_database_config()
            self.assertEqual(cfg["ENGINE"], "django.db.backends.mysql")
            self.assertEqual(cfg["PORT"], "4000")
            self.assertEqual(cfg["OPTIONS"]["charset"], "utf8mb4")
            self.assertIn("ssl", cfg["OPTIONS"])
            self.assertTrue(cfg["CONN_HEALTH_CHECKS"])

        with patch.dict(
            os.environ,
            {
                "DATABASE_URL": "mysql://u:p@db.example.com:3306/appdb?ssl=true",
                "MYSQL_HOST": "",
            },
            clear=False,
        ):
            cfg2 = _build_database_config()
            self.assertEqual(cfg2["ENGINE"], "django.db.backends.mysql")
            self.assertEqual(cfg2["HOST"], "db.example.com")
            self.assertEqual(cfg2["PORT"], "3306")
            self.assertEqual(cfg2["NAME"], "appdb")
            self.assertIn("ssl", cfg2["OPTIONS"])
