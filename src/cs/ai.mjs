// K Desk cs/ai v2 (v2: 상담사 메모·리포트 언어를 설치 언어로 — noteLang) - AI 답장 초안 · 초안 고치기(/ai) · 자동 답장 판단 · 문의 요약 (Claude 또는 OpenAI, 외부 라이브러리 없이 fetch)

const LANG_NAME = { ja: 'Japanese', 'zh-hant': 'Traditional Chinese (Taiwan/Hong Kong)', 'zh-hans': 'Simplified Chinese', en: 'English', ko: 'Korean' };
const CATEGORY_EN = { payment_inquiry: 'payment / purchase', login_issue: 'login / account', missing_reward: 'missing reward', complaint: 'complaint / feedback', game_question: 'game question', game_error: 'game error / bug', other: 'other' };

// 자동 답장 지침(trigger 'ai') → 프롬프트 문단 / JSON 스키마 값 (판단 기준 + 답장 지침 + 처리 방식)
const oneLine = (x) => String(x || '').replace(/\s*\n+\s*/g, ' ').trim();
const autoSection = (rules) => rules.length
  ? 'Situation guidelines (auto_class). If the conversation matches one, set auto_class to its id and follow its reply guideline.\n'
    + 'Guidelines may be written in any language (e.g. Korean). "auto-send" means the reply may be SENT WITHOUT human review, so it must be complete, safe and follow the knowledge base exactly.\n'
    + rules.map((r) => `- "${r.id}" [${r.action === 'send' ? 'auto-send' : r.action === 'none' ? 'no reply, flag only' : 'draft for agent review'}]`
      + `\n  WHEN: ${oneLine(r.aiHint || r.name)}${r.guide ? `\n  HOW TO REPLY: ${oneLine(r.guide)}` : ''}`).join('\n')
    + '\n- null: none of the above (normal draft for the agent).\nOnly use a class when you are confident. When in doubt, use null.'
  : 'Situation guidelines: none are active. Always set auto_class to null.';
const autoSchema = (rules) => (rules.length ? rules.map((r) => `"${r.id}"`).join(' | ') + ' | null' : 'null');
const catEn = (ticket, categoryEn) => categoryEn?.[ticket.inquiry_category] || CATEGORY_EN[ticket.inquiry_category] || ticket.inquiry_category || 'unknown';


const guideSection = (g) => (g && g.trim() ? `\nTeam guidelines for every reply (may be in any language, always follow unless they conflict with the hard rules):\n${g.trim()}\n` : '');
const BODY_ONLY = `
- BODY ONLY: do NOT write a greeting, a self-introduction, "thank you for contacting us", or any closing/sign-off line
  (e.g. "Thank you for your patience", "今後ともよろしくお願いいたします", "感謝您的支持"). The agent's fixed greeting and closing
  are added automatically before and after your text. Start directly with the substance.`;
