// K Desk cs/settings v2 (v2: 기본 문구 영어 — 설치 언어가 한국어면 한국어) - 문의 화면 설정 (문의 유형·질문 · AI 자동 답장 규칙 · 답장 알림 문구 · 기타 문구) 기본값·정리·저장

export const TEMPLATE_LANGS = ['ko', 'en', 'ja', 'zh-hant'];
const MAX_TEMPLATE = 2000, MAX_CATS = 20, MAX_STEPS = 12, MAX_OPTS = 20, MAX_RULES = 30;
const ID_RE = /^[a-z][a-z0-9_]{1,29}$/;     // 문의 유형·질문·규칙 코드 (분류 코드·라벨로도 쓰이므로 영문 소문자/숫자/_ 만)

// ───────── 문의 화면 구성 기본값 (지금 앱 동작과 같음) ─────────
// 질문 type: text(직접 입력) / choice(선택지) / image(사진). qk: i18n 질문 키가 단계 코드와 다를 때, lbl: 확인 카드 항목명 키
const AGENT_LABEL = {
  en: { store: 'Store', when: 'When', item: 'Item / amount', detail: 'Details', method: 'Login method', reward: 'Missing reward', complaint: 'Complaint', question: 'Question', game: 'Screen / content' },
  ko: { store: '구매처', when: '일시', item: '상품/금액', detail: '상세 내용', method: '로그인 방식', reward: '누락 보상', complaint: '불만 내용', question: '문의 내용', game: '화면·콘텐츠' },
};
const flowOf = (A) => [
  { id: 'payment_inquiry', steps: [
    { id: 'store', type: 'choice', agent: A.store, options: ['Google Play', 'App Store', 'Web Shop', '{other}'] },
    { id: 'when', type: 'text', agent: A.when },
    { id: 'item', type: 'text', agent: A.item },
    { id: 'receipt', type: 'image', optional: true },
    { id: 'detail', type: 'text', agent: A.detail, message: true },
  ] },
  { id: 'login_issue', steps: [
    { id: 'method', type: 'choice', agent: A.method, options: ['Google', 'Apple', 'Facebook', '{guest}', '{other}'] },
    { id: 'detail', type: 'text', agent: A.detail, message: true },
  ] },
  { id: 'missing_reward', steps: [
    { id: 'reward', type: 'text', agent: A.reward },
    { id: 'when', type: 'text', agent: A.when },
    { id: 'screenshot', type: 'image', optional: true },
    { id: 'detail', type: 'text', agent: A.detail, message: true },
  ] },
  { id: 'complaint', steps: [{ id: 'detail', type: 'text', qk: 'detail_complaint', agent: A.complaint, message: true }] },
  { id: 'game_question', steps: [{ id: 'detail', type: 'text', qk: 'detail_question', agent: A.question, message: true }] },
  { id: 'game_error', steps: [
    { id: 'game', type: 'text', agent: A.game },
    { id: 'when', type: 'text', agent: A.when },
    { id: 'screenshot', type: 'image', optional: true },
    { id: 'detail', type: 'text', agent: A.detail, message: true },
  ] },
  { id: 'other', steps: [{ id: 'detail', type: 'text', agent: A.detail, message: true }] },
];
// 확인 카드 항목명 기본값
const LABELS = {
  ko: { reward: '보상', store: '구매처', when: '일시', item: '상품/금액', method: '로그인 방법', game: '화면·콘텐츠', detail: '문의 내용' },
  en: { reward: 'Reward', store: 'Store', when: 'When', item: 'Item/Amount', method: 'Login Method', game: 'Screen / Content', detail: 'Issue Details' },
  ja: { reward: '届いていない報酬', store: '購入先', when: '日時', item: '商品・金額', method: 'ログイン方法', game: '画面・コンテンツ', detail: 'お問い合わせ内容' },
  'zh-hant': { reward: '未收到的獎勵', store: '儲值管道', when: '時間', item: '商品/金額', method: '登入方式', game: '畫面・內容', detail: '問題內容' },
};

