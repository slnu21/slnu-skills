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

### 브라우저 저장소에 시드 넣기 (서버 없는 웹 앱)

로컬 저장소(localStorage · IndexedDB)만 쓰는 앱은 캡처 단계에서 가짜 데이터를 넣고 다시 불러옴. 화면마다 새 컨텍스트로 시작하므로(저장소가 비어 있음) 시드는 화면마다 넣음 — 공용 파일로 두고 `script:` 로 부름.

```js
// screens/seed/tasks.js — 날짜는 캡처하는 날 기준으로 계산해 늘 「최근」처럼 보이게
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
localStorage.setItem("app:v1", JSON.stringify({ tasks: [
  { title: "메인 배너 시안", owner: "김하늘", due: day(-3) },
  { title: "아이콘 세트 정리", owner: "이도윤", due: day(-6) }
]}));
```
```yaml
capture:
  url: http://localhost:5173/
  steps: [ { script: ./seed/tasks.js }, { reload: true }, { waitFor: "[data-doc=list]" } ]
```

IndexedDB 는 `script` 안에서 `indexedDB.open` → put 을 Promise 로 감싸 끝날 때까지 기다리게 함(마지막 식이 Promise 면 캡처가 기다림).

## 3. screens/<id>.yml 쓰는 요령

- id = 화면 이름(kebab-case). 상태가 다르면 다른 id: `task-list`, `task-list-empty`, `add-task`.
- 웹: 영역은 **안정적인 셀렉터**(data-* · id · aria-label). 클래스 이름이 해시면 `text:` 로. 셀렉터가 없으면 앱에 `data-doc` 속성을 넣자고 제안할 수 있음(사용자 확인).
- **크기 감각**: 문서 본문 칸은 넓은 창에서 약 620~880px. 1280 폭 전체 화면을 넣으면 앱 글자가 절반 크기로 보임 → 전체 모습 한 장 + 부분은 `clip` 으로 따로. 작은 부분 캡처는 원래 크기로 보이므로(키우지 않음) `scale: 2` 로 찍어 선명하게. 그림을 누르면 크게 보기가 열림.
- 휴대폰 앱 · 모바일 웹: `viewport: [390, 844]`, `scale: 2`, `device: { mobile: true }`(UA 로 기기를 가르는 앱은 `user_agent` 도). 세로로 긴 화면은 넓은 창에서 그림 왼쪽 · 설명 오른쪽으로 놓임. 화면 길이가 들쭉날쭉하면 `viewport: [390, auto]`.
- 대화상자 · 메뉴는 `steps` 로 열고 `clip` 으로 둘레만. 번호 원이 들어갈 자리가 필요하면 `clip_margin: 32`.
- 광고 · 배너 · 개발 서버 주소처럼 고객 문서에 나오면 안 되는 것이 찍히면 viewport 를 바꾸거나 `eval` 로 숨김(`document.querySelector('.ad').remove()`).
- 데스크톱: `process`(프로세스 이름) · `title`(창 제목 일부) · `launch`(없으면 실행). 영역은 `automationId` → `name` → `className`/`controlType` 순으로 안정적. `--list` 결과(`<id>.elements.json`)에서 고르고, 그 파일은 커밋하지 않음.

## 4. 찍은 뒤 확인 (체크포인트 2)

1. 모든 이미지를 직접 열어 봄: 상태가 의도대로인지, 번호 영역이 맞는 곳을 감싸는지(빌드 후 `verify.mjs --shots` 로 겹쳐 그린 결과까지).
2. 사용자에게 보여 줄 **민감 정보 확인 목록**: 실명 · 메일 · 전화 · 내부 주소 · 토큰 · 다른 사람의 파일 이름 등 이미지에 보이는 것. 자동 판독이 안 되므로 직접 보고 적음.
3. 크기: 화면 하나 100~300KB 가 적당(WebP). 결과 HTML 이 15MB 를 넘으면 빌드가 경고.
