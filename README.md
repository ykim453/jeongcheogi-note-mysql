# 📘 정처기 오답노트

> **"로그인 없이 바로 푸는 정보처리기사 필기 모의고사 & AI 오답노트"**

Python 3.12 · Django 5.1과 Vanilla JavaScript로 구현한 정보처리기사 필기 학습·오답 복습 웹 애플리케이션입니다.  
정적 사이트 CDN에서 2,100문항 자체 제작 모의고사·기출 북마클릿·과목별 오답노트를 즉시 실행하고, AI 튜터와 사진·PDF 문제 추출만 온디맨드로 API 서버에 연결합니다.

🌐 **라이브 서비스**: [https://jeongcheogi-study.onrender.com/](https://jeongcheogi-study.onrender.com/) ([기출 자료](https://jeongcheogi-study.onrender.com/#library) · [문제 풀기](https://jeongcheogi-study.onrender.com/#practice) · [5문제 시연](https://jeongcheogi-study.onrender.com/#demo) · [운영자 통계](https://jeongcheogi-study.onrender.com/?insights=1))  
🔗 **기존 웹 서버 주소**: `https://jeongcheogi-note-mysql.onrender.com/` (유지 중 · 브라우저 기록 이관 지원)

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/Django-5.1-092E20?logo=django&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white)
![Vanilla JS](https://img.shields.io/badge/JavaScript-Vanilla_JS-F7DF1E?logo=javascript&logoColor=black)
![Gemini](https://img.shields.io/badge/Google-Gemini_API-4285F4?logo=googlegemini&logoColor=white)
![Render](https://img.shields.io/badge/Render-Static_%2B_Docker-46E3B7?logo=render&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase-Visit_Metrics-3FCF8E?logo=supabase&logoColor=white)

<p align="center">
  <img src="./screenshot/jcn-practicePage.png" width="49%" alt="자체 제작 모의고사 목록 화면" />
  <img src="./screenshot/jcn-practiceSession.png" width="48%" alt="문제 풀이 및 AI 튜터 화면" />
</p>

---

## 💡 프로젝트 소개

**정처기 오답노트**는 회원가입이나 서버 계정 저장 없이 브라우저만으로 정보처리기사 필기 문제를 풀고, 틀린 문제를 과목별로 모아 복습할 수 있도록 만든 학습 도구입니다.

### 핵심 컨셉

- **로그인 없는 로컬 우선 저장**: 문제·메모·복습 달력은 `localStorage`, 가져온 사진·PDF 원본은 `IndexedDB`에 저장하며 서버에 개인 학습 기록을 보관하지 않습니다.
- **정적 사이트 + 온디맨드 AI 분리**: 빌드 시 SQLite의 회차 목록과 자체 제작 문제를 정적 파일로 내보내 Render Static Site CDN에서 즉시 제공하고, AI 튜터와 사진·PDF 분석을 시작할 때만 Docker API 서버에 연결합니다.
- **2,100문항 자체 제작 모의고사**: 2020~2026년 21개 회차 분류에 총 2,100문항을 수록해 설치나 문제 가져오기 없이 바로 풀 수 있습니다.
- **기출 자료 북마클릿 & AI 학습 보조**: 외부 스크립트 없는 북마클릿으로 기출콕·CBT 문항을 오답노트에 저장하고, Gemini AI 튜터와 사진/PDF 문제 자동 추출로 복습 효율을 높입니다.

---

## 🎯 프로젝트 특징

### 기술적 특징

| 특징 | 설명 |
| --- | --- |
| **정적 자산 내보내기 & CDN 분리** | `note/static_exporter.py`(`manage.py export_static`)가 `index.html`, 해시 번들 JS, 회차별 JSON만 검증 후 `dist-static`으로 내보내 무료 웹 서버 콜드 스타트 없이 즉시 로딩 |
| **계층적 캐싱 & 조건부 프리페치** | 브라우저 `CacheStorage`(`jeongcheogi-practice-v1`), SHA-256 기반 약한 ETag(`W/"..."`), 공개 엔드포인트 한정 Gzip 압축(`PublicAssetResponse`), 데이터 절약 모드 존중 프리페치 |
| **패키징 읽기 전용 SQLite** | Docker 빌드 시 `manage.py seed_catalog`로 `exam-catalog.sql` 기반 `exam-catalog.sqlite3`를 생성해 읽기 전용으로 서빙하고, 로컬 개발 시 메모리 DB로 자동 폴백 (`Database/schema.sql`은 초기 MySQL 설계 참고자료) |
| **온디맨드 Gemini AI 연동** | `note/ai_service.py`에서 구조화 JSON 스키마(`Ai/import-schema.json`), 매직 바이트 파일 검증, 스레드 세마포어 동시성 제한(`PermitLimit: 4`), 미들웨어 `Origin` 검증을 적용 |
| **도메인 간 무손실 기록 이관** | `Client/migration.js`의 `postMessage` + 일회성 `nonce` 프로토콜로 기존 주소와 정적 사이트 간 `localStorage`·`IndexedDB` 기록을 기존 기록 삭제 없이 병합 |
| **프라이버시 우선 운영자 통계** | 무작위 브라우저 UUID와 사이트 구분만 Supabase 익명 RPC로 전송(학습 내용·계정·URL 미전송), DNT/GPC 및 옵트아웃 토글 준수 |

### 사용자 경험 특징

- **즉시 시작**: 회원가입·쿠키·로그인 없이 접속 즉시 모의고사 풀이와 오답 복습 가능
- **5문제 체험 시연 (`#demo`)**: 학습 기록을 오염시키지 않고 채점·오답 재풀이 흐름을 바로 체험
- **간편한 링크 공유**: 하단 **앱 주소 복사** 및 문제 화면의 **원문 링크 복사** 제공
- **접근성 고려 UI**: 키보드 포커스 링, `aria-live` 상태 알림, 모달 `<dialog>` 기반 상호작용

---

## ⏱️ 개발 기간

**2026.11.25 ~ 2026.12.28 (실 작업 9일 · ASP.NET Core 초기 구축 후 Python 3.12 · Django 5.1 백엔드 전환)**

---

## 🛠 사용 기술

### Frontend

| 기술명 | 설명 |
| --- | --- |
| ![JavaScript](https://img.shields.io/badge/Vanilla_JS-ES_Modules-F7DF1E?logo=javascript&logoColor=black) | 프레임워크 의존성 없는 Vanilla JS 클라이언트 (`Client/` 모듈을 `note/assets.py`에서 단일 해시 번들로 조합) |
| ![HTML5](https://img.shields.io/badge/HTML5_%2F_CSS3-Dialog_%2B_Shadow_DOM-E34F26?logo=html5&logoColor=white) | 시맨틱 `<dialog>`, 반응형 Grid/Flexbox, 운영자 대시보드 Shadow DOM 격리 |
| ![Web Storage](https://img.shields.io/badge/Web_Storage-localStorage_%2B_IndexedDB_%2B_CacheStorage-174EA5) | 학습 기록(`localStorage`), 원본 파일(`IndexedDB`), 공개 모의고사 캐시(`CacheStorage`) 분리 저장 |

### Backend

| 기술명 | 설명 |
| --- | --- |
| ![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white) | Python 3.12 런타임 및 표준 라이브러리(`sqlite3`, `gzip`, `threading`, `hashlib`) |
| ![Django](https://img.shields.io/badge/Django-5.1-092E20?logo=django&logoColor=white) | Django 5.1 뷰·보안 미들웨어·커스텀 management commands (`seed_catalog`, `export_static`, `crawl_cbt`) |
| ![Gunicorn](https://img.shields.io/badge/Gunicorn-WSGI-499848?logo=gunicorn&logoColor=white) | 프로덕션 WSGI 서버 (`--workers 1 --threads 8`로 인메모리 캐시·동시성 제한 공유) |
| ![BeautifulSoup4](https://img.shields.io/badge/BeautifulSoup4_%2B_Requests-CBT_Parser-4A90E2) | 허용된 공개 HTTPS CBT 문항 HTML 파싱 및 실시간 조회 (`note/crawler.py`, `note/lookup.py`) |

### 데이터 생성 & 테스트 도구

| 기술명 | 설명 |
| --- | --- |
| ![Python](https://img.shields.io/badge/Python-Standard_Library-3776AB?logo=python&logoColor=white) | 2,100문항 자체 제작 모의고사 생성·검증 (`tools/build-original-practice.py`) 및 Django `SimpleTestCase` (`note/tests.py`) |
| ![Node.js](https://img.shields.io/badge/Node.js-Test_Runner-339933?logo=node.js&logoColor=white) | 방문 통계(`tests/visits.test.mjs`) 및 UI 동작 테스트(`tests/*.cjs`) |

### 외부 API & 배포 인프라

| 기술명 | 설명 |
| --- | --- |
| ![Gemini](https://img.shields.io/badge/Gemini_API-Tutor_%26_Import-4285F4?logo=googlegemini&logoColor=white) | AI 튜터 질문 답변(`/api/tutor`) 및 사진·PDF 4지선다 자동 추출(`/api/import`) |
| ![Render](https://img.shields.io/badge/Render-Static_Site_%2B_Docker-46E3B7?logo=render&logoColor=black) | 정적 CDN(`jeongcheogi-study`) + Docker API(`jeongcheogi-note-mysql`) 이중 배포 (`render.yaml`) |
| ![Supabase](https://img.shields.io/badge/Supabase-RPC-3FCF8E?logo=supabase&logoColor=white) | 익명 RPC 기반 일별 방문자 수·재방문율 집계 (`record_study_visit`, `study_visit_report`) |

---

## 📄 주요 기능

### 📝 자체 제작 모의고사 (`#practice`)

- 2020~2026년 **21개 회차 분류에 총 2,100문항**(회차당 100문항, 5과목 × 20문항)을 제공합니다.
- **실제 해당 연도·회차의 기출 또는 복원문제가 아닙니다.** 100개 개념·계산 유형을 바탕으로 회차마다 조건, 데이터, 코드와 상황을 바꿔 독립 작성한 연습 자료이며, 과거 시험의 출제 비중이나 난이도를 재현한다고 주장하지 않습니다.
- 회차 전체 또는 과목별로 즉시 풀이를 시작할 수 있으며, 정답 확인 후 해설이 표시되고 오답은 자동으로 오답노트에 저장됩니다.
- `복습에 추가` 또는 오답노트 문항에서 정답 확인을 누르면 학습 달력에 하루 한 번 기록됩니다. (단순 열람·선택·메모 저장은 복습 수를 늘리지 않음)

<details>
<summary>📸 스크린샷 보기</summary>

#### 모의고사 회차 목록 (`#practice`)

![모의고사 목록](./screenshot/jcn-practicePage.png)

#### 모의고사 풀이 · AI 튜터 · 내 메모 (`#practice/2025-01/all`)

![모의고사 풀이 화면](./screenshot/jcn-practiceSession.png)

</details>

### 📚 기출 자료 & 즐겨찾기 북마클릿 (`#library`)

- 기출콕 21회차(학습 모드 + **기출콕 1번 문제 바로 열기**) 및 전자문제집 CBT 8회차 원문 링크를 제공합니다.
- **기출 오답 저장** 북마클릿을 PC 브라우저 즐겨찾기 모음으로 끌어 놓은 뒤, 문제 페이지에서 정답을 확인하고 **내 오답노트에 저장**을 누르면 현재 브라우저에 저장되고 새 탭에서 복습이 열립니다.
- 북마클릿은 외부 스크립트를 내려받지 않으며, 선택한 문항의 본문·보기·정답·그림 주소를 URL 조각(`#`)으로 전달합니다. (원문 사이트 해설 미수집)
- **CBT 문제 추가**에서 문제 주소를 붙여넣으면 SQLite 또는 등록한 허용 웹 출처(`CBT_LIVE_SOURCES_JSON`)에서 본문·선택지·정답을 불러옵니다.

<details>
<summary>📸 스크린샷 보기</summary>

#### 기출 자료 및 북마클릿 안내 (`#library`)

![기출 자료 페이지](./screenshot/jcn-libraryPage.png)

</details>

### 🔁 과목별 오답노트 · 학습 달력 · 시연 모드 (`#review`, `#demo`)

- 저장한 오답을 **복습 대기 / 복습 완료** 및 5과목 필터(소프트웨어 설계, 소프트웨어 개발, 데이터베이스 구축, 프로그래밍 언어 활용, 정보시스템 구축 관리)로 모아 다시 풀 수 있습니다.
- 우측 상단 **오늘 복습 / 날짜별 기록**에서 일별 복습 이력을 확인하고, 하단 **학습 기록 초기화** 시 복구용 백업과 토스트 안내를 제공합니다.
- [예시 문제로 시연하기](https://jeongcheogi-study.onrender.com/#demo)에서는 직접 만든 5문제로 채점 결과와 오답 재풀이를 체험할 수 있으며, 시연 결과는 학습 기록에 저장하지 않습니다.

<details>
<summary>📸 스크린샷 보기</summary>

#### 과목별 오답노트 (`#review`) & 5문제 시연 (`#demo`)

<p align="center">
  <img src="./screenshot/jcn-reviewPage.png" width="49%" alt="오답노트 화면" />
  <img src="./screenshot/jcn-demoPage.png" width="48%" alt="예시 문제 시연 화면" />
</p>

</details>

### 🤖 온디맨드 Gemini AI 튜터 & 사진·PDF 문제 추출

- **AI 튜터 (`/api/tutor`)**: 현재 풀고 있는 문항·선택지·채점 상태와 최근 6턴 대화를 문맥으로 전달해 힌트, 핵심 개념 설명, 선택지 비교를 제공합니다.
- **문제 파일 가져오기 (`/api/import`)**: 8MB 이하의 PDF(한 번에 최대 5페이지)·PNG·JPG·WEBP 파일에서 4지선다 문항 최대 20개를 구조화 JSON으로 추출하고, 원본 파일은 `IndexedDB`에 보관합니다.
- 서버에 `GEMINI_API_KEY`가 설정된 경우 활성화되며, 키가 없거나 API 서버가 쉬고 있어도 문제 풀기·메모·복습은 정상 동작합니다.

### ⚡ 문제 로딩 최적화 & 도메인 간 기록 이관

- 한 번 불러온 회차는 `CacheStorage`에 버전별로 보관되어 새로고침 후에도 재다운로드하지 않으며, 콘텐츠가 변경되면 새 버전을 자동 수신합니다.
- 목록의 첫 회차와 선택 예정 회차를 미리 가져오되, 데이터 절약 모드와 느린 모바일 연결(`2g`/`slow-2g`)에서는 프리페치를 생략합니다.
- 새 정적 주소(**이전 주소 기록 가져오기**)와 기존 주소(**빠른 사이트로 기록 옮기기**) 사이에서 문제·메모·복습 기록·초기화 백업·원본 파일을 기존 기록 삭제 없이 옮길 수 있습니다.

### 📊 운영자 방문 통계 (`?insights=1`)

- [방문 통계 열기](https://jeongcheogi-study.onrender.com/?insights=1) 또는 하단 **방문 통계 설정 → 운영자 통계**에서 전용 조회 코드를 입력해 오늘·최근 7일·최근 30일(한국 날짜 기준) 방문 브라우저 수와 재방문율을 확인합니다.
- 공유용(`study`), 이전 주소(`legacy`), 로그인 지원 주소를 각각 집계하며, 운영자 통계 화면 자체는 방문으로 세지 않습니다.
- 무작위 브라우저 번호·사이트 구분·방문 날짜만 최근 90일 범위로 집계하며, 학습 내용·계정·URL은 전송하지 않습니다. 하단 설정이나 브라우저 DNT/GPC 신호로 집계를 끌 수 있습니다.

<details>
<summary>📸 스크린샷 보기</summary>

#### 운영자 방문 통계 조회 화면 (`?insights=1`)

![운영자 방문 통계](./screenshot/jcn-insightsPage.png)

</details>

---

## 🎨 UI/UX 특징

- **학습 집중형 라이트 팔레트**: 딥 네이비 헤더(`#12283d`), 쿨 그레이 배경(`#f4f7fa`), 카드형 화이트 서피스(`#ffffff`)와 정답(그린)·오답(레드) 피드백 컬러 구성
- **2컬럼 풀이 워크스페이스**: 데스크톱에서는 좌측 문제 영역과 우측 AI 튜터·내 메모 패널을 나란히 배치하고, 좁은 화면에서는 단일 컬럼으로 전환
- **키보드·스크린리더 배려**: `focus-visible` 아웃라인, `role="status"` / `role="alert"` 라이브 영역, 네이티브 `<dialog>` 포커스 관리

---

## 🚀 시작하기

### 필수 요구사항

- [Python 3.12+](https://www.python.org/) (가상환경 및 `requirements.txt` 설치)
- (선택) Node.js — `tests/visits.test.mjs` 등 클라이언트 테스트 실행 시

### 로컬 실행

```bash
# 저장소 클론
git clone https://github.com/ykim453/jeongcheogi-note-mysql.git
cd jeongcheogi-note-mysql

# 가상환경 생성 및 패키지 설치
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 개발 서버 실행
python manage.py runserver 0.0.0.0:5188
```

브라우저에서 `http://localhost:5188`을 엽니다. 패키징된 SQLite 파일(`Database/exam-catalog.sqlite3`)이 없으면 `Database/exam-catalog.sql`로 메모리 DB를 자동 초기화합니다.

### 환경 변수 설정

로컬에서는 `.env` 또는 셸 환경 변수로 설정합니다. (비밀값은 저장소에 커밋하지 않음)

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
PUBLIC_ORIGIN=http://localhost:5188
CBT_LIVE_SOURCES_JSON=
```

### 정적 빌드 · 모의고사 검증 · 테스트

```bash
# Django 시스템 점검 및 백엔드 테스트
python manage.py check
python manage.py test

# SQLite 카탈로그 패키징 및 정적 사이트 내보내기 (dist-static 생성)
python manage.py seed_catalog
python manage.py export_static dist-static
# 또는 bash tools/build-static.sh

# 자체 제작 모의고사 생성 및 검증
python tools/build-original-practice.py
python tools/build-original-practice.py --check

# 방문 통계 테스트
node --test tests/visits.test.mjs
```

Docker 패키징(`seed_catalog`), CBT 출처 크롤링(`crawl_cbt`), Supabase 운영자 통계 설정 등 상세 운영 절차는 [운영 및 배포 가이드](./docs/운영_가이드.md)와 [Database/README.txt](./Database/README.txt)를 참고하세요.

---

## 📁 프로젝트 구조

```text
jeongcheogi-note-mysql/
├── manage.py                       # Django CLI 엔트리포인트
├── requirements.txt                # Django 5.1, gunicorn, beautifulsoup4, requests
├── config/
│   ├── settings.py                 # Django 설정 (11MB 요청 한도, 프록시 헤더, 로깅)
│   ├── urls.py                     # API 및 정적 자산 URL 라우팅
│   └── wsgi.py                     # Gunicorn WSGI 엔트리포인트
├── note/
│   ├── views.py                    # HTTP 엔드포인트 및 런타임 싱글턴 관리
│   ├── middleware.py               # 보안 헤더(CSP 등), Origin 검증, ApiError/503 JSON 처리
│   ├── api_utils.py                # 요청 크기·JSON·파일 매직바이트 검증 유틸리티
│   ├── ai_service.py               # Gemini API 튜터, 사진·PDF 추출, 동시성 제한(PermitLimit=4)
│   ├── catalog.py                  # SQLite 읽기 전용/메모리 카탈로그 및 모의고사 무결성 검증
│   ├── assets.py                   # Client/*.js 해시 번들링, 약한 ETag, 304, 선택적 Gzip
│   ├── crawler.py                  # BeautifulSoup4 기반 허용 CBT 출처 HTML 파서/크롤러
│   ├── lookup.py                   # SQLite + 온디맨드 CBT 조회 및 15분 인메모리 캐시
│   ├── static_exporter.py          # 공개 정적 자산만 검증·추출하는 정적 사이트 익스포터
│   ├── tests.py                    # Django 엔드포인트·보안·AI·CBT·정적 내보내기 자동화 테스트
│   └── management/commands/        # seed_catalog, export_static, crawl_cbt 커스텀 명령
├── Ai/import-schema.json           # Gemini 구조화 추출 JSON 스키마
├── Client/                         # Vanilla JS 클라이언트 모듈 (app, original-practice, migration, visits, insights 등)
├── Database/                       # exam-catalog.sql, original-practice.json, cbt-question-seed.json, schema.sql(참고)
├── tools/                          # build-static.sh, build-original-practice.py 및 5과목 생성기
├── tests/                          # visits.test.mjs, UI 검증 스크립트(*.cjs)
├── docs/                           # API 문서, DAY1~DAY9 개발일지, 트러블슈팅, 운영 가이드
├── screenshot/                     # 화면 스크린샷
├── Dockerfile                      # python:3.12-slim + seed_catalog + Gunicorn
└── render.yaml                     # Render Docker API + Static Site 배포·헤더·rewrite 설정
```

---

## ✨ 주요 기능 요약

| 기능 | 기술적 특징 |
| --- | --- |
| 자체 제작 모의고사 | 21회차 × 100문항(2,100문항), Python 생성·검증, 과목별·회차별 즉시 풀이 |
| 기출 자료 & 북마클릿 | 외부 스크립트 없는 URL 조각 전달, 기출콕 21회차·CBT 8회차 원문 링크 |
| 과목별 오답노트 & 달력 | `localStorage` + `IndexedDB` 로컬 저장, 5과목 필터, 일별 복습 기록 |
| AI 튜터 & 파일 분석 | 온디맨드 Gemini API, 구조화 JSON 스키마, 매직바이트 검증, 동시성 제한 |
| 정적 CDN & 캐싱 | `export_static`, `CacheStorage`, 조건부 프리페치, 선택적 Gzip, 약한 ETag |
| 도메인 간 기록 이관 | `postMessage` + `nonce` 검증으로 구 주소 ↔ 정적 사이트 기록 무손실 병합 |
| 운영자 방문 통계 | Supabase 익명 RPC, KST 일별·7일·30일 방문자/재방문율, Shadow DOM 대시보드 |

---

## 📚 상세 문서

- [API 문서](./docs/API.md) - Django 서버 API 엔드포인트, management commands, Supabase RPC 및 보안 정책
- [개발일지 요약](./docs/개발일지%20요약.md) - 전체 9일 개발 일정 및 핵심 요약
- [개발일지 (DAY 1 ~ DAY 9)](./docs/DAY1_개발일지.md) - 커밋 기반 일자별 개발 과정 ([DAY 9 Django 전환 일지](./docs/DAY9_개발일지.md))
- [트러블 슈팅](./docs/트러블슈팅.md) - Docker 빌드, 콜드 스타트, 도메인 이관, HTTPS 압축/캐시, Django 전환 이슈 해결
- [운영 및 배포 가이드](./docs/운영_가이드.md) - Render 배포, Supabase 통계 설정, 북마클릿, 모의고사 검증, CBT 출처 등록

---

## 🎯 프로젝트 성과

- ✅ 로그인·외부 DB 서버 없이 바로 실행되는 Python 3.12 · Django 5.1 + 정적 CDN 하이브리드 아키텍처 완성
- ✅ 백엔드와 2,100문항 생성·검증 파이프라인을 단일 Python 생태계로 통합하여 빌드·테스트·운영 복잡도 절감
- ✅ 정적 사이트 분리·`CacheStorage`·프리페치·온디맨드 AI 연결로 무료 호스팅 환경의 콜드 스타트 영향 최소화
- ✅ `postMessage` 기반 도메인 간 학습 기록 이관과 프라이버시 우선 운영자 방문 통계 대시보드 구현
- ✅ Django `SimpleTestCase`(`note/tests.py`) 및 Node.js(`visits.test.mjs`, `*-ui.cjs`) 자동화 테스트로 핵심 흐름 검증

---

## 💡 배운 점

- **정적/동적 경계 분리**: 변하지 않는 UI·문제 데이터를 CDN 정적 파일로 분리하고 AI 요청만 온디맨드로 연결하면 무료 티어에서도 쾌적한 사용자 경험을 제공할 수 있음을 체감했습니다.
- **프레임워크 전환 시 계약 보존**: ASP.NET Core에서 Django 5.1로 백엔드를 전환하면서도 프론트엔드(`Client/`) 수정 없이 API 스펙·보안 헤더·캐시 전략·정적 내보내기 안전장치를 100% 호환되게 유지하는 설계 역량을 길렀습니다.
- **계층적 캐싱과 보안 균형**: `CacheStorage`, 약한 ETag, `immutable` 캐시, 공개 엔드포인트 한정 Gzip 압축을 조합해 성능과 HTTPS 압축 보안을 함께 챙기는 설계를 익혔습니다.
- **프라이버시 중심 지표 수집**: 학습 데이터나 계정 없이도 무작위 브라우저 ID, DNT/GPC 준수, 옵트아웃 토글만으로 운영에 필요한 방문·재방문 지표를 안전하게 확인할 수 있음을 배웠습니다.

---

**개발 기간**: 2026년 11월 25일 ~ 2026년 12월 28일 (실 작업 9일)  
**저장소**: https://github.com/ykim453/jeongcheogi-note-mysql
