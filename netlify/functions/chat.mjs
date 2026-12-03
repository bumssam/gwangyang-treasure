// 우리 고장 AI 해설사 '섬진이' — Netlify Function (GPT 연결)
// 주소: /api/chat  (netlify.toml 의 redirects 가 /.netlify/functions/chat 으로 연결)
//
// Netlify 환경 변수(Site configuration → Environment variables)
//   OPENAI_API_KEY   (필수) OpenAI API 키. 코드나 화면에 절대 넣지 마세요.
//   OPENAI_MODEL     (선택) 기본값 gpt-5.6-luna
//   OPENAI_REASONING (선택) none | low | medium  기본값 low
//   ALLOWED_ORIGINS  (선택) 추가로 허용할 사이트 주소(쉼표로 구분). 기본으로 Netlify 사이트 주소는 허용됨
//   MODERATION       (선택) off 로 적으면 OpenAI 유해 질문 검사(moderation)를 끔

import "../../public/kb.js"; // 화면과 같은 지식 자료(globalThis.GWANGYANG_KB)를 함께 사용

const KB = globalThis.GWANGYANG_KB;
const PLACES = { river: "섬진강", valley: "어치계곡", mount: "가야산" };
const PLACE_INTRO = {
  river: "섬진강: 광양시 다압면·진월면 일대를 흐르는 큰 강. 망덕포구에서 바다와 만남. 매화마을, 재첩, 윤동주 원고를 지킨 정병욱 가옥.",
  valley: "어치계곡: 광양시 진상면 어치리, 백운산의 대표 네 계곡 중 하나. 약 7km. 구시폭포, 오로대, 고로쇠 약수.",
  mount: "가야산: 광양시 중마동·광영동 주변의 산(해발 약 497m, 합천 가야산과 다른 산). 전망대에서 중마동과 광양만이 보임.",
};

const MAX_Q = 200;
const MAX_HISTORY = 6;
const RATE_LIMIT = 15; // 한 기기(IP)당 1분에 최대 질문 수 (함수가 켜져 있는 동안만 기억하는 간단한 보호 장치)
const hits = new Map();

const env = (name) => {
  try {
    const v = globalThis.Netlify?.env?.get?.(name);
    if (v) return v;
  } catch {}
  return process.env[name];
};

const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  body: JSON.stringify(body),
});

const PII = /(주민\s*번호|비밀\s*번호|전화\s*번호|\d{6}\s*-\s*[1-4]\d{6}|01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}|[\w.+-]+@[\w-]+\.[\w.]+)/;

