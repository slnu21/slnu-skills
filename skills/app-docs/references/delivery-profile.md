# Delivery profile — 납품 프로필 (고객 양식 · 로고)

목적: 한 회사가 여러 고객사에 문서를 납품할 때, **우리 회사 양식 하나 + 고객사 양식 여럿**을 보관함에 등록해 두고 책마다 골라 씀. 프로필만 바꿔 끼우면 결과물의 색 · 글꼴 · 로고(고객 CI · 수행사) · 보안 표시가 함께 바뀜. 원본 md 는 그대로.

반영되는 곳:
- **웹북(HTML)** — 상단 왼쪽 로고, 오른쪽 보안 표시 · 초안 · 「수행 [우리 회사 로고]」, 표지 아래 사업 · 발주 · 수행 · 보안 등급 줄, 디자인 토큰(표 머리 색 포함).
- **PDF(`export.mjs`)** — 표지 · 문서 정보 · 결재 · 개정 이력 · 목차(쪽 번호) · 머리말/꼬리말 · 문서번호 · 초안 워터마크, 산출물(파트 묶음)마다 파일 하나. 6장.
- **XLSX(`export.mjs --format xlsx`)** — 표 중심 산출물(요구사항 · 테이블 정의 · 인터페이스 목록 …). 표지 시트 · 개정 이력 시트 · 표가 있는 페이지마다 시트. 7장.
- **DOCX · HWPX(· HWP)(`--format docx,hwpx,hwp`)** — 고객이 고쳐 쓸 수 있는 편집 문서. PDF 와 같은 표지 · 앞쪽 지면 · 머리말/꼬리말에 본문(화면 그림 · 도식 · 표 · 콜아웃 · 코드). 고객 양식(.dotx · .hwpx)이 있으면 그 양식의 스타일 · 표지 · 머리말을 그대로 씀. 8장.

## 1. 보관함

```
<보관함>/
  dodam/              우리 회사(role: vendor) — 보관함에 하나
    profile.yml
    logo.svg  logo-dark.svg
  gaon/               고객사(role: customer, extends: dodam)
    profile.yml
    ci.svg  ci-dark.svg
    가온시_산출물_표준양식.dotx      (받은 양식 — 나중 단계의 DOCX · HWPX 내보내기가 씀)
```

- 위치(앞이 우선): 빌드 옵션 `--profiles <폴더>` → book.yml `delivery.profiles_dir`(책 기준 상대 경로) → 환경 변수 `APP_DOCS_PROFILES` → `~/.app-docs/profiles`.
- **팀 공유**: 사내 공유 폴더나 사내 git 저장소를 `APP_DOCS_PROFILES` 로 가리키면 팀 전체가 같은 양식을 씀.
- **고객 자산은 고객 것**: 고객 로고 · 양식은 공개 저장소 · 스킬 폴더에 넣지 않음. 앱 저장소에 넣을 때도 그 저장소가 비공개인지 확인. 결과 HTML 에는 그림(data URI)만 들어가고 보관함 경로는 남지 않음.

## 2. profile.yml

바꿀 값만 적음. 고객 프로필은 `extends` 로 우리 회사 프로필 위에 덮음 → 병합 순서(뒤가 이김): **기본 테마 → 조직 테마(book.yml theme.extends) → 우리 회사 → 고객 → book.yml theme 에 직접 적은 값**. 고객 색이 조직 테마를 이김.

```yaml
id: gaon                        # 폴더 이름과 같아야 함(영문 소문자 · 숫자 · -)
role: customer                  # vendor(우리 회사) | customer(고객사)
extends: dodam                  # 보관함의 프로필 이름(경로 아님)
name: { ko: 가온시청, en: Gaon City Hall }
short: 가온시청                  # (선택) 좁은 곳에 쓰는 짧은 이름
logo: { light: ./ci.svg, dark: ./ci-dark.svg }   # 또는 ./ci.svg 하나
theme:                          # source-format.md 7장과 같은 형식
  color: { brand: "#163d7a", brand-soft: "#e6edf8", table-head: "#163d7a", on-table-head: "#ffffff" }
  dark:  { brand: "#8fb0ea", brand-soft: "#1b2a45", table-head: "#1b2a45", on-table-head: "#e6edf8" }
  font:  { body: { family: "맑은 고딕", source: system } }
security: { label: 대외비, color: "#c00000" }    # 보안 표시. 없으면 label: 사내 한정 같은 꼬리표도 가능
date: "YYYY. MM. DD."           # (보관 — 내보내기 단계에서 씀)
number: "GAON-{project}-{phase}-{doc}-{seq:02}"  # 문서번호 규칙(보관)
```

