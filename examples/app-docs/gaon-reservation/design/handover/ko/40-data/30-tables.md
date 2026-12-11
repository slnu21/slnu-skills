---
id: tables
title: 테이블 정의
summary: 테이블마다 컬럼 · 타입 · 필수 · 키 · 기본값 · 설명.
sources: []
---

테이블 이름은 `rsv_<유형>_<이름>` — 유형 한 글자(m 마스터 · h 이력 · d 상세).

## rsv_m_facility — 시설 {#rsv-m-facility}

| 컬럼 | 타입 | 필수 | 키 | 기본값 | 설명 |
|---|---|---|---|---|---|
| facility_id | VARCHAR(20) | ○ | PK | | 시설 ID |
| name | VARCHAR(100) | ○ | | | 시설 이름 |
| capacity | INTEGER | ○ | | 1 | 한 시간대 수용 인원 |
| open_from | TIME | ○ | | 09:00 | 예약 가능 시작 시각 |
| open_to | TIME | ○ | | 18:00 | 예약 가능 끝 시각 |

## rsv_h_request — 예약 신청 {#rsv-h-request}

| 컬럼 | 타입 | 필수 | 키 | 기본값 | 설명 |
|---|---|---|---|---|---|
| request_id | BIGINT | ○ | PK | | 신청 번호 |
| facility_id | VARCHAR(20) | ○ | FK | | 시설 ID |
| applicant | VARCHAR(50) | ○ | | | 신청인 이름 |
| slot_start | TIMESTAMP | ○ | | | 예약 시작 |
| status | CHAR(1) | ○ | | R | R 접수 · A 승인 · D 반려 |
| created_at | TIMESTAMP | ○ | | now() | 신청 시각 |
