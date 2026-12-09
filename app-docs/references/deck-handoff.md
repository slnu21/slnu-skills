# Deck handoff — 발표 자료 넘기기

발표 자료(HTML 덱 · PPTX)는 **별도 스킬 `slide-deck`** 이 만듦. 이 스킬은 입력만 정리해 넘김 — 같은 원본에서 만들어 내용이 어긋나지 않게.

## 1. 언제

체크포인트 3에서 사용자에게 물음: 「발표 자료도 필요한가 — HTML 덱 / PPTX / 필요 없음, 대상 · 분량(장 수 또는 분)」.

## 2. 넘기는 것 (입력 규격)

`<book>/deck/brief.yml` 을 만들고 `slide-deck` 스킬을 부름.

```yaml
source: ..                       # app-docs 원본 폴더(<book>) — md · glossary · screens · diagrams 를 그대로 씀
book: manual                     # manual | handover — 어느 책에서
lang: ko
format: html                     # html | pptx | both
audience: 신규 사용자 교육        # 누가 보는지
length: 15                       # 장 수(또는 minutes: 20)
pages: [home, task-list, task-add, backup]   # 덱에 담을 페이지 id (순서 = 발표 순서). 비우면 slide-deck 이 고름
emphasis: 화면 사용법 위주        # 강조할 점
theme: inherit                   # inherit = book.yml 테마 · 글꼴 그대로
output: ../dist/deck/            # 결과 위치
```

- 화면은 `screens/` 의 캡처와 번호 좌표를 그대로 씀(새로 찍지 않음).
- 용어 · 문체는 같은 지침(`writing-style.md` 사본이 slide-deck 에도 있음).

## 3. slide-deck 이 없을 때

설치되어 있지 않으면 사용자에게 알리고 brief.yml 만 남겨 둠(나중에 `slide-deck` 으로 만들 수 있게). 직접 덱을 즉석에서 만들지 않음 — 결과물의 일관성이 깨짐.
