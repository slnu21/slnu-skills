---
id: overview
title: 한눈에 보기
type: home
summary: 가온 통합 예약이 무엇이고 어떻게 생겼는지, 이 설계 문서를 읽는 순서.
sources: []
---

가온 통합 예약 한 줄 소개 — TODO(무엇을 · 누구에게 · 왜).

## 전체 구조 {#map}

TODO — 전체 구조 도식(`::: diagram overview`)과 번호 설명. 상자 6 ~ 9개.

## 이 문서 읽는 법 {#how-to-read}

| 순서 | 파트 | 답하는 질문 |
|---|---|---|
| 1 | [요구사항 정의](actors) | 누가 무엇을 원하나 · 얼마나 잘 돌아야 하나 |
| 2 | [기능 정의](function-map) | 어떤 기능으로 요구사항을 채우나 |
| 3 | [화면 정의](screen-map) | 사람은 어떤 화면에서 무엇을 하나 |
| 4 | [데이터 정의](storage) | 무엇을 어디에 어떤 모양으로 저장하나 |
| 5 | [인터페이스 정의](interfaces) | 외부 시스템 · 장치와 무엇을 주고받나 |
| 6 | [아키텍처 정의](arch-layers) | 어떤 구조 · 기술로 만드나 |
| 7 | [상세 설계](dd-overview) | 코드가 어떤 모양이 되나 |
| 8 | [화면 디자인](design-principles) | 화면이 어떻게 보이나 |

> [!NOTE]
> 결정은 [결정 기록](decisions)에, 남은 질문은 [미결 사항](open-questions)에 모음.

## 문서 ID 규칙 {#ids}

같은 대상은 문서 전체에서 같은 ID로 부름. 표 · 도식 · 추적표가 이 ID로 이어짐. 한 번 쓴 ID는 바꾸거나 다시 쓰지 않음.

| 대상 | 형식 | 예 | 정의된 곳 |
|---|---|---|---|
| 기능 요구사항 | `REQ-F-nnn` | REQ-F-001 | [기능 요구사항](req-functional) |
| 비기능 요구사항 | `REQ-N-nnn` | REQ-N-001 | [비기능 요구사항](req-nonfunctional) |
| 기능 | `FN-nnn` | FN-001 | [기능 지도](function-map) |
| 화면 | `SCR-nnn` | SCR-001 | [화면 목록](screen-map) |
| 인터페이스 | `IF-nnn` | IF-001 | [인터페이스 목록](interfaces) |
| 결정 | `ADR-nnnn` | ADR-0001 | [결정 기록](decisions) |
| 상세 설계 | `DD-nn` | DD-01 | [상세 설계 목록](dd-overview) |
| 테이블 | TODO 명명 규칙 | TODO | [ERD와 명명 규칙](erd) |
