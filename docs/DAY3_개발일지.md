# DAY 3 개발일지 - 확장 없는 CBT 문항 추가 및 SQLite 문항 조회

**날짜**: 2026년 12월 2일  
**목표**: 브라우저 확장을 설치하지 않아도 CBT 문항을 추가·복습할 수 있도록 개선하고, 출처·라이선스가 검증된 문항을 SQLite에서 조회하는 기능 구현

---

## 📋 오늘의 목표

1. 기출 자료 화면에 확장 없이 사용할 수 있는 **CBT 문제 추가** 입력 모달 구현
2. SQLite에 `cbt_question` 테이블 및 JSON 시드(`cbt-question-seed.json`) 구조 추가
3. `GET /api/catalog/cbt/{examRef}/{number}` 엔드포인트로 등록 문항 조회 및 바로 복습 연결

---

## ✅ 완료 작업

### 1. 확장 없는 CBT 문항 추가 UI (`7b50493`)
- `Client/cbt-paste.js` 신규 작성 및 `Client/index.html`, `Client/app.js`, `ClientAssets.cs` 연동
- 사용자가 CBT 문제 URL 또는 본문·보기·정답을 입력해 브라우저 오답노트에 바로 추가할 수 있는 흐름 구성

### 2. SQLite 문항 테이블 및 조회 API 구현 (`dc58060`)
- `Database/exam-catalog.sql`에 `cbt_question` 테이블 추가 (`exam_ref`, `number`, `stem`, `choice1`~`choice4`, `answer`, `source_title`, `source_url`, `license_url`, `exam_round(cbt_ref)` 외래키)
- `Database/cbt-question-seed.json` 추가 및 `ExamCatalog.cs`에 JSON 시드 검증(`ValidateQuestion`, 공개 HTTPS URL·4지선다·정답 범위 검사)과 조회(`FindQuestion`) 메서드 구현
- `Program.cs`에 `GET /api/catalog/cbt/{examRef:int}/{number:int}` 라우트 추가
- `Client/catalog.js` 및 `Client/cbt-paste.js`에서 CBT 주소를 붙여넣으면 서버에서 등록 문항을 조회해 즉시 복습 화면으로 열도록 연결

---

## 🐛 주요 이슈 및 해결

### 이슈 1: 브라우저 확장 설치 부담
**문제**:
- 브라우저 확장은 별도 설치·업데이트가 필요해 모바일이나 공용 PC에서 접근성이 떨어짐

**해결 과정**:
- 기출 자료 화면에서 바로 여는 `CBT 문제 추가` 모달(`Client/cbt-paste.js`)을 추가하고, 등록된 CBT 문항 주소 입력 시 서버 조회를 통해 본문·선택지·정답을 자동으로 불러오도록 개선

### 이슈 2: 외부 문항 데이터의 출처·형식 검증
**문제**:
- 시드 JSON에 잘못된 URL이나 누락된 선택지가 들어가면 런타임 오류가 발생할 수 있음

**해결 과정**:
- `ExamCatalog.ValidateQuestion`과 `PublicHttpsUrl`로 공개 HTTPS 출처/라이선스 URL, 4개 선택지, 정답(1~4)을 빌드 및 시드 단계에서 강제 검증하도록 구현

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── ExamCatalog.cs                  # cbt_question 시드 검증/삽입/조회 추가
├── Program.cs                      # GET /api/catalog/cbt/{examRef}/{number}
├── Client/
│   ├── cbt-paste.js                # CBT 주소/문항 붙여넣기 및 서버 조회 UI
│   └── catalog.js                  # CBT URL 파싱 및 카탈로그 연동
└── Database/
    ├── exam-catalog.sql            # cbt_question 테이블 추가
    └── cbt-question-seed.json      # 검증된 CBT 문항 시드 파일
```

---

## 💡 배운 점

1. **시드 단계 검증의 가치**: `STRICT` 테이블 제약과 C# 측 입력 검증을 함께 두어 잘못된 시드 데이터가 배포 이미지에 들어가는 것을 사전에 차단할 수 있음
2. **점진적 UX 개선**: 확장 의존도를 낮추고 웹 UI 자체에서 주소 붙여넣기로 이어지게 설계하면 기기 제약이 크게 줄어듦

---

## 📊 작업 통계

- **커밋 수**: 2건 (`7b50493`, `dc58060`)
- **누적 변경**: 14개 파일 변경 누적 (`+342` / `-32` 라인)
- **추가된 API**: `GET /api/catalog/cbt/{examRef}/{number}`

---

## 🎯 내일 계획

1. AngleSharp 기반 CBT 문항 크롤러(`--crawl-cbt`) 및 실시간 조회(`CbtQuestionLookup`) 구현
2. 불필요해진 브라우저 확장 패키지 제거 및 회차별 복습·포트폴리오 시연(`#demo`)·링크 공유 기능 추가
