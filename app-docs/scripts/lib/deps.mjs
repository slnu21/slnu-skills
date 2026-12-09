// 동봉(vendor) 라이브러리 진입점 — npm 설치 없이 쓰기 위해 한곳에서 불러옴.
//   markdown-it 14 (MIT) · js-yaml 4 (MIT). 라이선스 원문은 ../vendor/*.LICENSE.txt
import { createRequire } from "node:module";
import yaml from "../vendor/js-yaml.mjs";

const require = createRequire(import.meta.url);
const MarkdownIt = require("../vendor/markdown-it.min.cjs");

export { MarkdownIt, yaml };
