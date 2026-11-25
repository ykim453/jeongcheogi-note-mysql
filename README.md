# 정처기 오답노트 — 로그인 없는 C# 버전

VS Code에서 편집하는 ASP.NET Core (.NET 10) 프로젝트입니다. MySQL 전환본을 바탕으로 **로그인·회원가입·계정 동기화·온라인 DB 연결을 제거한 최종본**입니다.

## 사용

공유주소: https://jeongcheogi-note-mysql.onrender.com/

- 문제, 메모, 복습 달력: 현재 브라우저 localStorage
- 가져온 사진·PDF 원본: 현재 브라우저 IndexedDB
- 다른 기기/브라우저/주소 사이 자동 동기화 없음
- 회원가입, 세션 쿠키, 계정 API, 서버에 학습 기록 저장 없음
- MySQL 서버를 설치하거나 임대할 필요 없음. Database 폴더는 이전 MySQL 설계 참고 자료이며 현재 실행에 사용하지 않음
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

Render에서 Docker Web Service, Free 인스턴스, health check `/healthz`로 배포합니다. `render.yaml`에는 데이터베이스와 유료 디스크가 없습니다. 무료 서비스의 사용 한도와 AI 공급자의 사용 한도는 각각 적용됩니다.

```sh
dotnet publish -c Release -o publish
```

GitHub: https://github.com/ykim453/jeongcheogi-note-mysql

키·비밀번호·회원 데이터·개인 학습 기록은 패키지에 포함하지 않습니다.
