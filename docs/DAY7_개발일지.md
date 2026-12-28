# DAY 7 개발일지 - 정적 사이트 분리 배포, 온디맨드 AI 및 도메인 간 기록 이관

**날짜**: 2026년 12월 11일  
**목표**: 학습 화면과 모의고사 JSON을 Render Static Site CDN에서 즉시 제공하도록 정적 내보내기 파이프라인을 구축하고, AI 기능만 기존 API 서버로 온디맨드 연결

---

## 📋 오늘의 목표

1. 공개 학습 자산만 검증해 추출하는 `StaticSiteExporter.cs` 및 `--export-static` CLI 구현
2. Render Static Site 빌드 스크립트(`tools/build-static.sh`) 및 `render.yaml` 라우팅·캐시·보안 헤더 구성
3. 일반 학습에서 API 서버를 깨우지 않는 온디맨드 AI 연결(`Client/backend.js`) 구현
4. 기존 주소(`jeongcheogi-note-mysql.onrender.com`)와 새 정적 주소(`jeongcheogi-study.onrender.com`) 간 학습 기록 이관(`Client/migration.js`) 및 테스트 작성

---

## ✅ 완료 작업

### 1. 정적 사이트 내보내기 (`StaticSiteExporter.cs`, `tools/build-static.sh`) (`b65f29c`)
- `StaticSiteExporter.Export(root, outputDirectory)` 구현:
  - 단순 디렉터리 복사가 아니라 `index.html`, `assets/app.<sha256>.js`, `practice/<version>/<roundId>.json`만 명시적으로 생성·검증해 내보냄
  - 출력 폴더에 비생성 파일이나 심볼릭 링크/정션이 있으면 중단해 설정 파일이나 비밀키가 유출되지 않도록 차단
  - 모든 회차(21회차 × 100문항 = 2,100문항) 완전성 및 바이트 단위 쓰기 검증 수행
- `tools/build-static.sh` 작성: Render Static Site 환경에 .NET 10 SDK가 없을 때 임시 폴더에 설치해 `dist-static`을 생성한 뒤 임시 SDK를 정리
- `render.yaml`에 `jeongcheogi-study` Static Site 서비스, `/assets/*`·`/practice/*` `immutable` 캐시 헤더, 보안 헤더(CSP 등), `/api/tutor`·`/api/import`·`/api/catalog/cbt/:examRef/:number` rewrite 규칙 추가

### 2. 온디맨드 AI 연결 (`Client/backend.js`)
- `ensureAiConnection(signal)` 구현: 문제 풀기·메모·복습 중에는 API 서버를 호출하지 않고, AI 튜터나 사진/PDF 분석을 시작할 때만 `/api/tutor`로 연결 확인
- 동시 호출 시 단일 Promise를 공유하되, 한 패널의 취소가 다른 패널의 연결 확인을 취소하지 않도록 `AbortSignal` 분리 처리
- `Program.cs`의 Origin 검사에 `https://jeongcheogi-study.onrender.com` 허용 추가

### 3. 도메인 간 학습 기록 이관 (`Client/migration.js`)
- 새 사이트(**이전 주소 기록 가져오기**)와 기존 사이트(**빠른 사이트로 기록 옮기기**) 간 `postMessage`(`jeongcheogi-notebook-transfer-v1`) + 일회성 `nonce` 기반 이관 다이얼로그 구현
- `localStorage`(문제·메모·복습 달력·초기화 백업)와 `IndexedDB`(가져온 사진·PDF 원본)를 기존 기록 삭제 없이 병합
- `tests/migration-ui.cjs`, `tests/static-study-ui.cjs` 자동화 테스트 추가

---

## 🐛 주요 이슈 및 해결

### 이슈 1: 무료 API 서버 슬립으로 인한 초기 접속 지연
**문제**:
- 정적 화면까지 Docker 웹 서버가 제공하면 첫 방문 시 무료 인스턴스가 깨어나는 시간을 매번 기다려야 함

**해결 과정**:
- 화면·스크립트·모의고사 JSON을 Render Static Site CDN으로 분리하고, AI/파일 분석 요청만 `render.yaml` rewrite를 통해 기존 Docker API 서버로 전달

### 이슈 2: 주소 변경에 따른 브라우저 저장소(Origin) 분리
**문제**:
- 새 도메인(`jeongcheogi-study.onrender.com`)에서는 기존 도메인의 `localStorage`와 `IndexedDB`에 직접 접근할 수 없음

**해결 과정**:
- 두 허용 Origin 간 명시적 사용자 동작으로 `postMessage` 기록 이관을 수행하는 `Client/migration.js`를 구현해 기존 학습 기록을 손실 없이 옮길 수 있게 함

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── StaticSiteExporter.cs       # 공개 자산만 검증 후 내보내는 정적 익스포터
├── tools/build-static.sh       # Render Static Site용 .NET 10 빌드 스크립트
├── render.yaml                 # Docker API + Static Site 이중 서비스 및 rewrite
├── Client/
│   ├── backend.js              # 온디맨드 AI 서버 연결 관리
│   └── migration.js            # 도메인 간 localStorage/IndexedDB 기록 이관
└── tests/
    ├── static-study-ui.cjs     # 정적 사이트 라우팅·학습 흐름 테스트
    └── migration-ui.cjs        # 도메인 간 기록 이관 프로토콜 테스트
```

---

## 💡 배운 점

1. **정적/동적 경계 분리의 효과**: 변하지 않는 학습 UI와 문제 데이터를 CDN으로 분리하고 동적 AI 요청만 온디맨드로 연결하면 무료 티어 인프라에서도 빠르고 안정적인 사용자 경험을 제공할 수 있음
2. **안전한 정적 내보내기**: 출력 디렉터리의 파일 패턴과 심볼릭 링크를 사전 검사하는 화이트리스트 방식이 디렉터리 복사보다 실수로 비밀 파일을 배포할 위험을 근본적으로 줄여줌

---

## 📊 작업 통계

- **커밋 수**: 1건 (`b65f29c`, PR #1)
- **변경 파일**: 17개 파일 (`+983` / `-26` 라인)

---

## 🎯 다음 계획

1. 기출 자료 탭에 북마클릿(`기출 오답 저장`) 버튼과 회차별 원문 링크 복원
2. 개인 학습 데이터를 수집하지 않는 Supabase RPC 기반 운영자 방문·재방문 통계 대시보드(`?insights=1`) 추가
