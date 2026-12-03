# 🐸 광양 보물찾기 탐험대 — Netlify 배포 안내

초등학교 3학년 「우리 고장 조사」용 웹사이트입니다.
섬진강·어치계곡·가야산 소개 + AI 해설사 **섬진이**(GPT 연결 챗봇)로 구성되어 있어요.

## 폴더 구성

```
gwangyang-treasure/
├─ public/                  ← 학생들이 보는 화면
│  ├─ index.html            ← 화면 디자인 + 장소 소개 글(PLACES) + 챗봇 화면
│  └─ kb.js                 ← 챗봇 지식 자료 (화면·GPT가 함께 사용)
├─ netlify/functions/
│  └─ chat.mjs              ← GPT와 연결하는 서버 함수 (API 키를 숨겨 줌)
├─ netlify.toml             ← Netlify 설정 (/api/chat 연결)
├─ package.json
└─ .env.example             ← 환경 변수 예시 (실제 키는 넣지 않음)
```

## 작동 방식

```
학생 브라우저 ──질문──▶ /api/chat (Netlify 함수) ──▶ OpenAI GPT
                         │  · API 키는 Netlify 서버에만 저장
                         │  · kb.js 조사 자료를 함께 보내 '자료에 근거한 답' 유도
                         │  · 개인정보 차단, 유해 질문 검사, 1분 15회 제한
학생 화면 ◀──답 + 출처 + 이어서 물어볼 질문 2개──┘
```

- GPT 연결이 안 되면(키 없음, 오류, 인터넷 끊김) **기본 해설사**가 kb.js에서 낱말을 찾아 자동으로 답해요. 수업이 멈추지 않습니다.
- 화면 오른쪽 위 표시: 🟢 `AI 해설사 연결됨` / 🟠 `기본 해설사(자료 검색)`

---

## 배포 방법 (처음 한 번)

> ⚠️ Netlify 화면에 폴더를 끌어다 놓는 방식(Netlify Drop)은 **화면만** 올라가고 챗봇 함수는 작동하지 않아요.
> 아래 **방법 A(GitHub 연결)** 또는 **방법 B(Netlify CLI)** 를 사용하세요.

### 방법 A. GitHub 연결 (추천 — 이후 수정이 쉬움)

1. GitHub에 새 저장소를 만들고 이 폴더의 파일을 모두 올립니다. (`.env` 파일은 올리지 마세요)
2. [app.netlify.com](https://app.netlify.com) → **Add new project → Import an existing project → GitHub** → 저장소 선택
3. 설정 화면은 그대로 두고(netlify.toml이 자동 적용) **Deploy** 클릭
4. 아래 「OpenAI 키 등록」을 한 뒤 **Deploys → Trigger deploy → Deploy site** 로 한 번 더 배포

### 방법 B. Netlify CLI (명령어)

```bash
cd gwangyang-treasure
npx netlify-cli login            # 브라우저에서 Netlify 로그인
npx netlify-cli init             # 새 사이트 만들기
npx netlify-cli env:set OPENAI_API_KEY "sk-..."   # 키 등록 (아래 참고)
npx netlify-cli deploy --prod    # 배포
```

## OpenAI 키 등록

1. [platform.openai.com](https://platform.openai.com) → API keys → **새 키 만들기**
2. Netlify 사이트 → **Project configuration → Environment variables → Add a variable**

| 이름 | 값 | 필수 |
|---|---|---|
| `OPENAI_API_KEY` | `sk-...` (Scopes에 **Functions** 포함) | ✅ |
| `OPENAI_MODEL` | 기본 `gpt-5.6-luna` (가장 저렴한 GPT-5.6 계열) | 선택 |
| `OPENAI_REASONING` | `low`(기본) · 더 빠르게는 `none` | 선택 |
| `ALLOWED_ORIGINS` | 다른 주소에서도 쓸 때 (예: 학교 도메인) | 선택 |
| `MODERATION` | `off` 로 적으면 유해 질문 검사 끔 | 선택 |

3. 환경 변수를 바꾼 뒤에는 **반드시 다시 배포**해야 적용돼요.

### 💰 비용 관리 (꼭 해 두세요)
- OpenAI → **Settings → Limits** 에서 월 사용 한도(예: $5)를 걸어 두세요.
- `gpt-5.6-luna` 기준 질문 1번은 대략 입력 3,000~4,000토큰 + 답 수백 토큰이라 1원 안팎 수준이지만, 요금은 OpenAI 요금표에서 확인하세요.

## 연결 확인

배포 주소 뒤에 `/api/chat` 을 붙여 열어 보세요.

- `{"ok":true,"ai":true,"model":"gpt-5.6-luna"}` → 성공 ✅
- `"ai":false` → 키가 함수에 전달되지 않음 → 환경 변수 Scopes에 Functions가 있는지 확인 후 재배포

## 내용 고치기

| 고치고 싶은 것 | 파일 · 위치 |
|---|---|
| 장소 소개 글, 생물 도감, 추천 질문 | `public/index.html` 의 `const PLACES = {...}` |
| 챗봇이 참고하는 지식 | `public/kb.js` (한 줄에 자료 하나: keys·answer·source) |
| 섬진이의 말투·규칙 | `netlify/functions/chat.mjs` 의 `systemPrompt` |

kb.js를 고치면 화면의 기본 해설사와 GPT 해설사 모두에 반영돼요.

## 내 컴퓨터에서 미리 해 보기 (선택)

```bash
cp .env.example .env      # .env 안에 실제 키 입력
npx netlify-cli dev       # http://localhost:8888
```
`public/index.html` 을 그냥 더블클릭해도 화면과 기본 해설사는 작동합니다(GPT는 연결 안 됨).

## 안전 장치 요약
- API 키는 Netlify 서버(환경 변수)에만 있고 학생 화면에는 노출되지 않음
- 다른 사이트에서 이 챗봇 주소를 몰래 쓰지 못하도록 접속 주소 확인
- 전화번호·주민번호·이메일 입력 차단(화면·서버 양쪽)
- OpenAI 유해 질문 검사 + 3학년 수업 범위 밖 질문은 정중히 거절
- 자료에 없는 사실은 "확인하지 못했어"라고 말하도록 지시, 답마다 출처 표시
- 한 기기당 1분 15회 질문 제한
