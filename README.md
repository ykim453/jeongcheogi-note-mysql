# 정처기 오답노트 — VS Code + MySQL

최종 오답노트 화면과 기능을 C# ASP.NET Core + MySQL로 옮긴 독립 프로젝트입니다. VS Code에서 열어 실행하며 Node.js, npm, Supabase는 필요하지 않습니다.

## 구성

| 역할 | 사용 기술 |
| --- | --- |
| 개발 도구 | Visual Studio Code, C# Dev Kit |
| 화면 | HTML, CSS, 브라우저 JavaScript |
| 서버 | C# / ASP.NET Core / .NET 10 |
| 계정·학습 기록·첨부 파일 | MySQL 8.0 이상 |
| AI 튜터·사진/PDF 변환 | 서버에서 Gemini API 호출 |
| 온라인 배포 | Render Docker Web Service + MySQL 서버 |

JavaScript는 브라우저 화면에서만 사용합니다. 서버 실행과 빌드는 `dotnet`으로 처리합니다.

## 유지한 기능

- 아이디·비밀번호 가입과 로그인, 계정별 자동 저장 및 기기 간 동기화
- 비로그인 브라우저 저장, 필요할 때 계정으로 브라우저 기록 가져오기
- 기출 자료, 과목별 복습 대기·완료 목록, 메모, 문제 삭제와 취소
- 정답 확인을 누른 복습 문제만 집계, 한국 시간 기준 같은 문제는 하루 한 번 집계
- 2030년까지 월별 학습 달력과 과목별 기록
- AI 튜터 확대·축소, 빠른 질문, Enter 전송 / Shift+Enter 줄바꿈
- 사진·PDF에서 객관식 문제 추출, 원본 첨부 파일 보관

기존 서비스의 계정·비밀번호·학습 데이터가 이 새 MySQL 데이터베이스로 자동 이전되지는 않습니다. 기존 서비스는 별도로 유지됩니다. 제공 파일에는 개인 기록과 실제 비밀 키가 없습니다.

## VS Code에서 실행

1. .NET 10 SDK, MySQL 8.0 이상, VS Code의 C# Dev Kit을 설치합니다.
2. 이 폴더를 VS Code로 엽니다.
3. MySQL에 이 앱 전용 데이터베이스와 사용자를 만듭니다. `Database/setup.example.sql`을 참고하세요.
4. VS Code 터미널에서 연결 정보를 로컬 User Secrets에 저장합니다.

```powershell
dotnet user-secrets set "ConnectionStrings:MySql" "Server=127.0.0.1;Port=3306;Database=jeongcheogi_note;User ID=jeongcheogi_app;Password=직접설정한암호;SslMode=None"
dotnet user-secrets set "GEMINI_API_KEY" "직접발급한키"
dotnet restore --locked-mode
dotnet run
```

`http://127.0.0.1:5080`을 엽니다. 테이블은 앱 시작 시 자동 생성됩니다. `SslMode=None`은 같은 PC에서 개발할 때의 예시입니다. 외부 MySQL 연결에는 인증서 검증을 사용하는 설정을 적용하세요.

User Secrets는 Git에 포함되지 않는 개발용 설정 저장소이며 암호화된 금고는 아닙니다. 배포에는 Render의 환경 변수를 사용합니다. API 키가 없으면 일반 문제 풀이·메모는 사용할 수 있지만 AI 튜터와 파일 자동 변환은 사용할 수 없습니다.

## Render 배포

`render.yaml`은 무료 Docker 웹 서비스의 배포 설정입니다. MySQL 서버는 별도로 필요합니다. GitHub의 이 저장소를 Render에 연결하고 다음 환경 변수를 입력합니다.

| 환경 변수 | 값 |
| --- | --- |
| `MYSQL_HOST` | MySQL 호스트 |
| `MYSQL_PORT` | 기본 3306 |
| `MYSQL_DATABASE` | 앱 전용 DB 이름 |
| `MYSQL_USER` | 앱 전용 DB 사용자 |
| `MYSQL_PASSWORD` | DB 사용자 비밀번호 |
| `MYSQL_SSL_MODE` | 외부 DB는 `VerifyFull` |
| `MYSQL_SSL_CA` | 필요한 경우 Render Secret File의 CA 인증서 경로 |
| `GEMINI_API_KEY` | Gemini API 키 |
| `GEMINI_MODEL` | 기본 `gemini-3.5-flash-lite`, 계정에서 사용 가능한 모델로 변경 가능 |
| `PUBLIC_ORIGIN` | 사용자 지정 도메인을 쓸 때 HTTPS 주소. 기본 Render 주소는 자동 인식 |

Render 내부에 MySQL까지 만드는 선택 구성은 `deploy/render-with-mysql.yaml`입니다. 이 구성은 유료 Private Service와 영구 디스크를 생성하므로 요금을 확인한 후 적용해야 합니다. MySQL 포트는 외부에 공개하지 않습니다. 데이터는 `/var/lib/mysql` 영구 디스크에 저장해야 하며 배포 컨테이너의 임시 파일시스템에만 보관하면 안 됩니다.

상태 확인: `/healthz`는 웹 서버, `/readyz`는 MySQL 연결 상태입니다. 온라인 배포 완료는 `/readyz` 성공 및 로그인·저장 확인까지를 뜻합니다.

## 검증

실제 MySQL 8.4에서 계정·동기화·접근 격리·파일 보관 등 27개 검증을 통과했습니다. Gemini 응답/오류·추출 데이터 검증은 모의 공급자 응답으로 11개를 확인했습니다. 실제 Gemini 호출은 배포 환경의 API 키와 모델 접근 권한에 따라 별도 확인이 필요합니다.

```powershell
dotnet build -c Release
dotnet run --project tests/AiChecks -- .
pwsh -File tests/Verify.ps1
```

`Verify.ps1`은 실행 중인 로컬 앱과 폐기 가능한 테스트 DB를 사용해야 합니다. 임시 테스트 계정을 생성합니다. 운영 데이터베이스에는 실행하지 마세요.

## 데이터와 보안

비밀번호는 ASP.NET Identity의 PBKDF2 해시로 저장하고, 로그인 토큰 원문은 DB에 저장하지 않습니다. 세션 쿠키는 운영 HTTPS에서 Secure·HttpOnly·SameSite=Lax입니다. 계정별 데이터 조회와 수정에 소유자를 확인하고, 저장 버전 충돌 시 병합하며 초기화 세대로 오래된 기기의 복원을 막습니다.

아이디·비밀번호의 최소 글자 수는 강제하지 않습니다. 요청 크기 제한과 서버 요청 제한은 적용됩니다. 원본 파일은 하나당 8 MB, 계정당 100 MB까지 저장합니다. DB 파일 용량과 백업 정책은 호스팅에 맞춰 관리하세요.

## 주요 파일

- `Client/`: 최종 UI 및 브라우저 동기화
- `Program.cs`: 서버 경로·요청 제한·보안 헤더
- `AccountService.cs`: 아이디 로그인과 세션
- `NotebookDatabase.cs`, `Database/schema.sql`: MySQL 저장 및 계정별 격리
- `AiService.cs`: AI 튜터 및 문서 추출
- `Dockerfile`, `render.yaml`: 배포 설정
- `.vscode/`: VS Code 빌드·실행 설정

GitHub: https://github.com/ykim453/jeongcheogi-note-mysql
