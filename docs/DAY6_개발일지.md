# DAY 6 개발일지 - 모의고사 캐싱·프리페치·HTTP 압축으로 로딩 최적화

**날짜**: 2026년 12월 9일  
**목표**: 회차별 모의고사 JSON과 번들 스크립트에 버전 기반 HTTP 캐시, Brotli/Gzip 압축, 브라우저 CacheStorage 및 조건부 프리페치를 적용해 로딩 대기를 단축

---

## 📋 오늘의 목표

1. 콘텐츠 해시(SHA-256) 기반 `PublicAssetResponse.cs` 구현 (약한 ETag, `immutable` 캐시, `304 Not Modified`)
2. 공개 자산 엔드포인트(`/app.js`, `/api/practice/{roundId}`)에만 제한 적용되는 Brotli/Gzip 응답 압축 설정
3. 클라이언트 CacheStorage(`jeongcheogi-practice-v1`) 영구 캐시 및 조건부 프리페치 구현
4. 로딩·캐시·프리페치 자동화 테스트(`tests/practice-loading-ui.cjs`) 작성

---

## ✅ 완료 작업

### 1. 서버 측 해시 버전 캐시 및 선택적 압축 (`f23298b`)
- `PublicAssetResponse.cs` 신규 작성:
  - SHA-256 해시로 콘텐츠 버전(`Version`) 및 약한 ETag(`W/"..."`) 생성
  - 쿼리 `v`가 현재 버전과 일치하면 `Cache-Control: public, max-age=31536000, immutable`, 아니면 `public, no-cache` 반환
  - `If-None-Match` 헤더 매칭 시 `304 Not Modified` 응답, `Vary: Accept-Encoding` 설정
- `ClientAssets.cs` 개선:
  - `JavaScriptEncoder.Create(UnicodeRanges.All)`로 한글을 `\uXXXX`로 팽창시키지 않고 UTF-8 그대로 직렬화해 JSON 크기 절감
  - `PracticeVersion`과 `/app.js?v=...` 해시 URL 자동 생성
- `Program.cs`에 `PublicAssetEndpoint` 메타데이터가 있는 `GET`/`HEAD` 요청에만 Brotli/Gzip 응답 압축(`UseWhen`) 적용

### 2. 클라이언트 CacheStorage 및 프리페치 구현
- `Client/original-practice.js` 개선:
  - 한 번 로드한 회차를 `CacheStorage`(`jeongcheogi-practice-v1`)에 저장해 새로고침 후에도 재다운로드 없이 즉시 재사용
  - 개인 학습 기록과 별도로 캐시 용량 상한(최대 2개 전체 버전분)을 유지하고, 콘텐츠 버전이 바뀌면 새 버전 자동 수신
  - 목록 첫 회차 및 선택 예정 회차를 미리 가져오되, `navigator.connection.saveData`나 `2g`/`slow-2g` 환경에서는 프리페치 생략
  - 5초 이상 로딩 시 서버 콜드 스타트 대기 안내 메시지 표시 및 요청 경합(`practiceRequest` 시퀀스) 방지

### 3. 로딩 동작 테스트 추가
- `tests/practice-loading-ui.cjs` 신규 작성 및 `tests/original-practice-ui.cjs` 보완

---

## 🐛 주요 이슈 및 해결

### 이슈 1: HTTPS 압축 보안(BREACH)과 ETag 일치성
**문제**:
- 전역 응답 압축을 켜면 AI 응답이나 사용자 입력까지 압축되어 보안 위험이 생길 수 있고, 압축 인코딩마다 바이트가 달라져 강한 ETag와 충돌할 수 있음

**해결 과정**:
- `PublicAssetEndpoint` 마커가 붙은 공개 `GET`/`HEAD` 엔드포인트에만 압축 분기를 적용하고, 약한 ETag(`W/"..."`)와 `Vary: Accept-Encoding`을 함께 사용

### 이슈 2: 한글 JSON의 유니코드 이스케이프 팽창
**문제**:
- 기본 `System.Text.Json` 인코더가 한글 음절을 `\uXXXX` 6바이트 형태로 이스케이프해 모의고사 JSON 크기가 불필요하게 커짐

**해결 과정**:
- `JavaScriptEncoder.Create(UnicodeRanges.All)`을 적용해 UTF-8 한글을 그대로 유지하면서 기본 HTML 안전 이스케이프는 유지

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── PublicAssetResponse.cs          # SHA-256 버전, 약한 ETag, 304, immutable 캐시
├── ClientAssets.cs                 # UTF-8 JSON 직렬화 및 해시 경로 생성
├── Program.cs                      # PublicAssetEndpoint 한정 Brotli/Gzip 압축
├── Client/original-practice.js     # CacheStorage, 조건부 프리페치, 요청 경합 제어
└── tests/practice-loading-ui.cjs   # 캐시·프리페치·로딩 상태 검증
```

---

## 💡 배운 점

1. **계층적 캐싱 전략**: 메모리 `Map` → 브라우저 `CacheStorage` → HTTP `immutable`/`ETag` 캐시를 결합하면 서버 요청을 최소화하면서도 콘텐츠 해시로 무효화를 단순하게 유지할 수 있음
2. **네트워크 배려 프리페치**: `saveData`와 `effectiveType`을 확인해 모바일 데이터 절약 환경에서는 프리페치를 끄는 세심한 제어가 중요함

---

## 📊 작업 통계

- **커밋 수**: 1건 (`f23298b`)
- **변경 파일**: 8개 파일 (`+465` / `-28` 라인)

---

## 🎯 다음 계획

1. 정적 화면과 모의고사 JSON을 Render Static Site로 분리 배포(`StaticSiteExporter`)하고, AI·파일 분석만 온디맨드로 API 서버에 연결
2. 기존 주소와 새 정적 주소 사이에서 학습 기록을 안전하게 옮기는 이관 기능(`Client/migration.js`) 구현