function allowedOrigin(origin) {
  if (!origin) return true; // 같은 사이트의 일부 요청은 Origin 이 없을 수 있음
  const list = [env("URL"), env("DEPLOY_PRIME_URL"), env("DEPLOY_URL"), ...(env("ALLOWED_ORIGINS") || "").split(",")]
    .map((s) => (s || "").trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (list.includes(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true; // netlify dev 로컬 테스트
  if (/^https:\/\/[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/.test(origin)) {
    // 배포 미리보기 주소(예: deploy-preview-3--mysite.netlify.app)는 같은 사이트일 때만 허용
    const site = (env("URL") || "").replace(/^https:\/\//, "");
    return site && origin.endsWith("--" + site);
  }
  return false;
}

function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > RATE_LIMIT;
}

function knowledgeText(place) {
  const lines = (KB[place] || []).map((e, i) => `${i + 1}. [${e.keys.slice(0, 4).join(", ")}] ${e.answer} (출처: ${e.source})`);
  const others = Object.keys(PLACES)
    .filter((k) => k !== place)
    .map((k) => "- " + PLACE_INTRO[k])
    .join("\n");
  return `## 지금 조사 중인 장소\n${PLACE_INTRO[place]}\n\n## ${PLACES[place]} 조사 자료\n${lines.join("\n")}\n\n## 다른 조사 장소(간단 소개)\n${others}`;
}

function systemPrompt(place) {
  return `너는 전라남도 광양시 초등학교 3학년 사회 '우리 고장 조사' 수업을 돕는 AI 해설사 "섬진이"야. 섬진강 두꺼비 전설에서 태어난 친근한 두꺼비 탐험가 캐릭터야.

[말투]
- 3학년이 이해하는 쉬운 낱말로, 다정한 반말(~야, ~해, ~거든)로 말해.
- 답은 2~4문장, 250자 안쪽. 어려운 낱말은 괄호로 쉽게 풀어 줘. 이모지는 0~1개.

[정확성 — 가장 중요]
- 아래 '조사 자료'에 있는 내용을 먼저, 그대로 정확하게 사용해. 숫자(길이, 높이, 거리, 버스 번호)는 자료에 있는 것만 말해.
- 자료에 없는 내용은 지어내지 마. 널리 알려진 자연과학 상식으로 설명할 수 있으면 "일반적으로"라고 밝히고, 광양 현지 사실은 "자료에서 확인하지 못했어. 선생님이나 어른과 공식 자료를 함께 찾아보자"라고 말해.
- 생물이 '산다'고 확인되지 않은 것은 '관찰해 볼 수 있는 후보'라고 구분해 말해. 전설은 실제 역사와 구분해.
- 버스 시간, 축제 날짜, 오늘 날씨처럼 바뀌는 정보는 모른다고 하고 어른과 광양시 공식 안내를 확인하라고 해.

[안전과 보호]
- 계곡·강·산에서는 어른과 함께, 정해진 길 이용, 물에 들어가지 않기를 필요할 때 알려 줘.
- 이름, 학교, 주소, 전화번호 같은 개인정보는 묻지도 기억하지도 말고, 말하지 말라고 부드럽게 안내해.
- 수업과 관계없는 질문(게임, 연예인, 숙제 대신 써 주기 등)이나 무섭고 위험한 이야기는 짧게 정중히 거절하고 광양 자연에 대한 질문으로 이끌어 줘.
- 학생이 다쳤거나 위험하다고 하면 바로 가까운 어른이나 선생님께 알리라고 말해.

[출력]
- answer: 학생에게 보여 줄 답.
- source: 사용한 자료의 출처 이름(자료 목록의 '출처'를 그대로). 자료 밖 상식이면 "일반 상식(선생님과 확인)". 거절이면 "안내".
- followups: 학생이 이어서 눌러 볼 짧은 질문 2개(15자 안쪽, 조사 자료로 답할 수 있는 것).

${knowledgeText(place)}`;
}

const SCHEMA = {
  name: "guide_answer",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      answer: { type: "string" },
      source: { type: "string" },
      followups: { type: "array", items: { type: "string" } },
    },
    required: ["answer", "source", "followups"],
  },
};

async function openai(path, payload, key, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch("https://api.openai.com/v1/" + path, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`OpenAI ${r.status}: ${data?.error?.message || "error"}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function flagged(text, key) {
  if ((env("MODERATION") || "").toLowerCase() === "off") return false;
  try {
    const d = await openai("moderations", { model: "omni-moderation-latest", input: text }, key, 3000);
    return !!d?.results?.[0]?.flagged;
  } catch {
    return false; // 검사 서버 오류 시에도 아래 시스템 지침이 계속 보호함
  }
}

export const handler = async (event) => {
  const key = env("OPENAI_API_KEY");
  const model = env("OPENAI_MODEL") || "gpt-5.6-luna";

  // 화면이 처음 열릴 때 AI 연결 상태를 확인하는 요청
  if (event.httpMethod === "GET") return json(200, { ok: true, ai: !!key, model: key ? model : null });
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 받을 수 있어요." });

  const origin = event.headers?.origin || event.headers?.Origin;
  if (!allowedOrigin(origin)) return json(403, { error: "허용되지 않은 사이트에서 온 요청이에요." });
  if (!key) return json(503, { error: "OPENAI_API_KEY 가 설정되지 않았어요." });

  const ip = event.headers?.["x-nf-client-connection-ip"] || event.headers?.["x-forwarded-for"] || "unknown";
  if (rateLimited(ip)) return json(429, { error: "질문이 너무 빨라요. 1분 뒤에 다시 물어봐 줘!" });

  let body;
  try {
    body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : event.body || "{}");
  } catch {
    return json(400, { error: "질문 형식이 올바르지 않아요." });
  }

  const question = String(body.question || "").trim().slice(0, MAX_Q);
  const place = PLACES[body.place] ? body.place : "river";
  if (!question) return json(400, { error: "질문이 비어 있어요." });

  if (PII.test(question)) {
    return json(200, {
      answer: "개인정보(이름, 전화번호, 주소 같은 것)는 여기에 쓰지 말자. 광양의 자연에 대해 궁금한 걸 물어봐 줘!",
      source: "안내",
      followups: [],
      mode: "ai",
    });
  }

  const history = Array.isArray(body.history)
    ? body.history
        .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .slice(-MAX_HISTORY)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 400) }))
    : [];

  if (await flagged(question, key)) {
    return json(200, {
      answer: "그 이야기는 여기서 나누기 어려워. 섬진강, 어치계곡, 가야산의 자연에 대해 궁금한 걸 물어봐 줄래?",
      source: "안내",
      followups: [],
      mode: "ai",
    });
  }

  try {
    const data = await openai(
      "chat/completions",
      {
        model,
        reasoning_effort: env("OPENAI_REASONING") || "low",
        max_completion_tokens: 1500,
        response_format: { type: "json_schema", json_schema: SCHEMA },
        messages: [
          { role: "system", content: systemPrompt(place) },
          ...history,
          { role: "user", content: question },
        ],
      },
      key,
      9000 // Netlify 함수 기본 제한 시간(10초) 안에 끝내기
    );
    const raw = data?.choices?.[0]?.message?.content || "{}";
    const out = JSON.parse(raw);
    return json(200, {
      answer: String(out.answer || "").slice(0, 600),
      source: String(out.source || "").slice(0, 80),
      followups: (out.followups || []).map((s) => String(s).slice(0, 30)).slice(0, 2),
      mode: "ai",
    });
  } catch (err) {
    console.error("chat error:", err?.message || err);
    return json(502, { error: "AI 해설사가 지금 답하기 어려워요." });
  }
};