// i18n.json 기본 문구로 기본 문의 화면 구성 만들기
export function buildDefaultForm(i18n = {}, uiLang = 'en') {
  const DEFAULT_FLOW = flowOf(AGENT_LABEL[uiLang === 'ko' ? 'ko' : 'en']);
  const pick = (fn) => { const o = {}; for (const l of TEMPLATE_LANGS) { const v = fn(l, i18n[l] || {}); if (typeof v === 'string' && v) o[l] = v; } return o; };
  return { categories: DEFAULT_FLOW.map((c) => ({
    id: c.id,
    name: pick((l, t) => t.cat?.[c.id]),
    steps: c.steps.map((s) => {
      const st = { id: s.id, type: s.type, optional: !!s.optional, message: !!s.message, agent: s.agent || '',
        q: pick((l, t) => t.q?.[s.qk || s.id]),
        ph: pick((l, t) => t.ph?.[s.qk || s.id] || (s.qk ? t.ph?.detail : '')),
        label: s.type === 'image' ? {} : pick((l) => LABELS[l][s.id]) };
      if (s.type === 'choice') st.options = s.options.map((o) => ({ text: pick((l, t) => (o === '{guest}' ? t.guest : o === '{other}' ? t.other : o)) }));
      return st;
    }),
  })) };
}

