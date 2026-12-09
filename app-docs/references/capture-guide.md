# Capture guide — 샘플 데이터와 화면 캡처

## 1. 스택 → 캡처 방법

소스를 읽어 판단(package.json · *.csproj · Cargo.toml · pubspec.yaml · app.json 등).

| 앱 종류 | 단서 | 방법 |
|---|---|---|
| 웹 앱 · SPA · 정적 페이지 | vite · next · webpack · index.html | `capture.mjs` (CDP). dev 서버를 띄우고 `url: http://localhost:<port>/…` 또는 `capture.base_url` |
| Tauri · Electron · WebView2 앱의 화면 | tauri.conf.json · electron · src-tauri | 프런트엔드를 dev 서버(브라우저)로 띄워 CDP. **네이티브 API 호출이 있으면** 개발용 가짜(mock) 또는 앱의 웹 모드 필요 → 안 되면 아래 데스크톱 방식 |
| Windows 데스크톱(WPF · WinForms · WinUI · Win32 · 실행 중인 Tauri/Electron 창) | *.csproj UseWPF · *.xaml · .exe | `screens/<id>.yml` 에 `capture.kind: window` → PowerShell + UI Automation 이 창을 찍고 컨트롤 위치를 찾음. `--list` 로 컨트롤 이름 · id 목록 확인 |
| macOS · Linux 데스크톱 | | `screencapture -l <windowid>` · `gnome-screenshot -w` 등으로 찍고 `regions` 에 `rect` 직접 지정 |
| 모바일(React Native · Expo · Flutter · 네이티브) | app.json · android/ · ios/ | 에뮬레이터 · 시뮬레이터: `adb exec-out screencap -p > x.png`, `xcrun simctl io booted screenshot x.png` → `rect` 직접 지정. Expo 웹 빌드가 되면 CDP + 모바일 viewport(예: 390×844, scale 2) |
| 게임 엔진 | Godot · Unity | 엔진의 스크린샷 기능 또는 창 캡처 + `rect` 직접 |
| CLI | | 화면 대신 터미널 출력 코드 블록. 필요하면 터미널 창 캡처 |

어느 방법도 안 되면 **사용자에게 캡처를 부탁**하고(어떤 상태의 어떤 화면인지 목록으로), 받은 이미지에 `rect` 를 지정. 사용자에게 어떤 방법으로 했는지 알림.

## 2. 샘플 데이터

- 앱 개발 과정의 시드 · 픽스처 · 데모 모드를 먼저 찾음(seed 스크립트, fixtures/, demo 플래그, storybook).
- 없으면 **사용자와 함께** 만듦: 화면마다 필요한 최소 데이터(목록은 6~12건, 상태가 고루 섞이게), 가상 인물 이름 · example.com 메일 · 그럴듯하지만 가짜인 값. 만든 데이터와 넣는 방법을 `.progress.md` 에 적어 다음 캡처에서 재현 가능하게.
- 실제 고객 데이터 · 실존 인물 · 실제 계정은 쓰지 않음. 앱이 실제 데이터 폴더를 쓰면 **임시 폴더 · 별도 프로필**로 띄움(실제 데이터를 덮어쓰지 않게).
- 날짜가 보이면 문서 기준일에 맞춤(오래돼 보이지 않게).

## 3. screens/<id>.yml 쓰는 요령

- id = 화면 이름(kebab-case). 상태가 다르면 다른 id: `task-list`, `task-list-empty`, `add-task`.
- 웹: 영역은 **안정적인 셀렉터**(data-* · id · aria-label). 클래스 이름이 해시면 `text:` 로. 셀렉터가 없으면 앱에 `data-doc` 속성을 넣자고 제안할 수 있음(사용자 확인).
- viewport 는 실제 사용 크기(데스크톱 1280×800 전후). 문서 폭에서 글자가 읽히게 너무 크게 잡지 않음 — 1440 넘으면 `clip` 으로 부분을 찍음.
- 대화상자 · 메뉴는 `steps` 로 열고 `clip` 으로 둘레만.
- 데스크톱: `process`(프로세스 이름) · `title`(창 제목 일부) · `launch`(없으면 실행). 영역은 `automationId` → `name` → `className`/`controlType` 순으로 안정적. `--list` 결과(`<id>.elements.json`)에서 고르고, 그 파일은 커밋하지 않음.

## 4. 찍은 뒤 확인 (체크포인트 2)

1. 모든 이미지를 직접 열어 봄: 상태가 의도대로인지, 번호 영역이 맞는 곳을 감싸는지(빌드 후 `verify.mjs --shots` 로 겹쳐 그린 결과까지).
2. 사용자에게 보여 줄 **민감 정보 확인 목록**: 실명 · 메일 · 전화 · 내부 주소 · 토큰 · 다른 사람의 파일 이름 등 이미지에 보이는 것. 자동 판독이 안 되므로 직접 보고 적음.
3. 크기: 화면 하나 100~300KB 가 적당(WebP). 결과 HTML 이 15MB 를 넘으면 빌드가 경고.
