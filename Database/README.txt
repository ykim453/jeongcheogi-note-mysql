exam-catalog.sql은 공개 기출 회차 목록의 SQLite 초기 데이터입니다.
배포 이미지가 이 SQL을 실행해 exam-catalog.sqlite3를 생성하고, 운영 앱은 파일을 읽기 전용으로 엽니다.
schema.sql과 setup.example.sql은 기존 MySQL 설계 참고 자료입니다. 실행에는 exam-catalog.sql만 사용합니다.
개인 학습 기록은 브라우저에 저장됩니다.

cbt-question-seed.json에는 공개 웹앱 게시가 허용되고 문항 순서까지 원출처와 대조한 자료만 넣습니다.
항목별 필드는 examRef(예: 15337), number, stem, options(순서대로 4개), answer(1~4),
sourceTitle, sourceUrl, licenseUrl입니다. 같은 회차·문항은 한 번만 등록합니다. 값은 배포 빌드에서 검증됩니다.
허용 범위와 출처를 명시할 수 있는 텍스트 문항만 지원합니다. 표·그림이 필요한 문항은 별도로 처리합니다.
현재 등록 문항은 없습니다. 운영 화면은 등록되지 않은 문항의 CBT 원문 링크를 보여줍니다.