// ───────── 자동 답장 규칙 기본값 ─────────
// trigger 'ai': AI가 대화를 보고 aiHint 기준에 맞다고 판단하면 자동 답장 / 'category': 유저가 그 문의 유형으로 접수하면 바로 자동 답장 (고정 문구)
// aiHint = 이럴 때(판단 기준), guide = 이렇게 답장(지침), action = send(자동 발송) | draft(초안만, 상담사 확인) | none(답장 안 함, 표시만)
const RULE_TEXT = {
  en: {
    unclear: { name: 'Unclear request', aiHint: 'The request cannot be understood from the message (random characters, keyboard mashing, numbers only, test text, a single word like "help" with no details).', guide: 'Thank them for contacting us and ask what happened and when, which screen or content, and a screenshot if possible. Short and friendly.' },
    login_basic: { name: 'Simple login issue', aiHint: 'A plain login failure with no special circumstances (cannot log in, stuck on the login screen). Does NOT apply to: lost or deleted account/data, no data after changing device or reinstalling, guest account recovery, changing linked accounts, ban messages, payments, specific errors that need investigation, or repeated contacts about the same problem.', guide: 'Explain the basic login steps from the knowledge base and ask for the login method and the error message or a screenshot.' },
    abusive: { name: 'Abusive / threatening', aiHint: 'Messages containing profanity, insults, slurs or threats (with or without an actual request).', guide: 'Do not respond emotionally. Briefly apologize for the inconvenience, then politely ask only for the information needed to solve any real problem. Do not point out the profanity or mention sanctions. If you see threats of self-harm or violence, set needs_human=true.' },
  },
};
const DEFAULT_RULES = [
  { id: 'unclear', name: '내용 파악 불가', trigger: 'ai', category: '', useTemplate: true, templates: {"ja": "お問い合わせいただきありがとうございます。\n\n内容を正しく確認するため、次の情報をお知らせください。\n・どのようなことが起きたか\n・発生した日時\n・関係するゲーム名\n・可能であれば画面のスクリーンショット\n\nお手数をおかけしますが、よろしくお願いいたします。", "zh-hant": "感謝您的來信。\n\n為了正確確認您的問題，請提供以下資訊：\n・發生了什麼狀況\n・發生的日期與時間\n・相關的遊戲名稱\n・如果可以，請附上畫面截圖\n\n造成您的不便，敬請見諒。", "en": "Thank you for contacting us.\n\nTo look into this correctly, please tell us:\n- What happened\n- When it happened\n- Which game it was in\n- A screenshot of the screen, if possible\n\nThank you for your help.", "ko": "문의해 주셔서 감사합니다.\n\n정확히 확인하기 위해 아래 내용을 알려 주세요.\n- 어떤 일이 있었는지\n- 언제 있었는지\n- 관련된 게임 이름\n- 가능하면 화면 스크린샷\n\n번거롭게 해 드려 죄송합니다."}, action: 'send', tags: [], priority: '',
    aiHint: '유저 메시지에서 문의 내용을 알 수 없음 (무작위 글자, 자판 연타, 숫자만, 테스트 문구, "도와줘" 같은 한 단어만 있고 내용 없음).',
    guide: '문의해 줘서 고맙다고 하고, 어떤 일이 언제 있었는지, 관련 화면이나 콘텐츠, 가능하면 스크린샷을 부탁해요. 짧고 친절하게.' },
  { id: 'login_basic', name: '단순 로그인 불가', trigger: 'ai', category: '', useTemplate: true, templates: {"ja": "お問い合わせいただきありがとうございます。\n\nログインできない場合は、次の手順をお試しください。\n・アプリを最新バージョンに更新する\n・端末を再起動し、通信環境を確認する\n・以前と同じ連携方法（Google / Apple / Facebook）でログインする\n\n改善しない場合は、次の情報をお知らせください。\n・ご利用のログイン方法（Google / Apple / Facebook / ゲスト）\n・表示されるエラーメッセージ、または画面のスクリーンショット\n\n確認のうえ、担当者よりご案内いたします。", "zh-hant": "感謝您的來信。\n\n無法登入時，請先嘗試以下步驟：\n・將遊戲更新至最新版本\n・重新啟動裝置並確認網路連線\n・使用與之前相同的綁定方式（Google / Apple / Facebook）登入\n\n若問題仍未解決，請提供以下資訊：\n・您使用的登入方式（Google / Apple / Facebook / 訪客）\n・顯示的錯誤訊息或畫面截圖\n\n我們確認後將由專人為您說明。", "en": "Thank you for contacting us.\n\nIf you can't log in, please try the following first:\n- Update the app to the latest version\n- Restart your device and check your network connection\n- Log in with the same method you linked before (Google / Apple / Facebook)\n\nIf the problem continues, please let us know:\n- Your login method (Google / Apple / Facebook / Guest)\n- The error message shown, or a screenshot of the screen\n\nOur team will check and get back to you.", "ko": "문의해 주셔서 감사합니다.\n\n로그인이 안 될 때는 먼저 아래 방법을 해 보세요.\n- 앱을 최신 버전으로 업데이트\n- 기기를 재시작하고 네트워크 연결 확인\n- 이전과 같은 연동 방식(Google / Apple / Facebook)으로 로그인\n\n그래도 안 되면 아래 정보를 알려 주세요.\n- 사용하시는 로그인 방식(Google / Apple / Facebook / 게스트)\n- 표시되는 오류 메시지 또는 화면 스크린샷\n\n확인 후 담당자가 안내해 드리겠습니다."}, action: 'send', tags: [], priority: '',
    aiHint: '특별한 사정 없는 단순 로그인 실패 (로그인이 안 됨, 로그인 화면에서 멈춤). '
      + '계정·데이터 분실/삭제, 기기 변경·재설치 후 데이터 없음, 게스트 계정 복구, 계정 연동 변경, 이용 정지 메시지, 결제, 조사가 필요한 특정 오류, 같은 문제로 반복 문의한 경우는 해당하지 않음.',
    guide: '지식 베이스의 기본 로그인 방법을 안내하고, 로그인 방식과 오류 메시지 또는 스크린샷을 물어봐요.' },
  { id: 'abusive', name: '욕설·위협', trigger: 'ai', category: '', useTemplate: false, action: 'draft', tags: ['abusive'], priority: 'high',
    aiHint: '욕설, 비하, 모욕, 협박이 들어간 메시지 (문의 내용이 함께 있든 없든).',
    guide: '감정적으로 대응하지 말고, 불편을 드려 죄송하다고 짧게 사과한 뒤 실제 문제가 있으면 해결에 필요한 정보만 정중히 요청해요. '
      + '욕설을 지적하거나 제재·처벌을 언급하지 않아요. 자해나 폭력 위협이 보이면 needs_human=true.' },
];
const emptyTemplates = () => Object.fromEntries(TEMPLATE_LANGS.map((l) => [l, '']));

