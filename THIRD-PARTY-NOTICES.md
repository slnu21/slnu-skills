# Third-party notices · 제3자 고지

이 저장소의 스킬에는 아래 제3자 구성 요소가 함께 들어 있음. 각 구성 요소는 원래 라이선스를 따름.
The skills in this repository bundle the following third-party components, each under its own license.

| Component | Version | License | Where | Upstream |
|---|---|---|---|---|
| markdown-it | 14.3.3 | MIT | `skills/app-docs/scripts/vendor/markdown-it.min.cjs` (+ `markdown-it.LICENSE.txt`) | https://github.com/markdown-it/markdown-it |
| js-yaml | 4.3.3 | MIT | `skills/app-docs/scripts/vendor/js-yaml.mjs` (+ `js-yaml.LICENSE.txt`) | https://github.com/nodeca/js-yaml |
| Pretendard (Variable, dynamic subset) | 1.3.9 | SIL Open Font License 1.1 | `skills/app-docs/assets/fonts/pretendard/` (+ `OFL.txt`) | https://github.com/orioncactus/pretendard |

## Pretendard in generated documents · 생성 문서 안의 Pretendard

`app-docs` embeds only the Pretendard subset files that contain characters used in a document. Each generated HTML carries the copyright line and the OFL 1.1 reference in a head comment. Pretendard is a Reserved Font Name; the subsets are unmodified upstream files.

`app-docs` 는 문서에 쓰인 글자가 든 Pretendard 조각 파일만 내장함. 생성된 HTML 머리 주석에 저작권과 OFL 1.1 고지가 들어감. 조각 파일은 원본을 고치지 않은 그대로.

## Runtime in generated documents · 생성 문서 안의 런타임

Every generated web book contains the app-docs runtime (`assets/runtime/book.css`, `book.js`, and `scripts/lib/shared/hangul.mjs`) inline. That runtime is MIT-licensed (Copyright (c) 2026 SlnU (slnu21)); its one-line notice is written into the same head comment (and into `book.css` / `book.js` with `--split`).

생성 문서에는 app-docs 런타임(MIT, © 2026 SlnU)이 들어가며, 그 고지 한 줄이 같은 머리 주석에 자동으로 들어감(`--split` 이면 `book.css` · `book.js` 머리에도).
