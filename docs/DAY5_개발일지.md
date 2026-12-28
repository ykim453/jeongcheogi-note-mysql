# DAY 5 개발일지 - 2,100문항 자체 제작 모의고사 생성기 및 풀이 UI 구현

**날짜**: 2026년 12월 8일  
**목표**: 설치나 외부 문제 가져오기 없이 앱에서 바로 풀 수 있는 21개 회차 × 100문항(총 2,100문항) 자체 제작 모의고사 파이프라인과 풀이 UI 구현

---

## 📋 오늘의 목표

1. Python 표준 라이브러리 기반 5과목 자체 제작 모의고사 생성·검증 도구(`tools/build-original-practice.py`) 구축
2. SQLite `original_question` 테이블 및 `OriginalPractice.cs` 로더·검증 로직 추가
3. 회차별 조회 API(`GET /api/practice/{roundId}`)와 클라이언트 풀이·채점·오답 자동 저장 UI(`Client/original-practice.js`) 구현
4. UI 및 데이터 무결성 테스트(`tests/original-practice-ui.cjs`, `tests/CbtCrawlChecks`) 추가

---

## ✅ 완료 작업

### 1. 자체 제작 모의고사 생성·검증 파이프라인 (`d0e5af7`)
- `tools/build-original-practice.py` 및 과목별 생성기 작성:
  - `tools/practice-generators/design_development.py` (소프트웨어 설계·개발)
  - `tools/practice-generators/database_programming.py` (데이터베이스 구축·프로그래밍 언어 활용)
  - `tools/practice-generators/management.py` (정보시스템 구축 관리)
  - `tools/practice-generators/validate_database_programming.py` (계산·코드 문항 검증)
- 2020~2026년 21개 회차 분류에 100개 개념·계산 유형을 회차마다 조건·데이터·코드를 달리해 독립 생성한 `Database/original-practice.json`(2,100문항) 생성
- 실제 기출·복원문제가 아닌 자체 제작 연습 문제임을 화면과 문서에 명확히 고지

### 2. SQLite 스키마 및 ASP.NET Core 연동
- `Database/exam-catalog.sql`에 `original_question` 테이블 추가 (`id`, `exam`, `subject`, `number`, `content_json`, `UNIQUE (exam, number)`)
- `OriginalPractice.cs` 작성: 시드 삽입 시 문항 ID(`original:...`), 과목-문항 번호 일치(`subject == (number - 1) / 20`), 4개 고유 선택지, 정답(1~4), 해설 필수 여부를 검증
- `ExamCatalog.cs`에 `PracticeQuestions` 프로퍼티 연결, `Program.cs`에 `GET /api/practice/{roundId}` 엔드포인트 추가

### 3. 클라이언트 문제 풀기 UI 및 테스트
- `Client/original-practice.js` 작성 및 `Client/app.js`, `Client/index.html`, `ClientAssets.cs` 연동
- 연도별 필터, 전체 100문항 풀이 / 5과목별 20문항 풀이, 정답 확인 후 해설 표시, 오답 자동 오답노트 저장 및 학습 달력 1일 1회 집계 연동
- `tests/original-practice-ui.cjs` 및 `tests/CbtCrawlChecks/Program.cs` 검증 항목 추가

---

## 🐛 주요 이슈 및 해결

### 이슈 1: 대규모 문항 데이터(2,100문항)의 정합성 보장
**문제**:
- 2,100개 문항 중 중복 선택지, 과목 번호 불일치, 빈 해설 등 오류가 섞이면 풀이 화면이 깨질 수 있음

**해결 과정**:
- Python 생성기 측 `--check` 검증과 별도로, C# `OriginalPractice.InsertSeed` 및 클라이언트 `validPracticeRows`에서도 동일한 스키마·중복 선택지·과목 범위 검증을 수행하도록 다중 방어선 구성

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── OriginalPractice.cs                         # SQLite original_question 시드 검증/조회
├── Client/original-practice.js                 # 회차별 모의고사 로드·풀이 세션 UI
├── Database/original-practice.json             # 21회차 × 100문항 자체 제작 모의고사 데이터
├── tools/
│   ├── build-original-practice.py              # 생성·검증 CLI (--check)
│   └── practice-generators/                    # 5과목 생성기 및 검증 스크립트
└── tests/original-practice-ui.cjs              # 모의고사 UI 동작 검증
```

---

## 💡 배운 점

1. **생성기 + 다단계 검증 파이프라인**: Python 생성기(`--check`) → SQLite `STRICT`/`CHECK` 제약 → C# `OriginalPractice` 검증까지 이어두면 대량 콘텐츠의 품질을 자동으로 지킬 수 있음
2. **저작권·출처 경계 명확화**: 실제 기출을 복제하지 않고 독립 작성한 계산·상황 문항임을 UI와 README에 분명히 밝혀 신뢰성과 투명성을 확보함

---

## 📊 작업 통계

- **커밋 수**: 1건 (`d0e5af7`)
- **변경 파일**: 19개 파일 (`+38,060` / `-33` 라인, 생성된 `Database/original-practice.json` 35,702라인 포함)
- **추가된 API**: `GET /api/practice/{roundId}`

---

## 🎯 내일 계획

1. 회차별 모의고사 로딩 대기 시간을 줄이기 위해 브라우저 CacheStorage 캐싱, 프리페치, 서버 ETag 및 Brotli/Gzip 압축 적용
