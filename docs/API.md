# API 문서

정처기 오답노트(Python 3.12 · Django 5.1)의 서버 API 엔드포인트, 정적 자산 경로, Django management commands, 외부 연동(Gemini API / Supabase RPC) 상세 설명입니다.

> **배포 구조 참고**: 정적 사이트(`https://jeongcheogi-study.onrender.com`)는 HTML·JS·모의고사 JSON을 CDN에서 직접 제공하고, `/api/tutor`, `/api/import`, `/api/catalog/cbt/:examRef/:number` 경로만 `render.yaml`의 rewrite 규칙을 통해 API 서버(`https://jeongcheogi-note-mysql.onrender.com`)로 전달합니다.

---

## 🌐 웹·정적 자산 및 헬스체크

### 메인 HTML 페이지
- **GET** `/`
- **Response**: `text/html; charset=utf-8` (`Client/index.html`에 해시 버전이 적용된 스크립트 태그 주입)

### 번들 클라이언트 스크립트
- **GET / HEAD** `/app.js?v={sha256}`
- **정적 사이트 경로**: `/assets/app.{sha256}.js`
- **Response**: `text/javascript; charset=utf-8`
- **캐시·압축**: `PublicAssetResponse` 대상 (선택적 Gzip 압축, 약한 ETag `W/"..."`, `v` 일치 시 `Cache-Control: public, max-age=31536000, immutable`, `If-None-Match` 일치 시 `304 Not Modified`)

### 헬스체크
- **GET** `/healthz`
- **Response**: `200 OK`, `text/plain; charset=utf-8` (`ok`)

---

## 📚 카탈로그 및 모의고사 (Catalog & Practice)

### 기출 회차 카탈로그 조회
- **GET** `/api/catalog`
- **설명**: SQLite(`Database/exam-catalog.sqlite3` 읽기 전용 또는 개발 시 메모리 DB)에서 로드한 공개 기출 회차 21건과 등록 문항 통계를 반환합니다.
- **Response**:
```json
{
  "database": "SQLite",
  "packagedDatabase": true,
  "total": 21,
  "questionCount": 0,
  "originalPracticeCount": 2100,
  "liveQuestionCount": 0,
  "rounds": [
    {
      "id": "2026-03",
      "year": 2026,
      "kokRound": "2026-3",
      "title": "2026년 3회",
      "date": "08.07",
      "ref": null,
      "kind": "reconstructed",
      "url": "https://gichulkok.com/jeongbo-cheori-gisa/2026-3",
      "cbtUrl": null
    }
  ]
}
```

### 자체 제작 모의고사 회차별 문항 조회
- **GET / HEAD** `/api/practice/<roundId>?v={practiceVersion}`
- **정적 사이트 경로**: `/practice/{practiceVersion}/{roundId}.json`
- **Path Parameters**:
  - `roundId`: 회차 ID (예: `2025-01`, `2020-12`)
- **Response**: `application/json; charset=utf-8` — 해당 회차 100문항 배열 (5과목 × 20문항)
```json
[
  {
    "id": "original:2025-01:1",
    "exam": "original-2025-01",
    "title": "2025년 1회",
    "number": 1,
    "subject": 0,
    "topic": "요구사항의 종류",
    "stem": "문제 본문...",
    "options": ["보기 1", "보기 2", "보기 3", "보기 4"],
    "answer": 3,
    "explanation": "해설..."
  }
]
```
- **에러**: 존재하지 않는 회차일 경우 `404 Not Found`
- **캐시·압축**: `PublicAssetResponse` 대상 (선택적 Gzip, ETag `W/"..."`, `immutable` 캐시)

### 등록된 CBT 문항 조회 (SQLite + 허용 웹 출처 실시간 조회)
- **GET** `/api/catalog/cbt/<int:examRef>/<int:number>`
- **Path Parameters**:
  - `examRef` (`int`): CBT 회차 ID (예: `15337`)
  - `number` (`int`): 문항 번호 (`1`~`100`)
- **동작 순서**:
  1. SQLite `cbt_question` 테이블에서 우선 조회
  2. 미등록 시 `CBT_LIVE_SOURCES_JSON`에 등록된 공개 HTTPS 출처에서 BeautifulSoup4로 실시간 파싱 후 인메모리 캐시에 15분간 보관 (동시 요청 1건 제한 + 요청 간 1초 간격)
- **Response**:
  - `200 OK`: `{ examRef, number, stem, options, answer, sourceTitle, sourceUrl, licenseUrl }`
  - `404 Not Found`: 등록된 문항/출처가 없는 경우
  - `503 Service Unavailable`: 외부 출처 연결 실패 또는 동시 조회 대기 불가 시 (실패 결과 20초 캐시)

---

## 🤖 AI 튜터 및 문제 파일 분석 (Gemini API)

> `POST /api/tutor`, `POST /api/import`는 서버 전역 동시성 제한(`threading.BoundedSemaphore(4)`)과 미들웨어 `Origin` 검증이 적용됩니다. 서버 환경 변수 `GEMINI_API_KEY`가 설정되어 있어야 동작합니다.

### AI 튜터 활성화 상태 확인
- **GET** `/api/tutor`
- **설명**: 클라이언트(`Client/backend.js`)가 AI 기능을 처음 사용할 때만 온디맨드로 호출하여 서버 연결 및 키 설정 여부를 확인합니다.
- **Response**:
```json
{
  "enabled": true,
  "provider": "gemini",
  "label": "Gemini"
}
```

