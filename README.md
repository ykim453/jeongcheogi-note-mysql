# 정처기 오답노트 — 로그인 없는 C# 버전

VS Code에서 편집하는 ASP.NET Core (.NET 10) 프로젝트입니다. SQLite의 회차 목록과 자체 제작 문제를 빌드할 때 정적 파일로 내보냅니다. 로그인 없이 사용하는 화면·문제·채점은 정적 사이트에서 실행되고, AI와 파일 분석만 기존 API 서버를 사용합니다.

## 빠른 접속 주소

https://jeongcheogi-study.onrender.com/#library

- 무료 Render Static Site가 HTML·JavaScript·문제 JSON을 CDN에서 제공합니다. 문제 풀기·메모·복습은 API 서버가 쉬고 있어도 사용할 수 있습니다.
- AI 질문이나 사진/PDF 분석을 시작할 때만 기존 API에 연결합니다. 이 기능의 첫 연결에는 서버가 깨어나는 대기가 남을 수 있습니다.
- 주소별 브라우저 저장소는 서로 다릅니다. 새 사이트의 **이전 주소 기록 가져오기** 또는 기존 사이트의 **빠른 사이트로 기록 옮기기**를 누르면 문제·메모·복습 기록·초기화 백업·저장한 원본 파일을 가져옵니다. 기존 주소의 기록은 삭제하지 않습니다. 기존에 공부한 브라우저에서 실행하세요.
- 기존 주소 `https://jeongcheogi-note-mysql.onrender.com/`도 유지합니다.

정적 배포 명령은 `bash tools/build-static.sh`, 게시 폴더는 `dist-static`입니다. .NET 10 SDK가 없으면 공식 설치 스크립트로 임시 설치하며, 저장소의 설정 파일이나 비밀키는 내보내지 않습니다. `render.yaml`에 정적 파일 캐시·보안 헤더와 AI API 전달 경로가 정의되어 있습니다.

## 자체 제작 모의고사

- 2020~2026년 21개 회차 분류에 총 2,100문항을 제공합니다. 회차당 100문항, 5과목별 20문항입니다.
- **실제 해당 연도·회차의 기출 또는 복원문제가 아닙니다.** 100개 개념·계산 유형을 바탕으로 회차마다 조건, 데이터, 코드와 상황을 바꿔 독립 작성한 연습 자료입니다. 과거 시험의 출제 비중이나 난이도를 재현한다고 주장하지 않습니다.
- 학습 자료에서 회차 또는 과목을 누르면 설치나 문제 가져오기 없이 바로 풀이가 시작됩니다. 정답 확인 후 해설이 나오며, 오답은 오답노트에 저장됩니다.
- `복습에 추가` 또는 오답노트에 저장된 문제에서 정답 확인을 누르면 기존 학습 달력에 하루 한 번 기록됩니다. 단순 열람·선택·메모 저장은 복습 수를 늘리지 않습니다.
- 문항은 `Database/original-practice.json`에서 SQLite의 `original_question` 테이블로 들어갑니다. 정적 사이트는 빌드 시 내보낸 회차별 JSON을 사용하며, 기존 웹 서버는 `/api/practice/{roundId}`로 제공합니다.
- 학습 기록과 메모는 개인 브라우저에만 저장합니다. 서버에는 공통 문제 데이터만 있습니다.

생성·검증(Python 표준 라이브러리만 필요):

```sh
python tools/build-original-practice.py
python tools/build-original-practice.py --check
dotnet run --project tests/CbtCrawlChecks -c Release
```

자동 생성기는 검증 가능한 계산 결과와 직접 작성한 상황 문항만 사용하며, 외부 기출문제 수집을 하지 않습니다. 실제 기출 링크는 학습 자료 하단에 별도로 유지합니다.

## 문제 로딩