- `name` · `short` · `logo` 는 병합하지 않고 그 프로필 것만 씀. 고객 로고 = 체인에서 가장 가까운 `customer`, 수행사 로고 = 가장 가까운 `vendor`.
- 로고는 **SVG** 가 가장 좋음. PNG 는 투명 배경 · 세로 240px 이상. 어두운 바탕에서 안 보이는 로고면 `dark` 판을 따로 둠(웹북 밝기 전환 때 바뀜).
- 고객 브랜드색이 흰 바탕 글자로 명암비가 모자라면(빌드 경고) 글자용으로 쓰는 `brand` 는 더 진한 값을, 띠 · 표 머리 같은 면에는 원래 색을 씀(`table-head`).
- 고객 전용 글꼴을 `source: file` 로 넣을 때는 **웹 문서 내장(임베딩)이 허용되는 라이선스**인지 확인(`license` 항목). 모르면 `source: system`.

## 3. 책에서 고르기

```yaml
# book.yml
delivery:
  profile: gaon                 # 보관함 이름
  # profiles_dir: ../../brand-profiles   # (선택) 팀 보관함이 저장소 안에 있을 때
  project: { name: 가온시 통합 예약 시스템 구축 사업, code: RSV }
  status: draft                 # draft 면 상단에 「초안」
```

빌드 때 바꿔 끼우기 — 같은 제품을 여러 고객에게 낼 때 원본 하나로:

```
node ${CLAUDE_SKILL_DIR}/scripts/build.mjs <book> --profile solbit        # 다른 고객
node ${CLAUDE_SKILL_DIR}/scripts/build.mjs <book> --profile none          # 프로필 없이
```

웹북 상단 왼쪽 로고는 **고객 CI → 제품 로고(book.yml logo) → 우리 회사 로고 → 제품 이름 첫 글자** 순으로 하나. 우리 회사 로고는 왼쪽에 쓰이지 않았을 때만 오른쪽 「수행」 자리에 나옴. 앱 내장(`?embed=1`)과 좁은 화면에서는 「수행」 로고를 숨김.

## 4. 진행 방법

1. **시작할 때 묻기**: 이 문서를 받을 사람(고객사)이 누구인지. 고객 납품물이면 `profile.mjs list` 로 등록된 프로필을 보여 주고 고름. 내부 문서(인수인계 · 사내 설계)는 우리 회사 프로필이나 프로필 없이.
2. **우리 회사 프로필이 없으면 먼저**: `profile.mjs new <이름> --role vendor` → 로고 파일을 폴더에 두고 `logo` · `theme` 를 채움(회사 CI 색 · 글꼴). 사용자에게 로고 파일 · 색 값을 받음 — 지어내지 않음.
3. **새 고객사**: `profile.mjs new <이름> --role customer --extends <우리 회사>` → 고객이 준 CI · 양식에서 값을 옮김(받은 PDF · DOCX 의 색 · 글꼴 · 보안 표시). 고른 값과 근거를 사용자에게 보여 주고 확인.
4. **점검**: `profile.mjs check <이름>`(로고 파일 · 해상도 · 명암비 · 우리 회사 extends), `profile.mjs show <이름>`(값마다 정한 프로필).
5. **빌드 후 확인**: 빌드 안내의 「납품 프로필」 · 「들어간 로고」 줄을 보고 **다른 고객의 로고가 섞이지 않았는지** 확인. verify 사진(밝게 · 어둡게 · 390px)에서 로고가 보이는지 확인.

## 5. 명령