export function defaultSettings(env = {}, i18n = {}) {
  return {
    aiDraft: env.AI_DRAFT_ENABLED === 'true',
    aiDraftMode: 'manual',   // manual = 상담원이 'AI 초안 만들기'를 눌렀을 때만 (자동 답장 판단은 항상 자동)
    aiGuide: '',   // 모든 AI 답장에 공통으로 적용할 지침 (말투·금지 표현 등)
    autoReply: {
      enabled: env.AI_AUTO_REPLY_ENABLED === 'true',
      rules: DEFAULT_RULES.map((r) => ({ ...r, ...(env.UI_LANG === 'ko' ? {} : RULE_TEXT.en[r.id] || {}), enabled: true, templates: { ...emptyTemplates(), ...(r.templates || {}) } })),
    },
    // 상담원 답장 알림 문구 (FCM·APNs 직접 · 웹훅 · CleverTap 직접 발송). 잠금 화면에 보이므로 답장 내용은 넣지 않음
    push: {
      enabled: true,
      deepLink: env.CS_PUSH_DEEPLINK || '',
      texts: {
        ko: { title: '고객센터', body: '문의하신 내용에 답변이 도착했어요.' },
        en: { title: 'Customer Support', body: 'You have a new reply to your inquiry.' },
        ja: { title: 'カスタマーサポート', body: 'お問い合わせへの返信が届きました。' },
        'zh-hant': { title: '客服中心', body: '您的問題已有新的回覆。' },
      },
      // 상담원이 먼저 보낸 메시지(아웃바운드) 푸시 문구
      outboundTexts: {
        ko: { title: '고객센터', body: '고객센터에서 메시지가 도착했어요.' },
        en: { title: 'Customer Support', body: 'You have a new message from Customer Support.' },
        ja: { title: 'カスタマーサポート', body: 'カスタマーサポートからメッセージが届きました。' },
        'zh-hant': { title: '客服中心', body: '您有一則來自客服中心的新訊息。' },
      },
    },
    ui: { texts: {} },            // 문의 화면 기타 문구 수정값: { 언어: { 'hello': '...', 'title': '...' } } (기본값은 public/i18n.json)
    form: buildDefaultForm(i18n, env.UI_LANG), // 문의 유형 · 질문 · 선택지 (관리 페이지에서 추가/삭제)
  };
}

// 관리 페이지의 '기타 문구'에 보일 키 (문의 유형·질문 문구는 form에서 따로 관리하므로 제외)
export const isFlowKey = (k) => k.startsWith('cat.')
  || (k.startsWith('q.') && !['q.email', 'q.email_opt'].includes(k))
  || (k.startsWith('ph.') && !['ph.email', 'ph.chat'].includes(k));

const UI_KEY = /^[a-z_]{1,20}(\.[a-z_]{1,20})?$/;

// 기본 문구(i18n.json)에 수정값을 덮어씌운 결과 (기본값에 있는 키만 허용)
export function mergeUi(defaults, texts) {
  const out = structuredClone(defaults);
  for (const [lang, map] of Object.entries(texts || {})) {
    if (!out[lang] || !map || typeof map !== 'object') continue;
    for (const [k, v] of Object.entries(map)) {
      if (typeof v !== 'string' || !v.trim()) continue;
      const [a, b] = k.split('.');
      if (b === undefined) { if (typeof out[lang][a] === 'string') out[lang][a] = v; }
      else if (out[lang][a] && typeof out[lang][a][b] === 'string') out[lang][a][b] = v;
    }
  }
  return out;
}

// { 언어: 문구 } 정리 (알 수 없는 언어·빈 문구 제거, 길이 제한)
const textMap = (m, max = 500) => {
  const o = {};
  if (m && typeof m === 'object') for (const l of TEMPLATE_LANGS) { const v = m[l]; if (typeof v === 'string' && v.trim()) o[l] = v.replace(/\r/g, '').slice(0, max); }
  return o;
};

