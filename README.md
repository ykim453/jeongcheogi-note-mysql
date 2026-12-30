# 정처기 오답노트 (Django + React + MySQL)

정보처리기사 필기 기출·복원문제 오답 관리, 과목별 복습, KST 학습 달력, AI 튜터 및 사진·PDF 문항 추출을 지원하는 통합 웹 애플리케이션입니다.

Render 무료 웹 서비스(512MB RAM)와 TiDB Cloud 무료 MySQL(Serverless) 환경에서 다수 사용자가 추가 비용 없이 아이디 로그인과 공부 진도·오답노트 동기화를 안정적으로 사용할 수 있도록 경량 아키텍처로 설계했습니다.

## 기술 스택

- **Backend**: Python 3.12, Django 5.2, Gunicorn, WhiteNoise, PyMySQL
- **Database**:
  - 로컬 개발: SQLite (`db.sqlite3`, 별도 DB 설치 없이 즉시 실행)
  - 운영 배포: MySQL 8 / TiDB Cloud Serverless (`MYSQL_*` 또는 `DATABASE_URL` 설정 시 자동 전환)
- **Frontend**: React 19, Vite 6 (빌드 결과물을 WhiteNoise와 Django SPA 뷰로 단일 서버에서 서빙)

## 주요 기능

- **아이디 기반 회원가입/로그인 (`/api/auth/*`)**: 이메일 없이 아이디(NFKC·소문자 정규화)와 비밀번호로 가입·로그인, PBKDF2 해싱 + HttpOnly 세션 쿠키(`SameSite=Lax`, 운영 시 `Secure`) + CSRF 보호
- **오답노트·공부 진도 동기화 (`/api/notebook`, `/api/notebook/reset`)**: 비로그인 게스트 `localStorage` + `IndexedDB` 저장, 로그인 시 `expectedRevision` 기반 CAS(`409 Conflict`) + 3-way merge 멀티디바이스 동기화 및 `generation` UUID 기반 초기화
- **첨부 문서 보관 (`/api/documents*`)**: 사진·PDF 원본은 기본 브라우저 `IndexedDB`에 저장하며, 로그인 동기화용 업로드·조회·삭제 API도 소유자 격리(`403`) 및 매직바이트 검증(PDF/PNG/JPG/WEBP, 최대 8MB)과 함께 제공
- **AI 튜터 & 사진·PDF 문항 추출 (`/api/tutor`, `/api/import`)**: Gemini(`gemini-3.5-flash-lite`) 및 OpenAI(`gpt-5-mini`) 지원, 사용자·IP별 일일 호출 한도(`AI_DAILY_LIMIT`, 초과 시 `429`) 및 로그인 필수 옵션(`AI_REQUIRE_AUTH`)으로 공개 배포 비용 방어
- **기출 카탈로그 및 캡처 연동**: 2020~2026년 21개 회차, 샘플 5문항, CBT 주소 붙여넣기, 북마클릿 및 `브라우저 확장/`의 `/#capture=...` / `/#review` 해시 연동
- **운영자 방문 통계 (`/api/visits`, `/api/visits/report`, `/?insights=1`)**: KST 기준 일별 중복 제거 방문 집계, 최근 90일 자동 정리, 상수 시간 조회 코드 검증

## 로컬 실행 방법

### 1. 프론트엔드 테스트 및 빌드

```bash
cd frontend
npm install
npm test
npm run build
cd ..
```

### 2. Python 가상환경 구성 및 Django 실행 (단일 서버)

```bash
python -m venv .venv

# Windows PowerShell
.\.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r requirements.txt
python manage.py migrate
python manage.py test
python manage.py runserver 127.0.0.1:8000
```

기본 접속 주소: `http://127.0.0.1:8000` (`GET /healthz` → `ok`)

### 3. 개발 모드 (React HMR + Django API 프록시)

- 터미널 1: `python manage.py runserver 127.0.0.1:8000`
- 터미널 2: `cd frontend && npm run dev` (`http://localhost:5173`, `/api`와 `/healthz`를 `http://127.0.0.1:8000`으로 자동 프록시)