```
node ${CLAUDE_SKILL_DIR}/scripts/profile.mjs list                                   # 등록된 프로필
node ${CLAUDE_SKILL_DIR}/scripts/profile.mjs new gaon --role customer --extends dodam --name "가온시청"
node ${CLAUDE_SKILL_DIR}/scripts/profile.mjs show gaon                              # 병합 결과 · 값마다 정한 프로필
node ${CLAUDE_SKILL_DIR}/scripts/profile.mjs check gaon                             # 로고 · 명암비 · extends 점검
# 공통: --profiles <보관함 폴더> · --json
```

예제 보관함(가상 회사 · 기관): 저장소의 `examples/app-docs/profiles/`(dodam = 우리 회사, gaon = 공공 고객).

## 6. PDF 내보내기 — 납품 양식 문서

같은 원본 · 같은 프로필로 인쇄용 A4 문서를 만듦. Chrome/Edge 로 인쇄(설치 없음). 순서: **표지 → 앞쪽 고정 지면 → 본문(파트마다 새 쪽, 장 번호 1. · 1.1 · 1.1.1)**. 표지는 쪽 번호를 세지 않음(다음 쪽이 1).

```
node ${CLAUDE_SKILL_DIR}/scripts/export.mjs <book>                         # 책(또는 산출물)마다 PDF → <book>/dist/
node ${CLAUDE_SKILL_DIR}/scripts/export.mjs <book> --doc RQ --profile gaon  # 산출물 하나 · 다른 고객으로
# --kind · --lang · --out · --date · --keep-html(인쇄용 HTML 도 남김, 문제 볼 때) · --chrome <경로> · --json
```

### 프로필 쪽 값 (모두 선택 — 없으면 기본값)

```yaml
date: "YYYY. MM. DD."                       # 날짜 형식(문서 정보 · 개정 이력 · 머리말)
number: "GAON-{project}-{phase}-{doc}-{seq:02}"   # 문서번호 규칙 — project = delivery.project.code, phase, doc = 산출물 코드, seq, year. {seq:02} = 두 자리
page: { size: A4, margin: [22, 20, 18, 20] }       # mm: 위 · 오른쪽 · 아래 · 왼쪽(하나면 네 곳 같음)
cover: { layout: band, accent: "#c8a24a", date: "YYYY. MM." }
#   layout: band(고객 CI · 색 띠 · 발주기관/수행사) · classic(가운데 · 위아래 선) · stripe(왼쪽 띠 · 수행사 로고) · minimal
#   기본: 고객 프로필 band, 우리 회사만 stripe, 프로필 없음 minimal
front:                                      # 앞쪽 고정 지면과 순서. 기본: doc-info, (개정 이력이 있으면) revisions, toc
  - doc-info                                #   { rows: [doc, docNo, version, project, customer, vendor, security, date, status], labels: { … } }
  - approval: { roles: [작성, 검토, 승인], fields: [org, name, sign, day] }   # doc-info 바로 뒤면 같은 쪽
  - revisions: { columns: [version, date, change, reason, author, approver], labels: { version: Rev. }, blank: 4 }
  - toc: { depth: 3 }
header: { left: "@customer {project}", center: "{security}", right: "{doc} v{version}" }
footer: { left: "{customer}", center: "- {page} -", right: "{vendor}" }
#   칸 값: {project} {doc} {version} {docNo} {date} {security} {customer} {vendor} {customerFull} {vendorFull} {product} {page} {pages}
#   "@customer" · "@vendor" 로 시작하면 그 로고를 칸 앞에. {pages} 는 표지를 뺀 전체 쪽 수
watermark: { draft: 초안 }                  # delivery.status 가 draft 일 때 모든 쪽에 흐리게(기본 「초안」)
numbering: true                             # 장 번호(1. · 1.1). false 면 번호 없이
```

### 책 쪽 값 (book.yml delivery)

