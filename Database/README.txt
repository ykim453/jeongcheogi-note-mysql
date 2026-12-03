exam-catalog.sql은 공개 기출 회차 목록의 SQLite 초기 데이터입니다.
배포 이미지가 이 SQL을 실행해 exam-catalog.sqlite3를 생성하고, 운영 앱은 파일을 읽기 전용으로 엽니다.
schema.sql과 setup.example.sql은 기존 MySQL 설계 참고 자료입니다. 실행에는 exam-catalog.sql만 사용합니다.
개인 학습 기록은 브라우저에 저장됩니다.

cbt-question-seed.json에는 공개 웹앱 게시가 허용되고 문항 순서까지 원출처와 대조한 자료만 넣습니다.
항목별 필드는 examRef(예: 15337), number, stem, options(순서대로 4개), answer(1~4),
sourceTitle, sourceUrl, licenseUrl입니다. 같은 회차·문항은 한 번만 등록합니다. 값은 배포 빌드에서 검증됩니다.
허용 범위와 출처를 명시할 수 있는 텍스트 문항만 지원합니다. 표·그림이 필요한 문항은 별도로 처리합니다.
기본 데이터에 등록된 문항은 없습니다.

주소를 붙여넣을 때 웹 원본에서 불러오기

cbt-crawl-sources.example.json과 같은 형식으로 출처와 문항을 설정하고
설정 JSON 전체를 서버 환경 변수 CBT_LIVE_SOURCES_JSON에 입력합니다.
자동 수집과 앱 게시가 허용된 문항 페이지 URL 및 이용 조건을 등록합니다.
이용자가 CBT 개별 문항 주소를 넣으면 서버는 회차 ID와 번호로 등록된 출처를 찾아
본문·선택지·정답을 읽습니다. 먼저 SQLite에 있는 문항을 확인하고,
등록 출처에서 새로 읽은 문항은 메모리에 15분간 보관합니다.
출처 주소가 등록되지 않았거나 접속이 지연되면 CBT 원문 링크를 표시합니다.
/api/catalog의 liveQuestionCount에서 실시간 조회 대상 수를 확인할 수 있습니다.

웹 원본에서 미리 등록하기

1. cbt-crawl-sources.example.json을 cbt-crawl-sources.local.json으로 복사합니다.
2. 자동 수집과 배포가 허용된 공개 HTTPS 문항 주소, 출처, 이용 조건 링크를 입력합니다.
   examRef와 number는 원본과 대조한 CBT 회차 ID와 문항 번호로 설정합니다.
   회차 ID는 exam-catalog.sql에서도 확인할 수 있습니다.
3. 각 페이지에서 stemSelector는 본문 하나, choiceSelector는 표시 순서대로 선택지 네 개를 선택합니다.
   answerSelector는 정답 선택지 또는 그 안의 표시 하나를 선택하거나, 번호(1~4 또는 ①~④) 하나를 선택합니다.
   문항을 서버가 HTML에 포함해서 보내는 텍스트 페이지를 지원합니다.
4. 프로젝트 루트에서 아래 명령을 실행합니다.

   dotnet run -- --crawl-cbt Database/cbt-crawl-sources.local.json

문항은 한 번에 한 페이지씩 읽습니다. 전부 확인되면 같은 회차와 번호의 문항을 갱신하고
다른 문항을 보존합니다. 중간에 실패하면 기존 JSON을 그대로 유지합니다.
다음 앱 시작 또는 배포 때 JSON을 SQLite로 읽습니다. 배포 이미지의 SQLite는 빌드 시 갱신합니다.
사용자가 기출 자료의 CBT 문제 추가에서 CBT 개별 문항 주소를 붙여넣으면
등록된 문항을 앱에서 바로 열 수 있습니다.