### AI 튜터 질문
- **POST** `/api/tutor`
- **Headers**: `Content-Type: application/json`, `Origin: https://jeongcheogi-study.onrender.com` (또는 서버 자체 Origin)
- **Body** (최대 120KB, 직렬화 기준 36,000자 제한):
```json
{
  "question": {
    "subject": "소프트웨어 설계",
    "title": "2025년 1회",
    "number": 1,
    "stem": "문제 본문",
    "options": ["보기 1", "보기 2", "보기 3", "보기 4"],
    "selected": 2,
    "answer": 3
  },
  "history": [
    { "role": "user", "text": "힌트만 알려줘" },
    { "role": "assistant", "text": "핵심 키워드를 먼저 확인해 보세요..." }
  ],
  "message": "3번과 4번의 차이를 설명해줘"
}
```
- **Response**:
```json
{
  "answer": "Gemini 튜터 응답(평문)"
}
```
- **제한 및 타임아웃**: 최근 대화 `history` 최대 6턴 반영, 출력 최대 2,048 토큰, 요청 타임아웃 35초

### 사진·PDF 문제 자동 추출
- **POST** `/api/import`
- **Headers**: `Content-Type: application/json`, `Origin` 검증 필수
- **Body** (최대 10.7MB JSON / 원본 파일 8MB 이하):
```json
{
  "mimeType": "application/pdf",
  "data": "<base64-encoded-file>",
  "startPage": 1,
  "endPage": 5
}
```
- **지원 형식**: `application/pdf`, `image/png`, `image/jpeg`, `image/webp` (매직 바이트 검증 수행)
- **PDF 페이지 제한**: `1`~`1000`페이지 범위 중 한 번에 최대 5페이지 (`endPage - startPage < 5`)
- **Response** (`Ai/import-schema.json` 구조화 JSON 응답):
```json
{
  "title": "추출된 자료 제목",
  "questions": [
    {
      "number": 1,
      "page": 1,
      "subject": "소프트웨어 설계",
      "stem": "문제 본문",
      "options": ["보기 1", "보기 2", "보기 3", "보기 4"],
      "answer": 3,
      "explanation": "원본에 포함된 해설(없으면 빈 문자열)",
      "warning": "",
      "needsVisual": false
    }
  ],
  "notice": ""
}
```
- **제한 및 타임아웃**: 한 번에 최대 20문항, 출력 최대 16,384 토큰, 요청 타임아웃 55초

---

## 📊 방문 통계 (Supabase RPC, 클라이언트 직접 호출)

개인 학습 데이터나 계정을 전송하지 않고, 무작위 브라우저 ID(`crypto.randomUUID()`, 90일 주기 갱신)와 사이트 구분(`study` / `legacy`)만 Supabase 익명 RPC로 전송합니다. (`Client/visits.js`)

| RPC 함수명 | 용도 | 요청 페이로드 | 비고 |
| --- | --- | --- | --- |
| `POST /rest/v1/rpc/record_study_visit` | 일별 방문 기록 | `{ "p_site": "study" \| "legacy", "p_visitor": "<uuid>" }` | DNT/GPC 또는 사용자 옵트아웃 시 미전송, `navigator.locks`로 중복 방지 |
| `POST /rest/v1/rpc/study_visit_report` | 운영자 통계 조회 | `{ "p_code": "<32자리 조회 코드>" }` | `?insights=1` 화면에서만 호출, 권한 오류(`42501`) 시 접근 거부 안내 |

---

## 💻 Django Management Commands (`manage.py`)

서버 실행 외에 빌드·배포·데이터 준비용 커스텀 관리 명령을 지원합니다.

| 명령어 | 설명 |
| --- | --- |
| `python manage.py seed_catalog` | `Database/exam-catalog.sql`, `cbt-question-seed.json`, `original-practice.json`으로 `Database/exam-catalog.sqlite3` 생성 |
| `python manage.py export_static <출력폴더>` | `note/static_exporter.py`로 `index.html`, `assets/app.<hash>.js`, `practice/<hash>/<roundId>.json`만 검증 후 정적 내보내기 |
| `python manage.py crawl_cbt <manifest.json>` | 허용된 공개 HTTPS CBT 문항 페이지를 1초 간격으로 파싱·검증해 `Database/cbt-question-seed.json` 갱신 |

---

## 🔒 공통 보안 정책 및 에러 응답

### 보안 헤더 (`note/middleware.py` / `render.yaml`)
- `Content-Security-Policy`: `default-src 'self'`, `script-src 'self'`, `connect-src 'self' https://mwkkfscqeedodbihzhnh.supabase.co`, `img-src 'self' blob: https://img.comcbt.com https://img.gichulkok.com`, `frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- 비-GET/HEAD `/api/*` 요청은 `Origin` 헤더를 서버 Origin 또는 `https://jeongcheogi-study.onrender.com`과 대조해 불일치 시 `403` 반환

### 공통 에러 응답 형식
```json
{
  "error": "사용자 안내 메시지",
  "code": "error_code"
}
```

| HTTP 상태 | 주요 `code` / 원인 |
| --- | --- |
| `400` | 잘못된 JSON 형식, 빈 질문, 미지원 파일 형식/페이지 범위 오류 |
| `403` | `invalid_origin` — 허용되지 않은 Origin에서의 API 쓰기 요청 |
| `413` | 요청 본문 크기 초과 (AI 질문 36,000자 / Django `DATA_UPLOAD_MAX_MEMORY_SIZE` 11MB 제한) |
| `415` | `application/json`이 아닌 Content-Type |
| `422` | AI 추출 미완료(`finishReason != STOP`) 또는 4지선다 문항 미검출 |
| `429` | `over_request_rate_limit` — 동시 AI 요청 한도 초과 또는 Gemini API 한도 도달 |
| `502` | Gemini 연결 실패, 응답 지연 또는 파싱 실패 |
| `503` | `service_unavailable` — API 키 미설정, 내부 예외 또는 외부 출처 일시 장애 |