```yaml
delivery:
  profile: gaon
  project: { name: 가온시 통합 예약 시스템 구축 사업, code: RSV }
  phase: AN                                 # 문서번호의 {phase}
  status: draft                             # draft | final — 문서 정보 「상태」, 워터마크
  people:                                   # 결재란. 소속을 안 적으면 작성 · 검토 = 수행사, 승인 = 발주기관
    author: { name: 김도담 }
    reviewer: { name: 이검토, org: 도담소프트(주) PM }
    approver: { name: 박승인, org: 가온시청 정보통신과 }
  revisions:                                # 개정 이력(모든 산출물 공통. 산출물마다 다르면 deliverables[].revisions)
    - { version: "1.0", date: 2026-12-11, change: 검토 의견 반영 · 확정, reason: 1차 검토, author: 김도담, approver: 박승인 }
  deliverables:                             # 있으면 산출물마다 PDF 하나(그 파트만). 없으면 책 전체 하나
    - { doc: RQ, seq: 1, title: 요구사항 정의서, title_en: Software Requirements Specification, parts: [10-requirements] }
    - { doc: TB, seq: 1, title: 테이블 정의서, parts: [40-data], version: "1.1" }   # kind 기본 handover, 문서번호는 number 로 직접도 가능
```

- 파일 이름: `<문서번호>_<산출물 이름>.pdf`(산출물 없으면 웹북 이름.pdf).
- **두 번 인쇄**: 1차 PDF 에서 각 장 · 절이 놓인 쪽을 읽어 목차와 「n / 전체」를 채운 뒤 다시 인쇄. 쪽 수가 달라지면 경고.
- 확인: 결과 안내의 「들어간 로고」, 경고(문서번호 규칙에 빠진 값 · 모르는 지면 이름 · 목차 쪽 번호). 첫 몇 쪽을 열어 표지 · 결재 · 머리말이 고객 양식과 같은지 사람이 확인.
- 웹북 전용 기능(용어 툴팁 · 검색 · 번호 강조)은 PDF 에서 정적으로 바뀜: 용어는 밑줄 + 부록 용어 표, 링크는 PDF 안 이동, 화면 번호 상자 · 설명은 그대로.

## 7. XLSX 내보내기 — 표 중심 산출물

```
node ${CLAUDE_SKILL_DIR}/scripts/export.mjs <book> --format xlsx            # 산출물마다 .xlsx
node ${CLAUDE_SKILL_DIR}/scripts/export.mjs <book> --format pdf,xlsx        # 둘 다(같은 이름, 확장자만 다름)
```

- 시트: **표지**(고객 · 수행사 로고 그림, 보안 표시, 문서 정보, 결재란 — 프로필 `front` 에 approval 이 있으면) → **개정 이력**(front 에 revisions 가 있으면, 열 · 이름은 PDF 와 같은 설정) → **표가 있는 페이지마다 시트 하나**(이름 = 장 번호 + 페이지 제목). 표 없는 페이지는 건너뛰고 안내에 적음. 용어 사전 페이지는 용어 · 영문 · 뜻 표.
- 한 페이지에 **머리 행이 같은 표가 여럿**이면(요구사항 묶음 · 테이블마다 컬럼 표) 앞에 「구분」 열(각 표의 소제목)을 붙여 **하나로 합침** — 거르기 · 정렬이 한 번에. 가장 큰 표가 시트 맨 위(머리 행 고정 · 자동 필터 · 인쇄 때 머리 행 반복), 나머지 표(범례 등)는 그 아래.
- 서식 · 인쇄: 머리 행 색 = `table-head` · `on-table-head`, 라벨 칸 = `brand-soft`, ID(REQ-F-001 같은)는 브랜드색. A4, 폭에 맞춤(넓으면 가로), 머리말/꼬리말은 PDF 와 같은 칸 값(로고는 빼고 글자만, {page} · {pages} = 시트 쪽 번호).
- 글꼴: 프로필 글꼴이 `source: system` 이면 그 이름, 아니면(Pretendard 등 웹 내장 글꼴) 받는 쪽에 없을 수 있어 「맑은 고딕」(영어판 Calibri).
- 값은 글자로 둠(앞자리 0 없는 정수만 숫자). 셀 안 줄바꿈 · 링크 · 강조는 글자만 남음.

## 8. DOCX · HWPX 내보내기 — 편집할 수 있는 납품 문서

