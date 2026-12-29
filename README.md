# 정처기 오답노트 (Spring Boot + React)

정보처리기사 필기 기출·복원문제 오답 관리, 과목별 복습, KST 학습 달력, AI 튜터 및 사진·PDF 문항 추출을 지원하는 통합 웹 애플리케이션입니다.

## 기술 스택

- **Backend**: Java 21, Spring Boot 4.0.2 (Spring Web MVC, Spring Security 세션 인증, Spring Data JPA, Validation), Gradle 9.8.2
- **Database**:
  - 로컬 개발: H2 파일 DB (`./data/jeongcheogi`, MySQL 모드)
  - 테스트: H2 인메모리 DB
  - 운영 환경: MySQL 8 (`--spring.profiles.active=mysql`)
- **Frontend**: React 19, Vite 6 (빌드 결과물이 Spring Boot 정적 리소스로 패키징되어 단일 JAR로 서빙)

## 주요 기능

- **아이디 기반 회원가입/로그인 (`/api/auth/*`)**: 이메일 없이 아이디·비밀번호로 가입/로그인, BCrypt 해싱 + HttpOnly 세션 쿠키 인증
- **오답노트 클라우드 동기화 (`/api/notebook*`)**: 비로그인 게스트 `localStorage` + `IndexedDB` 저장, 로그인 시 게스트 기록 가져오기 및 `expectedRevision` 기반 CAS(409 Conflict) + 3-way merge 멀티디바이스 동기화, 초기화 백업/복원
- **학습 문서 원본 보관 (`/api/documents*`)**: 사진·PDF(최대 8MB) 매직바이트 검증, 소유자 전용 업로드/미리보기/다운로드/삭제
- **AI 튜터 & 문항 추출 (`/api/tutor`, `/api/import`)**: Gemini (`gemini-3.5-flash-lite`) 및 OpenAI (`gpt-5-mini`) 튜터, Gemini 기반 PDF/사진 4지선다 자동 추출
- **기출 카탈로그 및 캡처 연동**: 2020~2026년 21개 회차, 샘플 5문항, CBT 주소 붙여넣기, 북마클릿 및 `브라우저 확장/`의 `/#capture=...` / `/#review` 해시 연동
- **운영자 방문 통계 (`/api/visits*`, `/?insights=1`)**: KST 기준 최근 90일 집계, 오늘/7일/30일 순 방문자·재방문자·재방문율 대시보드

## 로컬 실행 방법

### 1. 프론트엔드 빌드 및 테스트

```bash
cd frontend
npm install
npm test
npm run build
```

### 2. 백엔드 테스트 및 실행 (단일 서버)

```bash
# Windows PowerShell
.\gradlew.bat test
.\gradlew.bat bootRun
```

기본 접속 주소: `http://localhost:8080` (`GET /healthz` → `ok`)

### 3. 개발 모드 (React HMR + Spring Boot 프록시)

- 터미널 1: `.\gradlew.bat bootRun` (8080 포트)
- 터미널 2: `cd frontend && npm run dev` (5173 포트, `/api`와 `/healthz`를 8080으로 자동 프록시)

### 4. 단일 JAR 패키징 및 실행

```bash
cd frontend && npm run build && cd ..
.\gradlew.bat bootJar
java -jar build/libs/jeongcheogi-note-1.0.0.jar
```

## MySQL 운영 DB 설정 방법

`src/main/resources/application-mysql.properties`가 포함되어 있습니다. MySQL 8 데이터베이스를 준비한 뒤 아래 환경 변수와 프로파일로 실행합니다.

```bash
SPRING_PROFILES_ACTIVE=mysql
DB_URL=jdbc:mysql://<HOST>:3306/jeongcheogi_note?useUnicode=true&characterEncoding=utf8mb4&serverTimezone=UTC&createDatabaseIfNotExist=true
DB_USERNAME=<USER>
DB_PASSWORD=<PASSWORD>
```

## 환경 변수 안내

| 변수명 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `8080` | 서버 HTTP 포트 |
| `SPRING_PROFILES_ACTIVE` | *(비어 있음, H2)* | `mysql` 지정 시 MySQL 프로파일 활성화 |
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | H2 `./data/jeongcheogi` | 데이터베이스 접속 정보 |
| `DOCUMENTS_DIR` | `./data/documents` | 업로드 원본 파일 저장 경로 |
| `AI_PROVIDER` | `gemini` | `gemini` 또는 `openai` |
| `GEMINI_API_KEY` | *(비어 있음)* | Gemini AI 튜터 및 사진·PDF 추출용 API 키 |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini 모델명 |
| `OPENAI_API_KEY` | *(비어 있음)* | OpenAI AI 튜터용 API 키 |
| `OPENAI_MODEL` | `gpt-5-mini` | OpenAI 모델명 |
| `VISITS_READ_CODE` | *(최초 자동 생성)* | `/?insights=1` 운영자 통계 조회용 32자리 16진수 코드 |
| `PUBLIC_ORIGIN` | *(자동 감지)* | 리버스 프록시/배포 환경의 허용 Origin |
