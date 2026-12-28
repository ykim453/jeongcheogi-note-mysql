# DAY 1 개발일지 - ASP.NET Core 포팅 및 로그인 없는 로컬 저장소판 전환

**날짜**: 2026년 11월 25일  
**목표**: 정처기 오답노트를 ASP.NET Core (.NET 10)로 포팅하고, 배포 환경 검증 후 로그인 없는 localStorage 기반 버전으로 전환

---

## 📋 오늘의 목표

1. 저장소 초기화 및 ASP.NET Core (.NET 10) 웹 프로젝트 구성
2. 기존 오답노트 기능(기출 자료, 오답 복습, Gemini AI 튜터, 사진/PDF 문제 추출)의 C# 백엔드·Vanilla JS 클라이언트 포팅
3. Docker 멀티 스테이지 빌드 및 Render 배포 설정 검증
4. 계정 동기화(MySQL) 의존성을 제거하고 로그인 없이 즉시 사용할 수 있는 localStorage + IndexedDB 버전으로 전환

---

## ✅ 완료 작업

### 1. ASP.NET Core (.NET 10) 초기 포팅 및 MySQL 계정 동기화 구축 (`092ce42`, `7896aa0`)
- `JeongcheogiNote.csproj`, `Program.cs`, `Api.cs`, `AiService.cs`, `ClientAssets.cs` 구성
- `Client/` 하위에 `index.html`, `app.js`, `capture.js`, `catalog.js`, `cbt-button.js`, `gichulkok-button.js`, `import.js`, `reset.js`, `study-history.mjs` 등 클라이언트 모듈 배치
- `Ai/import-schema.json` 구조화 스키마를 활용한 Gemini API 튜터(`/api/tutor`) 및 사진·PDF 추출(`/api/import`) 연동
- 초기 설계 단계에서 `AccountService.cs`, `NotebookDatabase.cs`, `Database/schema.sql`, `deploy/render-with-mysql.yaml`로 MySQL 기반 개인 계정 동기화 구현

### 2. Linux Docker 빌드 중복 Publish 오류 수정 (`0ef9bf6`)
- Linux 컨테이너에서 `dotnet publish` 실행 시 `Client/**`, `Ai/import-schema.json` 등이 기본 `Content` 항목과 중복되어 빌드가 실패하는 문제 해결
- `JeongcheogiNote.csproj`에 `<Content Remove=... />`를 먼저 명시해 중복 항목 제거

### 3. 로그인 없는 localStorage 판 전환 (`b23c79b`)
- 개인 학습 도구 특성상 로그인·세션·외부 MySQL 운영 부담을 없애기 위해 계정 기능(`AccountService.cs`, `NotebookDatabase.cs`, `Client/account*.js`, `deploy/render-with-mysql.yaml`)을 제거
- 문제·메모·복습 달력은 브라우저 `localStorage`, 가져온 사진·PDF 원본은 `IndexedDB`에 저장하도록 `Client/local-start.js` 중심 구조로 단순화 (`Database/schema.sql`은 초기 설계 참고자료로 보존)
- 기출 페이지에서 문항을 가져오는 브라우저 캡처 확장(`extension/*`, `ExtensionPackage.cs`) 추가

---

## 🐛 주요 이슈 및 해결

### 이슈 1: Linux Docker 빌드 시 정적 파일 중복 Publish
**문제**:
- `Microsoft.NET.Sdk.Web`의 기본 `Content` 포함 규칙과 명시적 `<Content Include=... />`가 겹쳐 Linux Docker 빌드에서 중복 오류 발생

**해결 과정**:
- `JeongcheogiNote.csproj`에서 `Include` 이전에 동일한 경로 패턴을 `<Content Remove=... />`로 제거하여 해결

### 이슈 2: 무료 호스팅 환경에서의 MySQL 운영 및 로그인 진입 장벽
**문제**:
- 별도 MySQL 서버 유지와 로그인 절차가 빠른 학습 시작을 방해함

**해결 과정**:
- 서버에 개인 학습 데이터를 두지 않는 로컬 우선(localStorage + IndexedDB) 구조로 전환하여 회원가입·쿠키 없이 바로 학습 가능하도록 변경

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── Program.cs                  # ASP.NET Core 엔드포인트·보안 헤더·Rate Limit
├── Api.cs                      # 요청 크기/JSON/파일 매직바이트 검증 유틸리티
├── AiService.cs                # Gemini API 튜터 및 사진·PDF 추출
├── ClientAssets.cs             # Client/*.js 번들링 및 index.html 서빙
├── Client/                     # Vanilla JS UI 모듈 (local-start.js 등)
├── Ai/import-schema.json       # Gemini 구조화 출력 스키마
├── Database/schema.sql         # 초기 MySQL 설계 참고자료
├── Dockerfile                  # .NET 10 멀티 스테이지 컨테이너 빌드
└── render.yaml                 # Render 배포 설정
```

---

## 💡 배운 점

1. **.NET SDK 기본 항목 규칙**: `Microsoft.NET.Sdk.Web`의 자동 `Content` 포함 동작을 이해하고 Linux 컨테이너 환경에서 `Remove` 후 `Include` 패턴을 적용하는 중요성
2. **도구 성격에 맞는 아키텍처 단순화**: 모든 웹 앱에 계정과 DB가 필수인 것은 아니며, 로그인 없는 로컬 저장소 전환으로 진입 장벽과 서버 운영 복잡도를 크게 줄일 수 있음

---

## 📊 작업 통계

- **커밋 수**: 4건 (`092ce42`, `7896aa0`, `0ef9bf6`, `b23c79b`)
- **누적 변경**: `+3,028` / `-924` 라인 (초기 포팅 38개 파일 `+2,694/-2`, Docker 수정 1개 파일 `+2/-1`, 로컬판 전환 34개 파일 `+330/-921`)

---

## 🎯 내일 계획

1. 하드코딩된 기출 회차 목록을 SQLite 시드 데이터베이스(`ExamCatalog.cs`, `Database/exam-catalog.sql`)로 이전
2. Docker 빌드 단계에서 읽기 전용 SQLite DB를 생성해 패키징하도록 구성
