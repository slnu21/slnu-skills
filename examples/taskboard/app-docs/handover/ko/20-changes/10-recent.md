---
id: recent
title: 최근 주요 변경
sources: [CHANGELOG.md, git tag]
---

최근 릴리스 3개 기준 정리. 전체 기록은 저장소의 `CHANGELOG.md`.

## 보관함 추가 {#v1-4-0}

<p class="release"><code>v1.4.0</code> 2026-11-28</p>

완료 후 일정 기간이 지난 할 일을 보관함으로 옮기는 기능. 상태에 「보관됨」이 추가되면서 상태 전이 규칙 두 곳이 모두 바뀜.

> [!WARNING]
> 상태 값을 문자열로 비교하는 코드가 있으면 「보관됨」을 빠뜨리기 쉬움 — [주의점](pitfalls#state).

## 태그 검색 {#v1-3-0}

<p class="release"><code>v1.3.0</code> 2026-10-14</p>

검색어 해석기 `src/ui/search/parse.ts` 신설. 단위 테스트 `tests/search.test.ts` 있음 — 검색 문법을 바꾸면 여기부터.

## SQLite 전환 {#v1-2-0}

<p class="release"><code>v1.2.0</code> 2026-09-02</p>

저장소를 JSON 파일에서 SQLite로 전환. 옛 JSON 가져오기 코드 `src/db/import-legacy.ts`는 v2.0에서 제거 예정.
