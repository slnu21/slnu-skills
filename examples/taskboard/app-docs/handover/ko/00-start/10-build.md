---
id: build
title: 빌드와 실행
sources: [package.json, scripts/seed.ts]
---

개발 환경 준비부터 실행 · 테스트까지. 처음 받은 날 이 순서대로 한 번 해 봄.

## 준비 {#setup}

- Node.js 22 이상
- 저장소 받은 뒤 `npm install`

## 실행 {#run}

```bash
npm run dev      # 화면 :5173 + API :3000 동시 실행
npm run seed     # 샘플 데이터 「디자인팀 보드」 채우기
npm test         # 단위 테스트
```

시드 데이터는 설명서 캡처에 쓴 데이터와 같음. 화면을 고친 뒤 같은 상태를 재현할 때 사용.

## 환경 변수 {#env}

| 이름 | 뜻 | 값 |
|---|---|---|
| `SMTP_URL` | 메일 발송 서버 접속 주소 | 운영 담당에게 받음 |
| `DATA_DIR` | DB · 백업 폴더 | 기본 `./data` |

예: `SMTP_URL=smtp://mailer:S3cretPw0rd@mail.example.org:587`
