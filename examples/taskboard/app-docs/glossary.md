# 용어 사전

설명서와 인수인계가 함께 쓰는 용어 정본. 본문 용어는 이 정의를 따름.

## 보드 {#board}
- en: board
- audience: all
- def_en: A unit that groups tasks. Usually one per team or project, each with its own members and permissions.

할 일을 묶는 단위. 팀이나 프로젝트마다 하나씩 만듦. 보드마다 구성원과 권한이 따로 있음.

## 할 일 {#task}
- en: task
- audience: all
- auto: false
- def_en: One piece of work on a board, with a title, assignee, due date, tags and status.

보드에 올리는 작업 한 건. 제목 · 담당자 · 마감일 · 태그 · 상태를 가짐.

## 상태 {#status}
- en: status
- audience: all
- def_en: The stage of a task. Moves from Waiting to In progress to Done, and is archived after the retention period.

할 일의 진행 단계. 대기 → 진행 중 → 완료 순으로 바뀌며, 완료 후 보관 기간이 지나면 보관됨.

## 보관함 {#archive}
- en: archive
- audience: all
- def_en: Where done tasks go after the retention period. Hidden from lists but still searchable and restorable.

보관 기간이 지난 완료 할 일이 옮겨지는 곳. 목록에는 안 보이지만 검색과 복원 가능.

## 태그 {#tag}
- en: tag
- audience: user
- def_en: A short label on a task, starting with #. Used for search and filtering.

할 일에 붙이는 짧은 분류 이름. #으로 시작. 검색과 거르기에 씀.

## 담당자 {#assignee}
- en: assignee
- audience: all
- def_en: The one member responsible for a task. Receives the due-date reminder.

할 일을 맡은 구성원 한 명. 마감 알림을 받는 사람.

## 마감일 {#due}
- en: due date
- audience: all
- def_en: The day a task should be finished. A reminder email goes out the day before.

할 일을 끝내야 하는 날. 하루 전에 담당자에게 알림 메일 발송.

## 백업 파일 {#backup-file}
- en: backup file
- audience: ops
- def_en: A daily copy of the database file, stored in data/backup with the date as its name. The latest 14 are kept.

DB 파일의 하루 단위 사본. data/backup 폴더에 날짜 이름으로 저장. 최근 14개 보관.

## 보관 기간 {#retention}
- en: retention period
- audience: ops
- def_en: Days before a done task moves to the archive. 30 by default.

완료한 할 일이 보관함으로 옮겨지기까지의 날 수. 기본 30일.

## 상태 전이 규칙 {#transition-rule}
- en: state transition rule
- audience: dev
- aliases: 전이 규칙
- def_en: The table of which status can change to which. Lives in two places — the server (source of truth) and the UI (copy).

어떤 상태에서 어떤 상태로 바뀔 수 있는지 정한 표. 서버(정본)와 화면(사본) 두 곳에 있음.

## 상태 저장소 {#store}
- en: store
- audience: dev
- def_en: The layer that holds the data the UI uses. Screens read from the store, not from the server.

화면이 쓰는 데이터를 한곳에 모아 두는 계층. 화면은 서버가 아니라 이 저장소를 바라봄.

## 마이그레이션 {#migration}
- en: migration
- audience: dev
- def_en: A script that changes the database structure. Runs once, in numeric order, when the app starts.

DB 구조를 바꾸는 스크립트. 앱 시작 때 번호 순서대로 한 번씩 실행됨.

## 시드 데이터 {#seed}
- en: seed data
- audience: dev
- def_en: Sample data filled in for development and screenshots. Loaded with npm run seed.

개발 · 캡처용으로 미리 채우는 샘플 데이터. npm run seed 로 넣음.