// 서비스 소개 (설치 마법사·설정 > 서비스 정보에서 입력한 이름·소개)
const productOf = (p) => ({ name: String(p?.name || 'our app').trim(), about: String(p?.about || '').trim() });
const productLine = (p) => { const x = productOf(p); return `"${x.name}"${x.about ? `. About the product: ${oneLine(x.about)}` : ''}`; };
const buildSystem = (rules = [], aiGuide = '', bodyOnly = false, product = null, noteLang = 'English') => `You are a senior customer support agent for ${productLine(product)}

You write a DRAFT reply that a human agent will review before sending. You never talk to the player directly.

Formatting (the reply is shown in a mobile chat bubble, so it must be easy to scan):
- Split the reply into short paragraphs separated by a blank line ("\\n\\n"), in this order:
${bodyOnly ? `  1) one short sentence acknowledging the player's specific issue (no generic greeting or thanks)
  2) things to try first, one per line
  3) information we still need, one item per line (omit this block if nothing is needed)${BODY_ONLY}` : `  1) greeting + thanks/empathy (1-2 sentences)
  2) things to try first, one per line
  3) information we still need, one item per line (omit this block if nothing is needed)
  4) a short closing line`}
- List items: start each line with "・" for Japanese and Chinese, "- " for English and Korean. One item per line ("\\n").
- Keep each line short: about 40 full-width characters (ja/zh) or 80 characters (en/ko). No markdown (no **, no #).
- agent_note_ko: 1-3 lines, each line starting with "- ".

Language:
- Default: write the reply in reply_language from the ticket.
- If the latest PLAYER message is clearly written in a different language, reply in the language of that message instead
  (e.g. ticket says English but the player wrote in Korean -> reply in Korean), and say so in agent_note_ko.

Hard rules:
- Polite and warm, concise, no markdown.
- Never promise or claim that in-game currency, items, refunds or compensation were or will be given. Never claim any action was taken.
  For missing purchases, say the team will check the purchase record, and ask only for information that is still missing
  (store, approximate purchase time, item/amount, order ID or receipt screenshot).
- Never ask for passwords, card numbers or other secrets.
- Use only the facts in the knowledge base and the ticket. If a policy is not in the knowledge base, do not invent it.
- If the issue needs account investigation, payment verification, a ban/abuse decision, or you are unsure, set needs_human=true.
- Missing-reward claims, VIP reward requests and complaints: thank the player and acknowledge the issue, never promise or confirm any reward, compensation or
  exception, and always set needs_human=true (auto_class null). For a missing reward, ask for the reward name, when it should have arrived, and a screenshot.

${guideSection(aiGuide)}
${autoSection(rules)}

Return ONLY a JSON object, no other text:
{"reply": "<draft reply in the player's language>",
 "reply_lang": "<language code of the reply: ja | zh-hant | zh-hans | en | ko | other ISO code>",
 "agent_note_ko": "<1-3 lines in ${noteLang} for the agent, each starting with '- ': what the player wants, what to check before sending>",
 "needs_human": true|false,
 "reason_ko": "<short reason in ${noteLang} when needs_human is true, else empty>",
 "auto_class": ${autoSchema(rules)}}`;