// 문의 화면 구성 정리: 형식이 틀린 항목은 버림 (문구가 하나도 없는 유형/질문, 중복·잘못된 코드 등). 유효한 유형이 하나도 없으면 기존 값 유지
function sanitizeForm(input, fallback) {
  if (!Array.isArray(input?.categories)) return fallback;
  const seen = new Set(), cats = [];
  for (const c of input.categories.slice(0, MAX_CATS)) {
    if (!c || typeof c !== 'object' || !ID_RE.test(String(c.id)) || seen.has(c.id)) continue;
    const name = textMap(c.name, 60);
    if (!Object.keys(name).length) continue;
    const stepSeen = new Set(['email']), steps = [];
    for (const s of Array.isArray(c.steps) ? c.steps.slice(0, MAX_STEPS) : []) {
      if (!s || typeof s !== 'object' || !ID_RE.test(String(s.id)) || stepSeen.has(s.id)) continue;
      const q = textMap(s.q);
      if (!Object.keys(q).length) continue;
      const type = ['text', 'choice', 'image'].includes(s.type) ? s.type : 'text';
      const st = { id: s.id, type, optional: !!s.optional, message: !!s.message,
        agent: String(s.agent || '').replace(/[\r\n]/g, ' ').replace(/\s:\s/g, ' ').trim().slice(0, 30),   // 접수 양식이 "라벨 : 값" 형식이라 ' : ' 제거
        q, ph: textMap(s.ph, 100), label: textMap(s.label, 40) };
      if (type === 'choice') {
        st.options = (Array.isArray(s.options) ? s.options.slice(0, MAX_OPTS) : []).map((o) => ({ text: textMap(o?.text, 60) })).filter((o) => Object.keys(o.text).length);
        if (!st.options.length) continue;
      }
      stepSeen.add(s.id); steps.push(st);
    }
    seen.add(c.id); cats.push({ id: c.id, name, steps });
  }
  return cats.length ? { categories: cats } : fallback;
}

// 자동 답장 규칙 정리 (전부 지운 빈 목록도 허용)
function sanitizeRules(arr, fallback) {
  if (!Array.isArray(arr)) return fallback;
  const seen = new Set(), out = [];
  for (const r of arr.slice(0, MAX_RULES)) {
    if (!r || typeof r !== 'object' || !ID_RE.test(String(r.id)) || seen.has(r.id)) continue;
    const trigger = r.trigger === 'category' ? 'category' : 'ai';
    out.push({
      id: r.id,
      name: String(r.name || '').replace(/[\r\n]/g, ' ').trim().slice(0, 60) || r.id,
      enabled: r.enabled !== false,
      trigger,
      category: ID_RE.test(String(r.category || '')) ? r.category : '',
      aiHint: String(r.aiHint || '').replace(/\r/g, '').slice(0, 2000),
      guide: String(r.guide || '').replace(/\r/g, '').slice(0, 2000),
      action: ['send', 'draft', 'none'].includes(r.action) ? r.action : 'send',
      tags: (Array.isArray(r.tags) ? r.tags : String(r.tags || '').split(',')).map((x) => String(x).trim().replace(/\s+/g, '_')).filter((x) => /^[\p{L}\p{N}_-]{1,30}$/u.test(x)).slice(0, 5),
      priority: ['low', 'normal', 'high', 'urgent'].includes(r.priority) ? r.priority : '',
      useTemplate: trigger === 'category' ? true : !!r.useTemplate,
      templates: Object.fromEntries(TEMPLATE_LANGS.map((l) => [l, typeof r.templates?.[l] === 'string' ? r.templates[l].replace(/\r/g, '').slice(0, MAX_TEMPLATE) : ''])),
    });
    seen.add(r.id);
  }
  return out;
}

