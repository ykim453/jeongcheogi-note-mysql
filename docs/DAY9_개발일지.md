# DAY 9 개발일지 - ASP.NET Core → Python 3.12 · Django 5.1 백엔드 전환

**날짜**: 2026년 12월 28일  
**목표**: 기존 C# · ASP.NET Core (.NET 10) 백엔드를 Python 3.12 · Django 5.1로 전면 전환하면서도 기존 프론트엔드(`Client/`), API 계약, 보안 정책, 정적 내보내기 기능을 100% 호환되게 유지

---

## 📋 오늘의 목표

1. 기존 C# 백엔드 10개 모듈(`Program.cs`, `Api.cs`, `AiService.cs`, `ClientAssets.cs`, `ExamCatalog.cs`, `OriginalPractice.cs`, `CbtCatalogCrawler.cs`, `CbtQuestionLookup.cs`, `PublicAssetResponse.cs`, `StaticSiteExporter.cs`)의 동작을 Django 5.1 프로젝트(`config/`, `note/`)로 1:1 이식
2. 커스텀 Django management commands(`seed_catalog`, `export_static`, `crawl_cbt`) 구현 및 `Dockerfile` · `tools/build-static.sh` Python 기준으로 교체
3. Django 자동화 테스트(`note/tests.py`) 작성 및 `check`, `test`, `seed_catalog`, `export_static` 실행 검증
4. README 및 포트폴리오 문서(API 문서, 운영 가이드, 트러블슈팅, 개발일지)를 Python 3.12 · Django 5.1 기준으로 현행화

---

## ✅ 완료 작업

### 1. Django 5.1 백엔드 아키텍처 구축 (`config/`, `note/`)
- **카탈로그 및 모의고사 (`note/catalog.py`)**:
  - `Database/exam-catalog.sqlite3` 존재 시 `mode=ro` 읽기 전용 연결, 미존재 시 메모리 SQLite에 `exam-catalog.sql` + `cbt-question-seed.json` + `original-practice.json` 자동 적재
  - 21개 회차 및 2,100문항 무결성 검증 로직과 원자적 패키징(`seed_catalog`) 구현
- **클라이언트 번들링 및 캐싱 (`note/assets.py`)**:
  - `Client/*.js` 모듈을 기존 순서 그대로 단일 해시 번들로 조합하고, HTML 특수문자 이스케이프를 적용한 UTF-8 JSON 직렬화 유지
  - `PublicAssetResponse`에서 SHA-256 약한 ETag(`W/"..."`), `304 Not Modified`, `immutable` 캐시, 공개 엔드포인트 한정 Gzip 압축 구현
- **보안 미들웨어 (`note/middleware.py`)**:
  - `X-Content-Type-Options`, `Referrer-Policy`, `Content-Security-Policy`, `Cache-Control: no-store` 기본 헤더 적용
  - 비-GET/HEAD `/api/*` 요청의 `Origin` 헤더 검증(`403 invalid_origin`) 및 `ApiError`/`RequestDataTooBig`/미처리 예외 JSON 표준화
- **Gemini AI 튜터 & 문제 파일 추출 (`note/ai_service.py`, `note/api_utils.py`)**:
  - `threading.BoundedSemaphore(4)` 기반 동시성 제한(`429 over_request_rate_limit`), 11MB 요청 한도, PDF/PNG/JPEG/WEBP 매직 바이트 검증, `Ai/import-schema.json` 구조화 응답 검증 이식
- **CBT HTML 크롤러·실시간 조회·정적 내보내기 (`note/crawler.py`, `note/lookup.py`, `note/static_exporter.py`)**:
  - `AngleSharp` → `BeautifulSoup4 + requests`로 대체하여 금지 태그 차단, 15분/20초 인메모리 캐시, 1초 요청 간격 유지
  - `export_static` 안전장치(상위 디렉터리·심볼릭 링크·비생성 파일 차단, 21회차 × 100문항 검증) 이식

### 2. 배포 설정 및 CLI 전환
- `Dockerfile`: `python:3.12-slim` + `pip install -r requirements.txt` + `python manage.py seed_catalog` + 비루트 유저(`appuser`) + Gunicorn(`--workers 1 --threads 8 --timeout 70`)
- `tools/build-static.sh`: 임시 venv에서 `python manage.py export_static dist-static` 실행하도록 교체 (`render.yaml` 무변경 호환)
- 기존 C# 파일(`*.cs`, `JeongcheogiNote.csproj`, `packages.lock.json`, `appsettings.json`, `Properties/`, `tests/CbtCrawlChecks/`) 제거

### 3. 검증 및 테스트 (`note/tests.py`)
- `python manage.py check`: 시스템 점검 0 issues 통과
- `python manage.py test -v 2`: 11개 테스트 케이스(보안 헤더, 번들 캐시/304/Gzip, 카탈로그/2,100문항, Origin 차단, Gemini 튜터/추출/매직바이트/429 동시성 제한, CBT 파싱/캐시, 정적 내보내기 안전장치) 전부 통과
- `python manage.py seed_catalog` 및 `python manage.py export_static dist-static` 실행으로 SQLite 패키징과 23개 정적 파일 생성 확인

---

## 🐛 주요 이슈 및 해결

### 이슈 1: Gunicorn 멀티 워커 환경에서의 인메모리 상태 일관성
**문제**:
- AI 동시성 제한(`PermitLimit=4`)과 CBT 실시간 조회 캐시(15분 TTL, 1초 간격)는 단일 프로세스 메모리를 전제로 동작함

**해결 과정**:
- Render 무료 플랜(512MB) 특성과 단일 인스턴스 제어를 고려해 Gunicorn을 `--workers 1 --threads 8` 스레드 풀 구성으로 설정하여 `threading.BoundedSemaphore(4)`와 `threading.Lock` 기반 캐시가 모든 요청에서 일관되게 공유되도록 구성

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── manage.py
├── requirements.txt
├── config/
│   ├── settings.py
│   ├── urls.py
│   └── wsgi.py
└── note/
    ├── views.py / middleware.py / api_utils.py
    ├── catalog.py / assets.py / ai_service.py
    ├── crawler.py / lookup.py / static_exporter.py
    ├── tests.py
    └── management/commands/
        ├── seed_catalog.py
        ├── export_static.py
        └── crawl_cbt.py
```

---

## 💡 배운 점

1. **단일 언어 생태계의 이점**: 이미 `tools/build-original-practice.py`가 Python으로 작성되어 있었기 때문에 백엔드까지 Python 3.12 · Django 5.1로 통일하면서 빌드 도구(.NET SDK 설치 스크립트 등)와 의존성 관리가 크게 단순해짐
2. **프론트엔드 무수정 백엔드 교체**: API JSON 스키마(camelCase 키), 약한 ETag, 캐시 헤더, 에러 코드 계약을 정확히 맞추면 클라이언트 코드 한 줄도 건드리지 않고 서버 런타임을 완전히 교체할 수 있음