```
node ${CLAUDE_SKILL_DIR}/scripts/export.mjs <book> --format docx            # Word
node ${CLAUDE_SKILL_DIR}/scripts/export.mjs <book> --format hwpx            # 한글(한컴오피스 2014 이상 · 한글 뷰어)
node ${CLAUDE_SKILL_DIR}/scripts/export.mjs <book> --format hwp             # .hwp — 설치된 한글로 변환(Windows)
node ${CLAUDE_SKILL_DIR}/scripts/export.mjs <book> --format pdf,xlsx,docx,hwpx   # 한 번에(같은 이름, 확장자만 다름)
# --no-office: 설치된 Word · 한글을 쓰지 않음(목차 쪽 번호 · hwp 변환 건너뜀)
```

- 구성은 PDF 와 같음: 표지(틀 4종) → 문서 정보 · 결재 → 개정 이력 → 목차 → 본문(파트마다 새 쪽, 1. · 1.1 · 1.1.1 번호). 화면 캡처는 번호 상자 · 원이 그려진 그림으로, 영역 설명은 ① ② 번호 목록, 본문의 [#2] 는 ②. 도식은 그림, 콜아웃은 왼쪽 색 띠 상자, 코드는 고정폭 회색 상자, 표는 머리 행 색 · 쪽 넘김 때 머리 행 반복.
- 제목은 Word 의 「제목 1–6」, 한글의 「개요 1–6」 스타일 — 탐색 창 · 차례 만들기에 그대로 쓰임. 본문 「본문」/Normal, 그림 설명 「캡션」, 목차 「차례 1–3」/「toc 1–3」.
- **목차 쪽 번호**: DOCX 는 Word 목차 필드 — 설치된 Word 가 있으면 내보낼 때 갱신, 없으면 받는 사람이 열 때 「필드 업데이트」 확인 창. HWPX 는 설치된 한글로 1차 파일의 쪽 글자를 읽어 2차에 채움, 한글이 없으면 쪽 번호 없는 목차.
- **한글 자동화 보안 모듈**: 한글은 자동화로 파일을 열 때마다 「파일 접근 승인」 창을 띄움. 한컴 공식 보안 모듈(한컴 개발자 사이트 「한글 오토메이션 › 보안 승인 모듈」의 `FilePathCheckerModuleExample.dll`)을 고정 위치에 두고 `HKCU\Software\HNC\HwpAutomation\Modules` 에 이름 `FilePathCheckerModuleExample` · 값 = DLL 전체 경로(따옴표 없이)를 등록해야 자동화가 동작함. **등록되지 않았으면 한글을 아예 열지 않고 건너뜀**(창이 뜨지 않게). 등록은 사용자 PC 설정이므로 사용자 확인 후에만.
- **한글이 없거나 모듈이 없을 때**(다른 사용자 PC · macOS · Linux 포함) — 내보내기는 그대로 성공:
  - HWPX 는 만들어짐. 목차는 쪽 번호 칸 없이(받는 사람은 한글 · 한글 뷰어로 그대로 열 수 있음).
  - `--format hwp` 는 `.hwpx` 를 대신 내고 안내(한글에서 「다른 이름으로 저장 › 한글 문서(*.hwp)」로 바꿀 수 있음). 결과 JSON 에 `fallback: "hwpx"`, `hwp: "none"|"module"|"off"`.
  - 안내 문구가 상황을 구분함: 한글 없음 · 한글은 있으나 모듈 미등록 · --no-office.
- **보안 모듈 도우미** `scripts/hwp-module.mjs`:
  - `status` — 한글 설치 · 모듈 등록 · 파일 · 32/64비트 일치 · 공식 배포본 여부.
  - `install --yes` — 한컴 개발자 사이트가 링크한 공식 배포본(`hancom-io/devcenter-archive` 의 「보안모듈(Automation).zip」)을 받아 DLL 의 **SHA-256 을 확인된 값과 대조**한 뒤 `%LOCALAPPDATA%\HNC\HwpAutomation\` 에 두고 HKCU 에 등록. 값이 다르면(배포본이 바뀌었으면) 설치하지 않고 멈춤. 한글과 비트가 다르면 멈춤.
  - `remove --yes` — 등록 값과 이 도구가 둔 파일만 지움.
  - `--yes` 없이는 할 일만 보여 줌. 모듈은 서명 없는 한컴 예제이고, 등록하면 그 Windows 계정에서 한글을 자동화하는 프로그램은 승인 창 없이 파일을 엶 — 이 점을 사용자에게 말하고 동의를 받음.
- 초안 워터마크: DOCX 는 Word 워터마크(모든 쪽, 고객 양식 머리말에도 끼워 넣음), HWPX 는 머리말 오른쪽 「[초안]」 표시(고객 양식 머리말을 쓰면 없음).
- 문서 정보(작성자 등): 수행사 이름으로 적음. Word 로 목차를 갱신한 뒤에도 「마지막 수정한 사람」을 수행사로 되돌림, 고객 양식의 작성자 · 저장한 사람 흔적은 지움. .hwp 는 한글이 변환하며 이 PC 사용자 이름을 문서 정보에 적을 수 있음 — 납품 전 한글 「파일 › 문서 정보」에서 확인.
- 글꼴: XLSX 와 같음(시스템 글꼴이면 그 이름, 아니면 맑은 고딕 · Calibri). 웹 글꼴은 넣지 않음.

### 고객 양식(.dotx · .hwpx)

```yaml
# profile.yml (경로는 프로필 폴더 기준)
template: { docx: ./templates/산출물양식.dotx, hwpx: ./templates/산출물양식.hwpx }
```

- **스타일**: 양식에 같은 이름의 스타일(제목 1 · 개요 1 · 본문 · 캡션 · 차례 1 …)이 있으면 **양식 것을 그대로** 씀(글꼴 · 크기 · 간격 · 번호). 양식 제목 스타일에 자동 번호가 걸려 있으면 app-docs 장 번호는 넣지 않음. 없는 스타일만 덧붙임. 표 · 콜아웃 색은 프로필 토큰.
- **`{{본문}}` 자리**(또는 `{{body}}`): 양식 본문에 이 한 줄이 있으면 그 자리에 앞쪽 지면(문서 정보 · 결재 · 개정 이력 · 목차) + 본문을 넣고, 그 앞뒤(고객이 만든 표지 · 제출 공문 등)는 빈칸만 채워 그대로 둠. 새 쪽에서 시작하려면 그 줄을 새 쪽 첫 줄에(또는 「문단 앞에서 쪽 나눔」). 고객 표지를 쓰지 않을 거면 앞쪽 지면 목록(`front`)에서 겹치는 것을 빼도 됨.
- `{{본문}}` 이 없으면 양식 본문은 버리고 app-docs 표지를 만들고, 양식의 쪽 설정 · 머리말/꼬리말만 씀.
- **빈칸**(양식 본문 · 머리말 · 꼬리말 어디든, 글자 조각이 쪼개져 있어도 됨): `{{문서명}}` `{{문서번호}}` `{{버전}}` `{{사업명}}` `{{발주기관}}` `{{수행사}}` `{{작성일}}` `{{보안등급}}` `{{상태}}` `{{영문명}}` `{{제품명}}` `{{단계}}` `{{작성자}}` `{{검토자}}` `{{승인자}}` `{{연도}}` — 영문 이름(`{{doc}}` `{{docNo}}` `{{version}}` `{{project}}` `{{customer}}` `{{vendor}}` `{{date}}` `{{security}}` …)도 됨. 모르는 이름은 그대로 두고 경고.
- 고객이 .hwp 양식만 주면 한글에서 「다른 이름으로 저장 › HWPX」로 바꿔 둠. .doc 는 Word 에서 .dotx/.docx 로.
- 예제: `examples/app-docs/profiles/gaon/templates/` — 가상 기관 양식(명조 · 고전형 표지 · {{본문}} 자리). `make-templates.mjs` 로 만든 것.
- 확인: 결과 안내의 「고객 양식」 이름 · 「들어간 로고」(양식이 표지 · 머리말을 대신하면 「없음(고객 양식의 표지 · 머리말 그림을 씀)」) · 경고(모르는 빈칸). 첫 쪽들을 Word · 한글로 열어 고객 양식과 같은지 사람이 확인.
