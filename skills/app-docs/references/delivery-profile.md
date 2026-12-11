# Delivery profile — 납품 프로필 (고객 양식 · 로고)

목적: 한 회사가 여러 고객사에 문서를 납품할 때, **우리 회사 양식 하나 + 고객사 양식 여럿**을 보관함에 등록해 두고 책마다 골라 씀. 프로필만 바꿔 끼우면 결과물의 색 · 글꼴 · 로고(고객 CI · 수행사) · 보안 표시가 함께 바뀜. 원본 md 는 그대로.

지금 반영되는 곳: **웹북(HTML)** — 상단 왼쪽 로고, 오른쪽 보안 표시 · 초안 · 「수행 [우리 회사 로고]」, 표지 아래 사업 · 발주 · 수행 · 보안 등급 줄, 디자인 토큰(표 머리 색 포함). PDF · XLSX · DOCX · HWPX 내보내기는 같은 프로필을 읽도록 이어서 추가될 예정 — 그쪽 값(`number` · `date` · `page` · `cover` · `front` · `header` · `footer` · `template`)은 지금 적어 둬도 됨(보관만 됨).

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

바꿀 값만 적음. 고객 프로필은 `extends` 로 우리 회사 프로필 위에 덮음 → 병합 순서(뒤가 이김): **기본 테마 → 우리 회사 → 고객 → book.yml 의 theme**.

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
