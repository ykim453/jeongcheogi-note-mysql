# 정처기 오답노트 — 로그인 없는 C# 버전

VS Code에서 편집하는 ASP.NET Core (.NET 10) 프로젝트입니다. 로그인 없이 사용하며, 공개 기출 회차 목록을 SQLite에서 읽습니다.

## 사용

공유주소: https://jeongcheogi-note-mysql.onrender.com/

- 문제, 메모, 복습 달력: 현재 브라우저 localStorage
- 가져온 사진·PDF 원본: 현재 브라우저 IndexedDB
- 다른 기기/브라우저/주소 사이 자동 동기화 없음
- 회원가입, 세션 쿠키, 계정 API, 서버에 학습 기록 저장 없음
- 공개 기출 회차 목록: `Database/exam-catalog.sql`에 넣은 초기 데이터 21건을 SQLite에서 읽음
- 등록된 CBT 문항: 회차별 문항을 누르거나 문제 주소를 붙여넣으면 본문·선택지·정답을 SQLite에서 불러옴
- AI 튜터·사진/PDF 자동 변환은 서버에 GEMINI_API_KEY를 설정해야 사용 가능. 키가 없으면 저장·메모·복습 기능은 사용 가능

## 확장프로그램

`extension/README.txt`의 안내에 따라 PC Edge/Chrome에 `extension` 폴더를 한 번 설치하세요. 기출콕·CBT에서 **문제 제목 위**에 저장 버튼이 자동으로 생깁니다. 기출 사이트에서 정답을 확인한 뒤 저장하세요.

두 버전의 확장프로그램은 하나만 설치하면 됩니다. 확장프로그램 메뉴에서 저장할 사이트를 바꿀 수 있습니다. 이 패키지는 기본값이 로그인 없는 C# 사이트입니다.

스토어 등록본이 아닌 로컬 설치본입니다. 설치 폴더는 그대로 보관하고, 업데이트 후 확장프로그램 관리에서 새로고침하세요.

## 로컬 실행

.NET 10 SDK를 설치한 후 이 폴더를 VS Code로 여세요. Node.js 앱 서버와 npm 설치는 필요하지 않습니다.

```sh
dotnet restore
dotnet run --urls http://localhost:5188
```

브라우저에서 http://localhost:5188 을 여세요. 확장프로그램 기본 저장 대상은 온라인 사이트이며 로컬 주소로 자동 변경되지 않습니다.

## 배포

Render 무료 웹 서비스에서 Docker로 배포합니다. Docker 빌드가 `Database/exam-catalog.sql`로 `Database/exam-catalog.sqlite3`를 만들고 이미지에 포함합니다. 서버는 이 파일을 읽기 전용으로 엽니다. 다음 빌드에도 같은 초기 데이터가 들어갑니다. 목록을 바꾸려면 SQL 원본을 수정하고 재배포하세요.

자동 수집과 배포가 허용된 웹 문항은 `dotnet run -- --crawl-cbt Database/cbt-crawl-sources.local.json`으로 등록하세요. 설정 방법은 [문항 등록 안내](Database/README.txt)에 있습니다. 현재 배포용 문제 데이터는 비어 있습니다.

`/api/catalog`에서 SQLite에서 읽은 목록을 확인할 수 있습니다. `packagedDatabase: true`는 배포 이미지에 포함된 파일을 읽었다는 뜻입니다. `dotnet run`으로 개발할 때는 파일이 없으면 같은 SQL로 메모리 DB를 만듭니다.

```sh
dotnet publish -c Release -o publish
dotnet publish/JeongcheogiNote.dll --seed-catalog
```

GitHub: https://github.com/ykim453/jeongcheogi-note-mysql

키·비밀번호·회원 데이터·개인 학습 기록은 패키지에 포함하지 않습니다.
