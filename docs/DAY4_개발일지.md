# DAY 4 개발일지 - AngleSharp CBT 조회·확장 제거·회차 복습·시연 모드 구현

**날짜**: 2026년 12월 3일  
**목표**: 허용된 CBT 문항 페이지의 HTML 파싱·실시간 조회를 구축하고, 브라우저 확장을 제거한 뒤 회차 복습과 포트폴리오 시연(`#demo`) 및 링크 공유 기능을 완성

---

## 📋 오늘의 목표

1. `AngleSharp` HTML 파서를 이용한 허용 CBT 출처 크롤러(`CbtCatalogCrawler.cs`) 및 테스트 프로젝트 구축
2. 브라우저 확장 패키지(`extension/*`, `ExtensionPackage.cs`) 정리
3. `CBT_LIVE_SOURCES_JSON` 기반 온디맨드 CBT 문항 조회(`CbtQuestionLookup.cs`) 및 메모리 캐싱 구현
4. 개별 문항 링크·기출 카드에서 바로 여는 회차 복습 흐름 구현
5. 방문자가 바로 체험할 수 있는 시연 모드(`#demo`) 및 링크 공유(`Client/share.js`) 추가

---

## ✅ 완료 작업

### 1. AngleSharp CBT 크롤러 및 테스트 구축 (`817bbef`)
- `JeongcheogiNote.csproj`에 `AngleSharp 1.11.0` 추가
- `CbtCatalogCrawler.cs` 구현: 매니페스트(`Database/cbt-crawl-sources.example.json`) 기반으로 공개 HTTPS 페이지에서 CSS 선택자(`stemSelector`, `choiceSelector`, `answerSelector`)로 문항을 추출하고, 이미지/표/스크립트 등 비텍스트 요소 포함 시 안전하게 거부
- `Program.cs`에 `--crawl-cbt <manifestPath>` CLI 추가 (1초 간격 요청, 파일 락 + 임시 파일 원자적 교체)
- `tests/CbtCrawlChecks/` 테스트 프로젝트 생성

### 2. 브라우저 확장 제거 (`0da9d06`)
- `extension/` 폴더 전체와 `ExtensionPackage.cs` 제거, `Client/capture.js`, `Client/cbt-paste.js`, `Client/index.html`에서 확장 다운로드 안내 정리

### 3. 온디맨드 CBT 문항 조회 (`83758e6`)
- `CbtQuestionLookup.cs` 구현: SQLite 우선 조회 → 미등록 시 `CBT_LIVE_SOURCES_JSON` 대상에서 실시간 파싱
- `SemaphoreSlim(1)` + 요청 간 1초 간격으로 외부 서버 부하를 제어하고, 성공 결과 15분 / 실패 결과 20초 `IMemoryCache` 캐싱 적용
- `tests/CbtCrawlChecks/Program.cs`에 실시간 조회·캐시·에러 케이스 테스트 추가

### 4. 회차 복습·직접 문항 링크·포트폴리오 시연 및 링크 공유 (`c2c5580`, `cc61a84`, `a49ed6f`)
- `Client/capture.js`: 직접 문항 링크로 진입 시 바로 복습 세션 시작
- `Client/app.js`, `Client/catalog.js`, `Client/cbt-paste.js`: 기출 자료 카드에서 회차 복습 바로 열기 지원
- `Client/share.js` 추가 및 `Client/app.js`, `Client/index.html` 업데이트:
  - `#demo` 경로로 직접 만든 5문제 예시 시연 제공 (학습 기록에 저장하지 않음)
  - 하단 **앱 주소 복사** 및 문제 화면의 **원문 링크 복사** 기능 구현

---

## 🐛 주요 이슈 및 해결

### 이슈 1: 외부 HTML 페이지 파싱 시 리다이렉트·과대 응답·동시 요청 위험
**문제**:
- 실시간 외부 문항 조회 시 동시 요청이 몰리거나 비정상 응답(대용량/리다이렉트/HTML 외 MIME)이 들어올 수 있음

**해결 과정**:
- `HttpClientHandler`에서 `AllowAutoRedirect = false`, `UseCookies = false` 설정
- `MaxResponseContentBufferSize = 2MB`, 타임아웃 3초, `text/html` MIME 검증 적용
- `CbtQuestionLookup`에 `SemaphoreSlim(1)`과 1초 간격 제한, 15분 성공 캐시 / 20초 실패 캐시 도입

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── CbtCatalogCrawler.cs            # AngleSharp 기반 HTML 파싱 및 시드 갱신
├── CbtQuestionLookup.cs            # SQLite + 온디맨드 조회 및 IMemoryCache
├── Client/
│   ├── share.js                    # 앱 주소/원문 링크 복사 다이얼로그
│   └── app.js                      # #demo 시연 모드 및 회차 복습 세션
├── Database/
│   └── cbt-crawl-sources.example.json
└── tests/CbtCrawlChecks/           # 크롤러·실시간 조회 자동화 검증
```

---

## 💡 배운 점

1. **방어적 외부 HTTP 클라이언트 설계**: 리다이렉트 차단, 응답 크기 제한, 동시성 게이트, 짧은 실패 캐시를 조합해 소규모 무료 서버에서도 외부 조회를 안전하게 운영할 수 있음
2. **포트폴리오 체험성**: 로그인 없이 `#demo`로 핵심 채점·재풀이 흐름을 5문제만으로 즉시 보여줄 수 있어 사용성 전달이 훨씬 명확해짐

---

## 📊 작업 통계

- **커밋 수**: 6건 (`817bbef`, `0da9d06`, `83758e6`, `c2c5580`, `cc61a84`, `a49ed6f`)
- **누적 변경**: `+891` / `-459` 라인 (크롤러 `+380/-6`, 확장 제거 `+15/-343`, 온디맨드 조회 `+269/-59`, 직접 링크 `+27/-11`, 회차 복습 `+96/-18`, 시연·공유 `+104/-22`)

---

## 🎯 다음 계획

1. 외부 기출 없이도 앱 안에서 바로 풀 수 있는 자체 제작 모의고사(21회차 × 100문항 = 2,100문항) 생성기 및 풀이 UI 구현
