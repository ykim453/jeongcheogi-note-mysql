# DAY 2 개발일지 - SQLite 시드 DB 기반 기출 회차 카탈로그 구축

**날짜**: 2026년 11월 27일  
**목표**: 클라이언트 스크립트에 흩어져 있던 기출 회차 목록을 SQLite 시드 데이터베이스로 통합하고, 배포 이미지에 읽기 전용 DB를 패키징

---

## 📋 오늘의 목표

1. `Microsoft.Data.Sqlite` 패키지 도입 및 `Database/exam-catalog.sql` 스키마·초기 데이터 작성
2. `ExamCatalog.cs` 구현 (패키징된 SQLite 읽기 전용 로드 / 개발 환경 메모리 DB 폴백)
3. `--seed-catalog` CLI 명령 및 `Dockerfile` 빌드 단계 통합
4. `/api/catalog` 엔드포인트 및 클라이언트 번들 주입 연동

---

## ✅ 완료 작업

### 1. SQLite 카탈로그 스키마 및 초기 데이터 구성 (`2458cae`)
- `JeongcheogiNote.csproj`에 `Microsoft.Data.Sqlite` 패키지 추가
- `Database/exam-catalog.sql` 작성: `exam_round` 테이블(`STRICT` 모드, `CHECK` 제약) 및 2020~2026년 21개 공개 기출 회차 초기 데이터 삽입
- `Database/README.txt`에 SQLite 시드 생성 및 읽기 전용 운영 방식 안내 추가

### 2. `ExamCatalog.cs` 및 패키징 자동화 구현
- `ExamCatalog.CreatePackagedDatabase(root)` 구현: 임시 파일(`.building`)에 트랜잭션으로 시드를 생성한 뒤 `File.Move(..., overwrite: true)`로 원자적 교체
- 앱 실행 시 `Database/exam-catalog.sqlite3`가 존재하면 `SqliteOpenMode.ReadOnly`로 열고, 로컬 개발 시 파일이 없으면 `:memory:` DB에 동일 SQL을 적용
- `Program.cs`에 `--seed-catalog` 인자 처리 및 `GET /api/catalog` 엔드포인트(`database`, `packagedDatabase`, `total`, `rounds`) 추가
- `Dockerfile`에 `RUN dotnet /app/publish/JeongcheogiNote.dll --seed-catalog` 단계 추가

### 3. 클라이언트 카탈로그 데이터 주입 전환
- `Client/catalog.js`의 정적 배열을 제거하고 `ClientAssets.cs`가 `ExamCatalog.Rounds`를 직렬화해 클라이언트에 주입하도록 변경

---

## 🐛 주요 이슈 및 해결

### 이슈 1: 배포 환경과 로컬 개발 환경의 SQLite 파일 유무 차이
**문제**:
- Docker 이미지에는 빌드 시 생성한 `exam-catalog.sqlite3`가 포함되지만, 로컬에서 `dotnet run`을 바로 실행하면 해당 파일이 없을 수 있음

**해결 과정**:
- `ExamCatalog` 생성자에서 파일 존재 여부를 확인해 있으면 읽기 전용으로 열고, 없으면 `:memory:` DB에 `exam-catalog.sql`을 실행하도록 폴백 처리
- `/api/catalog` 응답에 `packagedDatabase` 불리언 값을 노출해 배포 상태를 즉시 확인할 수 있게 함

---

## 📝 코드 구조

```text
jeongcheogi-note-mysql/
├── ExamCatalog.cs              # SQLite 읽기 전용 로드, 메모리 폴백, 시드 생성
├── Database/
│   ├── exam-catalog.sql        # exam_round 테이블 및 21개 회차 시드 SQL
│   └── README.txt              # SQLite 운영 및 시드 안내
├── Program.cs                  # --seed-catalog CLI 및 GET /api/catalog
└── Dockerfile                  # publish 후 --seed-catalog 실행
```

---

## 💡 배운 점

1. **읽기 전용 패키징 DB 패턴**: 자주 바뀌지 않는 카탈로그 데이터는 빌드 시점에 SQLite 파일로 만들어 읽기 전용으로 열면 외부 DB 서버 없이도 정합성과 재현성을 확보할 수 있음
2. **원자적 파일 교체**: `.building` 임시 파일에 쓰기를 마친 뒤 `File.Move`로 교체하면 빌드 중단 시 깨진 DB 파일이 남지 않음

---

## 📊 작업 통계

- **커밋 수**: 1건 (`2458cae`)
- **변경 파일**: 11개 파일 (`+207` / `-31` 라인)
- **추가된 API**: `GET /api/catalog`

---

## 🎯 내일 계획

1. 브라우저 확장 없이도 웹에서 CBT 문항을 추가할 수 있는 붙여넣기 UI 구현
2. 허용된 라이선스 문항을 SQLite `cbt_question` 테이블에서 조회하는 API 추가