// 저장된 값/입력값을 정해진 모양으로 정리 (알 수 없는 키 제거, 길이 제한)
export function sanitize(input, base) {
  const out = structuredClone(base);
  const i = input && typeof input === 'object' ? input : {};
  if (typeof i.aiDraft === 'boolean') out.aiDraft = i.aiDraft;
  if (i.aiDraftMode === 'auto' || i.aiDraftMode === 'manual') out.aiDraftMode = i.aiDraftMode;
  if (out.aiDraftMode !== 'auto') out.aiDraftMode = 'manual';
  if (typeof i.aiGuide === 'string') out.aiGuide = i.aiGuide.replace(/\r/g, '').slice(0, 4000);
  if (typeof out.aiGuide !== 'string') out.aiGuide = '';
  if (i.categoryAliases && typeof i.categoryAliases === 'object') {
    out.categoryAliases = Object.fromEntries(Object.entries(i.categoryAliases).filter(([k, v]) => ID_RE.test(k) && ID_RE.test(String(v)) && k !== v).slice(0, 50));
  }
  if (!out.categoryAliases || typeof out.categoryAliases !== 'object') out.categoryAliases = {};
  if (!out.ui) out.ui = { texts: {} };
  const pu = i.push && typeof i.push === 'object' ? i.push : {};
  if (typeof pu.enabled === 'boolean') out.push.enabled = pu.enabled;
  if (typeof pu.deepLink === 'string') out.push.deepLink = pu.deepLink.trim().slice(0, 300);
  for (const l of TEMPLATE_LANGS) {
    for (const f of ['title', 'body']) {
      const v = pu.texts?.[l]?.[f];
      if (typeof v === 'string' && v.trim()) out.push.texts[l][f] = v.replace(/\r/g, '').slice(0, f === 'title' ? 60 : 200);
    }
  }
  for (const l of TEMPLATE_LANGS) {   // 먼저 보낸 메시지 푸시 문구
    for (const f of ['title', 'body']) {
      const v = pu.outboundTexts?.[l]?.[f];
      if (typeof v === 'string' && v.trim()) out.push.outboundTexts[l][f] = v.replace(/\r/g, '').slice(0, f === 'title' ? 60 : 200);
    }
  }
  const a = i.autoReply && typeof i.autoReply === 'object' ? i.autoReply : {};
  if (typeof a.enabled === 'boolean') out.autoReply.enabled = a.enabled;
  if (Array.isArray(a.rules)) {
    out.autoReply.rules = sanitizeRules(a.rules, out.autoReply.rules);
  } else {
    // v2 형식(autoReply.unclear / autoReply.login_basic) 저장 파일 → 규칙으로 옮김
    for (const r of out.autoReply.rules) {
      const o = a[r.id];
      if (!o || typeof o !== 'object') continue;
      if (typeof o.enabled === 'boolean') r.enabled = o.enabled;
      if (typeof o.useTemplate === 'boolean') r.useTemplate = o.useTemplate;
      for (const l of TEMPLATE_LANGS) if (typeof o.templates?.[l] === 'string') r.templates[l] = o.templates[l].replace(/\r/g, '').slice(0, MAX_TEMPLATE);
    }
  }
  if (!out.autoReply.rules) out.autoReply.rules = [];
  if (i.form !== undefined) out.form = sanitizeForm(i.form, out.form);
  // 기타 문구: 보낸 값으로 통째로 교체 (빈 문구 = 기본값으로 되돌림)
  const t = i.ui?.texts;
  if (t && typeof t === 'object') {
    out.ui.texts = {};
    for (const l of TEMPLATE_LANGS) {
      const m = t[l];
      if (!m || typeof m !== 'object') continue;
      for (const [k, v] of Object.entries(m)) {
        if (UI_KEY.test(k) && typeof v === 'string' && v.trim()) (out.ui.texts[l] ||= {})[k] = v.replace(/\r/g, '').slice(0, 500);
      }
    }
  }
  return out;
}

// D1 저장. 같은 Worker 인스턴스 안에서는 10초 동안 캐시
let cache = null, cacheAt = 0;
export function createSettings(env, i18n) {
  const defaults = defaultSettings(env, i18n);
  async function load() {
    if (cache && Date.now() - cacheAt < 10000) return cache;
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'cs'").first();
    try { cache = row ? sanitize(JSON.parse(row.value), defaults) : defaults; } catch { cache = defaults; }
    cacheAt = Date.now();
    return cache;
  }
  async function save(input) {
    const next = sanitize(input, await load());
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('cs', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(JSON.stringify(next)).run();
    cache = next; cacheAt = Date.now();
    return next;
  }
  return { load, save, defaults };
}
