<img src="icon.png" width="72" height="72" alt="" align="right">

# mock-interview

이력서를 바탕으로 **기술 · 직무 모의 면접**을 진행하고 답변을 코칭하는 에이전트 스킬.
Agent skill that runs a **resume-based mock technical / job interview** and coaches your answers.

[slnu-skills](../../README.md) 의 스킬 · Part of slnu-skills · [한국어](#한국어) · [English](#english)

---

## 한국어

### 한눈에

- **이력서에서 출발.** 이력서(PDF · md · docx · 붙여넣기)와 선택으로 채용 공고를 받아, 면접관이 확인해 볼 문장(수치 · "주도" 같은 역할 표현 · 큰 단어 · 나열만 된 기술)을 먼저 뽑음.
- **두 축을 꼬리 질문으로 연결.** 경험 질문(왜 그 기술을 골랐나 · 본인 역할 · 어려움 · 해결 · 측정 · 회고)에서 시작해 답변에 나온 기술의 개념으로 내려감.
- **깊이 사다리.** 정의 → 원리 → 비교 → 적용 기준 → 특정 상황. 연차에 맞춰 시작 단계를 정하고, 기술별로 어디까지 정확히 답했는지 기록함.
- **면접관과 코치를 분리.** 면접관은 해요체로 한 번에 하나씩 묻고 중립적으로만 반응함. 피드백은 코치가 구분선 아래에서만 함.
- **인용 기반 피드백.** 답변의 문장을 짚어 질문 적중 · 논리 흐름 · 정확성 · 단어 선택 · 구체성 · 깊이 · 실재감을 봄. 다듬은 답변은 내 답변을 고친 것이고, 하지 않은 경험은 `[수치]` 빈칸으로 남김.
- **두 모드.** 연습 모드(주제마다 피드백, 다시 답하기) · 실전 모드(끝까지 진행 후 종합 피드백). 예상 질문지만 뽑을 수도 있음.
- **리포트.** 강점 · 반복된 약점 · 기술별 깊이 · 이력서 문구 제안 · 다음에 공부할 것 · 다시 연습할 질문.
- **한국어 · 영어.** 기본은 이력서 언어.

### 필요한 것

없음. 지침만으로 동작함(스크립트 · 설치 없음). PDF 이력서를 읽으려면 에이전트가 PDF를 읽을 수 있어야 함(Claude Code는 기본 지원). 읽지 못하면 텍스트를 붙여 넣으면 됨.

### 설치

이 스킬만 따로 설치됨. 방법 셋(플러그인 · 에이전트에게 맡기기 · 직접 복사)은 [루트 README](../../README.md#한국어) 참고. 요약:

```text
/plugin marketplace add slnu21/slnu-skills
/plugin install mock-interview@slnu-skills
```

### 쓰는 법

- 「모의 면접 해줘」 → 이력서를 달라고 함. 파일 경로를 주거나 내용을 붙여 넣음
- 「이 공고(붙여넣기)로 기술 면접 연습하고 싶어」
- 「실전 모드로, 길게」 · 「개념 위주로」
- 「면접 예상 질문만 뽑아줘」

설정은 한 번에 물어보며 「기본으로」라고 답해도 됨(혼합 · 연습 모드 · 5주제 · 자기소개와 역질문 포함). 면접 중에는 `힌트` · `다시 답할게요` · `건너뛸게요` · `피드백 지금` · `질문 다시` · `그만`을 쓸 수 있음.

말로 답하고 싶으면 음성 입력(Windows `Win+H`, macOS 받아쓰기)을 쓰면 됨. 그러면 말버릇까지 피드백을 받을 수 있음.

### 기록과 개인정보

- 기록은 작업 폴더의 `mock-interview/<날짜-시각>/`에 남김(`plan.md` · `log.md` · `report.md`). `plan.md`에는 평가 기준이 들어 있으니 면접이 끝나기 전에는 열지 말 것.
- 이름 · 연락처 · 주소 · 생년월일 · 성별 · 사진 · 연봉 · 병역 · 학교 이름 · 개인 링크는 기록에 옮기지 않고, 회사 · 고객사 이름은 「현 직장」 · 「고객사 A」 같은 이름표로 바꿔 적음. 이력서 사본도 저장하지 않음. 저장소 안에서 쓴다면 이 폴더는 커밋하지 말 것.

### 예제

[`examples/mock-interview/`](../../examples/mock-interview/) — 가상 지원자 이력서 2종(백엔드 · 데스크톱)과 채용 공고 1종. 「examples/mock-interview/resume-backend.md 로 모의 면접 해줘」처럼 바로 시험해 볼 수 있음.

---

## English

### At a glance

- **Starts from your resume.** Reads a resume (PDF, md, docx or pasted text) and optionally a job posting, then picks out the lines an interviewer would probe: numbers, role words like "led", big words, technologies that are only listed.
- **Two tracks joined by follow-ups.** Experience questions (why that technology, your own part, the hard part, the fix, how you measured it, what you would change) lead into concept questions about the technologies you mention.
- **A depth ladder.** Definition → mechanism → comparison → selection criteria → edge cases. The starting rung follows your seniority, and the highest rung you answered correctly is recorded per technology.
- **Interviewer and coach are kept apart.** The interviewer asks one question at a time and reacts neutrally; feedback only comes from the coach, below a divider.
- **Quote-based feedback** on answering the question, logical flow, accuracy, word choice, specificity, depth and how first-hand it sounds. The polished answer rewrites your own answer; anything you did not say stays a `[blank]`.
- **Two modes.** Practice (feedback after each topic, retry allowed) and real (feedback at the end). Or just an expected-question sheet.
- **A report**: strengths, repeated weaknesses, per-technology depth, resume wording suggestions, a study list and questions to practise again.
- **Korean or English.** Defaults to the resume's language. Korean interviews use polite 해요체.

### Requirements

None. Instructions only, nothing to install. To read a PDF resume the agent must be able to read PDFs (Claude Code can); otherwise paste the text.

### Install

This skill installs on its own. For the three ways (plugin · ask your agent · copy the folder), see the [root README](../../README.md#english). In short:

```text
/plugin marketplace add slnu21/slnu-skills
/plugin install mock-interview@slnu-skills
```

### Use

- "run a mock interview" → the agent asks for your resume (a file path or pasted text)
- "practice a technical interview for this job posting (pasted)"
- "real mode, long" · "concept-heavy"
- "just give me the questions I should expect"

Settings are asked once; "defaults" is a valid answer (mixed tracks, practice mode, 5 topics, self-introduction and closing questions on). During the interview you can say `hint`, `let me retry`, `skip`, `feedback now`, `rephrase` or `stop`.

To practise speaking, answer by voice dictation (Windows `Win+H`, macOS Dictation); the feedback then covers spoken habits too.

### Records and privacy

- Records go to `mock-interview/<date-time>/` in the working directory (`plan.md`, `log.md`, `report.md`). `plan.md` holds the evaluation points, so don't open it before the interview ends.
- Name, contact details, address, birth date, gender, photo, salary, military service, school names and personal links are never copied into the records; employer and client names become labels such as "current employer" or "client A". The resume itself is not saved. Keep the folder out of commits if you run it inside a repository.

### Example

[`examples/mock-interview/`](../../examples/mock-interview/): two fictional resumes (backend and desktop) and one job posting, in Korean.

---

라이선스 · License: [MIT](LICENSE) © 2026 SlnU (slnu21).