## TiDB Cloud 무료 MySQL 연결 가이드

1. [TiDB Cloud](https://tidbcloud.com/)에서 무료 **Serverless** 클러스터를 생성합니다(리전은 Render와 가까운 Singapore 권장).
2. 클러스터 상세 화면의 **Connect** 버튼에서 호스트(`gateway01.<region>.prod.aws.tidbcloud.com`), 포트(`4000`), 사용자명, 비밀번호를 확인합니다.
3. SQL Editor 또는 MySQL 클라이언트로 데이터베이스를 생성합니다.
   ```sql
   CREATE DATABASE IF NOT EXISTS jeongcheogi_note CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
4. 아래 환경 변수를 설정하면 Django가 자동으로 PyMySQL + TLS(SSL) 연결을 사용합니다(`DATABASE_URL=mysql://USER:PASS@HOST:4000/jeongcheogi_note?ssl=true` 형식도 지원).

```bash
MYSQL_HOST=gateway01.ap-southeast-1.prod.aws.tidbcloud.com
MYSQL_PORT=4000
MYSQL_DATABASE=jeongcheogi_note
MYSQL_USER=<TIDB_USER>
MYSQL_PASSWORD=<TIDB_PASSWORD>
MYSQL_SSL=true
```

## Render 무료 배포 가이드

저장소 루트의 `Dockerfile`과 `render.yaml`을 그대로 사용할 수 있습니다.

1. Render 대시보드에서 **New + → Blueprint** (또는 **Web Service → Docker**)로 이 GitHub 저장소를 연결합니다.
2. `render.yaml`에 정의된 서비스(`jeongcheogi-note-mysql`, `plan: free`, `healthCheckPath: /healthz`)가 생성됩니다.
3. Render Environment 탭에서 TiDB Cloud 접속 정보(`MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`)와 선택 변수(`GEMINI_API_KEY`, `VISITS_READ_CODE`, `PUBLIC_ORIGIN`)를 입력하고 배포합니다.
4. 컨테이너 기동 시 `python manage.py migrate --noinput`으로 테이블을 자동 생성한 뒤 Gunicorn(`--workers 2 --threads 2 --timeout 60`)이 즉시 실행됩니다.

## 환경 변수 안내

| 변수명 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `8000` | 서버 HTTP 포트 |
| `DJANGO_DEBUG` | 로컬 `true` / 운영 `false` | 디버그 모드 여부 |
| `DJANGO_SECRET_KEY` | 개발용 기본값 | 세션·CSRF 서명용 시크릿 키 (`render.yaml` 자동 생성) |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_SSL` | 미설정 시 로컬 SQLite | MySQL / TiDB Cloud Serverless 접속 정보 (`MYSQL_PORT` 기본 `4000`/`3306`) |
| `DATABASE_URL` | *(비어 있음)* | `mysql://user:pass@host:port/db?ssl=true` 단일 URL 방식 |
| `DOCUMENTS_DIR` | `./media/documents` | 로그인 동기화 첨부 문서 저장 경로 |
| `AI_PROVIDER` | `gemini` | `gemini` 또는 `openai` |
| `GEMINI_API_KEY` | *(비어 있음)* | Gemini AI 튜터 및 사진·PDF 문항 추출용 API 키 |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini 모델명 |
| `OPENAI_API_KEY` | *(비어 있음)* | OpenAI AI 튜터용 API 키 |
| `OPENAI_MODEL` | `gpt-5-mini` | OpenAI 모델명 |
| `AI_DAILY_LIMIT` | `30` | 사용자/IP별 일일(KST) AI 호출 횟수 제한 (`0`이면 무제한) |
| `AI_REQUIRE_AUTH` | `false` | `true` 설정 시 로그인 사용자만 AI 기능 이용 가능 |
| `VISITS_READ_CODE` | *(최초 자동 생성)* | `/?insights=1` 운영자 통계 조회용 32자리 16진수 코드 |
| `PUBLIC_ORIGIN` | *(자동 감지)* | 배포 도메인 Origin (예: `https://jeongcheogi-note-mysql.onrender.com`) |