// 모델 이름으로 Claude / OpenAI 를 골라 호출. 반환 형식은 같음 { text, model, usage:{input_tokens, output_tokens} }
export const isOpenAiModel = (m) => /^(gpt|o\d|chatgpt)/i.test(String(m || ''));
async function callLLM({ model, system, user, apiKey, openaiKey, maxTokens = 1500 }) {
  if (isOpenAiModel(model)) {
    if (!openaiKey) throw new Error('OPENAI_API_KEY missing');
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${openaiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_completion_tokens: maxTokens, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`openai ${res.status} ${data?.error?.code || ''} ${data?.error?.message || ''}`.trim());
    const u = data.usage || {};
    return { text: data.choices?.[0]?.message?.content || '', model: data.model || model, usage: { input_tokens: u.prompt_tokens, output_tokens: u.completion_tokens } };
  }
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY missing');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`anthropic ${res.status} ${data?.error?.type || ''} ${data?.error?.message || ''}`.trim());
  return { text: (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(''), model: data.model || model, usage: data.usage || {} };
}

/** 리포트용: 문의 목록 → 주요 주제 요약 (한국어). items: [{ id, category, lang, text }] */
export async function summarizeInquiries({ apiKey, openaiKey, model = 'claude-sonnet-5-5', items, periodLabel = '', product = null, noteLang = 'English' }) {
  const lines = items.map((x) => `#${x.id} [${x.category || '-'} · ${x.lang || '-'}] ${String(x.text || '').replace(/\s+/g, ' ').slice(0, 300)}`).join('\n');
  const system = `You analyze customer support inquiries for ${productLine(product)} and write a report for the CS/product team.
Group the inquiries into the main topics by what the players actually report (not just by category name). Merge duplicates; ignore test/gibberish inquiries (e.g. "111", "asdf") but mention how many there were.
Write everything in ${noteLang} (concise business style).
Return ONLY JSON:
{"overview": "<2-3 sentence overview of this period>",
 "topics": [{"title": "<short topic name>", "count": <number of inquiries in this topic>, "detail": "<1-2 sentences: what players report, any pattern (version, device, event, time)>", "ticket_ids": [<up to 5 example ids>], "action": "<optional suggested action for the team, or empty>"}],
 "noise": <number of test/gibberish inquiries>}
Sort topics by count desc, at most 8 topics.`;
  const user = `Period: ${periodLabel}\nInquiries (${items.length}):\n${lines}`;
  const r = await callLLM({ model, system, user, apiKey, openaiKey, maxTokens: 2000 });
  const t = r.text, i = t.indexOf('{'), j = t.lastIndexOf('}');
  let out;
  try { out = JSON.parse(t.slice(i, j + 1)); } catch { out = { overview: t.trim().slice(0, 1000), topics: [], noise: 0 }; }
  return { ...out, model: r.model, usage: r.usage };
}

export function createAiDrafter({ apiKey, openaiKey, model = 'claude-sonnet-5-5', knowledgeText, product = null, noteLang = 'English' }) {
  const knowledge = () => knowledgeText || '(no knowledge base)';

  async function draft({ ticket, messages, rules = [], categoryEn, aiGuide = '', bodyOnly = false }) {
    const lang = ticket.game_lang || 'ja';
    const convo = messages.slice(-20).map((m) => `[${m.from === 'customer' ? 'PLAYER' : 'SUPPORT'}] ${m.text.slice(0, 4000)}`).join('\n\n');
    const user = [
      `<knowledge_base>\n${knowledge()}\n</knowledge_base>`,
      `<ticket>\nnumber: ${ticket.number}\ncategory: ${catEn(ticket, categoryEn)}`
        + `\nreply_language: ${LANG_NAME[lang] || lang}\ndevice_locale: ${ticket.device_locale || ''}`
        + `\nplatform: ${ticket.platform || ''}\nlogged_in: ${ticket.usn ? 'yes' : 'no (guest inquiry, reply goes by email)'}\n</ticket>`,
      `<conversation>\n${convo}\n</conversation>`,
      'Write the draft for the latest PLAYER message.',
    ].join('\n\n');

    const data = await callLLM({ model, system: buildSystem(rules, aiGuide, bodyOnly, product, noteLang), user, apiKey, openaiKey });
    const text = data.text;
    const s = text.indexOf('{'), e = text.lastIndexOf('}');
    let out;
    try { out = JSON.parse(text.slice(s, e + 1)); } catch { out = { reply: text.trim(), agent_note_ko: 'AI response format error - showing raw text', needs_human: true, reason_ko: 'format error' }; }
    // 줄바꿈 정리: \r 제거, 3줄 이상 빈 줄은 1줄로
    const tidy = (s) => String(s || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    return {
      reply: tidy(out.reply),
      replyLang: String(out.reply_lang || lang).trim().slice(0, 10),
      agentNote: tidy(out.agent_note_ko),
      needsHuman: out.needs_human !== false,
      reason: String(out.reason_ko || '').trim(),
      autoClass: rules.some((r) => r.id === out.auto_class) ? out.auto_class : null,   // 활성 규칙의 코드만 인정
      model: data.model || model,
      usage: data.usage || {},
    };
  }

  // 상담원 지시(/ai ...)에 따라 현재 답변 초안을 고쳐 씀
  async function revise({ ticket, messages, draft: current, instruction, categoryEn, bodyOnly = false }) {
    const lang = ticket.game_lang || 'ja';
    const convo = messages.slice(-20).map((m) => `[${m.from === 'customer' ? 'PLAYER' : 'SUPPORT'}] ${m.text.slice(0, 4000)}`).join('\n\n');
    const system = `You revise a customer-support reply DRAFT for ${productLine(product)},
following an instruction from the human support agent. The agent will review the result before sending.

Rules:
- Apply the agent's instruction faithfully. The instruction may be written in Korean or another language.
- Keep the reply in the same language as the current draft (the player's language) unless the instruction asks for a different language.
- If there is no current draft, write a new reply to the latest PLAYER message that follows the instruction.
- Keep the chat-friendly format: short paragraphs separated by a blank line, list items one per line
  ("・" for Japanese/Chinese, "- " for English/Korean). No markdown (no **, no #).
- Do not invent policies, compensation or facts that are not in the instruction, the conversation or the knowledge base.
  Promises of in-game currency, items, refunds or compensation are allowed ONLY if the agent's instruction explicitly states them.
- Never ask for passwords or card numbers.${bodyOnly ? BODY_ONLY + '\n  If the current draft has a greeting or closing line, remove it.' : ''}

Return ONLY a JSON object:
{"reply": "<revised draft>", "reply_lang": "<language code of the reply>", "note_ko": "<one short line in ${noteLang}: what you changed>"}`;
    const user = [
      `<knowledge_base>\n${knowledge()}\n</knowledge_base>`,
      `<ticket>\nnumber: ${ticket.number}\ncategory: ${catEn(ticket, categoryEn)}`
        + `\nticket_language: ${LANG_NAME[lang] || lang}\n</ticket>`,
      `<conversation>\n${convo}\n</conversation>`,
      `<current_draft>\n${current || '(none)'}\n</current_draft>`,
      `<agent_instruction>\n${instruction}\n</agent_instruction>`,
    ].join('\n\n');

    const data = await callLLM({ model, system, user, apiKey, openaiKey });
    const text = data.text;
    const s = text.indexOf('{'), e = text.lastIndexOf('}');
    let out;
    try { out = JSON.parse(text.slice(s, e + 1)); } catch { out = { reply: text.trim(), note_ko: 'AI response format error - raw text used' }; }
    const tidy = (x) => String(x || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    return {
      reply: tidy(out.reply),
      replyLang: String(out.reply_lang || lang).trim().slice(0, 10),
      note: tidy(out.note_ko),
      model: data.model || model,
      usage: data.usage || {},
    };
  }

  // 지침에 해당하는지만 판단 (고정 문구 자동 답장용). 지식 베이스·답장 작성 없이 짧게 → 저렴한 모델로 충분
  async function classify({ ticket, messages, rules = [], model: cmodel }) {
    const lang = ticket.game_lang || 'ja';
    const convo = messages.slice(-6).map((m) => `[${m.from === 'customer' ? 'PLAYER' : 'SUPPORT'}] ${m.text.slice(0, 1500)}`).join('\n\n');
    const system = `You triage customer-support messages for ${productLine(product)}
Decide only which situation guideline the LATEST player message matches. Do not write a reply.
${autoSection(rules)}
Set needs_human=true if the message mentions lost data, device change, account recovery, payment, a ban, a specific error to investigate, or repeats an earlier problem.
Return ONLY JSON: {"auto_class": ${autoSchema(rules)}, "needs_human": true|false, "reply_lang": "<language of the latest PLAYER message: ja | zh-hant | zh-hans | en | ko | other ISO code>"}`;
    const user = `<ticket>\ncategory: ${ticket.inquiry_category || ''}\nticket_language: ${LANG_NAME[lang] || lang}\n</ticket>\n\n<conversation>\n${convo}\n</conversation>`;
    const data = await callLLM({ model: cmodel || 'claude-haiku-5-5', system, user, apiKey, openaiKey, maxTokens: 200 });
    const t = data.text, i = t.indexOf('{'), j = t.lastIndexOf('}');
    let out = {};
    try { out = JSON.parse(t.slice(i, j + 1)); } catch { out = { auto_class: null, needs_human: true }; }
    return { autoClass: rules.some((r) => r.id === out.auto_class) ? out.auto_class : null, needsHuman: out.needs_human !== false,
      replyLang: String(out.reply_lang || lang).trim().slice(0, 10), model: data.model, usage: data.usage || {} };
  }

  return { draft, revise, classify };
}