- 한번 불러온 회차는 브라우저의 CacheStorage에 보관하므로 새로고침 후에도 같은 버전의 문제를 다시 다운로드하지 않습니다. 문제 데이터는 개인 학습 기록과 별도로 관리하며, 내용이 바뀌면 자동으로 새 버전을 받습니다.
- 목록의 첫 회차와 마우스·키보드로 선택하려는 회차를 미리 가져옵니다. 데이터 절약 모드와 느린 모바일 연결에서는 미리 받지 않습니다. 미리 받기는 학습 기록에 포함되지 않습니다.
- 공개 문제와 스크립트에만 버전별 HTTP 캐시와 압축을 적용합니다. 메모·AI 요청을 이 캐시에 저장하지 않습니다. 브라우저 캐시를 사용할 수 없어도 온라인 풀이는 가능합니다.
- 새 정적 주소의 화면과 회차별 문제는 API 서버 시작을 기다리지 않습니다. 기존 웹 서버 주소로 직접 접속하거나 AI·파일 분석을 처음 실행할 때는 서버 시작을 기다릴 수 있습니다.

## 사용

공유주소: https://jeongcheogi-study.onrender.com/

- [예시 문제로 시연하기](https://jeongcheogi-study.onrender.com/#demo): 직접 만든 5문제로 채점 결과와 오답 재풀이를 체험합니다. 시연 결과는 학습 기록에 저장하지 않습니다.
- 친구에게는 하단의 `앱 주소 복사`와 문제 화면의 `원문 링크 복사`로 링크를 공유합니다. 문항·메모·학습 기록은 각자 브라우저에 저장됩니다.
- 문제, 메모, 복습 달력: 현재 브라우저 localStorage
- 가져온 사진·PDF 원본: 현재 브라우저 IndexedDB
- 다른 기기/브라우저/주소 사이 자동 동기화 없음
- 회원가입, 세션 쿠키, 계정 API, 서버에 학습 기록 저장 없음
- 공개 기출 회차 목록: `Database/exam-catalog.sql`에 넣은 초기 데이터 21건을 SQLite에서 읽음
- 등록된 CBT 문항: 기출 자료의 `CBT 문제 추가`에서 문제 주소를 붙여넣으면 SQLite 또는 등록한 웹 출처에서 본문·선택지·정답을 불러옴
- AI 튜터·사진/PDF 자동 변환은 서버에 GEMINI_API_KEY를 설정해야 사용 가능. 키가 없으면 저장·메모·복습 기능은 사용 가능

## 로컬 실행

.NET 10 SDK를 설치한 후 이 폴더를 VS Code로 여세요. Node.js 앱 서버와 npm 설치는 필요하지 않습니다.

```sh
dotnet restore
dotnet run --urls http://localhost:5188
```

브라우저에서 http://localhost:5188 을 여세요.

## 배포

화면과 문제는 무료 Render Static Site로 배포합니다. API는 기존 무료 웹 서비스에서 Docker로 배포합니다. Docker 빌드가 `Database/exam-catalog.sql`로 `Database/exam-catalog.sqlite3`를 만들고 이미지에 포함합니다. 서버는 이 파일을 읽기 전용으로 엽니다. 다음 빌드에도 같은 초기 데이터가 들어갑니다. 목록을 바꾸려면 SQL 원본을 수정하고 재배포하세요.

자동 수집과 배포가 허용된 웹 문항을 실시간으로 불러오려면 환경 변수 `CBT_LIVE_SOURCES_JSON`에 출처를 설정하세요. `dotnet run -- --crawl-cbt Database/cbt-crawl-sources.local.json`으로 배포용 SQLite 데이터를 미리 만들어 둘 수도 있습니다. 자세한 설정은 [문항 등록 안내](Database/README.txt)에 있습니다.

`/api/catalog`에서 SQLite에서 읽은 목록을 확인할 수 있습니다. `packagedDatabase: true`는 배포 이미지에 포함된 파일을 읽었다는 뜻입니다. `dotnet run`으로 개발할 때는 파일이 없으면 같은 SQL로 메모리 DB를 만듭니다.

```sh
dotnet publish -c Release -o publish
dotnet publish/JeongcheogiNote.dll --seed-catalog
```

GitHub: https://github.com/ykim453/jeongcheogi-note-mysql

키·비밀번호·회원 데이터·개인 학습 기록은 패키지에 포함하지 않습니다.
