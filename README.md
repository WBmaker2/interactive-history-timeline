# 타임머신 슝슝 우리 반 디지털 역사 연표

초등 5~6학년 사회 역사 수업에서 조선 건국부터 병자호란까지의 흐름을 살피고, 모둠이 조사한 사건을 함께 정리하는 React/Vite 웹앱입니다. 기본 사건은 읽기 전용이며 학생 추가 사건은 연도순으로 정렬되어 가로 또는 세로 연표에 표시됩니다.

## 시작하기

Node.js `22.12.0` 이상이 필요합니다.

```bash
npm ci
npm run dev
```

개발 서버는 `http://localhost:5173/interactive-history-timeline/`에서 실행됩니다.

## 스크립트

| 명령 | 용도 |
| --- | --- |
| `npm run dev` | Vite 개발 서버를 실행합니다. |
| `npm run build` | TypeScript 검사와 프로덕션 빌드를 실행합니다. |
| `npm test` | Vitest 단위 및 컴포넌트 테스트를 실행합니다. |
| `npm run test:watch` | Vitest 감시 모드를 실행합니다. |
| `npm run test:server` | 협업 WebSocket 서버의 Node 테스트를 실행합니다. |
| `npm run test:e2e` | Chromium 데스크톱 1440x900 및 모바일 390x844 회귀 테스트를 실행합니다. |
| `npm run collab:server` | 로컬 협업 WebSocket 서버를 포트 8787에서 실행합니다. |
| `npm run preview` | 빌드 결과를 미리 봅니다. |

`npm run test:e2e`를 처음 실행하기 전에 필요하면 `npx playwright install chromium`으로 로컬 Chromium을 설치해 주세요.

## 수업 데이터와 가져오기

- 학생 추가 사건과 연표 보기 방식은 브라우저 `localStorage`에 저장됩니다. 저장소를 지우거나 다른 브라우저/기기로 옮기면 자동으로 이어지지 않습니다.
- JSON 내보내기는 앱 식별자와 스키마 버전 `2`를 포함합니다. 기존 배열 형식과 버전 `1` JSON도 읽을 수 있습니다.
- 가져오기 파일은 최대 `1,000,000` bytes, 사건은 최대 `200`개입니다.
- 제목은 80자, 설명은 1,000자, 모둠 이름과 카테고리는 각각 30자까지입니다.
- 기본 사건 ID와 충돌하거나 중복·빈 ID가 들어오면 학생 사건 ID를 새로 만들어 기본 연표를 보호합니다.
- 교사 도구의 예시 수업팩 적용은 파일을 내려받지 않아도 보조 학생 사건을 즉시 바꿉니다. 현재 학생 사건이 있으면 먼저 확인합니다.

## 이미지

이미지 파일은 JPEG, PNG, WebP만 받으며 원본은 5 MB 이하입니다. 앱은 저장 전 이미지를 최대 180 KB로 줄여 JSON 내보내기에도 담을 수 있게 합니다. 외부 `http` 또는 `https` 이미지 주소도 쓸 수 있지만, 불러오기에 실패하면 깨진 이미지 대신 역사 배지가 표시됩니다.

## 업데이트 내역 관리

화면 상단의 `업데이트 내역`에서 최근 앱 변경을 확인할 수 있습니다. **모든 이후 앱 수정에서는 반드시 `src/data/appUpdates.ts`의 `APP_UPDATES` 맨 앞에 간결한 날짜 기록을 추가해야 합니다.** 새 기록은 날짜, 종류, 제목, 짧은 변경 항목으로 작성합니다.

## 배포와 협업

이 프로젝트는 GitHub Pages의 `/interactive-history-timeline/` 경로에서 정적 앱으로 동작합니다. 정적 Pages만으로도 같은 브라우저와 같은 origin의 탭 사이에서는 `BroadcastChannel`로 협업방을 시연할 수 있습니다. 이 방식은 다른 브라우저, 다른 기기, 다른 origin으로는 전달되지 않으며 브라우저를 닫으면 방 상태가 사라집니다.

여러 기기 협업에는 WebSocket 서버와 빌드 환경 변수가 필요합니다.

```bash
npm run collab:server
VITE_COLLAB_WS_URL=ws://127.0.0.1:8787 npm run dev
```

GitHub Pages처럼 HTTPS로 제공되는 앱은 `ws://` 연결을 차단하므로, 실제 배포에서는 TLS 종료 뒤의 `wss://` 주소를 `VITE_COLLAB_WS_URL`에 넣어야 합니다. 운영 방법과 개인정보 한계는 아래 협업 서버 안내를 확인해 주세요.

## 교사용 안내

- [수업 활동 가이드](docs/teacher/classroom-activity-guide.md)
- [협업 서버 운영 가이드](docs/teacher/collaboration-server-guide.md)
