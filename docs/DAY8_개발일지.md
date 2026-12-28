# DAY 8 개발일지 - 기출 북마클릿 복원 및 운영자 방문 통계 대시보드 구축

**날짜**: 2026년 12월 24일  
**목표**: 기출 자료 탭에 즐겨찾기(북마클릿) 오답 저장 버튼과 회차별 원문 링크를 복원하고, 개인정보를 최소화한 운영자용 방문자 수·재방문율 통계 대시보드를 추가

---

## 📋 오늘의 목표

1. 기출 자료 화면(`#library`)에 **기출 오답 저장** 북마클릿 드래그 버튼, 사용 방법 다이얼로그, 회차별 원문 링크 복원
2. 북마클릿 UI 자동화 테스트(`tests/bookmarklet-ui.cjs`) 작성
3. Supabase 익명 RPC 기반 방문 기록(`Client/visits.js`) 및 운영자 대시보드(`Client/insights.js`, `?insights=1`) 구현
4. CSP `connect-src` 갱신 및 방문 통계 단위 테스트(`tests/visits.test.mjs`) 작성

---

## ✅ 완료 작업

### 1. 기출 자료 북마클릿 및 원문 링크 복원 (`4c0aecd`, PR #2)
- `Client/app.js`, `Client/index.html`, `Client/cbt-button.js`, `Client/gichulkok-button.js` 업데이트:
  - 즐겨찾기 모음으로 끌어 놓을 수 있는 **기출 오답 저장** 북마클릿 버튼과 **사용 방법** 다이얼로그(주소 복사 지원) 복원
  - 기출콕 21회차 학습 모드·1번 문제 바로 열기 링크 및 전자문제집 CBT 8회차 링크 제공
  - 북마클릿이 외부 스크립트를 내려받지 않고 선택한 문항의 본문·보기·정답·그림 주소를 URL 조각(`#`)으로 전달하도록 구성
- `tests/bookmarklet-ui.cjs` 신규 작성 및 기존 UI 테스트(`original-practice-ui.cjs`, `practice-loading-ui.cjs`, `static-study-ui.cjs`) 갱신

### 2. 운영자용 방문자 수·재방문율 통계 추가 (`e4243e7`, PR #3)
- `Client/visits.js`, `Client/visit-start.js` 작성:
  - 무작위 브라우저 ID(`crypto.randomUUID()`, 90일 주기)와 사이트 구분(`study`/`legacy`)만 Supabase `record_study_visit` RPC로 전송 (학습 내용·계정·URL 제외)
  - `navigator.locks`로 중복 전송 방지, 한국 날짜(KST) 기준 일자 전환 감지, DNT/GPC 신호 및 하단 옵트아웃 토글(`#visit-toggle`) 존중
- `Client/insights.js` 작성:
  - `/?insights=1` 접속 시 학습 앱 대신 Shadow DOM 기반 운영자 통계 화면 표시 (자체 화면은 방문 집계 제외)
  - 32자리 조회 코드 입력 후 `study_visit_report` RPC로 오늘·최근 7일·최근 30일 방문자 수, 재방문자 수, 재방문율 및 일별 막대 차트·표 렌더링
- `Program.cs` 및 `render.yaml`의 CSP `connect-src`에 Supabase 엔드포인트 허용 추가
- `tests/visits.test.mjs` 작성: 중복 방지, 날짜 전환, 집계 제외, 운영자 화면 동작 검증

---

## 🐛 주요 이슈 및 해결

### 이슈 1: 개인정보 수집 없는 방문/재방문 집계 설계
**문제**:
- 로그인 없는 로컬 앱에서 서비스 이용 현황을 파악하되, 학습 기록이나 URL·계정 같은 개인정보가 외부로 전송되면 안 됨

**해결 과정**:
- 브라우저에서 생성한 무작위 UUID와 사이트 구분값만 `credentials: "omit"`, `referrerPolicy: "no-referrer"`로 전송하고, 사용자가 하단 체크박스나 브라우저 DNT/GPC 설정으로 즉시 차단할 수 있게 구현
- 통계 요청이 실패하거나 오프라인 상태여도 학습 기능이 전혀 영향받지 않도록 예외를 격리

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── Client/
│   ├── cbt-button.js           # CBT 페이지용 북마클릿 오답 저장 버튼
│   ├── gichulkok-button.js     # 기출콕 페이지용 북마클릿 오답 저장 버튼
│   ├── visits.js               # KST 일별 방문 집계, 중복 방지, DNT/옵트아웃
│   ├── visit-start.js          # 사이트 구분(study/legacy) 및 publishable 키 설정
│   └── insights.js             # Shadow DOM 기반 운영자 방문 통계 대시보드
└── tests/
    ├── bookmarklet-ui.cjs      # 북마클릿 UI 검증
    └── visits.test.mjs         # 방문 통계 중복/날짜 전환/제외/대시보드 테스트
```

---

## 💡 배운 점

1. **프라이버시 우선 통계 설계**: `credentials: "omit"`, `referrerPolicy: "no-referrer"`, DNT/GPC 준수, 옵트아웃 토글, 최소 페이로드(UUID + 사이트 구분)만으로 실질적인 방문·재방문 지표를 안전하게 수집할 수 있음
2. **Shadow DOM 격리**: 운영자 대시보드(`insights.js`)를 Shadow DOM으로 렌더링하면 메인 학습 앱의 CSS와 충돌하지 않고 독립된 UI를 유지할 수 있음

---

## 📊 작업 통계

- **커밋 수**: 2건 (`4c0aecd` PR #2, `e4243e7` PR #3)
- **누적 변경**: `+764` / `-42` 라인 (북마클릿 복원 11개 파일 `+281/-38`, 방문 통계 9개 파일 `+483/-4`)

---

## 🎯 마무리 및 향후 계획

1. 포트폴리오 문서화(README, API 문서, 개발일지, 트러블슈팅, 운영 가이드) 정비
2. 추가 기출 회차 업데이트 시 `Database/exam-catalog.sql` 및 `tools/build-original-practice.py`를 통한 지속적 갱신
