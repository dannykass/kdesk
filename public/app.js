// K Desk 상담사 앱 v3 (v3: 영어 기본 · 한국어 선택 L(영어, 한국어), 앱 관리(App ID·신원 확인) 개발 탭, 블루 테마 / v2: FCM·APNs 직접 알림) — 티켓 · 리포트 · 설정 · 개발 탭
// 화면 언어: 영어 기본, 한국어 선택 (설치 언어 · 상담사별 설정 → localStorage kd_lang). L(영어, 한국어)
const KD_LANG = (() => { try { return localStorage.getItem('kd_lang') === 'ko' ? 'ko' : 'en'; } catch { return 'en'; } })();
const L = (en, ko) => (KD_LANG === 'ko' ? ko : en);
document.documentElement.lang = KD_LANG;
(function () {   // 고정 HTML 문구: 영어 원문 → 한국어 (한국어 화면일 때만)
  if (KD_LANG !== 'ko') return;
  const KO = {"Loading…": "불러오는 중…", "Search user ID · email · text": "유저 ID · 이메일 · 내용 검색", "Developers": "개발", "Settings": "설정", "Reports": "리포트", "Tickets": "티켓", "Overview": "오버뷰"};
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) { const k = n.nodeValue.trim(); if (k && KO[k]) n.nodeValue = n.nodeValue.replace(k, KO[k]); }
  document.querySelectorAll('[placeholder],[title],[aria-label]').forEach((el) => ['placeholder', 'title', 'aria-label'].forEach((a) => { const v = el.getAttribute(a); if (v && KO[v.trim()]) el.setAttribute(a, KO[v.trim()]); }));
  if (KO[document.title]) document.title = KO[document.title];
})();
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { new: L("New", "신규"), open: L("Open", "진행 중"), pending_user: L("Waiting on user", "유저 응답 대기"), solved: L("Solved", "해결"), closed: L("Closed", "종료") };
const LANG = { ja: L("Japanese", "일본어"), 'zh-hant': L("Traditional Chinese", "번체"), 'zh-hans': L("Simplified Chinese", "간체"), en: L("English", "영어"), ko: L("Korean", "한국어") };
// 담당 언어 묶음 (기기 언어로 판별)
const routeLangs = () => [['ja', L("Japanese", "일본어")], ['zh-hant', L("Traditional Chinese", "번체 중국어")], ['zh-hans', L("Simplified Chinese", "간체 중국어")], ['ko', L("Korean", "한국어")], ['en', L("Other (reply in English)", "그 외 (영어로 응대)")]];
// 기기 언어(지역) 세부 항목 — 서버 localeKey 와 같은 키. 기본값은 서버 LOCALE_DEFAULTS 와 같음
const LOCALE_ROWS = [['ja', L("Japanese", "일본어"), 'ja, ja-JP'], ['zh-tw', L("Taiwan", "대만"), 'zh-TW, zh-Hant-TW'], ['zh-hk', L("Hong Kong", "홍콩"), 'zh-HK, zh-Hant-HK'], ['zh-mo', L("Macau", "마카오"), 'zh-MO'],
  ['zh-hant', L("Traditional script (no region)", "번체 표기 (지역 없음)"), 'zh-Hant'], ['zh', L("Chinese (no region or script)", "중국어 (지역·표기 없음)"), 'zh'], ['zh-cn', L("Mainland China", "중국 본토"), 'zh-CN, zh-Hans-CN'], ['zh-sg', L("Singapore", "싱가포르"), 'zh-SG'],
  ['zh-my', L("Malaysia", "말레이시아"), 'zh-MY'], ['zh-hans', L("Simplified script (no region)", "간체 표기 (지역 없음)"), 'zh-Hans'], ['ko', L("Korean", "한국어"), 'ko, ko-KR'], ['en', L("English", "영어"), 'en, en-US …'],
  ['th', L("Thai", "태국어"), 'th'], ['vi', L("Vietnamese", "베트남어"), 'vi'], ['id', L("Indonesian", "인도네시아어"), 'id'], ['other', L("Other languages", "그 밖의 언어"), L("All languages not listed above", "위에 없는 모든 언어")]];
const LOCALE_DEFAULTS = { ja: 'ja', 'zh-tw': 'zh-hant', 'zh-hk': 'zh-hant', 'zh-mo': 'zh-hant', 'zh-hant': 'zh-hant', zh: 'zh-hant', 'zh-cn': 'zh-hans', 'zh-sg': 'zh-hans', 'zh-my': 'zh-hans', 'zh-hans': 'zh-hans', ko: 'ko', en: 'en', th: 'en', vi: 'en', id: 'en', other: 'en' };
const localeRouting = () => ({ ...LOCALE_DEFAULTS, ...JSON.parse(st.meta?.settings?.locale_routing || '{}') });
const GE = { live: 'LIVE', dev: 'QA' };
const PRIORITY = { low: L("Low", "낮음"), normal: L("Normal", "보통"), high: L("High", "높음"), urgent: L("Urgent", "긴급") };
const ROLE = { admin: L("Admin", "관리자"), agent: L("Agent", "상담사"), viewer: L("Viewer", "보기 전용") };
const FTYPE = { text: L("Text", "글자"), number: L("Number", "숫자"), select: L("Select", "선택"), checkbox: L("Checkbox", "체크"), date: L("Date", "날짜") };
const ACTION = { created: L("Created", "접수"), assigned: L("Assigned", "배정"), status: L("Status", "상태"), category: L("Category", "분류"), priority: L("Priority", "우선순위"), replied: L("Reply", "답장"), note: L("Internal note", "내부 메모"), push: L("Push sent", "푸시 발송"), csat: L("CSAT", "만족도"),
  incident_linked: L("Linked to incident", "장애 연결"), incident_broadcast: L("Incident broadcast", "장애 일괄 안내"), tags: L("Tags", "태그"), user_field: L("User fields", "유저 필드") };
const st = { listCache: new Map(), pref: null, metaAt: 0, me: null, prefs: {}, meta: null, macros: [], env: 'local', view: 'mine', filters: {}, q: '', selected: new Set() };
const MLANGS = KD_LANG === 'ko' ? ['ko', 'ja', 'zh-hant', 'en'] : ['en', 'ja', 'zh-hant', 'ko'];   // 설정 화면 언어 칸은 화면 언어 먼저

async function api(method, path, body) {
  const r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/me') { location.href = '/login'; return new Promise(() => {}); }   // 로그인이 풀리면 로그인 화면으로
  if (!r.ok) throw Object.assign(new Error(j.error || r.status), { status: r.status, body: j });
  return j;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2000); }
const fmt = (ts) => { if (!ts) return '-'; const d = new Date(ts * 1000); const diff = (Date.now() - d) / 1000;
  if (diff < 60) return L("just now", "방금"); if (diff < 3600) return `${Math.floor(diff / 60)}${L("m ago", "분 전")}`; if (diff < 86400) return `${Math.floor(diff / 3600)}${L("h ago", "시간 전")}`;
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const dur = (s) => (s == null ? '-' : s < 3600 ? `${Math.round(s / 60)}${L("m", "분")}` : `${(s / 3600).toFixed(1)}${L("h", "시간")}`);
const catName = (code) => st.meta?.categories.find((c) => c.code === code)?.name_ko || code || '-';
const agentName = (email) => st.meta?.agents.find((a) => a.email === email)?.name || email || L("Unassigned", "미배정");
const pill = (cls, text) => `<span class="pill ${cls}">${esc(text)}</span>`;
const tagColor = (name) => st.meta?.tags.find((t) => t.name === name)?.color || '#8e8c99';
const tagPill = (name, removable) => `<span class="tag" style="background:${esc(tagColor(name))}">${esc(name)}${removable ? `<button data-rmtag="${esc(name)}${L("\" title=\"Remove\">✕", "\" title=\"빼기\">✕")}</button>` : ''}</span>`;
const isAdmin = () => st.me?.role === 'admin';
const fieldVal = (f, attrs, contactFields, t) => f.source === 'custom' ? contactFields[f.key] : f.key === 'usn' ? t?.usn : f.key === 'email' ? (t?.email || '') : attrs[f.key];
const showVal = (f, v) => v == null || v === '' ? '-' : f.type === 'checkbox' ? (v ? '✓' : '-') : String(v);
const catPill = (code) => code ? `<span class="cat">${esc(catName(code))}</span>` : '-';
// 배정 언어 선택 (여러 개)
const langPick = (cls, value) => { const on = new Set(String(value || '').split(',').map((x) => x.trim()).filter(Boolean));
  return `<span class="lp ${cls}">${routeLangs().map(([l]) => l).map((l) => `<button type="button" data-l="${l}" class="${on.has(l) ? 'on' : ''}">${LANG[l]}</button>`).join('')}</span>`; };
const lpVal = (el) => $$('button.on', el).map((b) => b.dataset.l).join(',');
function bindLangPicks(root = document) { $$('.lp button', root).forEach((b) => b.onclick = () => b.classList.toggle('on')); }
// 드래그로 순서 바꾸기. handle 이 있으면 그 손잡이를 잡았을 때만 끌림 (줄 안 입력칸 보호)
function sortable(items, onDrop, handle) {
  let drag = null;
  items.forEach((el) => {
    el.draggable = !handle;
    if (handle) { const h = $(handle, el); if (h) h.onmousedown = () => { el.draggable = true; }; }
    el.ondragstart = (e) => { drag = el; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); };
    el.ondragend = () => { el.classList.remove('dragging'); if (handle) el.draggable = false; if (drag) { drag = null; onDrop(); } };
    el.ondragover = (e) => {
      if (!drag || drag === el || drag.parentNode !== el.parentNode) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const after = el.tagName === 'TH' ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
      el.parentNode.insertBefore(drag, after ? el.nextSibling : el);
    };
  });
}
async function savePrefs(patch) { const r = await api('PATCH', '/me', { prefs: patch }); st.prefs = r.prefs || st.prefs; }

/* ───────── 사이드바 ───────── */
async function loadViews() {
  const views = await api('GET', '/views' + (st.filters.game_env ? `?game_env=${st.filters.game_env}` : ''));
  st.views = views;
  const onList = /^#\/(\?|$)|^$/.test(location.hash);
  $('#sidebar').innerHTML = (st.filters.game_env ? `<div class="muted" style="padding:2px 10px 8px;font-size:12px">${GE[st.filters.game_env]} ${L("Server inquiries only", "서버 문의만")}</div>` : '') + views.map((v) =>
    `<a class="v ${v.key === st.view && onList ? 'on' : ''} ${v.alert && v.count ? 'alert' : ''}" href="#/?view=${esc(v.key)}">
      <span>${esc(v.name)}</span><span class="n">${v.count}</span></a>`).join('') + `<div id="sbHist">${st.sbHist || ''}</div>`;
}
// 왼쪽 뷰 목록 아래 — 지금 보는 티켓 유저의 문의 이력 (지금 티켓 포함, 최신순)
function setSideHistory(d) {
  if (!d) { st.sbHist = ''; } else {
    const t = d.ticket, list = [{ id: t.id, subject: t.subject, status: t.status, category: t.category, created_at: t.created_at }, ...d.other_tickets].sort((a, b) => b.id - a.id);
    st.sbHist = `<div class="sbhist"><div class="hd">${L("This user's inquiries", "이 유저의 문의")} <span class="n">${list.length}</span></div>${list.map((o) =>
      `<a class="hi ${o.id === t.id ? 'on' : ''}" href="#/t/${o.id}"><div class="l1"><span>#${o.id} ${esc(catName(o.category))}</span>${pill('st-' + o.status, STATUS[o.status])}</div>
        <div class="l2">${esc(String(o.subject || '').replace(/^[^·]*·\s*/, '').slice(0, 40))}</div><div class="l3">${fmt(o.created_at)}</div></a>`).join('')}</div>`;
  }
  const el = $('#sbHist'); if (el) el.innerHTML = st.sbHist;
}

/* ───────── 목록 ───────── */
// 목록: 같은 조건으로 본 적이 있으면 그 목록을 바로 그리고, 새로 받은 게 다르면 다시 그림
async function renderList() {
  st.selected.clear();
  const qs = new URLSearchParams({ view: st.view, ...st.filters, ...(st.q ? { q: st.q } : {}) });
  const key = qs.toString(), hash = location.hash;
  const cached = st.listCache.get(key);
  if (cached) drawList(cached);
  const rows = await api('GET', '/tickets?' + qs);
  st.listCache.set(key, rows);
  if (location.hash !== hash) return;   // 그사이 다른 화면으로 갔으면 그리지 않음
  if (!cached || JSON.stringify(cached) !== JSON.stringify(rows)) drawList(rows);
}
function drawList(rows) {
  st.selected.clear();
  const allFields = st.meta.fields.filter((f) => f.active);   // 모든 유저 필드를 열로 고를 수 있음 (기본 표시는 show_in_list)
  // 목록 열: 기본 순서 + 유저 필드. 상담사가 끌어 바꾼 순서(prefs.list_cols)가 있으면 그 순서
  const COLS = {
    id: { th: '#', td: (t) => `<td>${t.id}</td>` },
    subject: { th: L("Subject", "제목"), td: (t, x) => `<td class="subj"><div class="s">${t.game_env === 'dev' ? pill('qa', 'QA') + ' ' : ''}${t.is_incident ? pill('inc', L("Incident", "장애")) + ' ' : ''}${t.incident_id ? pill('', L("Incident #", "장애 #") + t.incident_id) + ' ' : ''}${esc(t.subject || L("(no subject)", "(제목 없음)"))}</div>
        <div class="muted">${t.usn ? L("User ID ", "유저 ID ") + esc(t.usn) : esc(t.email || t.channel)}${t.last_reply_by === 'ai' ? L(" · AI reply", " · AI 답장") : ''} ${x.labels.map((l) => tagPill(l)).join('')}</div></td>` },
    category: { th: L("Category", "유형"), td: (t) => `<td>${catPill(t.category)}</td>` },
    lang: { th: L("Language", "언어"), td: (t) => `<td>${LANG[t.lang] || t.lang || '-'}</td>` },
    status: { th: L("Status", "상태"), td: (t) => `<td>${pill('st-' + t.status, STATUS[t.status])} ${t.priority !== 'normal' ? `<span class="pr-${t.priority}">${PRIORITY[t.priority]}</span>` : ''}</td>` },
    assignee: { th: L("Assignee", "담당"), td: (t) => `<td>${esc(agentName(t.assignee))}</td>` },
    ...Object.fromEntries(allFields.map((f) => [`f:${f.key}`, { th: f.label, td: (t, x) => `<td>${esc(showVal(f, fieldVal(f, x.a, x.cf, t)))}</td>` }])),
    updated: { th: L("Updated", "업데이트"), td: (t) => `<td class="muted">${fmt(t.updated_at)}</td>` },
  };
  // 보이는 열 = 내가 저장한 순서 + 기본 열(기본 항목·목록 표시 유저 필드) 중 내가 숨기지 않은 것
  const defaultCols = Object.keys(COLS).filter((k) => !k.startsWith('f:') || allFields.find((f) => `f:${f.key}` === k)?.show_in_list);
  const hidden = new Set(st.prefs.list_hidden || []);
  const saved = (st.prefs.list_cols || []).filter((k) => COLS[k] && !hidden.has(k));
  const cols = [...saved, ...defaultCols.filter((k) => !saved.includes(k) && !hidden.has(k))];
  if (!cols.includes('subject')) cols.unshift('subject');
  st.colInfo = { COLS, cols };
  const opts = (arr, cur) => arr.map(([k, v]) => `<option value="${esc(k)}" ${cur === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
  const agents = st.meta.agents.filter((a) => a.active && a.role !== 'viewer').map((a) => [a.email, a.name]);
  $('#main').innerHTML = `
    <div class="bar">
      <h2>${esc((st.views || []).find((v) => v.key === st.view)?.name || $('#sidebar .v.on span')?.textContent || L("Tickets", "티켓"))}</h2>
      <select id="fCat"><option value="">${L("All categories", "모든 유형")}</option>${opts(st.meta.categories.map((c) => [c.code, c.name_ko]), st.filters.category)}</select>
      <select id="fLang"><option value="">${L("All languages", "모든 언어")}</option>${opts(Object.entries(LANG), st.filters.lang)}</select>
      <select id="fGe" title="${L("Game server", "게임 서버")}"><option value="">${L("All game servers", "모든 게임 서버")}</option>${opts(Object.entries(GE), st.filters.game_env)}</select>
      <select id="fTag"><option value="">${L("All tags", "모든 태그")}</option>${opts(st.meta.tags.map((t) => [t.name, `${t.name}${t.open_count ? ` (${t.open_count})` : ''}`]), st.filters.tag)}</select>
      ${st.q ? `<span class="pill">${L("Search:", "검색:")} ${esc(st.q)} <a href="#" id="clearQ">✕</a></span>` : ''}
      <span style="flex:1"></span>
      <button id="colSet" title="${L("Columns shown in the list, and their order", "목록에 보일 열과 순서")}">${L("Columns", "열 설정")}</button>
      ${st.me.role !== 'viewer' ? L("<a class=\"btn\" href=\"#/outbound\" id=\"goOut\">✉ Send first</a>", "<a class=\"btn\" href=\"#/outbound\" id=\"goOut\">✉ 먼저 보내기</a>") : ''}
      <span id="bulk" style="display:none" class="bar">
        <span class="muted" id="bulkN"></span>
        <select id="bAssign"><option value="">${L("Assign to…", "담당자 지정…")}</option>${opts(agents)}</select>
        <select id="bStatus"><option value="">${L("Change status…", "상태 변경…")}</option>${opts(Object.entries(STATUS))}</select>
        <select id="bTag"><option value="">${L("Add tag…", "태그 붙이기…")}</option>${opts(st.meta.tags.map((t) => [t.name, t.name]))}</select>
      </span>
    </div>
    ${rows.length ? `<table id="tlist"><thead><tr><th><input type="checkbox" id="all"></th>${cols.map((k) => `<th draggable="true" data-col="${esc(k)}${L("\" title=\"Drag to reorder columns\">", "\" title=\"끌어서 열 순서 바꾸기\">")}${esc(COLS[k].th)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map((t) => { const ctx = { a: JSON.parse(t.attrs || '{}'), cf: JSON.parse(t.contact_fields || '{}'), labels: JSON.parse(t.labels || '[]') };
      return `<tr class="row" data-id="${t.id}"><td><input type="checkbox" class="sel" value="${t.id}"></td>${cols.map((k) => COLS[k].td(t, ctx)).join('')}</tr>`; }).join('')}
    </tbody></table>` : L("<div class=\"empty\">No tickets</div>", "<div class=\"empty\">티켓이 없어요</div>")}`;
  // 열 제목을 끌어 순서 변경 → 상담사별 저장
  sortable($$('#tlist th[data-col]'), async () => { const order = $$('#tlist th[data-col]').map((th) => th.dataset.col); await savePrefs({ list_cols: order }).catch(() => {}); renderList(); });
  $('#colSet').onclick = (e) => { e.stopPropagation(); openColPanel(); };
  $('#fCat').onchange = (e) => setFilter('category', e.target.value);
  $('#fLang').onchange = (e) => setFilter('lang', e.target.value);
  $('#fTag').onchange = (e) => setFilter('tag', e.target.value);
  $('#fGe').onchange = (e) => { setFilter('game_env', e.target.value); savePrefs({ game_env: e.target.value }).catch(() => {}); loadViews(); };
  $('#clearQ') && ($('#clearQ').onclick = (e) => { e.preventDefault(); st.q = ''; $('#search').value = ''; renderList(); });
  $$('tr.row').forEach((tr) => {
    tr.onclick = (e) => { if (e.target.type !== 'checkbox') location.hash = `#/t/${tr.dataset.id}`; };
    // 마우스를 올리면 상세를 미리 받아 둠 (누르는 순간 바로 열리게)
    tr.onmouseenter = () => { clearTimeout(tr._pf); tr._pf = setTimeout(() => prefetchDetail(+tr.dataset.id), 120); };
    tr.onmouseleave = () => clearTimeout(tr._pf);
  });
  const syncBulk = () => { $('#bulk').style.display = st.selected.size ? 'flex' : 'none'; $('#bulkN').textContent = `${st.selected.size}${L(" selected", "건 선택")}`; };
  $$('.sel').forEach((cb) => cb.onchange = () => { cb.checked ? st.selected.add(+cb.value) : st.selected.delete(+cb.value); syncBulk(); });
  $('#all') && ($('#all').onchange = (e) => $$('.sel').forEach((cb) => { cb.checked = e.target.checked; cb.onchange(); }));
  const bulk = async (patch) => { await api('POST', '/tickets/bulk', { ids: [...st.selected], patch }); toast(`${st.selected.size}${L(" updated", "건 변경")}`); await reloadMeta(); refresh(); };
  $('#bAssign') && ($('#bAssign').onchange = (e) => e.target.value && bulk({ assignee: e.target.value }));
  $('#bStatus') && ($('#bStatus').onchange = (e) => e.target.value && bulk({ status: e.target.value }));
  $('#bTag') && ($('#bTag').onchange = (e) => e.target.value && bulk({ add_tag: e.target.value }));
}
// 열 설정 패널 — 체크로 보이기/숨기기, 끌어서 순서, 저장하면 상담사별 prefs 에
function openColPanel() {
  const old = $('#colPanel'); if (old) return old.remove();
  const { COLS, cols } = st.colInfo;
  const order = [...cols, ...Object.keys(COLS).filter((k) => !cols.includes(k))];
  const el = document.createElement('div'); el.id = 'colPanel'; el.className = 'colpanel';
  el.innerHTML = `<div class="muted" style="margin-bottom:6px">${L("Only checked columns are shown. Drag to reorder.", "체크한 열만 보여요. 끌어서 순서를 바꿔요.")}</div>
    <div id="colItems">${order.map((k) => `<label class="colitem" data-k="${esc(k)}"><span class="grip">⠿</span><input type="checkbox" ${cols.includes(k) ? 'checked' : ''} ${k === 'subject' ? 'disabled' : ''}> ${esc(COLS[k].th === '#' ? L("Number (#)", "번호 (#)") : COLS[k].th)}</label>`).join('')}</div>
    <div class="bar" style="margin-top:8px"><button class="primary" id="colSave">${L("Save", "저장")}</button><button class="ghost" id="colReset">${L("Default", "기본값")}</button><button class="ghost" id="colClose">${L("Close", "닫기")}</button></div>`;
  $('#colSet').after(el);
  sortable($$('.colitem', el), () => {}, '.grip');
  el.onclick = (e) => e.stopPropagation();
  const close = () => { el.remove(); document.removeEventListener('click', close); };
  setTimeout(() => document.addEventListener('click', close), 0);
  $('#colClose').onclick = close;
  $('#colSave').onclick = async () => {
    const items = $$('.colitem', el).map((x) => ({ k: x.dataset.k, on: $('input', x).checked || x.dataset.k === 'subject' }));
    await savePrefs({ list_cols: items.filter((x) => x.on).map((x) => x.k), list_hidden: items.filter((x) => !x.on).map((x) => x.k) }).catch(() => toast(L("Save failed", "저장 실패")));
    close(); st.listCache.clear?.(); renderList();
  };
  $('#colReset').onclick = async () => { await savePrefs({ list_cols: [], list_hidden: [] }).catch(() => {}); close(); renderList(); };
}
function setFilter(k, v) { if (v) st.filters[k] = v; else delete st.filters[k]; renderList(); }

/* ───────── 답변 템플릿 · 매크로 ───────── */
function tplVars(t) {
  // 앱 말풍선 이름과 맞추기 위해 담당자 기준 (담당자가 없으면 보내는 사람이 담당자가 됨)
  const who = (t.assignee && st.meta.agents.find((a) => a.email === t.assignee)) || st.meta.agents.find((a) => a.email === st.me.email) || st.me;
  return { agent_name: who.public_name || who.name, usn: t.usn || '', ticket: String(t.id), category: catName(t.category) };
}
const fillVars = (text, v) => String(text || '').replace(/\{(agent_name|usn|ticket|category)\}/g, (_, k) => v[k] ?? '');
const pickLang = (map, lang) => map[lang] || map.en || map.ko || Object.values(map)[0] || '';
function replyTemplate(t) {
  const R = JSON.parse(st.meta.settings.reply_templates || '{}');
  if (!R.enabled) return { full: '', cursor: 0 };
  const v = tplVars(t);
  const g = fillVars(pickLang(R.greeting || {}, t.lang), v), c = fillVars(pickLang(R.closing || {}, t.lang), v);
  if (!g && !c) return { full: '', cursor: 0 };
  const head = g ? g + '\n\n' : '';
  return { full: head + (c ? '\n\n' + c : ''), cursor: head.length };
}
function macroText(m, t) { return fillVars(pickLang(JSON.parse(m.bodies || '{}'), t.lang), tplVars(t)); }
function macroOptions(category) {
  const ms = st.macros;
  const rec = ms.filter((m) => category && m.category === category);
  const groups = {};
  for (const m of ms) (groups[m.folder || L("Other", "기타")] ||= []).push(m);
  const opt = (m) => `<option value="${m.id}">${esc(m.name)}</option>`;
  return (rec.length ? `<optgroup label="${L("Suggested for this category", "이 유형 추천")}">${rec.map(opt).join('')}</optgroup>` : '') + Object.entries(groups).map(([f, list]) => `<optgroup label="${esc(f)}">${list.map(opt).join('')}</optgroup>`).join('');
}

/* ───────── 상세 ───────── */
function renderMessage(m) {
  const cls = m.internal ? (m.kind === 'ai_draft' ? 'internal ai_draft' : 'internal') : m.sender;
  const who = m.sender === 'user' ? L("User", "유저") : m.sender === 'ai' ? (m.kind === 'ai_draft' ? L("AI draft", "AI 답변 초안") : m.kind === 'ai_memo' ? L("AI note", "AI 메모") : L("AI auto-reply", "AI 자동 답장")) : m.sender === 'agent' ? (m.agent_name || L("Agent", "상담사")) + (m.internal ? L(" · Internal note", " · 내부 메모") : '') : L("System", "시스템");
  const atts = JSON.parse(m.attachments || '[]');
  const href = (a) => `/api/files/${encodeURIComponent(a.key)}`;
  return `<div class="msg ${cls}"><div class="who"><span>${esc(who)}${m.kind === 'form' ? L(" · Inquiry form", " · 접수 양식") : m.kind === 'outbound' ? L(" · Sent first", " · 먼저 보냄") : ''}</span><span>${fmt(m.created_at)}</span></div><div class="body">${esc(String(m.body).replace(/^\[\[button:([^|\]]+)\|([^\]]+)\]\]$/gm, L("🔘 Button [$1] → $2", "🔘 버튼 [$1] → $2")))}</div>${
    atts.length ? `<div class="att">${atts.map((a) => a.mime?.startsWith('image/') ? `<a href="${href(a)}" target="_blank"><img src="${href(a)}" alt="${esc(a.name)}"></a>` : `<a href="${href(a)}" target="_blank">📎 ${esc(a.name)}</a>`).join('')}</div>` : ''}${
    m.kind === 'ai_draft' ? `<div class="acts"><button class="useDraft">${L("Reply with this draft", "이 초안으로 답장 쓰기")}</button><button class="ghost reviseDraft">${L("Revise with /ai", "/ai 로 고치기")}</button></div>` : ''}</div>`;
}

function fieldInput(f, v) {
  const dis = st.me.role === 'viewer' ? 'disabled' : '';
  if (f.type === 'select') return `<select data-uf="${f.key}" ${dis}><option value="">-</option>${JSON.parse(f.options || '[]').map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  if (f.type === 'checkbox') return `<input type="checkbox" data-uf="${f.key}" ${v ? 'checked' : ''} ${dis} style="width:auto">`;
  return `<input type="${f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}" data-uf="${f.key}" value="${esc(v ?? '')}" ${dis}>`;
}

function prefetchDetail(id) {
  if (st.pref?.id === id && Date.now() - st.pref.at < 15000) return;
  st.pref = { id, at: Date.now(), p: api('GET', `/tickets/${id}`).catch(() => null) };
}
async function renderDetail(id) {
  // 목록에서 미리 받아 둔 게 15초 안이면 그걸 씀 (한 번만, 고친 뒤 다시 그릴 땐 새로 받음)
  const pf = st.pref?.id === id && Date.now() - st.pref.at < 15000 ? st.pref.p : null;
  st.pref = null;
  const d = (pf && await pf) || await api('GET', `/tickets/${id}`);
  setSideHistory(d);
  const t = d.ticket, a = JSON.parse(t.attrs || '{}'), labels = JSON.parse(t.labels || '[]'), cf = JSON.parse(d.contact?.fields || '{}');
  const canWrite = st.me.role !== 'viewer';
  const opt = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');
  const agents = Object.fromEntries([['', L("Unassigned", "미배정")], ...st.meta.agents.filter((x) => x.active && x.role !== 'viewer').map((x) => [x.email, x.name])]);
  const cats = Object.fromEntries(st.meta.categories.map((c) => [c.code, c.name_ko]));
  const fields = st.meta.fields.filter((f) => f.active);
  $('#main').innerHTML = `
    <div class="bar"><a href="#/">${L("← List", "← 목록")}</a><h2>#${t.id} ${esc(t.subject || '')}</h2>${t.game_env === 'dev' ? pill('qa', L("QA server", "QA 서버")) : ''}${catPill(t.category)}${t.is_incident ? pill('inc', L("Incident", "장애")) : ''}${pill('st-' + t.status, STATUS[t.status])}</div>
    <div class="detail">
      <div>
        ${t.is_incident ? `<div class="card"><h3>${L("Incident · Linked inquiries ", "장애 · 묶인 문의")} ${d.children.length}${L("", "건")}</h3>
          <div class="muted" style="margin-bottom:8px">${d.children.map((c) => `<a href="#/t/${c.id}">#${c.id}</a> ${LANG[c.lang] || ''} ${STATUS[c.status]}`).join(' · ') || L("None", "없음")}</div>
          <textarea id="incBody" rows="3" placeholder="${L("Message to all linked users (in each user's language)", "묶인 유저 전원에게 보낼 안내 (유저 언어로)")}"></textarea>
          <div class="bar" style="margin-top:8px"><button class="primary" id="incSend">${L("Broadcast", "일괄 안내")}</button><label><input type="checkbox" id="incSolve"> ${L("Send and solve all", "보내고 모두 해결 처리")}</label></div></div>`
        : `<div class="card conv"><div class="thread">${d.messages.map(renderMessage).join('') || L("<div class=\"muted\">No messages</div>", "<div class=\"muted\">메시지 없음</div>")}</div>
        ${canWrite ? `<div class="reply" id="replyBox">
          <div class="tabs"><button class="on" data-mode="reply">${L("Reply", "답장")}</button><button data-mode="note">${L("Internal note", "내부 메모")}</button></div>
          <div class="bar macrobar" id="macroBar"><select id="macroSel"><option value="">${L("Insert macro…", "매크로 넣기…")}</option>${macroOptions(t.category)}</select>
            <button class="ghost" id="tplIns" title="${L("Re-insert greeting and closing", "인사말·맺음말 다시 넣기")}">${L("Greeting & closing", "인사말·맺음말")}</button><button class="ghost" id="aiMake" title="${L("Creates an AI draft for the last user message (about 10 seconds)", "마지막 유저 메시지에 대한 AI 답변 초안을 만들어요 (10초 정도)")}">${L("Create AI draft", "AI 초안 만들기")}</button><span class="muted" id="macroInfo"></span></div>
          <textarea id="replyBody" rows="8" placeholder="${L("Reply to the user", "유저에게 보낼 답장")}"></textarea>
          <div class="hint" id="replyHint">${L("The user sees it in the app and gets a reply push notification.", "보내면 유저 앱에 표시되고 답장 알림 푸시가 나가요.")}</div>
          <div class="bar" style="margin-top:8px">
            <select id="after"><option value="">${L("After sending: Waiting on user", "보낸 뒤: 유저 응답 대기")}</option><option value="solved">${L("After sending: Solved", "보낸 뒤: 해결")}</option><option value="open">${L("After sending: Open", "보낸 뒤: 진행 중")}</option></select>
            <button class="primary" id="send">${L("Send", "보내기")}</button></div></div>` : ''}</div>`}
      </div>
      <div>
        <div class="card fields"><h3>${L("Tickets", "티켓")}</h3>
          <label>${L("Status", "상태")}</label><div class="assign"><select id="fStatus" ${canWrite ? '' : 'disabled'}>${opt(STATUS, t.status)}</select>${canWrite && t.status !== 'closed' ? L("<button class=\"ghost\" id=\"forceClose\" title=\"Close now — if the user opens the app again, a new inquiry starts\">Force close</button>", "<button class=\"ghost\" id=\"forceClose\" title=\"바로 종료 — 유저가 앱을 다시 열면 새 문의로 시작\">강제 종료</button>") : ''}</div>
          <label>${L("Assignee", "담당자")}</label><div class="assign"><select id="fAssignee" ${canWrite ? '' : 'disabled'}>${opt(agents, t.assignee || '')}</select>${canWrite && t.assignee !== st.me.email ? L("<button class=\"ghost\" id=\"assignMe\">Assign to me</button>", "<button class=\"ghost\" id=\"assignMe\">나에게 배정</button>") : ''}</div>
          <label>${L("Category", "유형")}</label><select id="fCategory" ${canWrite ? '' : 'disabled'}>${opt(cats, t.category)}</select>
          <label>${L("Priority", "우선순위")}</label><select id="fPriority" ${canWrite ? '' : 'disabled'}>${opt(PRIORITY, t.priority)}</select>
          <label>${L("Tags", "태그")}</label><div id="tagBox">${labels.map((l) => tagPill(l, canWrite)).join('') || L("<span class=\"muted\">None</span>", "<span class=\"muted\">없음</span>")}</div>
          ${canWrite ? `<div class="tagadd"><input id="tagIn" list="tagList" placeholder="${L("Type or pick a tag", "태그 입력 또는 선택")}"><datalist id="tagList">${st.meta.tags.filter((g) => !labels.includes(g.name)).map((g) => `<option value="${esc(g.name)}">`).join('')}</datalist><button id="tagAdd">${L("Add", "추가")}</button></div>` : ''}
        </div>
        ${t.is_incident ? '' : `<div class="card"><h3>${L("User", "유저")}</h3><dl class="kv">
          <dt>${L("Language", "언어")}</dt><dd>${LANG[t.lang] || t.lang || '-'}</dd>
          ${fields.filter((f) => f.source === 'system').map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(showVal(f, fieldVal(f, a, cf, t)))}</dd>`).join('')}
          <dt>${L("CSAT", "만족도")}</dt><dd>${t.csat ? '★'.repeat(t.csat) : '-'}</dd>
        </dl>
        ${fields.some((f) => f.source === 'custom') ? `<h3 style="margin-top:12px">${L("Agent input", "상담사 입력")}</h3><dl class="kv ufield">${fields.filter((f) => f.source === 'custom').map((f) => `<dt>${esc(f.label)}</dt><dd>${fieldInput(f, cf[f.key])}</dd>`).join('')}</dl>` : ''}
        ${a._extra?.length ? `<p class="muted" style="margin-top:8px">${L("Unmapped values:", "연결 안 된 값:")} ${esc(a._extra.join(', '))} ${isAdmin() ? L("<a href=\"#/dev\">Map them in Dev</a>", "<a href=\"#/dev\">개발 환경에서 연결</a>") : ''}</p>` : ''}

        </div>`}
        <div class="card"><h3>${L("History", "이력")}</h3><div class="timeline">${d.events.map((e) => `<div><span class="muted">${fmt(e.created_at)}</span> · ${esc(e.actor.replace(/@.*/, ''))} · ${ACTION[e.action] || e.action}${eventDetail(e)}</div>`).join('')}</div></div>
      </div>
    </div>`;

  const patch = async (k, v) => { await api('PATCH', `/tickets/${id}`, { [k]: v }); toast(L("Updated", "변경했어요")); renderDetail(id); loadViews(); };
  if (canWrite) {
    $('#fStatus').onchange = (e) => patch('status', e.target.value);
    $('#forceClose') && ($('#forceClose').onclick = () => { if (confirm(L("Close this inquiry now? If the user opens the app again, a new inquiry starts.", "이 문의를 바로 종료할까요? 유저가 앱을 다시 열면 새 문의로 시작해요."))) patch('status', 'closed'); });
    $('#fAssignee').onchange = (e) => patch('assignee', e.target.value);
    $('#assignMe') && ($('#assignMe').onclick = () => patch('assignee', st.me.email));
    $('#fCategory').onchange = (e) => patch('category', e.target.value);
    $('#fPriority').onchange = (e) => patch('priority', e.target.value);
    const tags = async (body) => { await api('POST', `/tickets/${id}/tags`, body); await reloadMeta(); renderDetail(id); };
    $$('[data-rmtag]').forEach((b) => b.onclick = () => tags({ remove: [b.dataset.rmtag] }));
    const addTag = () => { const v = $('#tagIn').value.trim().replace(/\s+/g, '_'); if (v) tags({ add: [v] }).catch((e) => toast(L("Check the tag name (", "태그 이름을 확인해 주세요 (") + e.message + ')')); };
    $('#tagAdd').onclick = addTag; $('#tagIn').onkeydown = (e) => { if (e.key === 'Enter') addTag(); };
    $$('[data-uf]').forEach((inp) => inp.onchange = async () => {
      const value = inp.type === 'checkbox' ? inp.checked : inp.value;
      await api('POST', `/tickets/${id}/user-fields`, { key: inp.dataset.uf, value }); toast(L("Saved", "저장했어요"));
    });
  }
  if ($('#replyBox')) {
    let mode = 'reply', pendingMacro = null;
    const tplText = replyTemplate(t);
    const fillTemplate = (force) => { const ta = $('#replyBody'); if (!tplText.full || (!force && ta.value.trim())) return;
      ta.value = tplText.full; ta.focus(); ta.setSelectionRange(tplText.cursor, tplText.cursor); };
    // 답장 칸은 비워 둠 — 인사말·맺음말은 '인사말·맺음말' 버튼·AI 초안·매크로를 쓸 때 들어감
    const setMode = (m) => { mode = m; $$('#replyBox .tabs button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
      $('#replyBox').classList.toggle('note', m === 'note'); $('#after').style.visibility = m === 'note' ? 'hidden' : ''; $('#macroBar').style.visibility = m === 'note' ? 'hidden' : '';   // 자리는 남겨 둬서 탭을 바꿔도 위치 고정
      const ta = $('#replyBody');
      if (m === 'note' && ta.value === tplText.full) ta.value = '';

      $('#replyBody').placeholder = m === 'note' ? L("A note for agents only. Write \"/ai shorter, apologize first\" and the AI revises the draft", "상담사끼리 보는 메모. \"/ai 더 짧게, 사과 먼저\"처럼 쓰면 AI가 초안을 고쳐요") : L("Reply to the user", "유저에게 보낼 답장");
      $('#replyHint').textContent = m === 'note' ? L("Users never see this. Add an /ai instruction on the last line and the AI posts a new draft revised from the text above.", "유저에게는 보이지 않아요. 마지막 줄에 /ai 지시를 붙이면 위 글을 기준으로 AI가 고친 초안을 새로 달아요.") : L("The user sees it in the app and gets a reply push notification.", "보내면 유저 앱에 표시되고 답장 알림 푸시가 나가요."); };
    $$('#replyBox .tabs button').forEach((b) => b.onclick = () => setMode(b.dataset.mode));
    $('#send').onclick = async () => {
      const body = $('#replyBody').value.trim();
      if (!body) return;
      $('#send').disabled = true;
      if (mode === 'reply' && body === tplText.full.trim()) { toast(L("Write a message", "본문을 써 주세요")); $('#send').disabled = false; return; }
      try { await api('POST', `/tickets/${id}/reply`, { body, internal: mode === 'note', status_after: $('#after').value || undefined });
        if (mode === 'reply' && pendingMacro) {
          const tagsToAdd = JSON.parse(pendingMacro.add_tags || '[]');
          if (tagsToAdd.length) await api('POST', `/tickets/${id}/tags`, { add: tagsToAdd });
          api('POST', `/macros/${pendingMacro.id}/used`).catch(() => {});
        }
        const isAi = mode === 'note' && /^\s*\/ai/m.test(body);
        toast(mode === 'note' ? (isAi ? L("The AI is revising the draft", "AI가 초안을 고치는 중이에요") : L("Save note", "메모 저장")) : L("Sent", "보냈어요")); renderDetail(id); loadViews();
        if (isAi) waitDraft(id, (d.messages || []).map((m) => m.id));
      } catch (e) { toast(L("Failed: ", "실패: ") + e.message); $('#send').disabled = false; }
    };
    // AI 초안은 인사·맺음말이 이미 들어 있어서 칸 전체를 바꿈
    $('#aiMake') && ($('#aiMake').onclick = async () => {
      const b = $('#aiMake'); b.disabled = true; b.textContent = L("Creating AI draft…", "AI 초안 만드는 중…");
      try { await api('POST', `/tickets/${id}/ai-draft`); }
      catch (e) { b.disabled = false; b.textContent = L("Create AI draft", "AI 초안 만들기");
        return toast(e.message === 'already' ? L("There is already a draft for the last user message", "마지막 유저 메시지에 대한 초안이 이미 있어요") : e.message === 'no_user_message' ? L("No user message yet", "유저 메시지가 없어요") : L("Draft request failed: ", "초안 요청 실패: ") + e.message); }
      if (await waitDraft(id, (d.messages || []).map((m) => m.id))) return;
      b.disabled = false; b.textContent = L("Create AI draft", "AI 초안 만들기"); toast(L("No draft yet. Refresh in a moment", "초안이 아직 없어요. 잠시 뒤 새로고침해 보세요"));
    });
    $$('.useDraft').forEach((b) => b.onclick = () => {
      setMode('reply');
      const body = b.closest('.msg').querySelector('.body').textContent.trim(), tp = replyTemplate(t);
      $('#replyBody').value = tp.full ? tp.full.slice(0, tp.cursor) + body + tp.full.slice(tp.cursor) : body;   // 인사말 + 초안 본문 + 맺음말
      $('#replyBody').focus();
    });
    $('#tplIns').onclick = (e) => { e.preventDefault(); if ($('#replyBody').value.trim() && !confirm(L("Wrap what you wrote with the greeting and closing?", "지금 쓴 내용을 인사말·맺음말 틀로 바꿀까요?"))) return; fillTemplate(true); };
    $('#macroSel').onchange = (e) => {
      const m = st.macros.find((x) => String(x.id) === e.target.value); e.target.value = '';
      if (!m) return;
      const text = macroText(m, t);
      const ta = $('#replyBody');
      if (!ta.value.trim()) { ta.value = tplText.full || ''; ta.setSelectionRange(tplText.cursor, tplText.cursor); }
      const pos = ta.value === tplText.full ? tplText.cursor : ta.selectionStart;
      ta.setRangeText(text, pos, ta.value === tplText.full ? pos : ta.selectionEnd, 'end'); ta.focus();
      pendingMacro = m;
      if (m.status_after) $('#after').value = m.status_after === 'pending_user' ? '' : m.status_after;
      const tg = JSON.parse(m.add_tags || '[]');
      $('#macroInfo').textContent = `'${m.name}${L("' applied", "' 적용")}${m.status_after ? L(" · after sending ", " · 보낸 뒤 ") + STATUS[m.status_after] : ''}${tg.length ? L(" · tags ", " · 태그 ") + tg.join(', ') : ''}`;
    };
    $$('.reviseDraft').forEach((b) => b.onclick = () => { setMode('note'); $('#replyBody').value = '/ai '; $('#replyBody').focus(); });   // 고칠 대상은 서버가 가장 최근 초안으로 잡음
  }
  if ($('#incSend')) $('#incSend').onclick = async () => {
    const body = $('#incBody').value.trim();
    if (!body || !confirm(`${L("Send to ", "묶인 유저")} ${d.children.length}${L(" linked users?", "명에게 보낼까요?")}`)) return;
    const r = await api('POST', `/tickets/${id}/incident-reply`, { body, solve: $('#incSolve').checked });
    toast(`${r.count}${L(" users notified", "명에게 보냈어요")}`); renderDetail(id); loadViews();
  };
  const th = $('.thread'); if (th) th.scrollTop = th.scrollHeight;   // 대화 카드 안에서 마지막 메시지로
}
function eventDetail(e) {
  if (['replied', 'note', 'push', 'created', 'incident_broadcast'].includes(e.action) || (!e.after_val && !e.before_val)) return '';
  if (e.action === 'tags') return `: ${e.after_val ? '+' + esc(e.after_val) : ''}${e.before_val ? ' −' + esc(e.before_val) : ''}`;
  if (e.action === 'user_field') return `: ${esc(e.after_val)}`;
  const v = (x) => STATUS[x] || (e.action === 'assigned' ? agentName(x) : e.action === 'category' ? catName(x) : x);
  return `: ${e.before_val ? esc(v(e.before_val)) + ' → ' : ''}${esc(v(e.after_val))}`;
}

/* ───────── 리포트 ───────── */
// 리포트 — 기간 자유 지정(빠른 선택 + 날짜), 언어 탭(전체 기본), 유형별·일별, 주요 문의 요약(AI, 버튼)
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const REP_PRESETS = [['today', L("Today", "오늘")], ['7', L("7 days", "7일")], ['30', L("30 days", "30일")], ['90', L("90 days", "90일")], ['month', L("This month", "이번 달")], ['lastmonth', L("Last month", "지난 달")]];
function repPreset(k) {
  const t = kstToday();
  if (k === 'today') return { from: t, to: t };
  if (k === 'month') return { from: t.slice(0, 8) + '01', to: t };
  if (k === 'lastmonth') { const first = t.slice(0, 8) + '01', last = addDays(first, -1); return { from: last.slice(0, 8) + '01', to: last }; }
  return { from: addDays(t, -(Number(k) - 1)), to: t };
}
async function renderReports() {
  st.rep = st.rep || { ...repPreset('7'), lang: '', preset: '7' };
  const R = st.rep, qs = `from=${R.from}&to=${R.to}${R.lang ? `&lang=${R.lang}` : ''}`;
  const r = await api('GET', `/reports?${qs}`);
  const k = r.kpi || {};
  const bars = (rows, key, label) => { const max = Math.max(1, ...rows.map((x) => x.n));
    return rows.map((x) => `<div class="b"><span>${esc(label(x[key]))}</span><div class="track"><div class="fill" style="width:${(x.n / max) * 100}%"></div></div><span>${x.n}</span></div>`).join('') || L("<div class=\"muted\">No data</div>", "<div class=\"muted\">데이터 없음</div>"); };
  const langN = Object.fromEntries((r.by_lang || []).map((x) => [x.lang, x.n])), allN = (r.by_lang || []).reduce((a, x) => a + x.n, 0);
  const tabs = [['', L("All", "전체"), allN], ...routeLangs().map(([l, n]) => [l, n.replace(L(" (reply in English)", " (영어로 응대)"), ''), langN[l] || 0])];
  $('#main').innerHTML = `
    <div class="bar"><h2>${L("Reports", "리포트")}</h2>
      ${REP_PRESETS.map(([key, n]) => `<button class="${R.preset === key ? 'primary' : ''}" data-rp="${key}">${n}</button>`).join('')}
      <span class="repdates"><input type="date" id="rFrom" value="${R.from}" max="${kstToday()}"> ~ <input type="date" id="rTo" value="${R.to}" max="${kstToday()}"></span>
      <span class="muted">${esc(r.label || '')} · KST</span></div>
    <div class="subnav reptabs">${tabs.map(([l, n, c]) => `<a href="javascript:void 0" data-rl="${l}" class="${R.lang === l ? 'on' : ''}">${esc(n)} <span class="n">${c}</span></a>`).join('')}</div>
    <div class="kpis">
      <div class="kpi"><div class="muted">${L("Inquiries", "문의")}</div><div class="v">${k.total || 0}</div></div>
      <div class="kpi"><div class="muted">${L("Avg. first response", "평균 첫 응답")}</div><div class="v">${dur(k.avg_first_response_sec)}</div></div>
      <div class="kpi"><div class="muted">${L("Avg. resolution time", "평균 해결 시간")}</div><div class="v">${dur(k.avg_resolution_sec)}</div></div>
      <div class="kpi"><div class="muted">${L("AI auto-reply", "AI 자동 답장")}</div><div class="v">${k.total ? Math.round((k.auto_replied / k.total) * 100) : 0}%</div></div>
      <div class="kpi"><div class="muted">${L("CSAT", "만족도")}</div><div class="v">${k.avg_csat ? k.avg_csat.toFixed(1) : '-'}</div><div class="muted">${k.csat_count || 0}${L(" responses", "건 응답")}</div></div>
    </div>
    <div class="card"><h3>${L("Inquiries per day", "일별 문의 건수")} <span class="muted">${L("(KST · stacked by category)", "(KST · 유형별로 쌓음)")}</span></h3>${dayChart(r, R)}</div>
    <div class="card"><h3>${L("Inquiries by category", "유형별 문의 건수")} <span class="muted">${L("(vs. previous ", "(이전")} ${r.days}${L(" days)", "일 대비)")}</span></h3>${catChart(r)}</div>
    <div class="card"><div class="bar" style="margin:0 0 8px"><h3 style="margin:0">${L("Inquiry summary", "주요 문의 요약")}</h3><button id="rSum">${st.repSum?.key === qs ? L("Summarize again", "다시 요약") : L("Summarize with AI", "AI로 요약 만들기")}</button><span class="muted" id="rSumMsg">${L("The AI groups inquiries in this period and language by topic and summarizes them (up to 300)", "이 기간·언어의 문의를 AI 가 주제별로 묶어 요약해요 (최대 300건)")}</span></div><div id="rSumBody">${st.repSum?.key === qs ? sumHtml(st.repSum.v) : ''}</div></div>`;
  $$('[data-rp]').forEach((b) => b.onclick = () => { Object.assign(st.rep, repPreset(b.dataset.rp), { preset: b.dataset.rp }); renderReports(); });
  const onDate = () => { let f = $('#rFrom').value, t = $('#rTo').value; if (!f || !t) return; if (f > t) [f, t] = [t, f]; Object.assign(st.rep, { from: f, to: t, preset: '' }); renderReports(); };
  $('#rFrom').onchange = onDate; $('#rTo').onchange = onDate;
  ['#rFrom', '#rTo'].forEach((q) => $(q).addEventListener('click', (e) => { try { e.target.showPicker(); } catch {} }));   // 칸 어디를 눌러도 달력
  $$('[data-rl]').forEach((a) => a.onclick = () => { st.rep.lang = a.dataset.rl; renderReports(); });
  $('#rSum').onclick = async () => {
    const b = $('#rSum'); b.disabled = true; b.textContent = L("Summarizing…", "요약하는 중…"); $('#rSumMsg').textContent = L("Reading and grouping inquiries (10–30 seconds)", "문의를 읽고 묶는 중이에요 (10~30초)");
    try {
      const v = await api('POST', `/reports/summary?${qs}`);
      st.repSum = { key: qs, v }; $('#rSumBody').innerHTML = sumHtml(v); b.textContent = L("Summarize again", "다시 요약");
      $('#rSumMsg').textContent = `${v.total}${L(" analyzed", "건 분석")}${v.cached ? L(" · summary from the last 10 minutes", " · 10분 안에 만든 요약") : ''} · ${v.model || ''}`;
    } catch (e) { $('#rSumMsg').textContent = e.message === 'ai_key_missing' ? L("No AI key (ANTHROPIC_API_KEY) — add it in Dev", "AI 키(ANTHROPIC_API_KEY)가 없어요 — 개발 환경에서 넣어 주세요") : L("Summary failed: ", "요약 실패: ") + e.message; b.textContent = L("Summarize with AI", "AI로 요약 만들기"); }
    finally { b.disabled = false; }
  };
}
// 유형별 색 — 상담원 앱 유형 순서대로 고정
const CAT_COLORS = ['#3b82f6', '#f2a93b', '#2bb3a3', '#e5534b', '#4c8bf5', '#2f9e44', '#e08ab8', '#9aa1ad', '#b07d3c', '#c9a227'];
const catColor = (code) => { const i = st.meta.categories.findIndex((c) => c.code === code); return CAT_COLORS[(i < 0 ? CAT_COLORS.length - 1 : i) % CAT_COLORS.length]; };
function dayChart(r, R) {
  const days = []; for (let d = R.from; d <= R.to; d = addDays(d, 1)) days.push(d);
  const by = {}; (r.by_day_category || []).forEach((x) => { (by[x.d] ||= {})[x.category] = x.n; });
  const tot = (d) => Object.values(by[d] || {}).reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...days.map(tot));
  const cats = [...new Set((r.by_day_category || []).map((x) => x.category))].sort((a, b) => st.meta.categories.findIndex((c) => c.code === a) - st.meta.categories.findIndex((c) => c.code === b));
  const step = days.length > 45 ? 7 : days.length > 20 ? 3 : 1;   // 날짜 글자는 듬성듬성
  if (!cats.length) return L("<div class=\"muted\">No data</div>", "<div class=\"muted\">데이터 없음</div>");
  return `<div class="dchart">${days.map((d, i) => { const t = tot(d); return `<div class="col" title="${d} · ${t}${L("", "건")}${cats.filter((c) => by[d]?.[c]).map((c) => `\n${catName(c)} ${by[d][c]}`).join('')}">
      <div class="num">${t && days.length <= 31 ? t : ''}</div>
      <div class="stack" style="height:${(t / max) * 100}%">${cats.filter((c) => by[d]?.[c]).map((c) => `<div style="flex:${by[d][c]};background:${catColor(c)}"></div>`).join('')}</div>
      <div class="lb">${i % step === 0 ? d.slice(5).replace('-', '/') : ''}</div></div>`; }).join('')}</div>
    <div class="legend">${cats.map((c) => `<span><i style="background:${catColor(c)}"></i>${esc(catName(c))}</span>`).join('')}</div>`;
}
function catChart(r) {
  const rows = r.by_category || [], total = rows.reduce((a, x) => a + x.n, 0), max = Math.max(1, ...rows.map((x) => x.n));
  const prev = Object.fromEntries((r.prev_by_category || []).map((x) => [x.category, x.n]));
  if (!rows.length) return L("<div class=\"muted\">No data</div>", "<div class=\"muted\">데이터 없음</div>");
  return `<div class="cchart">${rows.map((x) => { const p = prev[x.category] || 0, dlt = x.n - p, pct = total ? Math.round((x.n / total) * 100) : 0;
    const dd = !p ? L("<span class=\"dl new\">New</span>", "<span class=\"dl new\">신규</span>") : dlt === 0 ? '<span class="dl">–</span>' : `<span class="dl ${dlt > 0 ? 'up' : 'down'}">${dlt > 0 ? '▲' : '▼'}${Math.abs(dlt)}</span>`;
    return `<div class="row"><span class="nm"><i style="background:${catColor(x.category)}"></i>${esc(catName(x.category))}</span>
      <div class="track"><div class="fill" style="width:${(x.n / max) * 100}%;background:${catColor(x.category)}"></div></div>
      <span class="v"><b>${x.n}</b>${L(" ·", "건 ·")} ${pct}%</span>${dd}</div>`; }).join('')}</div>`;
}
function sumHtml(v) {
  if (!v) return '';
  const topics = (v.topics || []).map((x, i) => `<div class="topic"><div class="tt"><span class="rk">${i + 1}</span><b>${esc(x.title)}</b><span class="cnt">${x.count}${L("", "건")}</span></div>
    <div class="dd">${esc(x.detail || '')}</div>
    ${x.action ? `<div class="ac">${L("Suggestion:", "제안:")} ${esc(x.action)}</div>` : ''}
    ${(x.ticket_ids || []).length ? `<div class="ex">${x.ticket_ids.slice(0, 5).map((id) => `<a href="#/t/${id}">#${id}</a>`).join(' ')}</div>` : ''}</div>`).join('');
  return `<p class="ov">${esc(v.overview || '')}</p>${topics || L("<div class=\"muted\">No topics to group</div>", "<div class=\"muted\">묶을 주제가 없어요</div>")}${v.noise ? `<div class="muted" style="margin-top:6px">${L("Tests and meaningless inquiries (", "테스트·의미 없는 문의")} ${v.noise}${L(") were left out of the summary", "건은 빼고 요약했어요")}</div>` : ''}`;
}

/* ───────── 설정 ───────── */
const SETTINGS_TABS = [['profile', L("My profile", "내 프로필")], ['service', L("Service info", "서비스 정보")], ['team', L("Agents", "에이전트")], ['views', L("Ticket views", "티켓 뷰")], ['replies', L("Reply templates", "답변 템플릿")], ['tags', L("Tags", "태그")], ['fields', L("User fields", "유저 필드")], ['ai', L("AI auto-reply", "AI 자동 답장")], ['kb', L("AI knowledge base", "AI 지식 베이스")], ['auto', L("Automation", "자동 처리")], ['chat', L("Chat SDK", "채팅 SDK")]];
async function renderSettings(tab = 'profile', sub = '') {
  if (Date.now() - st.metaAt > 30000) await reloadMeta();   // 30초 안에 받았으면 다시 안 받음 (저장할 때는 따로 새로 받음)
  if (!isAdmin() && !['profile', 'replies'].includes(tab)) tab = 'profile';
  const tabs = (isAdmin() ? SETTINGS_TABS : SETTINGS_TABS.filter(([k]) => ['profile', 'replies'].includes(k))).map(([k, v]) => `<a href="#/settings/${k}" class="${k === tab ? 'on' : ''}">${v}</a>`).join('');
  $('#main').innerHTML = `<div class="bar"><h2>${L("Settings", "설정")}</h2></div><div class="subnav">${tabs}</div><div id="sv"></div>`;
  if (tab === 'chat' || tab === 'ai') return setEmbed(tab, sub);
  ({ profile: setProfile, replies: setReplies, team: setTeam, views: setViews, tags: setTagsView, fields: setFields, service: setService, auto: setAuto, kb: setKb, cats: setCats })[tab]();
}

function setProfile() {
  const me = st.meta.agents.find((a) => a.email === st.me.email) || st.me;
  $('#sv').innerHTML = `<div class="card" style="max-width:680px"><h3>${L("My profile", "내 프로필")}</h3>
    <div class="row2"><label>${L("Email", "이메일")}</label><div>${esc(me.email)} ${pill('', ROLE[me.role])}</div>
    <label>${L("Name", "이름")}</label><div><input id="pName" value="${esc(me.name)}"><p class="muted">${L("Shown only inside the agent app (assignee, history).", "상담사 앱 안에서만 보여요 (담당자 표시, 이력).")}</p></div>
    <label>${L("Chat display name", "채팅 표시 이름")}</label><div><input id="pPub" value="${esc(me.public_name || '')}${L("\" placeholder=\"Leave empty to show your name\">", "\" placeholder=\"비우면 이름이 보여요\">")}
      <p class="muted"><b>${L("The name users actually see in the app", "유저 앱에 실제로 보이는 이름")}</b>${L(". On inquiries assigned to you, every agent reply bubble shows this name (even when another agent answers). Leave empty to show your internal name. Reply templates'", "이에요. 내가 담당자인 문의에서는 상담사 답장 말풍선 위에 모두 이 이름이 보여요 (다른 상담사가 대신 답해도 담당자 이름). 비우면 사내 이름이 보여요. 답장 템플릿의")} <code>{agent_name}</code> ${L(" also use this name.", "도 이 이름이에요.")}</p>
      <div class="bubble-pv"><div class="av" id="pvAv"></div><div><div class="nm" id="pvNm"></div><div class="bb">${L("Thank you for contacting us.", "문의해 주셔서 감사합니다.")}</div></div></div></div>
    <label>${L("Screen language", "화면 언어")}</label><div><select id="pLang"><option value="">${L("Install default", "설치 기본값")} (${(st.meta.settings.ui_lang || 'en') === 'ko' ? '한국어' : 'English'})</option><option value="en" ${st.prefs.ui_lang === 'en' ? 'selected' : ''}>English</option><option value="ko" ${st.prefs.ui_lang === 'ko' ? 'selected' : ''}>한국어</option></select></div>
    <label>${L("Auto-assign languages", "자동 배정 언어")}</label><div>${langPick('', me.langs).replace(/<button/g, '<button disabled')} <span class="muted">${L("Admins change this in Agent settings", "관리자가 에이전트 설정에서 바꿔요")}</span></div></div>
    <button class="primary" id="pSave">${L("Save", "저장")}</button></div>`;
  const pv = () => { const n = $('#pPub').value.trim() || $('#pName').value.trim() || '?'; $('#pvNm').textContent = n;
    $('#pvAv').innerHTML = `<img src="/avatars/${encodeURIComponent(n.toLowerCase())}.png" onerror="this.replaceWith(document.createTextNode('${esc(n[0] || '?')}'))">`; };
  $('#pPub').oninput = pv; $('#pName').oninput = pv; pv();
  $('#pLang').onchange = async (e) => { await savePrefs({ ui_lang: e.target.value || null }); const want = (e.target.value || st.meta.settings.ui_lang) === 'ko' ? 'ko' : 'en'; try { localStorage.setItem('kd_lang', want); localStorage.removeItem('kd_lang_pick'); } catch {} location.reload(); };   // '설치 기본값'은 지금 설치 언어로 맞춤
  $('#pSave').onclick = async () => { const r = await api('PATCH', '/me', { name: $('#pName').value, public_name: $('#pPub').value }); st.me.name = r.name; st.me.public_name = r.public_name; $('#me span').textContent = `${r.name} · ${ROLE[st.me.role]}`; await reloadMeta(); toast(L("Saved", "저장했어요")); };
}

// 서비스 정보: 이름(인사말의 {service}, 채팅 화면 제목) · AI 에게 알려 줄 소개 · 채팅 봇 이름
function setService() {
  const b = st.brand || {};
  $('#sv').innerHTML = `<div class="card" style="max-width:720px"><h3>${L("Service info", "서비스 정보")}</h3>
    <div class="row2">
      <label>${L("Service name", "서비스 이름")}</label><div><input id="bName" value="${esc(b.name || '')}" style="width:280px"><p class="muted">${L("Used in the chat title, in ", "채팅 화면 제목, 답장 인사말의")} <code>{service}</code>${L(" in reply greetings, and in AI instructions.", ", AI 지침에 쓰여요.")}</p></div>
      <label>${L("Service description", "서비스 소개")}</label><div><textarea id="bAbout" rows="3" placeholder="${L("e.g. A fantasy collectible mobile RPG. Paid currency: diamonds, free currency: gold.", "예: 판타지 수집형 모바일 RPG. 유료 재화는 다이아, 무료 재화는 골드.")}">${esc(b.about || '')}</textarea><p class="muted">${L("One or two sentences the AI uses when drafting replies (genre, currency names, etc.). Put detailed policies in the AI knowledge base.", "AI 가 답장 초안을 쓸 때 참고하는 한두 문장이에요 (장르, 재화 이름 등). 자세한 정책은 AI 지식 베이스에.")}</p></div>
      <label>${L("Chat bot name", "채팅 봇 이름")}</label><div><input id="bBot" value="${esc(b.bot_name || '')}${L("\" placeholder=\"Leave empty for the per-language default (Support)\" style=\"width:200px\">", "\" placeholder=\"비우면 언어별 기본 (Support)\" style=\"width:200px\">")}<p class="muted">${L("The name that sends welcome messages and automatic notices in the user chat. Upload its profile icon in Settings > Chat SDK > Profile icons under", "유저 채팅 화면에서 환영 인사·자동 안내를 보내는 이름이에요. 프로필 아이콘은 설정 > 채팅 SDK > 프로필 아이콘에서")} <code>bot</code> ${L(".", "이름으로 올려요.")}</p></div>
      <label>${L("Install language", "설치 언어")}</label><div><select id="bLang" ${isAdmin() ? '' : 'disabled'}><option value="en">English</option><option value="ko" ${st.meta.settings.ui_lang === 'ko' ? 'selected' : ''}>한국어</option></select><p class="muted">${L("Default screen language for agents (each agent can change it in My profile), and the language of AI notes, reports and form labels.", "상담사 화면의 기본 언어예요 (상담사마다 내 프로필에서 바꿀 수 있어요). AI 메모·리포트·접수 양식 항목명도 이 언어로 써요.")}</p></div>
    </div><button class="primary" id="bSave">${L("Save", "저장")}</button></div>`;
  $('#bSave').onclick = async () => { st.brand = await api('PUT', '/brand', { name: $('#bName').value, about: $('#bAbout').value, bot_name: $('#bBot').value }); if (isAdmin() && $('#bLang').value !== (st.meta.settings.ui_lang || 'en')) { await api('PUT', '/settings', { ui_lang: $('#bLang').value }); await reloadMeta(); if (!st.prefs.ui_lang) { try { localStorage.setItem('kd_lang', $('#bLang').value); localStorage.removeItem('kd_lang_pick'); } catch {} location.reload(); return; } } $('#brandName').textContent = st.brand.name; toast(L("Saved", "저장했어요")); };
}

async function setReplies() {
  const R = JSON.parse(st.meta.settings.reply_templates || '{"enabled":true,"greeting":{},"closing":{}}');
  const all = await api('GET', '/macros?all=1');
  const vars = L("<code>{agent_name}</code> assignee's display name · <code>{usn}</code> · <code>{ticket}</code> inquiry number · <code>{category}</code> inquiry category", "<code>{agent_name}</code> 담당 상담사의 앱 표시 이름 · <code>{usn}</code> · <code>{ticket}</code> 문의 번호 · <code>{category}</code> 문의 유형");
  $('#sv').innerHTML = `
    <div class="card"><h3>${L("Greeting · Closing", "인사말 · 맺음말")}</h3>
      <p class="muted">${L("Filled in automatically in the user's language when you open the reply box; write the body in the middle (you can edit before sending). Variables:", "답장 칸을 열면 유저 언어에 맞춰 자동으로 채워지고, 가운데에 본문을 쓰면 돼요 (보내기 전에 고칠 수 있음). 변수:")} ${vars}</p>
      <label style="display:flex;gap:6px;align-items:center;margin-bottom:8px"><input type="checkbox" id="rOn" ${R.enabled ? 'checked' : ''}${L("> Auto-fill the reply box", "> 답장 칸에 자동으로 채우기")}</label>
      <table class="mini"><thead><tr><th style="width:90px">${L("Language", "언어")}</th><th>${L("Greeting", "인사말")}</th><th>${L("Closing", "맺음말")}</th></tr></thead><tbody>
      ${MLANGS.map((l) => `<tr><td>${LANG[l]}</td><td><textarea data-g="${l}" rows="3">${esc(R.greeting?.[l] || '')}</textarea></td><td><textarea data-c="${l}" rows="3">${esc(R.closing?.[l] || '')}</textarea></td></tr>`).join('')}
      </tbody></table>
      <p class="muted">${L("If a language is empty, English and then Korean are used instead. AI drafts already include a greeting, so the whole box is replaced by the draft.", "해당 언어 칸이 비어 있으면 영어 → 한국어 순서로 대신 써요. AI 초안을 쓸 때는 초안에 인사가 들어 있어서 칸 전체가 초안으로 바뀌어요.")}</p>
      ${isAdmin() ? L("<button class=\"primary\" id=\"rSave\">Save</button>", "<button class=\"primary\" id=\"rSave\">저장</button>") : ''}</div>
    <div class="card"><h3>${L("Reply macros (", "답변 매크로 (")}${all.length})</h3>
      <p class="muted">${L("Pick one from \"Insert macro\" in the reply box to insert the body in the user's language; status and tags apply after sending. Macros set for the same category appear at the top under \"Suggested for this category\".", "답장 칸의 '매크로 넣기'에서 고르면 유저 언어의 본문이 들어가고, 보낸 뒤 상태·태그가 자동 적용돼요. 같은 문의 유형으로 지정한 매크로는 맨 위 '이 유형 추천'에 보여요.")}</p>
      <table class="mini"><thead><tr><th>${L("Name", "이름")}</th><th>${L("Folder", "묶음")}</th><th>${L("Suggested category", "추천 유형")}</th><th>${L("Language", "언어")}</th><th>${L("After sending", "보낸 뒤")}</th><th>${L("Tags", "태그")}</th><th>${L("Active", "사용")}</th><th>${L("Status", "상태")}</th><th></th></tr></thead><tbody>
      ${all.map((m) => { const b = JSON.parse(m.bodies || '{}'); return `<tr><td>${esc(m.name)}</td><td>${esc(m.folder || '-')}</td><td>${esc(m.category ? catName(m.category) : '-')}</td>
        <td>${MLANGS.map((l) => `<span class="badge ${b[l] ? 'ok' : ''}">${{ ja: 'JP', 'zh-hant': 'TC', en: 'EN', ko: 'KO' }[l]}</span>`).join(' ')}</td>
        <td>${m.status_after ? STATUS[m.status_after] : '-'}</td><td>${JSON.parse(m.add_tags || '[]').map((x) => tagPill(x)).join('') || '-'}</td><td>${m.use_count}${L(" uses", "회")}</td>
        <td>${m.active ? L("<span class=\"badge ok\">Active</span>", "<span class=\"badge ok\">사용</span>") : L("<span class=\"badge\">Hidden</span>", "<span class=\"badge\">숨김</span>")}</td><td>${isAdmin() ? `<button class="ghost" data-medit="${m.id}${L("\">Edit", "\">편집")}</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table>
      ${isAdmin() ? L("<button id=\"mNew\" style=\"margin-top:10px\">+ New macro</button>", "<button id=\"mNew\" style=\"margin-top:10px\">+ 새 매크로</button>") : ''}
      <div id="mEdit"></div></div>`;
  if (!isAdmin()) return;
  $('#rSave').onclick = async () => {
    const v = { enabled: $('#rOn').checked, greeting: {}, closing: {} };
    $$('[data-g]').forEach((x) => { if (x.value.trim()) v.greeting[x.dataset.g] = x.value; });
    $$('[data-c]').forEach((x) => { if (x.value.trim()) v.closing[x.dataset.c] = x.value; });
    await api('PUT', '/settings', { reply_templates: JSON.stringify(v) }); await reloadMeta(); toast(L("Saved", "저장했어요"));
  };
  const edit = (m) => {
    const b = JSON.parse(m?.bodies || '{}');
    $('#mEdit').innerHTML = `<div class="card" style="border:2px solid var(--accent)"><h3>${m ? L("Edit macro", "매크로 편집") : L("New macro", "새 매크로")}</h3><div class="row2">
      <label>${L("Name", "이름")}</label><input id="meName" value="${esc(m?.name || '')}">
      <label>${L("Folder", "묶음")}</label><input id="meFolder" value="${esc(m?.folder || '')}${L("\" placeholder=\"e.g. Login, Payment, General\" style=\"width:200px\">", "\" placeholder=\"예: 로그인, 결제, 공통\" style=\"width:200px\">")}
      <label>${L("Suggested inquiry category", "추천 문의 유형")}</label><select id="meCat" style="width:200px"><option value="">${L("None", "없음")}</option>${st.meta.categories.map((c) => `<option value="${c.code}" ${m?.category === c.code ? 'selected' : ''}>${esc(c.name_ko)}</option>`).join('')}</select>
      <label>${L("Status after sending", "보낸 뒤 상태")}</label><select id="meAfter" style="width:200px"><option value="">${L("Default (Waiting on user)", "기본 (유저 응답 대기)")}</option>${['pending_user', 'solved', 'open'].map((k) => `<option value="${k}" ${m?.status_after === k ? 'selected' : ''}>${STATUS[k]}</option>`).join('')}</select>
      <label>${L("Tags after sending", "보낸 뒤 태그")}</label><input id="meTags" value="${esc(JSON.parse(m?.add_tags || '[]').join(', '))}${L("\" placeholder=\"Comma-separated\" style=\"width:300px\">", "\" placeholder=\"쉼표로 구분\" style=\"width:300px\">")}
      ${MLANGS.map((l) => `<label>${LANG[l]} ${L("Body", "본문")}</label><textarea data-mb="${l}" rows="4">${esc(b[l] || '')}</textarea>`).join('')}
      <label>${L("Active", "사용")}</label><div><input type="checkbox" id="meActive" ${!m || m.active ? 'checked' : ''}> <span class="muted">${L("Order", "순서")}</span> <input type="number" id="meSort" value="${m?.sort || 0}" style="width:60px"></div></div>
      <p class="muted">${L("Don't include the greeting or closing in the body (they're added to the reply box automatically). Variables:", "본문에는 인사말·맺음말을 넣지 마세요 (답장 칸에 자동으로 들어가요). 변수:")} ${vars}</p>
      <div class="bar"><button class="primary" id="meSave">${L("Save", "저장")}</button>${m ? L("<button class=\"ghost\" id=\"meDel\" style=\"color:var(--danger)\">Delete</button>", "<button class=\"ghost\" id=\"meDel\" style=\"color:var(--danger)\">삭제</button>") : ''}<button class="ghost" id="meCancel">${L("Close", "닫기")}</button></div></div>`;
    $('#mEdit').scrollIntoView({ behavior: 'smooth' });
    $('#meCancel').onclick = () => { $('#mEdit').innerHTML = ''; };
    $('#meSave').onclick = async () => {
      const bodies = {}; $$('[data-mb]').forEach((x) => bodies[x.dataset.mb] = x.value);
      const body = { name: $('#meName').value, folder: $('#meFolder').value, category: $('#meCat').value || null, status_after: $('#meAfter').value || null,
        add_tags: $('#meTags').value.split(',').map((x) => x.trim().replace(/\s+/g, '_')).filter(Boolean), bodies, active: $('#meActive').checked, sort: $('#meSort').value };
      try { await api(m ? 'PUT' : 'POST', m ? `/macros/${m.id}` : '/macros', body); await reloadMeta(); toast(L("Saved", "저장했어요")); setReplies(); }
      catch (e) { toast(e.message === 'name_required' ? L("Enter a name", "이름을 써 주세요") : e.message === 'body_required' ? L("Write the body in at least one language", "본문을 한 언어 이상 써 주세요") : L("Save failed: ", "저장 실패: ") + e.message); }
    };
    $('#meDel') && ($('#meDel').onclick = async () => { if (!confirm(`'${m.name}${L("' macro?", "' 매크로를 삭제할까요?")}`)) return; await api('DELETE', `/macros/${m.id}`); await reloadMeta(); toast(L("Deleted", "삭제했어요")); setReplies(); });
  };
  $('#mNew').onclick = () => edit(null);
  $$('[data-medit]').forEach((x) => x.onclick = () => edit(all.find((m) => String(m.id) === x.dataset.medit)));
}

// 초대·재설정 안내문 보여 주고 복사 버튼
function showLink(box, title, text) {
  box.innerHTML = `<p>${esc(title)}</p><pre class="guide">${esc(text)}</pre><button class="lkCopy">${L("Copy message", "안내문 복사")}</button>`;
  $('.lkCopy', box).onclick = async () => { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); } toast(L("Copied", "복사했어요")); };
}
// 내 비밀번호 바꾸기
async function changePassword() {
  const cur = prompt(L("Current password", "지금 비밀번호")); if (cur === null) return;
  const next = prompt(L("New password (8+ characters)", "새 비밀번호 (8자 이상)")); if (next === null) return;
  if (next.length < 8) return toast(L("The new password must be at least 8 characters", "새 비밀번호는 8자 이상이어야 해요"));
  try { await api('POST', '/me/password', { current: cur, password: next }); toast(L("Password changed (other devices are signed out)", "비밀번호를 바꿨어요 (다른 기기는 로그아웃돼요)")); }
  catch (e) { toast(e.message === 'bad_current' ? L("The current password is wrong", "지금 비밀번호가 맞지 않아요") : L("Couldn't change it: ", "바꾸지 못했어요: ") + e.message); }
}

function setTeam() {
  const A = st.meta.agents;
  const stBadge = (a) => !a.active ? L("<span class=\"badge no\">Inactive</span>", "<span class=\"badge no\">비활성</span>") : a.status === 'invited' ? `<span class="badge warn">${L("Invited ·", "초대됨 ·")} ${fmt(a.invited_at)}</span>` : `<span class="badge ok">${L("Active", "활성")}${a.joined_at ? ' · ' + fmt(a.joined_at) + L(" joined", " 가입") : ''}</span>`;
  const pool = A.filter((a) => a.active && a.role !== 'viewer');
  const hasLang = (a, l) => String(a.langs || '').split(',').map((x) => x.trim()).includes(l);
  $('#sv').innerHTML = `
    <div class="card"><h3>${L("Languages", "언어별 담당")}</h3>
      <p class="muted">${L("Each inquiry gets a language from the user's", "문의는 유저")} <b>${L("device language", "기기 언어")}</b>${L("(device_locale sent by the app) and a language tag (", "(클라가 보내는 device_locale)로 담당 언어를 정하고 언어 태그(")}<code>ja</code>, <code>zh-hant</code> ${L("…), then is auto-assigned to the agent for that language with the fewest open inquiries. Languages without an agent stay unassigned.", "…)를 붙인 뒤, 그 언어 담당 중 진행 중 문의가 가장 적은 사람에게 자동 배정돼요. 담당이 없는 언어는 미배정으로 남아요.")}</p>
      <table class="mini route"><thead><tr><th style="width:190px">${L("Language", "담당 언어")}</th><th style="width:360px">${L("Assignee", "담당자")} <span class="muted">${L("(click to toggle)", "(눌러서 켜기/끄기)")}</span></th><th>${L("Device languages routed here", "이런 기기 언어가 와요")}</th></tr></thead><tbody>
      ${routeLangs().map(([l, name]) => { const R = localeRouting(), desc = LOCALE_ROWS.filter(([k]) => R[k] === l).map(([, n]) => n).join(' · ') || L("<i>None yet — set it in 'Device language routing' below</i>", "<i>아직 없음 — 아래 '기기 언어별 담당 언어'에서 지정하면 사용</i>"); return `<tr data-rl="${l}"><td><b>${name}</b><div class="muted">${L("Tags", "태그")} <code>${l}</code></div></td>
        <td><span class="lp">${pool.map((a) => `<button type="button" data-a="${esc(a.email)}" class="${hasLang(a, l) ? 'on' : ''}">${esc(a.name)}</button>`).join('') || L("<span class=\"muted\">No agents</span>", "<span class=\"muted\">에이전트가 없어요</span>")}</span></td>
        <td class="muted">${desc}</td></tr>`; }).join('')}
      </tbody></table>
      <div class="bar" style="margin-top:10px"><button class="primary" id="rlSave">${L("Save language assignment", "언어 배정 저장")}</button><span class="muted">${L("Saving also reassigns open inquiries that are unassigned right now.", "저장하면 지금 미배정인 진행 중 문의도 바로 다시 배정해요.")}</span></div></div>
    <div class="card"><h3>${L("Device language routing", "기기 언어별 담당 언어")}</h3>
      <p class="muted">${L("Choose which language each user device language (region) goes to. e.g. Hong Kong to 'Other (English)', Korean to 'Korean'. Applies to new inquiries (change the language tag to reassign existing ones).", "유저 기기 언어(지역)마다 어느 담당 언어로 보낼지 정해요. 예: 홍콩을 '그 외(영어)'로, 한국어를 '한국어'로. 새로 들어오는 문의부터 적용돼요 (이미 들어온 문의는 언어 태그를 바꾸면 다시 배정).")}</p>
      <table class="mini"><thead><tr><th style="width:200px">${L("device language", "기기 언어")}</th><th style="width:220px">${L("Examples", "예시")}</th><th>${L("Language", "담당 언어")}</th></tr></thead><tbody>
      ${LOCALE_ROWS.map(([k, n, ex]) => `<tr><td><b>${n}</b></td><td class="muted"><code>${esc(ex)}</code></td><td><select data-lr="${k}">${routeLangs().map(([l, ln]) => `<option value="${l}" ${localeRouting()[k] === l ? 'selected' : ''}>${ln}${LOCALE_DEFAULTS[k] === l ? L(" (default)", " (기본)") : ''}</option>`).join('')}</select></td></tr>`).join('')}
      </tbody></table>
      <div class="bar" style="margin-top:10px"><button class="primary" id="lrSave">${L("Save device language routing", "기기 언어 배정 저장")}</button><button class="ghost" id="lrReset">${L("Reset to default", "기본값으로")}</button></div></div>
    <div class="card"><h3>${L("Invite agent", "에이전트 초대")}</h3>
      <div class="bar"><input id="iEmail" placeholder="${L("Email", "이메일")}" style="width:220px"><input id="iName" placeholder="${L("Name", "이름")}" style="width:120px"><input id="iPub" placeholder="${L("Name shown in chat (optional)", "채팅에 보일 이름 (선택)")}" style="width:160px">
        <select id="iRole">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${k === 'agent' ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <span class="muted">${L("Languages", "배정 언어")}</span> ${langPick('iLangs', '')}<button class="primary" id="iSend">${L("Invite", "초대")}</button></div>
      <p class="muted">${L("Pick languages to auto-assign inquiries in them (multiple allowed). Inviting creates an", "배정 언어를 고르면 그 언어로 들어온 문의가 자동 배정돼요 (여러 개 선택 가능). 초대하면")} <b>${L("invite link", "초대 링크")}</b>${L(" — copy the message and send it by chat or email. The account becomes active once the teammate sets a password from the link (valid for 7 days).", "가 만들어져요 — 안내문을 복사해 메신저 등으로 보내 주세요. 팀원이 링크에서 비밀번호를 정하면 활성으로 바뀌어요 (링크는 7일 유효).")}</p>
      <div id="iResult"></div></div>
    <div class="card"><h3>${L("Agents (", "에이전트 (")}${A.filter((a) => a.active).length}${L(")", "명)")}</h3>
      <table class="mini"><thead><tr><th>${L("Internal name", "사내 이름")}</th><th>${L("Display name in app", "앱 표시 이름")}</th><th>${L("Email", "이메일")}</th><th>${L("Role", "역할")}</th><th>${L("Languages", "배정 언어")}</th><th>${L("Status", "상태")}</th><th>${L("Active", "사용")}</th><th></th></tr></thead><tbody>
      ${A.map((a) => `<tr data-email="${esc(a.email)}"><td><input class="aName" value="${esc(a.name)}" style="width:100px"></td><td><input class="aPub" value="${esc(a.public_name || '')}${L("\" placeholder=\"Default\" style=\"width:100px\">", "\" placeholder=\"기본\" style=\"width:100px\">")}</td>
        <td class="muted">${esc(a.email)}</td><td><select class="aRole">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${k === a.role ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
        <td>${langPick('aLangs', a.langs)}</td><td>${stBadge(a)}</td>
        <td><input type="checkbox" class="aActive" ${a.active ? 'checked' : ''} ${a.email === st.me.email ? 'disabled' : ''}></td>
        <td>${a.status === 'invited' ? L("<button class=\"ghost aLink\">New link</button> <button class=\"ghost aCancel\">Cancel invite</button>", "<button class=\"ghost aLink\">링크 다시 만들기</button> <button class=\"ghost aCancel\">초대 취소</button>") : a.email !== st.me.email ? L("<button class=\"ghost aLink\">Password reset link</button>", "<button class=\"ghost aLink\">비밀번호 재설정 링크</button>") : ''}</td></tr>`).join('')}
      </tbody></table><div id="aLinkOut"></div>
      <div class="bar" style="margin-top:10px"><button class="primary" id="aSave">${L("Save agent changes", "에이전트 변경 저장")}</button><button id="aReassign" title="${L("Reassign unassigned open inquiries by the current language settings", "지금 배정 언어 기준으로 미배정 진행 중 문의를 다시 배정")}">${L("Re-run auto-assignment", "미배정 문의 다시 자동 배정")}</button></div></div>
`;
  bindLangPicks($('#sv'));
  const saveLr = async (map) => { await api('PUT', '/settings', { locale_routing: JSON.stringify(map) }); await reloadMeta(); toast(L("Saved", "저장했어요")); setTeam(); };
  $('#lrSave').onclick = () => { const m = {}; $$('[data-lr]').forEach((x) => { if (x.value !== LOCALE_DEFAULTS[x.dataset.lr]) m[x.dataset.lr] = x.value; }); saveLr(m); };
  $('#lrReset').onclick = () => { if (confirm(L("Reset device language routing to the defaults?", "기기 언어 배정을 기본값으로 되돌릴까요?"))) saveLr({}); };
  $('#rlSave').onclick = async () => {
    for (const a of pool) {
      const langs = routeLangs().map(([l]) => l).filter((l) => $(`tr[data-rl="${l}"] button[data-a="${CSS.escape(a.email)}"]`)?.classList.contains('on'));
      const keep = String(a.langs || '').split(',').map((x) => x.trim()).filter((x) => x && !routeLangs().some(([l]) => l === x));   // ko 등 다른 값은 유지
      const next = [...langs, ...keep].join(',');
      if (next !== (a.langs || '')) await api('PUT', `/agents/${encodeURIComponent(a.email)}`, { name: a.name, public_name: a.public_name, role: a.role, langs: next, active: !!a.active });
    }
    const r = await api('POST', '/agents/reassign').catch(() => null);
    toast(r?.assigned ? `${L("Saved · unassigned inquiries: ", "저장했어요 · 미배정 문의")} ${r.assigned}${L(" assigned", "건 배정")}` : L("Saved", "저장했어요")); await reloadMeta(); setTeam();
  };
  $('#iSend').onclick = async () => {
    try {
      const r = await api('POST', '/agents/invite', { email: $('#iEmail').value, name: $('#iName').value, public_name: $('#iPub').value, role: $('#iRole').value, langs: lpVal($('.iLangs')) });
      await reloadMeta(); setTeam();
      showLink($('#iResult'), `✅ ${r.email} ${L("Invite link created. Copy the message below and send it.", "초대 링크를 만들었어요. 아래 안내문을 복사해 보내 주세요.")}`, r.invite_text);
    } catch (e) { toast(e.message === 'already_member' ? L("That agent already exists", "이미 등록된 에이전트예요") : e.message === 'bad_email' ? L("Check the email address", "이메일을 확인해 주세요") : L("Invite failed: ", "초대 실패: ") + e.message); }
  };
  $$('.aLink').forEach((b) => b.onclick = async () => { const em = b.closest('tr').dataset.email; const r = await api('POST', `/agents/${encodeURIComponent(em)}/link`); showLink($('#aLinkOut'), `🔗 ${em} ${L("Created a new link (the previous link no longer works).", "링크를 새로 만들었어요 (이전 링크는 더 이상 안 돼요).")}`, r.invite_text); });
  $$('.aCancel').forEach((b) => b.onclick = async () => { const em = b.closest('tr').dataset.email; if (!confirm(`${em} ${L("Cancel this invite?", "초대를 취소할까요?")}`)) return; await api('DELETE', `/agents/${encodeURIComponent(em)}`); toast(L("Canceled", "취소했어요")); renderSettings('team'); });
  $('#aSave').onclick = async () => {
    for (const tr of $$('tr[data-email]')) await api('PUT', `/agents/${encodeURIComponent(tr.dataset.email)}`, { name: $('.aName', tr).value, public_name: $('.aPub', tr).value, role: $('.aRole', tr).value, langs: lpVal($('.aLangs', tr)), active: $('.aActive', tr).checked });
    // 배정 언어를 바꿨으면 미배정 문의를 바로 다시 배정
    const r = await api('POST', '/agents/reassign').catch(() => null);
    toast(r?.assigned ? `${L("Saved · unassigned inquiries: ", "저장했어요 · 미배정 문의")} ${r.assigned}${L(" auto-assigned", "건 자동 배정")}` : L("Saved", "저장했어요")); renderSettings('team');
  };
  $('#aReassign').onclick = async () => { const r = await api('POST', '/agents/reassign'); toast(r.checked && !r.assigned ? `${L("Unassigned", "미배정")} ${r.checked}${L(" — no agent for that language, or the agent hasn't signed in yet (invited)", "건 — 그 언어 담당이 없거나 담당자가 로그인 전(초대됨)이에요")}` : `${L("Unassigned", "미배정")} ${r.checked}${L(" checked, ", "건 중")} ${r.assigned}${L(" assigned", "건 배정했어요")}`); await reloadMeta(); };
}

function setTagsView() {
  $('#sv').innerHTML = `<div class="card"><h3>${L("Tags", "태그")}</h3>
    <table class="mini"><thead><tr><th>${L("Tags", "태그")}</th><th>${L("Color", "색")}</th><th>${L("Description", "설명")}</th><th>${L("Open", "진행 중")}</th><th></th></tr></thead><tbody>
    ${st.meta.tags.map((g) => `<tr data-tag="${esc(g.name)}"><td>${g.system ? `${tagPill(g.name)} <span class="muted">${L("Automatic (fixed name)", "자동 (이름 고정)")}</span>` : `<input class="gNameE" value="${esc(g.name)}" style="width:140px">`}</td><td><input type="color" class="gColor" value="${esc(g.color)}"></td>
      <td><input class="gDesc" value="${esc(g.description || '')}" style="width:100%"></td><td>${g.open_count ? `<a href="#/?view=all" data-ftag="${esc(g.name)}">${g.open_count}${L("", "건")}</a>` : '0'}</td>
      <td>${g.system ? '' : L("<button class=\"ghost gDel\">Delete</button>", "<button class=\"ghost gDel\">삭제</button>")}</td></tr>`).join('')}
    </tbody></table>
    <div class="bar" style="margin-top:10px"><input id="gName" placeholder="${L("New tag (e.g. vip, refunded)", "새 태그 (예: vip, 환불완료)")}"><input type="color" id="gColor" value="#2563eb"><input id="gDesc" placeholder="${L("Description", "설명")}" style="width:240px"><button id="gAdd">${L("Add", "추가")}</button><span style="flex:1"></span><button class="primary" id="gSave">${L("Save changes", "변경 저장")}</button></div>
    <p class="muted">${L("Renaming a tag also renames it on tickets, in macros' 'Tags after sending' and in AI instruction tags. Automatic tags (auto_replied etc.) are used by the system and can't be renamed. Tag names use letters, digits, _ and - only (spaces become _). Agents can also create new tags right from a ticket. Deleting a tag removes it from tickets too.", "태그 이름을 바꾸면 이미 붙어 있는 티켓, 매크로의 '보낸 뒤 태그', AI 지침 태그도 함께 바뀌어요. 자동 태그(auto_replied 등)는 시스템이 쓰는 이름이라 바꿀 수 없어요. 태그 이름은 글자·숫자·_·- 만 (띄어쓰기는 _). 상담사는 티켓 화면에서 새 태그를 바로 만들 수도 있어요. 삭제하면 붙어 있던 티켓에서도 빠져요.")}</p></div>`;
  $('#gAdd').onclick = async () => { const n = $('#gName').value.trim().replace(/\s+/g, '_'); if (!n) return; try { await api('PUT', `/tags/${encodeURIComponent(n)}`, { color: $('#gColor').value, description: $('#gDesc').value }); toast(L("Added", "추가했어요")); renderSettings('tags'); } catch { toast(L("Check the tag name", "태그 이름을 확인해 주세요")); } };
  $('#gSave').onclick = async () => {
    for (const tr of $$('tr[data-tag]')) {
      let name = tr.dataset.tag;
      const nn = $('.gNameE', tr)?.value.trim().replace(/\s+/g, '_');
      if (nn && nn !== name) {
        try { await api('POST', `/tags/${encodeURIComponent(name)}/rename`, { to: nn }); name = nn; }
        catch (e) { toast(e.message === 'exists' ? `'${nn}${L("' tag already exists", "' 태그가 이미 있어요")}` : `'${name}${L("' rename failed (", "' 이름 변경 실패 (")}${e.message})`); continue; }
      }
      await api('PUT', `/tags/${encodeURIComponent(name)}`, { color: $('.gColor', tr).value, description: $('.gDesc', tr).value });
    }
    await reloadMeta(); toast(L("Saved", "저장했어요")); renderSettings('tags');
  };
  $$('.gDel').forEach((b) => b.onclick = async () => { const n = b.closest('tr').dataset.tag; if (!confirm(`'${n}${L("' tag? It is removed from tickets too.", "' 태그를 삭제할까요? 붙어 있는 티켓에서도 빠져요.")}`)) return; await api('DELETE', `/tags/${encodeURIComponent(n)}`); toast(L("Deleted", "삭제했어요")); renderSettings('tags'); });
  $$('[data-ftag]').forEach((a) => a.onclick = () => { st.filters = { tag: a.dataset.ftag }; st.view = 'all'; });
}

function setFields() {
  const F = st.meta.fields;
  const row = (f) => `<tr data-key="${esc(f.key)}"><td><span class="dh" title="${L("Drag to reorder", "끌어서 순서 바꾸기")}">⋮⋮</span></td><td><code>${esc(f.key)}</code><div class="muted">${f.source === 'system' ? L("App values", "게임·앱 값") : L("Agent input", "상담사 입력")}</div></td>
    <td><input class="fLabel" value="${esc(f.label)}" style="width:110px"></td>
    <td>${f.source === 'system' ? FTYPE[f.type] : `<select class="fType">${Object.entries(FTYPE).map(([k, v]) => `<option value="${k}" ${k === f.type ? 'selected' : ''}>${v}</option>`).join('')}</select>`}</td>
    <td>${f.source === 'custom' ? `<input class="fOpts" value="${esc(JSON.parse(f.options || '[]').join(', '))}${L("\" placeholder=\"Select type: comma-separated\" style=\"width:180px\">", "\" placeholder=\"선택형: 쉼표로 구분\" style=\"width:180px\">")}` : '<span class="muted">-</span>'}</td>
    <td><input type="checkbox" class="fList" ${f.show_in_list ? 'checked' : ''}></td><td><input type="checkbox" class="fActive" ${f.active ? 'checked' : ''}></td>
    <td>${f.source === 'custom' ? L("<button class=\"ghost fDel\">Delete</button>", "<button class=\"ghost fDel\">삭제</button>") : ''}</td></tr>`;
  $('#sv').innerHTML = `<div class="card"><h3>${L("User fields", "유저 필드")}</h3>
    <p class="muted">${L("Items shown on the 'User' card of a ticket.", "티켓 화면 '유저' 카드에 보일 항목이에요.")} <b>${L("App values", "게임·앱 값")}</b>${L(" are sent by the app (read-only),", "은 게임이 넘겨주는 값(수정 불가),")} <b>${L("Agent input", "상담사 입력")}</b>${L(" are written by agents per user (carried to the same user's next inquiries). Map app values in Dev.", "은 상담사가 유저별로 적는 값이에요(같은 유저의 다음 문의에도 이어짐). 게임 값 연결(클라 값 이름·게임 서버 필드 ID)은 개발 환경에서 관리해요.")}</p>
    <p class="muted">${L("Drag the", "왼쪽")} <b>⋮⋮</b> ${L(" on the left to change the order on the ticket's 'User' card right away.", "를 잡고 끌면 티켓 화면 '유저' 카드의 표시 순서가 바로 바뀌어요.")}</p>
    <table class="mini" id="fTable"><thead><tr><th></th><th>${L("Key", "키")}</th><th>${L("Name", "이름")}</th><th>${L("Type", "형식")}</th><th>${L("Options", "선택지")}</th><th>${L("List column", "목록 열")}</th><th>${L("Shown", "표시")}</th><th></th></tr></thead><tbody>${F.map(row).join('')}</tbody></table>
    <div class="bar" style="margin-top:10px"><input id="nfKey" placeholder="${L("New field key (e.g. vip_grade)", "새 필드 키 (영문, 예: vip_grade)")}"><input id="nfLabel" placeholder="${L("Name", "이름")}"><select id="nfType">${Object.entries(FTYPE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><button id="nfAdd">${L("Add agent field", "상담사 입력 필드 추가")}</button><span style="flex:1"></span><button class="primary" id="fSave">${L("Save changes", "변경 저장")}</button></div></div>`;
  $('#nfAdd').onclick = async () => { try { await api('PUT', `/fields/${encodeURIComponent($('#nfKey').value.trim())}`, { label: $('#nfLabel').value, type: $('#nfType').value, source: 'custom', sort: 50 }); toast(L("Added", "추가했어요")); renderSettings('fields'); } catch { toast(L("Keys start with a lowercase letter; lowercase letters, digits and _ only, 2–30 characters", "키는 영문 소문자로 시작, 소문자·숫자·_ 2~30자")); } };
  $('#fSave').onclick = async () => {
    for (const tr of $$('tr[data-key]')) {
      const b = { label: $('.fLabel', tr).value, show_in_list: $('.fList', tr).checked, active: $('.fActive', tr).checked };
      if ($('.fType', tr)) b.type = $('.fType', tr).value;
      if ($('.fOpts', tr)) b.options = $('.fOpts', tr).value.split(',').map((x) => x.trim()).filter(Boolean);
      await api('PUT', `/fields/${encodeURIComponent(tr.dataset.key)}`, b);
    }
    toast(L("Saved", "저장했어요")); renderSettings('fields');
  };
  sortable($$('#fTable tbody tr'), async () => {
    const keys = $$('#fTable tbody tr').map((tr) => tr.dataset.key);
    await Promise.all(keys.map((k, i) => api('PUT', `/fields/${encodeURIComponent(k)}`, { sort: (i + 1) * 10 })));
    await reloadMeta(); toast(L("Order saved", "순서를 저장했어요"));
  }, '.dh');
  $$('.fDel').forEach((b) => b.onclick = async () => { const k = b.closest('tr').dataset.key; if (!confirm(`'${k}${L("' field? Entered values will no longer be shown.", "' 필드를 삭제할까요? 입력된 값은 화면에서 안 보이게 돼요.")}`)) return; await api('DELETE', `/fields/${k}`); toast(L("Deleted", "삭제했어요")); renderSettings('fields'); });
}

function setAuto() {
  const s = st.meta.settings;
  const num = (k, label, unit) => `<label>${label}</label><div><input type="number" data-k="${k}" value="${esc(s[k])}" style="width:90px"> ${unit}</div>`;
  $('#sv').innerHTML = `<div class="card fields" style="max-width:640px"><h3>${L("Automation", "자동 처리")}</h3><div class="row2">
    ${num('auto_solve_hours', L("Waiting on user → auto-solve after", "유저 응답 대기 → 자동 해결"), L("h", "시간"))}${num('auto_close_days', L("Solved → auto-close after", "해결 → 자동 종료"), L("days", "일"))}
    ${num('sla_first_response_hours', L("SLA first response target", "SLA 첫 응답 기준"), L("h", "시간"))}${num('incident_window_min', L("Incident detection window", "장애 감지 시간 창"), L("m", "분"))}${num('incident_threshold', L("Incident detection count", "장애 감지 건수"), L("or more", "건 이상"))}</div>
    <p class="muted">${L("Change AI drafts, auto-reply instructions and texts in", "AI 초안·자동 답장 지침·자동 답장 문구는")} <a href="#/settings/ai">${L("AI auto-reply", "AI 자동 답장")}</a>${L(", and chat screen and push texts in the", ", 채팅 화면 문구·푸시 문구는")} <a href="#/settings/chat">${L("Chat SDK", "채팅 SDK")}</a> ${L("tab.", "탭에서 바꿔요.")}</p><button class="primary" id="sSave">${L("Save", "저장")}</button></div>`;
  $('#sSave').onclick = async () => { const b = {}; $$('[data-k]').forEach((i) => b[i.dataset.k] = i.value); await api('PUT', '/settings', b); toast(L("Saved", "저장했어요")); };
}
function setKb() {
  $('#sv').innerHTML = `<div class="card"><h3>${L("AI knowledge base", "AI 지식 베이스")}</h3><p class="muted">${L("FAQ and reply guide the AI drafts refer to. Leave empty to use the built-in example (knowledge/default.md).", "AI 초안이 참고하는 FAQ·답변 가이드예요. 비우면 기본 예시 문서(knowledge/default.md)를 써요.")}</p>
    <textarea id="kb" rows="20">${esc(st.meta.settings.kb || '')}</textarea><button class="primary" id="kbSave" style="margin-top:8px">${L("Save", "저장")}</button></div>`;
  $('#kbSave').onclick = async () => { await api('PUT', '/settings', { kb: $('#kb').value }); toast(L("Saved", "저장했어요")); };
}
function setCats() {
  $('#sv').innerHTML = `<div class="card"><h3>${L("Inquiry categories", "문의 유형")}</h3>
    <p class="muted"><b>${L("Show in Payments & rewards", "결제·보상 뷰에 표시")}</b>${L("Categories with this on are collected in the", "를 켠 유형은 왼쪽")} <b>${L("Payments & rewards", "결제·보상")}</b> ${L("view on the left. It only shows open (new / open) inquiries in these categories, so inquiries involving money or rewards don't get missed. Default: Payment, Missing reward.", "뷰에 모여요. 그 뷰는 '진행 중(신규·진행 중)이면서 이 표시가 켜진 유형'의 문의만 보여 줘서, 돈·보상이 걸린 문의를 놓치지 않게 따로 보는 용도예요. 기본값은 결제 문의·보상 미지급·VIP 보상 요청이에요.")}</p>
    <table class="mini"><thead><tr><th>${L("Name (shown in the agent app)", "이름 (상담사 앱 표시)")}</th><th>${L("Tag", "태그명")}</th><th>${L("Show in Payments & rewards", "결제·보상 뷰에 표시")}</th></tr></thead><tbody>
    ${st.meta.categories.map((c) => `<tr data-code="${esc(c.code)}"><td><input class="cName" value="${esc(c.name_ko)}"></td><td><input class="cCode" value="${esc(c.code)}" style="width:150px"></td>
      <td><input type="checkbox" class="cSens" ${c.sensitive ? 'checked' : ''}></td></tr>`).join('')}
    </tbody></table><p class="muted">${L("Tags start with a lowercase letter and use lowercase letters, digits and _ only. Renaming also updates existing tickets, macros, AI instructions and the chat SDK setup, and apps that still open chat with the old tag (SDK Category) land in the new category. Add or remove categories, ", "태그명은 영문 소문자로 시작하고 소문자·숫자·_ 만 써요. 바꾸면 기존 티켓·매크로·AI 지침·채팅 SDK 구성도 함께 바뀌고, 게임 클라가 옛 태그명으로 채팅을 열어도(SDK Category) 새 유형으로 이어져요. 유형 추가·삭제·")}<b>${L("Order", "순서")}</b>${L(", and set user-facing names (per language) in the", ", 유저에게 보이는 이름(언어별)은")} <a href="#/settings/chat/cats">${L("Chat SDK", "채팅 SDK")}</a> ${L("tab (names here are only shown in the agent app).", "탭에서 해요 (여기 이름은 상담사 앱에만 보여요).")}</p><button class="primary" id="cSave">${L("Save", "저장")}</button></div>`;
  $('#cSave').onclick = async () => {
    for (const tr of $$('tr[data-code]')) {
      let code = tr.dataset.code;
      const nc = $('.cCode', tr).value.trim();
      if (nc !== code) {
        if (!confirm(`${L("Rename the tag to '", "태그명을 '")}${code}' → '${nc}${L("'?\nExisting tickets, macros and AI instructions are updated too.", "' 로 바꿀까요?\n기존 티켓·매크로·AI 지침도 함께 바뀌어요.")}`)) continue;
        try { await api('POST', `/categories/${encodeURIComponent(code)}/rename`, { to: nc }); code = nc; }
        catch (e) { toast(e.message === 'exists' ? `'${nc}${L("' tag already exists", "' 태그명이 이미 있어요")}` : e.message === 'bad_code' ? L("Tags start with a lowercase letter; lowercase letters, digits and _ only, 2–30 characters", "태그명은 영문 소문자로 시작, 소문자·숫자·_ 2~30자") : L("Change failed: ", "변경 실패: ") + e.message); continue; }
      }
      await api('PUT', `/categories/${encodeURIComponent(code)}`, { name_ko: $('.cName', tr).value, sensitive: $('.cSens', tr).checked, sort: st.meta.categories.find((x) => x.code === code)?.sort ?? 99 });
    }
    await reloadMeta(); toast(L("Saved", "저장했어요")); setCats();
  };
}
/* ───────── 설정 > 티켓 뷰 (Zendesk 식 보기 조건) ───────── */
const VOPS = { in: L("is one of", "다음 중 하나"), not_in: L("is not", "다음이 아님"), is: '=', is_not: '≠', includes: L("contains", "포함"), not_includes: L("doesn't contain", "포함 안 함"), greater_than: L("exceeded", "넘음"), less_than: L("not exceeded", "안 넘음"),
  gte: L("at least", "이상"), lte: L("at most", "이하"), eq: '=', neq: '≠', contains: L("contains", "포함"), empty: L("is empty", "비어 있음"), not_empty: L("has a value", "값 있음") };
const NOVAL = new Set(['empty', 'not_empty']);
const VFIELDS = () => ({
  status: { label: L("Status", "상태"), ops: ['in', 'not_in'], type: 'multi', options: Object.entries(STATUS) },
  assignee: { label: L("Assignee", "담당자"), ops: ['is', 'is_not'], type: 'single', options: [['me', L("Me (the viewer)", "나 (보는 사람)")], ['none', L("Unassigned", "미배정")], ...st.meta.agents.filter((a) => a.active).map((a) => [a.email, a.name])] },
  lang: { label: L("Language", "담당 언어"), ops: ['in', 'not_in'], type: 'multi', options: routeLangs().map(([l, n]) => [l, n]) },
  category: { label: L("Inquiry categories", "문의 유형"), ops: ['in', 'not_in'], type: 'multi', options: st.meta.categories.map((c) => [c.code, c.name_ko]) },
  tag: { label: L("Tags", "태그"), ops: ['includes', 'not_includes'], type: 'multi', options: st.meta.tags.map((t) => [t.name, t.name]) },
  priority: { label: L("Priority", "우선순위"), ops: ['in', 'not_in'], type: 'multi', options: Object.entries(PRIORITY) },
  game_env: { label: L("Game server", "게임 서버"), ops: ['in', 'not_in'], type: 'multi', options: Object.entries(GE) },
  channel: { label: L("Channel", "접수 경로"), ops: ['in', 'not_in'], type: 'multi', options: [['webview', L("Game app", "게임 앱")], ['anon', L("Not signed in (email)", "비로그인 (이메일)")]] },
  last_reply_by: { label: L("Last reply", "마지막 답장"), ops: ['is', 'is_not'], type: 'single', options: [['ai', 'AI'], ['agent', L("Agent", "상담사")], ['user', L("User", "유저")]] },
  first_response: { label: L("First response", "첫 응답"), ops: ['is'], type: 'single', options: [['overdue', L("SLA breached (no response yet)", "SLA 넘김 (아직 응답 없음)")], ['none', L("None yet", "아직 없음")], ['done', L("done", "함")]] },
  incident: { label: L("Incident", "장애"), ops: ['is', 'is_not'], type: 'single', options: [['parent', L("Incident ticket", "장애 티켓")], ['child', L("Linked to an incident", "장애에 묶인 문의")], ['not_parent', L("Not an incident ticket", "장애 티켓 아님")], ['none', L("Not incident-related", "장애와 무관")]] },
  hours_since_created: { label: L("Time since created", "접수 후 경과"), ops: ['greater_than', 'less_than'], type: 'number', unit: L("h", "시간") },
  hours_since_updated: { label: L("Time since last update", "마지막 업데이트 후"), ops: ['greater_than', 'less_than'], type: 'number', unit: L("h", "시간") },
  // 유저 필드 (게임·앱 값 + 상담사 입력)
  ...Object.fromEntries(st.meta.fields.filter((f) => f.active && !['usn', 'email'].includes(f.key)).map((f) => [`uf:${f.key}`,
    f.type === 'number' ? { label: `${L("User ·", "유저 ·")} ${f.label}`, ops: ['gte', 'lte', 'eq', 'neq', 'empty', 'not_empty'], type: 'number', unit: '' }
    : f.type === 'select' ? { label: `${L("User ·", "유저 ·")} ${f.label}`, ops: ['eq', 'neq', 'empty', 'not_empty'], type: 'single', options: JSON.parse(f.options || '[]').map((o) => [o, o]) }
    : f.type === 'checkbox' ? { label: `${L("User ·", "유저 ·")} ${f.label}`, ops: ['eq'], type: 'single', options: [['true', L("Checked", "체크됨")], ['false', L("Not checked", "안 됨")]] }
    : { label: `${L("User ·", "유저 ·")} ${f.label}`, ops: ['eq', 'neq', 'contains', 'empty', 'not_empty'], type: 'text' }])),
});
function condSummary(c) {
  const F = VFIELDS();
  const txt = (x) => { const f = F[x.field]; if (!f) return '';
    if (NOVAL.has(x.op)) return `${f.label} ${VOPS[x.op]}`;
    const val = f.type === 'number' ? `${Number(x.value).toLocaleString()}${f.unit}` : f.type === 'text' ? `"${x.value}"` : (Array.isArray(x.value) ? x.value : [x.value]).map((v) => f.options.find(([k]) => String(k) === String(v))?.[1] || v).join(', ');
    return `${f.label} ${VOPS[x.op] || x.op} ${val}`; };
  const all = (c.all || []).map(txt).filter(Boolean), any = (c.any || []).map(txt).filter(Boolean);
  return [...all, ...(any.length ? [`(${any.join(L(" or ", " 또는 "))})`] : [])].join(' · ') || L("No conditions (all)", "조건 없음 (전체)");
}
async function setViews() {
  const V = await api('GET', '/views/all');
  $('#sv').innerHTML = `<div class="card"><h3>${L("Ticket views", "티켓 뷰")}</h3>
    <p class="muted">${L("Views shown in the left list. Each view has", "왼쪽 목록에 보이는 뷰예요. 뷰마다")} <b>${L("Match all", "모두 충족")}</b> ${L("conditions and", "조건과")} <b>${L("Match any", "하나 이상 충족")}</b> ${L("conditions (like Zendesk). Drag", "조건을 정해요 (Zendesk 와 같은 방식).")} <b>⋮⋮</b> ${L("to reorder, turn off 'Shown' to hide a view, and turn on 'Red count' to highlight it when it has tickets.", "를 끌면 순서가 바뀌고, '표시'를 끄면 목록에서 숨겨요. '빨간 숫자'를 켜면 건수가 있을 때 눈에 띄게 보여요.")}</p>
    <table class="mini" id="vTable"><thead><tr><th></th><th>${L("Name", "이름")}</th><th>${L("Conditions", "보기 조건")}</th><th>${L("Shown", "표시")}</th><th>${L("Red count", "빨간 숫자")}</th><th></th></tr></thead><tbody>
    ${V.map((v) => `<tr data-id="${v.id}"><td><span class="dh" title="${L("Drag to reorder", "끌어서 순서 바꾸기")}">⋮⋮</span></td><td><b>${esc(v.name)}</b></td><td class="muted">${esc(condSummary(v.conditions))}</td>
      <td><input type="checkbox" class="vAct" ${v.active ? 'checked' : ''}></td><td><input type="checkbox" class="vAlert" ${v.alert ? 'checked' : ''}></td>
      <td><button class="ghost vEdit">${L("Edit", "편집")}</button></td></tr>`).join('')}
    </tbody></table>
    <button id="vNew" style="margin-top:10px">${L("+ New view", "+ 새 뷰")}</button><div id="vEditBox"></div></div>`;
  sortable($$('#vTable tbody tr'), async () => { await api('PUT', '/views/order', { ids: $$('#vTable tbody tr').map((tr) => +tr.dataset.id) }); toast(L("Order saved", "순서를 저장했어요")); loadViews(); }, '.dh');
  $$('#vTable .vAct, #vTable .vAlert').forEach((cb) => cb.onchange = async () => { const tr = cb.closest('tr');
    await api('PUT', `/views/${tr.dataset.id}`, { active: $('.vAct', tr).checked, alert: $('.vAlert', tr).checked }); toast(L("Saved", "저장했어요")); loadViews(); });
  $$('#vTable .vEdit').forEach((b) => b.onclick = () => editView(V.find((v) => String(v.id) === b.closest('tr').dataset.id)));
  $('#vNew').onclick = () => editView(null);
}
function editView(v) {
  const F = VFIELDS();
  const state = { name: v?.name || '', all: structuredClone(v?.conditions.all || [{ field: 'status', op: 'in', value: ['new', 'open'] }]), any: structuredClone(v?.conditions.any || []) };
  const valueWidget = (c) => { const f = F[c.field];
    if (!f) return L("<span class=\"muted\">Unknown condition</span>", "<span class=\"muted\">알 수 없는 조건</span>");
    if (NOVAL.has(c.op)) return '';
    if (f.type === 'text') return `<input class="cv" value="${esc(c.value ?? '')}" style="width:200px">`;
    if (f.type === 'number') return `<input type="number" class="cv" min="0" step="${f.unit ? 0.5 : 1}" value="${esc(c.value ?? 24)}" style="width:${f.unit ? 80 : 130}px"> ${f.unit}`;
    if (f.type === 'single') return `<select class="cv">${f.options.map(([k, n]) => `<option value="${esc(k)}" ${String(c.value) === String(k) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    const on = new Set((Array.isArray(c.value) ? c.value : [c.value]).map(String));
    return `<span class="lp cv">${f.options.map(([k, n]) => `<button type="button" data-v="${esc(k)}" class="${on.has(String(k)) ? 'on' : ''}">${esc(n)}</button>`).join('')}</span>`; };
  const rows = (group) => state[group].map((c, i) => `<div class="crow bar" data-g="${group}" data-i="${i}" style="margin:6px 0;align-items:flex-start">
      <select class="cf">${Object.entries(F).map(([k, f]) => `<option value="${k}" ${k === c.field ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}</select>
      <select class="co">${(F[c.field]?.ops || []).map((o) => `<option value="${o}" ${o === c.op ? 'selected' : ''}>${VOPS[o]}</option>`).join('')}</select>
      <div style="flex:1">${valueWidget(c)}</div><button type="button" class="ghost cdel" title="${L("Remove condition", "조건 빼기")}">✕</button></div>`).join('') || L("<div class=\"muted\" style=\"margin:6px 0\">None</div>", "<div class=\"muted\" style=\"margin:6px 0\">없음</div>");
  const readRow = (el) => { const c = state[el.dataset.g][+el.dataset.i]; const f = F[c.field]; const w = $('.cv', el);
    c.op = $('.co', el).value;
    if (!w) return;
    c.value = !f ? c.value : f.type === 'number' ? Number(w.value) : (f.type === 'single' || f.type === 'text') ? w.value : $$('button.on', w).map((b) => b.dataset.v); };
  const preview = () => { clearTimeout(preview.t); preview.t = setTimeout(async () => {
    try { const r = await api('POST', '/views/preview', { conditions: { all: state.all, any: state.any } }); $('#vePreview') && ($('#vePreview').textContent = `${L("Inquiries matching now", "지금 조건에 맞는 문의")} ${r.count}${L("", "건")}`); } catch {} }, 250); };
  const draw = () => {
    $('#vEditBox').innerHTML = `<div class="card" style="border:2px solid var(--accent);margin-top:12px"><h3>${v ? L("Edit view", "뷰 편집") : L("New view", "새 뷰")}</h3>
      <div class="row2"><label>${L("Name", "이름")}</label><input id="veName" value="${esc(state.name)}${L("\" placeholder=\"e.g. Japanese payments unassigned\">", "\" placeholder=\"예: 일본어 결제 미배정\">")}</div>
      <h3 style="margin-top:14px">${L("Match all (AND)", "모두 충족 (AND)")}</h3><div id="veAll">${rows('all')}</div><button type="button" class="ghost" id="veAddAll">${L("+ Add condition", "+ 조건 추가")}</button>
      <h3 style="margin-top:14px">${L("Match any (OR)", "하나 이상 충족 (OR)")}</h3><div id="veAny">${rows('any')}</div><button type="button" class="ghost" id="veAddAny">${L("+ Add condition", "+ 조건 추가")}</button>
      <div class="bar" style="margin-top:14px"><button class="primary" id="veSave">${L("Save", "저장")}</button>${v ? L("<button class=\"ghost\" id=\"veDel\" style=\"color:var(--danger)\">Delete view</button>", "<button class=\"ghost\" id=\"veDel\" style=\"color:var(--danger)\">뷰 삭제</button>") : ''}<button class="ghost" id="veCancel">${L("Close", "닫기")}</button>
        <span class="muted" id="vePreview"></span></div></div>`;
    $('#veName').oninput = (e) => { state.name = e.target.value; };
    $$('#vEditBox .crow').forEach((el) => {
      $('.cf', el).onchange = (e) => { const c = state[el.dataset.g][+el.dataset.i]; const f = F[e.target.value];
        Object.assign(c, { field: e.target.value, op: f.ops[0], value: f.type === 'number' ? (e.target.value.startsWith('uf:') ? 0 : 24) : f.type === 'single' ? f.options[0]?.[0] : f.type === 'text' ? '' : [] }); draw(); };
      $('.co', el).onchange = (e) => { const c = state[el.dataset.g][+el.dataset.i]; const was = NOVAL.has(c.op); readRow(el);
        if (was !== NOVAL.has(e.target.value)) draw(); else preview(); };
      $$('.cv button', el).forEach((b) => b.onclick = () => { b.classList.toggle('on'); readRow(el); preview(); });
      const w = $('.cv', el); if (w && w.tagName !== 'SPAN') { w.onchange = () => { readRow(el); preview(); }; if (w.tagName === 'INPUT') w.oninput = w.onchange; }
      $('.cdel', el).onclick = () => { state[el.dataset.g].splice(+el.dataset.i, 1); draw(); };
    });
    $('#veAddAll').onclick = () => { state.all.push({ field: 'lang', op: 'in', value: [] }); draw(); };
    $('#veAddAny').onclick = () => { state.any.push({ field: 'tag', op: 'includes', value: [] }); draw(); };
    $('#veCancel').onclick = () => { $('#vEditBox').innerHTML = ''; };
    $('#veSave').onclick = async () => {
      if (!state.name.trim()) return toast(L("Enter a name", "이름을 써 주세요"));
      const body = { name: state.name, conditions: { all: state.all, any: state.any } };
      if (v) await api('PUT', `/views/${v.id}`, body); else await api('POST', '/views', body);
      toast(L("Saved", "저장했어요")); loadViews(); setViews();
    };
    $('#veDel') && ($('#veDel').onclick = async () => { if (!confirm(`'${v.name}${L("' view? (Tickets stay as they are)", "' 뷰를 삭제할까요? (티켓은 그대로예요)")}`)) return;
      try { await api('DELETE', `/views/${v.id}`); toast(L("Deleted", "삭제했어요")); loadViews(); setViews(); } catch (e) { toast(e.message === 'last_view' ? L("The last view can't be deleted", "마지막 뷰는 지울 수 없어요") : L("Delete failed", "삭제 실패")); } });
    preview();
    $('#vEditBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  draw();
}

// 문의 화면 설정(/admin)을 설정 탭 안에 그대로 띄움. sub = 문의 화면 설정의 메뉴 (header, cats, ques, auto, reply, push, avatars, etc)
// 채팅 SDK 탭: 화면 문구·유형·질문·푸시·아이콘 / AI 자동 답장 탭: 지침·자동 답장 문구 (같은 설정 화면을 메뉴만 나눠 띄움)
function setEmbed(tab, sub) {
  const group = tab === 'ai' ? 'ai' : 'sdk';
  const first = group === 'ai' ? 'auto' : 'header';
  $('#sv').innerHTML = `<div class="embedwrap"><iframe id="adminFrame" src="/admin?embed=1&group=${group}#${encodeURIComponent(sub || first)}" title="${group === 'ai' ? L("AI auto-reply", "AI 자동 답장") : L("Chat SDK", "채팅 SDK")} ${L("Settings\">", "설정\">")}</iframe></div>`;
  // 미리보기·저장 버튼은 설정 탭 줄 오른쪽 (안쪽 화면의 검은 바 대신)
  $('.subnav').insertAdjacentHTML('beforeend', `<span style="flex:1"></span><span id="emBar"><span id="emMsg" class="muted"></span><button type="button" id="emPv">${L("Preview", "미리보기")}</button><button type="button" class="primary" id="emSave" disabled>${L("Save", "저장")}</button></span>`);
  const send = (action) => $('#adminFrame').contentWindow.postMessage({ src: 'kdesk-app', action }, location.origin);
  $('#emPv').onclick = () => send('preview');
  $('#emSave').onclick = () => send('save');
}
// 문의 화면 설정(iframe)이 알려 주는 저장 상태
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || e.data?.src !== 'kdesk-admin' || !$('#emSave')) return;
  const d = e.data;
  st.embedDirty = d.dirty;
  $('#emSave').disabled = !d.dirty; $('#emSave').style.display = d.canSave ? '' : 'none'; $('#emPv').style.display = d.canSave ? '' : 'none';
  $('#emPv').classList.toggle('primary', !!d.pv);
  $('#emMsg').textContent = d.dirty ? L("● Unsaved changes", "● 저장 안 된 변경") + (d.msg ? ' · ' + d.msg : '') : d.msg;
  $('#emMsg').style.color = d.bad ? 'var(--danger)' : d.dirty ? '#b45309' : '';
});

/* ───────── 개발 탭 (관리자) ───────── */
async function renderDev() {
  if (!isAdmin()) { $('#main').innerHTML = `<div class="empty">${L('Admins only', '관리자만 볼 수 있어요')}</div>`; return; }
  const o = await api('GET', '/dev/overview');
  const I = o.integration, S = o.secrets;
  const yes = (b, okText = L('Set', '설정됨'), noText = L('None', '없음')) => `<span class="badge ${b ? 'ok' : 'no'}">${b ? okText : noText}</span>`;
  const vers = Object.entries(o.check.by_version).sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  const fields = o.fields.filter((f) => !['usn', 'email'].includes(f.key));
  const cov = (n, total) => { const p = total ? Math.round((n || 0) / total * 100) : 0; const bg = p >= 90 ? '#dcfce7' : p >= 50 ? '#fef3c7' : '#fee2e2'; return `<span class="cov" style="background:${bg}">${p}%</span>`; };
  const SECRETS = [
    ['ANTHROPIC_API_KEY', L('Claude API key', 'Claude API 키'), L('AI drafts and auto-replies (get one at console.anthropic.com)', 'AI 초안·자동 답장 (console.anthropic.com 에서 발급)')],
    ['OPENAI_API_KEY', L('OpenAI API key', 'OpenAI API 키'), L('Only when the AI model is a gpt- model', 'AI 모델을 gpt- 로 쓸 때만')],
    ['FCM_SERVICE_ACCOUNT', L('Firebase service account (FCM)', 'Firebase 서비스 계정 (FCM)'), L('JSON file from Firebase console > Project settings > Service accounts > Generate new private key', 'Firebase 콘솔 > 프로젝트 설정 > 서비스 계정 > 새 비공개 키 생성으로 받은 JSON 파일')],
    ['APNS_KEY', L('APNs auth key (.p8)', 'APNs 인증 키 (.p8)'), L('.p8 file from Apple Developer > Keys (only to send to iOS without Firebase)', 'Apple Developer > Keys 에서 만든 .p8 파일 (Firebase 없이 iOS 로 바로 보낼 때만)')],
    ['APNS_KEY_ID', L('APNs key ID', 'APNs 키 ID'), L('Key ID of the .p8 key (10 characters)', '.p8 키의 Key ID (10자리)')],
    ['APNS_TEAM_ID', L('Apple team ID', 'Apple 팀 ID'), L('Team ID of your Apple Developer account (10 characters)', 'Apple Developer 계정의 Team ID (10자리)')],
    ['PUSH_WEBHOOK_SECRET', L('Webhook signing key', '알림 웹훅 서명 키'), L('Adds an X-KDesk-Signature header to reply webhooks (optional)', '답장 알림 웹훅에 X-KDesk-Signature 헤더를 붙여요 (선택)')],
    ['CLEVERTAP_ACCOUNT_ID', L('CleverTap account ID (LIVE)', 'CleverTap 계정 ID (LIVE)'), L('Only when notifications go through CleverTap', '알림을 CleverTap 으로 보낼 때만')],
    ['CLEVERTAP_PASSCODE', 'CleverTap Passcode (LIVE)', ''],
    ['CLEVERTAP_ACCOUNT_ID_DEV', L('CleverTap account ID (QA)', 'CleverTap 계정 ID (QA)'), L('Leave empty to share the LIVE account', '비우면 LIVE 계정 같이 씀')],
    ['CLEVERTAP_PASSCODE_DEV', 'CleverTap Passcode (QA)', '']];
  const appRow = (a) => `<tr data-app="${esc(a.id)}"><td><input class="apName" value="${esc(a.name)}" style="width:150px"></td>
    <td><code>${esc(a.id)}</code> <button class="ghost apCopyId">${L('Copy', '복사')}</button></td>
    <td><select class="apGe"><option value="live" ${a.game_env === 'live' ? 'selected' : ''}>LIVE</option><option value="dev" ${a.game_env === 'dev' ? 'selected' : ''}>QA</option></select></td>
    <td><label style="color:inherit"><input type="checkbox" class="apVerify" ${a.verify ? 'checked' : ''}> ${L('Required', '필수')}</label></td>
    <td><button class="ghost apShow">${L('Show', '보기')}</button> <button class="ghost apRotate">${L('Regenerate', '새로 만들기')}</button><div class="apOut muted"></div></td>
    <td><button class="apSave">${L('Save', '저장')}</button> ${o.apps.length > 1 ? `<button class="ghost apDel">${L('Delete', '삭제')}</button>` : ''}</td></tr>`;
  $('#main').innerHTML = `
    <div class="bar"><h2>${L('Developers · App integration', '개발 · 게임 연동')}</h2><span class="muted">v${esc(o.version)}</span></div>
    <div class="grid2">
      <div class="card"><h3>${L('Environment', '환경')}</h3><div class="row2">
        <label>${L('Environment', '환경')}</label><div>${o.environment === 'local' ? L('My PC (local dev)', '내 PC (로컬 개발)') : L('Deployed', '배포됨')}</div>
        <label>${L('K Desk URL', 'K Desk 주소')}</label><div>${esc(o.app_url || '-')}</div>
        <label>${L('Test tools', '테스트 도구')}</label><div>${yes(o.dev_tools, L('On', '사용 가능'), L('Off', '꺼짐'))} <span class="muted">${L('Set the Worker variable TEST_TOOLS=false to turn off', '끄려면 Worker 변수 TEST_TOOLS=false')}</span></div></div>
        <h3 style="margin-top:14px">${L('Getting started', '처음 연결 순서')}</h3>
        <ol class="muted" style="margin:0;padding-left:18px">
          <li>${L('Check the support screen with <b>Open chat</b> in Test tools below', '아래 <b>테스트 도구</b>에서 \'채팅 화면 열기\'로 문의 화면을 먼저 확인')}</li>
          <li>${L('Give the <b>App ID</b> to your app developer (SDK Install)', '<b>App ID</b> 를 앱 개발자에게 전달 (SDK Install)')}</li>
          <li>${L('For production, turn on <b>Identity verification</b> and give the app secret to your server developer', '운영에서는 <b>신원 확인</b>을 켜고 앱 비밀키를 게임 서버 개발자에게 전달')}</li>
          <li>${L('Copy the <b>Integration guide</b> at the bottom for your developers', '맨 아래 <b>연동 가이드</b>를 복사해 개발자에게 전달')}</li>
          <li>${L('For AI, enter a Claude API key → turn on AI drafts in Settings > Chat SDK', 'AI 를 쓰려면 Claude API 키 입력 → 설정 > 채팅 SDK 에서 AI 초안 켜기')}</li>
        </ol></div>
      <div class="card"><h3>${L('Apps', '앱')}</h3>
        <p class="muted">${L('One row per game app (or per LIVE / QA build). The SDK identifies itself with the App ID. When <b>Identity verification</b> is required, your game server must sign each user ID with the app secret (HMAC-SHA256) — see the guide below. Without it, anyone who knows a user ID could open that user\'s inquiries.', '게임 앱(또는 LIVE·QA 빌드)마다 한 줄이에요. SDK 는 App ID 로 자신을 알려요. <b>신원 확인</b>을 필수로 하면 게임 서버가 유저 ID 를 앱 비밀키로 서명(HMAC-SHA256)해야 해요 — 아래 가이드 참고. 끄면 유저 ID 만 알면 그 유저의 문의를 볼 수 있어요.')}</p>
        <table class="mini"><thead><tr><th>${L('Name', '이름')}</th><th>App ID</th><th>${L('Server', '서버')}</th><th>${L('Identity verification', '신원 확인')}</th><th>${L('App secret', '앱 비밀키')}</th><th></th></tr></thead>
        <tbody>${o.apps.map(appRow).join('')}</tbody></table>
        <div class="bar" style="margin-top:8px"><input id="apNewName" placeholder="${L('New app name', '새 앱 이름')}"><select id="apNewGe"><option value="live">LIVE</option><option value="dev">QA</option></select><button id="apAdd">${L('Add app', '앱 추가')}</button></div></div>
    </div>

    <div class="card"><h3>${L('Secrets · External services', '비밀값 · 외부 연동')}</h3>
      <table class="mini"><tbody>
      ${SECRETS.map(([k, label, note]) => { const src = o.secret_sources[k]; const rv = o.revealable.includes(k);
          return `<tr data-sec="${k}"><td>${esc(label)}<div class="muted"><code>${k}</code>${note ? ' · ' + esc(note) : ''}</div></td>
          <td>${src === 'worker' ? `<span class="badge ok">${L('Worker variable', 'Worker 변수')}</span>` : yes(S[k])}</td>
          <td>${['FCM_SERVICE_ACCOUNT', 'APNS_KEY'].includes(k) ? `<input type="file" class="secFile" accept="${k === 'APNS_KEY' ? '.p8,.pem,.txt' : '.json,application/json'}" hidden><button class="secPick">${L('Load file', '파일 불러오기')}</button> <span class="muted">${L('or', '또는')}</span> ` : ''}<input type="password" class="secV" placeholder="${L('New value', '새 값 입력')}" autocomplete="new-password" style="width:170px"> <button class="secSave">${L('Save', '저장')}</button>
            ${rv ? `<button class="ghost secShow">${L('Show', '보기')}</button> <button class="ghost secGen">${L('Generate', '새로 만들기')}</button>` : ''}<div class="secOut muted"></div></td></tr>`; }).join('')}
      </tbody></table>
      <p class="muted">${L('Values are stored only in this K Desk\'s database and apply immediately. A Cloudflare Worker secret with the same name takes priority. To clear one, save just <code>-</code>.', '값은 이 K Desk 의 DB 에만 저장되고, 저장하면 바로 반영돼요. Cloudflare 에 Worker 비밀값으로 같은 이름을 넣었다면 그쪽이 우선이에요. 지우려면 칸에 <code>-</code> 만 넣고 저장하세요.')}</p></div>

    <div class="card"><h3>${L('App integration · General', '게임 연동 설정 · 공통')}</h3><div class="row2" style="max-width:860px">
      <label>${L('Chat screen URL', '채팅 화면 주소')}</label><div><code>${esc(I.webview_url)}</code> <button type="button" class="ghost" id="iWebCopy">${L('Copy', '복사')}</button> <span class="muted">${L('The SDK fetches it at startup (the app only needs the K Desk URL)', 'SDK 가 시작할 때 자동으로 받아요 (게임 앱에는 K Desk 주소만 넣음)')}</span><input type="hidden" id="iWeb" value="${esc(I.webview_url)}"></div>
      <label>${L('SDK chat screen', 'SDK 채팅 화면')}</label><div><label style="color:inherit"><input type="checkbox" id="iSdk" ${I.sdk_enabled ? 'checked' : ''}> ${L('On', '켜짐')}</label> <span class="muted">${L('Turn off to make the support button show a notice only (emergency switch, no app update)', '끄면 게임의 고객센터 버튼이 안내만 띄워요 (긴급 차단 · 클라 패치 없이)')}</span></div>
      <label>${L('Rewrite button links', '버튼 링크 바꾸기')}</label><div><input id="iLf" value="${esc(I.link_from)}" placeholder="https://event.example.com/" style="width:230px"> → <input id="iLt" value="${esc(I.link_to)}" placeholder="mygame://" style="width:150px"> <div class="muted">${L('Links in Send-first buttons that start with this web address are sent as app deep links (optional)', '먼저 보내기 버튼에 이 웹 주소로 시작하는 링크를 넣으면 앱 딥링크로 바꿔서 보내요 (선택)')}</div></div>
      <input type="hidden" id="iPoll" value="0">
    </div>
    <p class="muted" style="margin-top:10px">${L('One K Desk serves both <b>LIVE</b> and <b>QA</b> builds. Each app above belongs to one of them; the same user ID on different servers is a different user, and QA tickets are marked. Without a QA build, use LIVE only.', 'K Desk 하나가 <b>LIVE</b>·<b>QA</b> 빌드를 함께 받아요. 위의 앱마다 어느 서버인지 정해요. 같은 유저 ID 라도 서버가 다르면 다른 유저이고, QA 티켓에는 표시가 붙어요. QA 빌드가 없으면 LIVE 만 쓰면 돼요.')}</p>
    <div class="grid2" style="margin-top:6px">${['live', 'dev'].map((ge) => { const P = I[ge]; return `<div class="card gecard" data-ge="${ge}" data-pv="${P.push_provider}" style="margin:0"><h3>${ge === 'live' ? L('LIVE server', 'LIVE 게임 서버') : L('QA server (dev)', 'QA 게임 서버 (개발)')}</h3><div class="row2">
      <label>${L('Reply notifications', '답장 알림')}</label><select class="gProv"><option value="off" ${P.push_provider === 'off' ? 'selected' : ''}>${L('Don\'t send (badge only when the app opens)', '보내지 않음 (앱을 열면 배지로만)')}</option><option value="direct" ${P.push_provider === 'direct' ? 'selected' : ''}>${L('FCM · APNs directly (recommended)', 'FCM · APNs 직접 발송 (권장)')}</option><option value="webhook" ${P.push_provider === 'webhook' ? 'selected' : ''}>${L('Webhook — notify your server (it sends the push)', '웹훅 — 우리 서버로 알림 (서버가 푸시 발송)')}</option><option value="clevertap" ${P.push_provider === 'clevertap' ? 'selected' : ''}>CleverTap</option></select>
      <label class="pv-direct">${L('Keys', '키 상태')}</label><div class="pv-direct">Android·Firebase ${yes(S.FCM_SERVICE_ACCOUNT)} · iOS APNs ${yes(S.APNS, L('Set', '설정됨'), L('Sent via Firebase', 'Firebase 로 보냄'))} <div class="muted">${L('Add them in Secrets above. If iOS also uses Firebase, the FCM key is enough.', '위 비밀값 표에서 넣어요. iOS 도 Firebase 를 쓰면 FCM 키만 있으면 돼요.')}</div></div>
      <label class="pv-direct">${L('Registered devices', '등록된 기기')}</label><div class="pv-direct">${(() => { const d = (o.push_devices || []).filter((x) => x.game_env === ge); return d.length ? d.map((x) => `${x.provider.toUpperCase()} ${x.n} ${L('devices', '대')} (${x.users} ${L('users', '명')})`).join(' · ') : `<span class="muted">${L('None yet — grows as apps register push tokens with the SDK', '아직 없음 — 앱이 SDK 로 푸시 토큰을 등록하면 늘어나요')}</span>`; })()}</div>
      <label class="pv-direct">${L('iOS bundle ID', 'iOS 번들 ID')}</label><div class="pv-direct"><input class="gBundle" value="${esc(P.apns_bundle_id)}" placeholder="com.mycompany.mygame" style="width:230px"> <span class="muted">${L('Direct APNs only', 'APNs 직접 발송 때만')}</span></div>
      <label class="pv-direct">${L('APNs development build', 'APNs 개발 빌드')}</label><div class="pv-direct"><label style="color:inherit"><input type="checkbox" class="gSandbox" ${P.apns_sandbox ? 'checked' : ''}> ${L('Installed from Xcode (sandbox)', 'Xcode 로 직접 설치한 빌드 (sandbox)')}</label> <span class="muted">${L('Off for TestFlight / App Store builds', 'TestFlight·스토어 빌드는 끄기')}</span></div>
      <label class="pv-webhook">${L('Webhook URL', '웹훅 주소')}</label><div class="pv-webhook"><input class="gHook" value="${esc(P.push_webhook_url)}" placeholder="https://api.mygame.com/kdesk/notify" style="width:100%"><div class="muted">${L('K Desk POSTs here when an agent replies (body format: integration guide, section 6)', '상담원이 답장하면 이 주소로 POST 해요 (본문 형식은 연동 가이드 6번)')}</div></div>
      <label class="pv-clevertap">${L('Push mode', '푸시 방식')}</label><select class="gMode pv-clevertap"><option value="event" ${P.push_mode === 'event' ? 'selected' : ''}>${L('Event (a CleverTap campaign sends it)', '이벤트 (CleverTap 캠페인이 발송)')}</option><option value="direct" ${P.push_mode === 'direct' ? 'selected' : ''}>${L('Direct (texts from Chat SDK settings)', '직접 발송 (채팅 SDK 설정의 푸시 문구)')}</option></select>
      <label class="pv-clevertap">${L('CleverTap event', 'CleverTap 이벤트')}</label><input class="gEvt pv-clevertap" value="${esc(P.push_event_name)}">
      <label class="pv-clevertap">${L('Send-first event', '먼저 보내기 이벤트')}</label><div class="pv-clevertap"><input class="gOutEvt" value="${esc(P.push_outbound_event_name || 'Outbound Sent')}"> <span class="muted">${L('For messages agents send first', '상담원이 먼저 보낸 메시지용')}</span></div>
      <label class="pv-clevertap">${L('CleverTap account', 'CleverTap 계정')}</label><div class="pv-clevertap">${ge === 'dev' && !S.CLEVERTAP_DEV ? `<span class="badge">${L('Shares the LIVE account', 'LIVE 계정 같이 씀')}</span>` : yes(ge === 'live' ? S.CLEVERTAP : S.CLEVERTAP_DEV)}</div>
      <label class="pv-clevertap">${L('CleverTap region', 'CleverTap 리전')}</label><select class="gRegion pv-clevertap">${['sg1', 'in1', 'us1', 'eu1', 'aps3', 'mec1'].map((r) => `<option ${r === P.clevertap_region ? 'selected' : ''}>${r}</option>`).join('')}</select>
      <label class="pv-on">${L('Really send', '실제 발송')}</label><div class="pv-on"><label style="color:inherit"><input type="checkbox" class="gLive" ${P.push_dry_run ? '' : 'checked'}> ${L('Send for real', '실제로 보내기')}</label> <span class="muted">${L('Off = only log what would be sent (DRY RUN)', '끄면 보낼 내용만 로그에 남김 (DRY RUN)')}</span></div>
      <label class="pv-on">${L('Recipients', '알림 받을 유저')}</label><input class="gAllow pv-on" value="${esc(P.push_allow_usns)}" placeholder="${L('Empty = all users (comma-separated list to limit for testing)', '비우면 모든 유저 (테스트용으로 쉼표로 제한)')}">
    </div></div>`; }).join('')}</div>
    <div style="margin-top:10px"><button class="primary" id="iSave">${L('Save', '저장')}</button> <span class="muted">${L('Deep link and notification texts:', '딥링크·알림 문구는')} <a href="#/settings/chat/push">${L('Settings > Chat SDK > Reply push', '설정 > 채팅 SDK > 답장 알림 푸시')}</a></span></div>
    <div class="bar" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)"><b>${L('Test notification', '테스트 알림')}</b><select id="ptGe"><option value="live">LIVE</option><option value="dev">QA</option></select><input id="ptUsn" placeholder="${L('User ID of my test account', '내 테스트 계정 유저 ID')}" style="width:180px"><button id="ptSend">${L('Send via FCM · APNs', 'FCM·APNs 로 보내기')}</button><span class="muted">${L('Sends now to that user\'s registered devices (ignores DRY RUN)', '그 유저가 등록한 기기로 지금 바로 보내요 (DRY RUN 과 상관없이)')}</span></div><div id="ptOut"></div></div>

    <div class="card"><h3>${L('Values from the app → user fields', '앱이 보내는 값 → 유저 필드')}</h3>
      <p class="muted">${L('Values the app sends with SetUserAttributes (or conversation metadata) are shown to agents as user fields. A new name becomes a field automatically; here you can rename the field or point it to a different attribute name. Changes apply immediately.', '앱이 SetUserAttributes (또는 문의 metadata) 로 보낸 값이 상담사에게 유저 필드로 보여요. 처음 보는 이름은 필드가 자동으로 생기고, 여기서 필드 이름을 바꾸거나 다른 값 이름에 연결할 수 있어요. 바로 반영돼요.')}</p>
      <table class="mini"><thead><tr><th>${L('User field', '유저 필드')}</th><th>${L('Attribute name from the app', '앱이 보내는 값 이름')}</th>${vers.map(([v, x]) => `<th title="${x.n}">${esc(v)}<div class="muted">${x.n}</div></th>`).join('')}</tr></thead><tbody>
      ${fields.map((f) => `<tr data-key="${esc(f.key)}"><td>${esc(f.label)} <code>${esc(f.key)}</code></td><td><input class="mClient" value="${esc(f.client_key || '')}" style="width:160px"></td>
        ${vers.map(([, x]) => `<td>${cov(x.has[f.key], x.n)}</td>`).join('')}</tr>`).join('')}
      </tbody></table>
      <div class="bar" style="margin-top:10px"><input id="mNewKey" placeholder="${L('New key (e.g. vip_grade)', '새 값 키 (예: vip_grade)')}"><input id="mNewLabel" placeholder="${L('Name', '이름')}"><select id="mNewType"><option value="text">${L('Text', '글자')}</option><option value="number">${L('Number', '숫자')}</option></select><button id="mAdd">${L('Add app field', '앱 값 필드 추가')}</button><span style="flex:1"></span><button class="primary" id="mSave">${L('Save mapping', '연결 저장')}</button></div>
      <p class="muted">${L(`Percentages: share of inquiries in the last 7 days (${o.check.tickets}) per app version that actually included the value. Low means the app isn't sending it.`, `비율은 최근 7일 접수(${o.check.tickets}건)에서 앱 버전별로 그 값이 실제로 들어온 비율이에요. 낮으면 앱에서 안 보내고 있는 거예요.`)}</p></div>

    <div class="card"><h3>${L('Integration guide (for your developers)', '연동 가이드 (개발자 전달용)')}</h3><pre class="guide" id="guide">${esc(buildGuide(o))}</pre><button id="gCopy">${L('Copy', '복사')}</button></div>

    ${o.dev_tools ? `<div class="card"><h3>${L('Test tools', '테스트 도구')} <span class="muted">(${L('admins only', '관리자만')})</span></h3>
      <div class="bar"><select id="tGe"><option value="dev">${L('QA server', 'QA 서버')}</option><option value="live">${L('LIVE server', 'LIVE 서버')}</option></select><input id="tUsn" placeholder="${L('User ID (empty = random)', '유저 ID (비우면 임의)')}" style="width:160px"><select id="tLang">${Object.entries(LANG).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <select id="tCat">${st.meta.categories.map((c) => `<option value="${c.code}">${esc(c.name_ko)}</option>`).join('')}</select><input id="tText" placeholder="${L('Inquiry text', '문의 내용')}" style="width:260px">
        <button id="tTicket">${L('Create test inquiry', '테스트 문의 만들기')}</button><button id="tChat">${L('Open chat', '채팅 화면 열기')}</button><button id="tCron">${L('Run auto-solve cron', '자동 해결 Cron 실행')}</button></div><div id="tOut" class="muted"></div></div>` : ''}

    <div class="card"><h3>${L('Export / import settings', '설정 내보내기 / 가져오기')} <span class="muted">(${L('move settings to another K Desk · backup', '다른 K Desk 로 설정 옮기기 · 백업')})</span></h3>
      <p class="muted">${L('Moves AI instructions, chat SDK texts, knowledge base, automation, categories, tags, user fields, reply templates and ticket views in one file. Tickets, conversations, users, agents and secrets are not moved. Upload icon images again at the destination.', 'AI 지침·채팅 SDK 문구·지식 베이스·자동 처리·문의 유형·태그·유저 필드·답변 템플릿·티켓 뷰를 파일 하나로 옮겨요. 티켓·대화·유저·상담사·비밀값은 옮기지 않아요. 아이콘 이미지는 옮긴 곳에서 다시 올려 주세요.')}</p>
      <div class="row2"><label>${L('Export', '내보내기')}</label><div><label style="display:inline;color:inherit"><input type="checkbox" id="cxInt"> ${L('Include app integration settings', '게임 연동 설정도 포함')} <span class="muted">(${L('usually left out — URLs and push targets differ per environment', '주소·푸시 대상이 환경마다 달라 보통은 빼요')})</span></label><br><button id="cxExport" style="margin-top:6px">${L('Download settings file', '설정 파일 받기')}</button></div></div>
      <div class="row2"><label>${L('Import', '가져오기')}</label><div><input type="file" id="cxFile" accept=".json,application/json">
        <div id="cxSecs" style="margin:8px 0"></div>
        <label style="display:inline;color:inherit"><input type="radio" name="cxMode" value="merge" checked> ${L('Merge', '합치기')} <span class="muted">(${L('overwrite matching items, keep the rest', '같은 항목은 덮어쓰고 나머지는 둠')})</span></label><br>
        <label style="display:inline;color:inherit"><input type="radio" name="cxMode" value="replace"> ${L('Mirror', '똑같이 맞추기')} <span class="muted">(${L('remove items not in the file; system tags and setting keys stay', '파일에 없는 항목은 지움, 시스템 태그·설정 키는 남김')})</span></label><br>
        <label style="display:inline;color:inherit"><input type="checkbox" id="cxImpInt"> ${L('Also overwrite app integration settings if the file has them', '파일에 게임 연동 설정이 있으면 함께 덮어쓰기')}</label>
        <div style="margin-top:8px"><button id="cxCheck" disabled>${L('Preview changes', '바뀔 내용 확인')}</button> <button class="primary" id="cxApply" disabled>${L('Import', '가져오기')}</button></div>
        <div id="cxOut" class="muted" style="margin-top:8px"></div></div></div></div>

    <div class="card"><h3>${L('Speed check', '속도 점검')} <span class="muted">(${L('from this browser', '지금 이 브라우저 기준')})</span></h3>
      <p class="muted">${L('Measures 5 times each. <b>Round trip</b> = total time from this browser, <b>Server</b> = K Desk processing time, <b>DB</b> = one database round trip.', '서버·DB 까지 걸리는 시간을 5번씩 재요. <b>왕복</b> = 브라우저에서 보내고 받기까지 전체, <b>서버</b> = K Desk 서버 처리 시간, <b>DB</b> = DB 한 번 다녀오는 시간.')}</p>
      <button id="spRun">${L('Speed check', '속도 점검')}</button><div id="spOut" style="margin-top:10px"></div></div>

    <div class="card"><h3>${L('Failed jobs', '작업 실패 로그')} <span class="muted">(${L('AI drafts and revisions, push — last 30', 'AI 초안·수정, 푸시 — 최근 30건')})</span></h3>
      ${o.job_errors.length ? `<table class="mini"><thead><tr><th>${L('Time', '시각')}</th><th>${L('Job', '작업')}</th><th>${L('Ticket', '티켓')}</th><th>${L('Attempts', '시도')}</th><th>${L('Error', '오류')}</th></tr></thead><tbody>${o.job_errors.map((e) => `<tr><td class="muted">${fmt(e.created_at)}</td><td>${esc(e.type)}</td><td>${e.ticket_id ? `<a href="#/t/${e.ticket_id}">#${e.ticket_id}</a>` : '-'}</td><td>${e.attempts}</td><td>${esc(e.error)}</td></tr>`).join('')}</tbody></table><button class="ghost" id="jClear" style="margin-top:8px">${L('Clear log', '로그 비우기')}</button>` : `<p class="muted">${L('No failed jobs.', '실패한 작업이 없어요.')}</p>`}</div>`;

  const copyText = async (v) => { try { await navigator.clipboard.writeText(v); } catch { const t = document.createElement('textarea'); t.value = v; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); } };
  $('#iWebCopy') && ($('#iWebCopy').onclick = () => copyText($('#iWeb').value).then(() => toast(L('Copied the chat screen URL', '채팅 화면 주소를 복사했어요'))));
  // 앱 (App ID · 신원 확인 · 비밀키)
  $$('tr[data-app]').forEach((tr) => {
    const id = tr.dataset.app;
    $('.apCopyId', tr).onclick = () => copyText(id).then(() => toast(L('Copied', '복사했어요')));
    const showSecret = (v) => { $('.apOut', tr).innerHTML = `<code style="word-break:break-all">${esc(v)}</code> <button class="ghost apCopy">${L('Copy', '복사')}</button>`; $('.apCopy', tr).onclick = () => copyText(v).then(() => toast(L('Copied', '복사했어요'))); };
    $('.apShow', tr).onclick = () => showSecret(o.apps.find((a) => a.id === id).secret);
    $('.apRotate', tr).onclick = async () => {
      if (!confirm(L('Create a new app secret? The old one stops working immediately — update your game server too.', '앱 비밀키를 새로 만들까요? 이전 키는 바로 안 되니 게임 서버의 키도 함께 바꿔야 해요.'))) return;
      const r = await api('POST', `/apps/${encodeURIComponent(id)}/secret`); o.apps.find((a) => a.id === id).secret = r.secret; showSecret(r.secret); toast(L('Created a new secret', '새로 만들었어요'));
    };
    $('.apSave', tr).onclick = async () => {
      const verify = $('.apVerify', tr).checked;
      if (verify && !o.apps.find((a) => a.id === id).verify && !confirm(L('Require identity verification? Apps that don\'t send userAuthToken yet will fail to log in.', '신원 확인을 필수로 할까요? 아직 userAuthToken 을 보내지 않는 앱은 로그인이 거부돼요.'))) return;
      await api('PUT', `/apps/${encodeURIComponent(id)}`, { name: $('.apName', tr).value, game_env: $('.apGe', tr).value, verify }); toast(L('Saved', '저장했어요')); renderDev();
    };
    $('.apDel', tr) && ($('.apDel', tr).onclick = async () => { if (!confirm(L('Delete this app? Apps using this App ID can no longer open support.', '이 앱을 삭제할까요? 이 App ID 를 쓰는 앱은 고객센터를 열 수 없게 돼요.'))) return; await api('DELETE', `/apps/${encodeURIComponent(id)}`); renderDev(); });
  });
  $('#apAdd').onclick = async () => {
    const name = $('#apNewName').value.trim(); if (!name) return toast(L('Enter a name', '이름을 써 주세요'));
    await api('POST', '/apps', { name, game_env: $('#apNewGe').value }); toast(L('Added', '추가했어요')); renderDev();
  };
  $$('.gecard').forEach((c) => $('.gProv', c).onchange = (e) => { c.dataset.pv = e.target.value; });
  $('#iSave').onclick = async () => {
    const prof = (ge) => { const c = $(`.gecard[data-ge="${ge}"]`); return { push_provider: $('.gProv', c).value, push_webhook_url: $('.gHook', c).value, apns_bundle_id: $('.gBundle', c).value, apns_sandbox: $('.gSandbox', c).checked,
      push_mode: $('.gMode', c).value, push_event_name: $('.gEvt', c).value, push_outbound_event_name: $('.gOutEvt', c).value, push_allow_usns: $('.gAllow', c).value, push_dry_run: !$('.gLive', c).checked, clevertap_region: $('.gRegion', c).value }; };
    try { await api('PUT', '/dev/integration', { webview_url: $('#iWeb').value, sdk_enabled: $('#iSdk').checked, sdk_unread_poll_sec: Number($('#iPoll').value), link_from: $('#iLf').value, link_to: $('#iLt').value, live: prof('live'), dev: prof('dev') }); toast(L('Saved', '저장했어요')); renderDev(); }
    catch (e) { toast(e.message === 'bad_webhook_url' ? L('The webhook URL must start with https://', '웹훅 주소는 https:// 로 시작해야 해요') : e.message === 'bad_bundle_id' ? L('Check the iOS bundle ID format', 'iOS 번들 ID 형식을 확인해 주세요') : L('Save failed: ', '저장 실패: ') + e.message); }
  };
  const SECRET_ERR = { bad_fcm_service_account: L('Paste the whole Firebase service account JSON (needs project_id, client_email, private_key)', 'Firebase 서비스 계정 JSON 파일 내용 전체를 넣어 주세요 (project_id · client_email · private_key 가 있어야 해요)'),
    bad_apns_key: L('Paste the whole .p8 file from Apple (starts with -----BEGIN PRIVATE KEY-----)', 'Apple 에서 받은 .p8 파일 내용 전체를 넣어 주세요 (-----BEGIN PRIVATE KEY----- 로 시작)'),
    bad_apple_id: L('10 uppercase letters or digits (see Apple Developer)', '10자리 영문 대문자·숫자예요 (Apple Developer 에서 확인)') };
  const secErr = (e) => SECRET_ERR[e.message] || e.body?.detail || e.message;
  const showSecret = (tr, v) => { $('.secOut', tr).innerHTML = v ? `<code style="word-break:break-all">${esc(v)}</code> <button class="ghost secCopy">${L('Copy', '복사')}</button>` : L('Empty', '비어 있어요'); const cb = $('.secCopy', tr); if (cb) cb.onclick = () => copyText(v).then(() => toast(L('Copied', '복사했어요'))); };
  $$('.secPick').forEach((b) => b.onclick = () => $('.secFile', b.closest('tr')).click());
  $$('.secFile').forEach((f) => f.onchange = async () => {
    const tr = f.closest('tr'), k = tr.dataset.sec, file = f.files[0]; if (!file) return;
    try { await api('PUT', `/dev/secrets/${k}`, { value: await file.text() }); toast(L(`Saved ${file.name}`, `${file.name} 을 저장했어요`)); renderDev(); }
    catch (e) { toast(L('Save failed: ', '저장 실패: ') + secErr(e)); }
    f.value = '';
  });
  $('#ptSend').onclick = async () => {
    const b = $('#ptSend'); b.disabled = true; $('#ptOut').innerHTML = `<span class="muted">${L('Sending…', '보내는 중…')}</span>`;
    try {
      const r = await api('POST', '/dev/push-test', { usn: $('#ptUsn').value, game_env: $('#ptGe').value });
      const why = { fcm_not_configured: L('No Firebase service account', 'Firebase 서비스 계정 없음'), apns_not_configured: L('APNs key, key ID, team ID or bundle ID is missing', 'APNs 키·키 ID·팀 ID·번들 ID 중 빠진 것 있음'), UNREGISTERED: L('App deleted or token expired (token removed)', '앱이 지워졌거나 토큰 만료 (토큰 지움)'),
        Unregistered: L('App deleted (token removed)', '앱이 지워짐 (토큰 지움)'), BadDeviceToken: L('Bad token, or the development build (sandbox) setting doesn\'t match', '토큰이 잘못됐거나 개발 빌드(sandbox) 설정이 안 맞음'), DeviceTokenNotForTopic: L('The iOS bundle ID doesn\'t match the app', 'iOS 번들 ID 가 앱과 다름'), fcm_auth_failed: L('Firebase service account authentication failed', 'Firebase 서비스 계정 인증 실패') };
      $('#ptOut').innerHTML = !r.devices ? `<p class="muted">${L('This user has no registered devices. Check that the app calls the SDK\'s RegisterPushToken.', '이 유저가 등록한 기기가 없어요. 앱에서 SDK 의 RegisterPushToken 이 불렸는지 확인해 주세요.')}</p>`
        : `<p>${L(`${r.sent} of ${r.devices} devices succeeded`, `기기 ${r.devices}대 중 ${r.sent}대 성공`)}${r.removed ? ` · ${L(`${r.removed} tokens removed`, `${r.removed}대 토큰 지움`)}` : ''}</p><table class="mini"><tbody>${r.results.map((x) => `<tr><td>${esc(x.provider.toUpperCase())} ${esc(x.platform)}</td><td><code>${esc(x.token)}</code></td><td>${x.ok ? `<span class="badge ok">${L('OK', '성공')}</span>` : `<span class="badge no">${L('Failed', '실패')}</span> ${esc(why[x.error] || x.error)}<div class="muted">${esc(x.detail)}</div>`}</td></tr>`).join('')}</tbody></table>`;
    } catch (e) { $('#ptOut').innerHTML = `<p class="muted">${esc(e.message === 'usn_required' ? L('Enter a user ID', '유저 ID 를 넣어 주세요') : e.message === 'no_user' ? L('This user ID has never opened support in the app', '이 유저 ID 로 앱에서 K Desk 에 로그인한 적이 없어요') : e.message)}</p>`; }
    b.disabled = false;
  };
  $$('.secSave').forEach((b) => b.onclick = async () => {
    const tr = b.closest('tr'), k = tr.dataset.sec, v = $('.secV', tr).value.trim();
    if (!v) return toast(L('Enter a new value', '새 값을 입력해 주세요'));
    if (v === '-' && !confirm(L(`Clear ${k}?`, `${k} 값을 지울까요?`))) return;
    b.disabled = true;
    try { await api('PUT', `/dev/secrets/${k}`, { value: v === '-' ? '' : v }); toast(v === '-' ? L('Cleared', '지웠어요') : L('Saved', '저장했어요')); renderDev(); }
    catch (e) { toast(L('Save failed: ', '저장 실패: ') + secErr(e)); b.disabled = false; }
  });
  $$('.secShow').forEach((b) => b.onclick = async () => { const tr = b.closest('tr'); const r = await api('GET', `/dev/secrets/${tr.dataset.sec}`); showSecret(tr, r.value); });
  $$('.secGen').forEach((b) => b.onclick = async () => {
    const tr = b.closest('tr'), k = tr.dataset.sec;
    if (o.secrets[k] && !confirm(L(`Generate a new ${k}? Update it on your server too.`, `${k} 를 새로 만들까요? 서버에 넣은 키도 함께 바꿔야 해요.`))) return;
    const r = await api('PUT', `/dev/secrets/${k}`, { generate: true }); toast(L('Generated', '새로 만들었어요')); showSecret(tr, r.value);
  });
  $('#mSave').onclick = async () => { for (const tr of $$('tr[data-key]')) await api('PUT', `/fields/${encodeURIComponent(tr.dataset.key)}`, { client_key: $('.mClient', tr).value }); toast(L('Saved the mapping', '연결을 저장했어요')); await reloadMeta(); renderDev(); };
  $('#mAdd').onclick = async () => { const k = $('#mNewKey').value.trim(); try { await api('PUT', `/fields/${encodeURIComponent(k)}`, { label: $('#mNewLabel').value || k, type: $('#mNewType').value, source: 'system', client_key: k, sort: 40 }); toast(L('Added', '추가했어요')); await reloadMeta(); renderDev(); } catch { toast(L('Keys start with a lowercase letter; lowercase letters, digits and _ only, 2–30 characters', '키는 영문 소문자로 시작, 소문자·숫자·_ 2~30자')); } };
  $('#gCopy').onclick = () => copyText($('#guide').textContent).then(() => toast(L('Copied', '복사했어요')));
  // 설정 내보내기/가져오기
  $('#cxExport').onclick = async () => {
    const r = await fetch('/api/dev/config-export' + ($('#cxInt').checked ? '?integration=1' : ''), { cache: 'no-store' });
    if (!r.ok) return toast(L('Export failed', '내보내기 실패'));
    const blob = await r.blob(); const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = (r.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'kdesk-config.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  let cxFile = null;
  api('GET', '/dev/config-sections').then((d) => { $('#cxSecs').innerHTML = d.sections.map((x) => `<label style="display:block;color:inherit;margin:2px 0"><input type="checkbox" class="cxSec" value="${x.key}" checked> ${esc(SECTION_LABEL[x.key] || x.label)}</label>`).join(''); }).catch(() => {});
  $('#cxFile').onchange = async (e) => {
    cxFile = null; $('#cxCheck').disabled = $('#cxApply').disabled = true; $('#cxOut').textContent = '';
    const f = e.target.files[0]; if (!f) return;
    try { cxFile = JSON.parse(await f.text()); if (cxFile.app !== 'KDESK' || cxFile.kind !== 'config') throw 0; }
    catch { cxFile = null; return $('#cxOut').textContent = L('Not a K Desk settings file', 'K Desk 설정 파일이 아니에요'); }
    $('#cxOut').textContent = L(`Exported from ${cxFile.from} · v${cxFile.version} · ${cxFile.exported_at?.slice(0, 16).replace('T', ' ')}`, `${cxFile.from} 환경 · v${cxFile.version} · ${cxFile.exported_at?.slice(0, 16).replace('T', ' ')} 에 내보낸 파일`);
    $('#cxCheck').disabled = false;
  };
  const cxRun = async (dry) => {
    const body = { file: cxFile, sections: $$('.cxSec').filter((x) => x.checked).map((x) => x.value), mode: $('input[name=cxMode]:checked').value, dry_run: dry, include_integration: $('#cxImpInt').checked };
    const r = await api('POST', '/dev/config-import', body);
    const lines = Object.entries(r.summary).map(([k, v]) => `${SECTION_LABEL[k] || k}: ${L('add', '추가')} ${v.add} · ${L('change', '변경')} ${v.update}${r.mode === 'replace' ? ` · ${L('remove', '삭제')} ${v.remove}` : ''}`);
    return { r, html: lines.map(esc).join('<br>') || L('Nothing changes', '바뀌는 내용이 없어요') };
  };
  $('#cxCheck').onclick = async () => {
    try { const { r, html } = await cxRun(true); $('#cxOut').innerHTML = `<b>${L('Changes (not applied yet)', '바뀔 내용 (아직 적용 안 됨)')}</b><br>${html}`; $('#cxApply').disabled = !r.changes; }
    catch (e) { $('#cxOut').textContent = L('Check failed: ', '확인 실패: ') + (e.body?.detail || e.message); }
  };
  $('#cxApply').onclick = async () => {
    const env = ({ production: L('production', '운영'), dev: L('dev server', '개발 서버'), local: L('local', '로컬') })[st.env] || st.env || '';
    if (!confirm(L(`Replace the settings of this environment (${env || 'current'}) with the file?\nIt applies all at once; if anything fails, nothing changes.`, `지금 이 환경(${env || '현재'})의 설정을 파일 내용으로 바꿀까요?\n한 번에 적용되고, 중간에 실패하면 아무것도 바뀌지 않아요.`))) return;
    try { const { html } = await cxRun(false); $('#cxOut').innerHTML = `<b>${L('Imported', '가져왔어요')}</b><br>${html}`; $('#cxApply').disabled = true; st.metaAt = 0; loadViews(); toast(L('Imported the settings', '설정을 가져왔어요')); }
    catch (e) { $('#cxOut').textContent = L('Import failed: ', '가져오기 실패: ') + (e.body?.detail || e.message); }
  };
  $('#spRun').onclick = async () => {
    $('#spRun').disabled = true; $('#spOut').innerHTML = `<span class="muted">${L('Measuring…', '재는 중…')}</span>`;
    const one = async (path) => { const t = performance.now(); const r = await fetch('/api' + path, { cache: 'no-store' });
      const total = performance.now() - t; const app = Number((r.headers.get('server-timing') || '').match(/dur=([\d.]+)/)?.[1] || 0);
      return { total, app, json: path === '/ping' ? await r.json() : (await r.text(), null) }; };
    const rows = [];
    for (const [name, path] of [[L('One DB query (ping)', 'DB 한 번 (ping)'), '/ping'], [L('Ticket list', '티켓 목록'), '/tickets?view=open'], [L('View counts', '뷰 개수'), '/views'], [L('Settings (meta)', '설정 정보 (meta)'), '/meta']]) {
      const xs = []; for (let i = 0; i < 5; i++) xs.push(await one(path));
      const avg = (k) => Math.round(xs.reduce((a, x) => a + x[k], 0) / xs.length), min = (k) => Math.round(Math.min(...xs.map((x) => x[k])));
      rows.push({ name, total: avg('total'), totalMin: min('total'), app: avg('app'), db: xs[0].json ? Math.round(xs.reduce((a, x) => a + x.json.db_ms, 0) / xs.length) : null, info: xs[0].json });
    }
    const info = rows[0].info || {};
    $('#spOut').innerHTML = `<table class="mini"><thead><tr><th>${L('Request', '요청')}</th><th>${L('Round trip avg (min)', '왕복 평균 (최소)')}</th><th>${L('Server', '서버')}</th><th>DB</th></tr></thead><tbody>${rows.map((r) =>
      `<tr><td>${r.name}</td><td><b>${r.total}ms</b> <span class="muted">(${r.totalMin})</span></td><td>${r.app}ms</td><td>${r.db != null ? r.db + 'ms' : '-'}</td></tr>`).join('')}</tbody></table>
      <p class="muted">${L('Cloudflare data center', '처리한 Cloudflare 데이터센터')}: <b>${esc(info.colo || '-')}</b> · ${L('DB location', 'DB 위치')}: <b>${esc(info.db_region || '-')}</b>${info.db_primary === false ? ` (${L('read replica', '읽기 사본')})` : ''} · ${L('round trip − server = network time', '왕복 − 서버 = 네트워크 시간')}</p>`;
    $('#spRun').disabled = false;
  };
  $('#jClear') && ($('#jClear').onclick = async () => { await api('DELETE', '/dev/job-errors'); renderDev(); });
  if ($('#tTicket')) {
    $('#tTicket').onclick = async () => { const r = await api('POST', '/dev/test-ticket', { usn: $('#tUsn').value, lang: $('#tLang').value, category: $('#tCat').value, text: $('#tText').value, game_env: $('#tGe').value }); $('#tOut').innerHTML = `${L('Created', '만들었어요')}: <a href="#/t/${r.ticket_id}">#${r.ticket_id}</a> (${L('user ID', '유저 ID')} ${esc(r.usn)})`; loadViews(); };
    $('#tChat').onclick = () => window.open(`/chat?dev=1&usn=${encodeURIComponent($('#tUsn').value || '1000123')}&lang=${$('#tLang').value}&game_env=${$('#tGe').value}&frame=1`, '_blank');
    $('#tCron').onclick = async () => { const r = await api('POST', '/dev/run-cron'); $('#tOut').textContent = L(`Auto-solved ${r.solved} · auto-closed ${r.closed}`, `자동 해결 ${r.solved}건 · 자동 종료 ${r.closed}건`); loadViews(); };
  }
}
const SECTION_LABEL = { settings: L('Settings', '운영 설정'), categories: L('Inquiry categories', '문의 유형'), tags: L('Tags', '태그'), user_fields: L('User fields', '유저 필드'), macros: L('Reply templates', '답변 템플릿'), views: L('Ticket views', '티켓 뷰') };

// 개발자에게 넘길 연동 가이드 (지금 설정 기준). 코드 예시는 영어 그대로
function buildGuide(o) {
  const I = o.integration, LV = I.live, Q = I.dev;
  const base = (o.app_url || '(K Desk URL)').replace(/\/$/, '');
  const app = o.apps.find((a) => a.game_env === 'live') || o.apps[0] || { id: 'app_xxxxxxxx' };
  const anyVerify = o.apps.some((a) => a.verify);
  const fieldsCtx = o.fields.filter((f) => f.client_key && !['usn', 'email'].includes(f.key));
  const pushLine = (P, name) => P.push_provider === 'direct' ? `${name}: ${L('FCM · APNs direct', 'FCM·APNs 직접 발송')}${P.push_dry_run ? ' — DRY RUN' : ''}${P.apns_bundle_id ? ` (iOS ${P.apns_bundle_id}${P.apns_sandbox ? ', sandbox' : ''})` : ''} — ${L('the app must register push tokens (section 7)', '앱이 푸시 토큰을 등록해야 해요 (7번)')}`
    : P.push_provider === 'webhook' ? `${name}: ${L('webhook', '웹훅')} ${P.push_webhook_url || L('(URL not set)', '(주소 미설정)')}${P.push_dry_run ? ' — DRY RUN' : ''}`
    : P.push_provider === 'clevertap' ? `${name}: CleverTap "${P.push_event_name}" (${P.push_mode === 'direct' ? L('direct', '직접 발송') : L('campaign', '캠페인이 발송')}${P.push_dry_run ? ', DRY RUN' : ''})`
    : `${name}: ${L('off', '보내지 않음')}`;
  return `[${st.brand?.name || 'K Desk'} — ${L('support integration guide', '고객센터 연동 가이드')} (K Desk)]

1) ${L('Unity SDK', 'Unity SDK')}
   - ${L('Package', '패키지')}: sdk/unity/com.kdesk.sdk  (Package Manager > Add package from git URL)
   - var kdesk = KDeskSdk.GetInstance();
     kdesk.Install("${app.id}", "${base}");
   - ${L('Apps', '앱')}: ${o.apps.map((a) => `${a.name} = ${a.id} (${a.game_env === 'dev' ? 'QA' : 'LIVE'}${a.verify ? L(', identity verification required', ', 신원 확인 필수') : ''})`).join(' · ') || '-'}
   - ${L('Status', '현재 상태')}: ${I.sdk_enabled ? L('on', '켜짐') : L('off (the support button only shows a notice)', '꺼짐 (고객센터 버튼이 안내만 표시)')}
   - ${L('Not Unity? Open this URL in a WebView and add the bridge', 'Unity 가 아니면 웹뷰로 이 주소를 열고 브리지만 붙이면 돼요')}: ${I.webview_url || base + '/chat'}  (docs/INTEGRATION.md)

2) ${L('Users', '유저')}
   - kdesk.Login(new Dictionary<string, string> { { "userId", "12345" }, { "userName", "Alice" }, { "userEmail", "a@example.com" }, { "userAuthToken", "<from your server>" } });
   - ${L('Without Login the user is anonymous (identified by this install). kdesk.Logout() on sign-out.', 'Login 을 안 하면 이 설치 기준 비로그인 유저예요. 게임 로그아웃 때 kdesk.Logout().')}
   - ${L('User IDs: letters, digits, _ @ . : - only (max 64)', '유저 ID 는 영문·숫자·_ @ . : - 만 (최대 64자)')}

3) ${L('Identity verification', '신원 확인')} ${anyVerify ? L('(required for at least one app)', '(필수인 앱이 있어요)') : L('(off — recommended for production)', '(꺼짐 — 운영에서는 켜는 걸 권장)')}
   ${L('Your SERVER computes userAuthToken = hex(HMAC-SHA256(key = app secret, message = userId)). Never ship the secret in the app.', '게임 서버가 userAuthToken = hex(HMAC-SHA256(키 = 앱 비밀키, 메시지 = userId)) 를 만들어 앱에 줘요. 비밀키는 절대 앱에 넣지 마세요.')}
   Node:   crypto.createHmac('sha256', APP_SECRET).update(userId).digest('hex')
   Python: hmac.new(APP_SECRET.encode(), user_id.encode(), hashlib.sha256).hexdigest()
   PHP:    hash_hmac('sha256', $userId, $appSecret)
   Go:     h := hmac.New(sha256.New, []byte(appSecret)); h.Write([]byte(userId)); hex.EncodeToString(h.Sum(nil))
   ${L('A rejected login fires the userAuthenticationFailure event (reason: auth_token_not_provided | invalid_auth_token).', '거부되면 userAuthenticationFailure 이벤트가 와요 (reason: auth_token_not_provided | invalid_auth_token).')}

4) ${L('Values for agents', '상담사에게 보일 값')} — kdesk.SetUserAttributes(new Dictionary<string, object> { { "vip_level", 5 } });
${fieldsCtx.map((f) => `   - ${f.client_key}  → ${f.label}${f.type === 'number' ? L(' (number)', ' (숫자)') : ''}`).join('\n')}
   - ${L('New names become user fields automatically. Device language, model, OS and app version are sent by the SDK.', '처음 보는 이름은 유저 필드가 자동으로 생겨요. 기기 언어·모델·OS·앱 버전은 SDK 가 자동으로 보내요.')}
   - kdesk.LeaveBreadcrumb("opened shop");   kdesk.ShowConversation(new KDeskConversationConfig { Category = "payment_inquiry", Tags = ..., Metadata = ... });

5) ${L('Unread replies', '안 읽은 답장')}
   kdesk.SetEventsListener(listener);  kdesk.RequestUnreadMessageCount(true);  → receivedUnreadMessageCount { count }

6) ${L('Reply notifications', '답장 알림')}
   - ${pushLine(LV, 'LIVE')}
   - ${pushLine(Q, 'QA')}
   ${L('Webhook format', '웹훅 형식')}: POST <${L('webhook URL', '웹훅 주소')}>  Content-Type: application/json
   X-KDesk-Signature: sha256=<hex HMAC-SHA256 of the body with PUSH_WEBHOOK_SECRET> (${L('only when set', '서명 키를 넣었을 때만')})
   { "event": "reply" | "outbound", "user_id": "12345", "game_env": "live" | "dev", "ticket_id": 42, "lang": "en",
     "category": "login_issue", "title": "Support", "body": "You have a new reply.", "deep_link": "", "sent_at": 1700000000 }
   ${L('→ your server sends the push to user_id. Non-2xx responses are retried.', '→ 게임 서버가 user_id 에게 푸시를 보내면 돼요. 2xx 가 아니면 K Desk 가 다시 시도해요.')}

7) ${L('Push tokens (for FCM · APNs direct)', '푸시 토큰 (FCM·APNs 직접 발송일 때)')}
   Firebase:   FirebaseMessaging.TokenReceived += (s, e) => kdesk.RegisterPushToken(e.Token);
               FirebaseMessaging.MessageReceived += (s, e) => kdesk.HandlePush(e.Message.Data, e.Message.NotificationOpened);
   iOS direct: kdesk.RegisterPushToken(apnsDeviceTokenHex, KDeskPushProvider.Apns);
   ${L('Push data contains origin = "kdesk", ticket_id, deep_link. HandlePush returns false for other pushes.', '알림 데이터에 origin = "kdesk", ticket_id, deep_link 가 들어 있어요. 다른 푸시면 HandlePush 가 false 를 돌려줘요.')}

8) ${L('HTTP API (without the SDK)', 'HTTP API (SDK 없이)')}
   POST ${base}/cs/session  { "app_id": "${app.id}", "user_id": "12345", "user_auth_token": "...", "device_id": "<random per install>" }
     → { "token": "<session, 24h>", "expires_at": ... }   (${L('no user_id = anonymous by device_id', 'user_id 가 없으면 device_id 기준 비로그인')})
   GET  ${base}/cs/unread?last_seen=<id>          Authorization: Bearer <session>
   POST ${base}/cs/push-token { "token": "...", "provider": "fcm" | "apns", "platform": "android" | "ios" }
`;
}

// AI 초안(새 ai_draft)이 생길 때까지 1.5초마다 확인 (최대 40초), 생기면 화면을 다시 그림
async function waitDraft(id, knownIds) {
  const known = new Set(knownIds);
  for (let i = 0; i < 26; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    if (!location.hash.startsWith(`#/t/${id}`)) return false;
    const d2 = await api('GET', `/tickets/${id}`).catch(() => null);
    if (d2 && d2.messages.some((m) => m.kind === 'ai_draft' && !known.has(m.id))) { st.listCache.clear(); await renderDetail(id); return true; }
  }
  return false;
}

/* ───────── 먼저 보내기 (아웃바운드) ───────── */
function renderOutbound() {
  const langs = [['', L("User's last inquiry language (English if none)", "유저 마지막 문의 언어 (없으면 영어)")], ['ja', L("Japanese", "일본어")], ['zh-hant', L("Traditional Chinese", "번체")], ['en', L("English", "영어")], ['ko', L("Korean", "한국어")]];
  $('#main').innerHTML = `
    <div class="bar"><a href="#/">${L("← List", "← 목록")}</a><h2>${L("Send first", "먼저 보내기")}</h2></div>
    <div class="card" style="max-width:760px">
      <p class="muted" style="margin-top:0">${L("An agent messages the user first. The user gets a reply push and sees it as a conversation in the game's support screen.", "유저에게 상담원이 먼저 메시지를 보내요. 유저에게 답장 알림 푸시가 가고, 게임 고객센터 화면에서 대화로 보여요.")}<br>${L("If the user has an open inquiry, the message continues it; otherwise a new ticket (category 'Sent first') is created.", "열린 문의가 있으면 그 대화에 이어서 보내고, 없으면 새 티켓(유형 '먼저 보낸 메시지')을 만들어요.")}</p>
      <div class="row2">
        <label>${L("Game server", "게임 서버")}</label><select id="oGe"><option value="live">LIVE</option><option value="dev">QA</option></select>
        <label>${L("User ID", "유저 ID")}</label><div><textarea id="oUsn" rows="2" placeholder="${L("12345678 (several: commas or new lines, up to 500)", "12345678 (여러 명은 쉼표·줄바꿈, 최대 500명)")}"></textarea><div class="muted" id="oCnt"></div></div>
        <label>${L("Push text language", "푸시 문구 언어")}</label><select id="oLang">${langs.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label>${L("Message", "메시지")}</label><textarea id="oBody" rows="6" placeholder="${L("Write it in the user's language", "유저 언어로 써 주세요")}"></textarea>
        <label>${L("Button (optional)", "버튼 (선택)")}</label><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="oBl" placeholder="${L("Button text (e.g. Claim reward)", "버튼 문구 (예: 보상 받기)")}" style="width:200px"><input id="oBu" placeholder="${L("Link (https:// or an app deep link)", "링크 (https:// 또는 앱 딥링크)")}" style="flex:1;min-width:260px"></div>
        <label></label><label style="color:inherit"><input type="checkbox" id="oNo"> ${L("No reply needed — solve right after sending (for rewards and notices; recommended for many users)", "답장 불필요 — 보내고 바로 해결 처리 (보상·공지 안내용, 여러 명에게 보낼 때 권장)")}</label>
      </div>
      <div class="bar" style="margin-top:12px"><button class="primary" id="oSend">${L("Send", "보내기")}</button><span class="muted" id="oMsg"></span></div>
    </div>`;
  const cnt = () => { const n = new Set($('#oUsn').value.split(/[\s,;]+/).map((x) => x.replace(/[^\w@.:-]/g, '')).filter(Boolean)).size; $('#oCnt').textContent = n ? `${n}${L(" users", "명")}` : ''; if (n > 1) $('#oNo').checked = true; return n; };
  $('#oUsn').oninput = cnt;
  $('#oSend').onclick = async () => {
    const n = cnt();
    if (!n) return toast(L("Enter user IDs", "유저 ID 를 넣어 주세요"));
    if (!$('#oBody').value.trim()) return toast(L("Write a message", "메시지를 써 주세요"));
    if ($('#oBu').value.trim() && !$('#oBl').value.trim()) return toast(L("Write the button text", "버튼 문구를 써 주세요"));
    if (!confirm(`${GE[$('#oGe').value] || ''} ${n}${L(" linked users?", "명에게 보낼까요?")}${$('#oNo').checked ? L(" (solve right after sending)", " (보내고 바로 해결)") : ''}`)) return;
    $('#oSend').disabled = true;
    try {
      const r = await api('POST', '/outbound', { usns: $('#oUsn').value, game_env: $('#oGe').value, lang: $('#oLang').value, body: $('#oBody').value,
        button_label: $('#oBl').value.trim(), button_url: $('#oBu').value.trim(), no_reply: $('#oNo').checked });
      if (r.queued) { toast(`${r.count}${L(" users: sending started", "명 발송을 시작했어요")}`); $('#oMsg').textContent = `${r.count}${L(" users: sending — you'll see them in the ticket list under the 'Sent first' category shortly", "명 발송 중 — 잠시 뒤 '먼저 보낸 메시지' 유형으로 티켓 목록에서 볼 수 있어요")}`; }
      else { toast(r.appended ? L("Added to the open inquiry", "열린 문의에 이어서 보냈어요") : L("Sent", "보냈어요")); location.hash = `#/t/${r.ticket_id}`; }
    } catch (e) { toast(L("Couldn't send: ", "보내지 못했어요: ") + (e.message || e)); }
    finally { $('#oSend').disabled = false; }
  };
}

/* ───────── 라우팅 ───────── */
async function reloadMeta() { [st.meta, st.macros] = await Promise.all([api('GET', '/meta'), api('GET', '/macros')]); st.metaAt = Date.now(); }
async function refresh() {
  const h = location.hash || '#/';
  if (st.skipHash === h) { st.skipHash = null; return; }
  if (st.embedDirty && st.embedHash && h !== st.embedHash) {
    if (!confirm(L("There are unsaved settings changes. Leave anyway?", "설정에 저장 안 된 변경이 있어요. 나갈까요?"))) { st.skipHash = st.embedHash; location.hash = st.embedHash; return; }
    st.embedDirty = false;
  }
  st.embedHash = /^#\/settings\/(chat|ai)/.test(h) ? h : null;
  const sect = h.startsWith('#/home') ? 'home' : h.startsWith('#/reports') ? 'reports' : h.startsWith('#/settings') ? 'settings' : h.startsWith('#/dev') ? 'dev' : 'tickets';
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === sect));
  // 티켓 뷰 목록은 티켓 화면(목록·상세)에서만
  document.body.classList.toggle('nosb', sect !== 'tickets');
  try {
    const m = h.match(/^#\/t\/(\d+)/);
    if (h.startsWith('#/?')) st.view = new URLSearchParams(h.slice(3)).get('view') || st.view;
    // 왼쪽 뷰 개수와 본문을 동시에 불러옴
    const views = sect === 'tickets' ? loadViews().catch(() => {}) : null;
    // 0.15초 안에 끝나면 흐리게 하지 않음 (깜빡임 방지)
    const dim = setTimeout(() => $('#main').classList.add('loading'), 150);
    if (!m) setSideHistory(null);
    if (m) await renderDetail(+m[1]);
    else if (h.startsWith('#/outbound')) renderOutbound();
    else if (sect === 'home') await renderHome();
    else if (sect === 'reports') await renderReports();
    else if (sect === 'settings') { const [, , tab, sub] = h.split('/'); await renderSettings(tab || 'profile', sub || ''); }
    else if (sect === 'dev') await renderDev();
    else await renderList();
    clearTimeout(dim); $('#main').classList.remove('loading');
    await views;
  } catch (e) { $$('#main').forEach((x) => x.classList.remove('loading')); $('#main').innerHTML = `<div class="empty">${L("Couldn't load (", "불러오지 못했어요 (")}${esc(e.message)})</div>`; }
}

/* ───────── 오버뷰 (K Desk 로고) ───────── */
async function renderHome() {
  const [views, r, recent] = await Promise.all([api('GET', '/views'), api('GET', '/reports?days=7'), api('GET', '/tickets?view=open&sort=created')]);
  const V = Object.fromEntries(views.map((v) => [v.key, v]));
  const k = r.kpi || {};
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const todayN = (r.by_day || []).find((x) => x.d === today)?.n || 0;
  const card = (key, warn) => { const v = V[key]; return v ? `<a class="kpi ${warn && v.count ? 'warn' : ''}" href="#/?view=${key}"><div class="muted">${esc(v.name)}</div><div class="v">${v.count}</div></a>` : ''; };
  const bars = (rows, key, label) => { const max = Math.max(1, ...rows.map((x) => x.n));
    return rows.map((x) => `<div class="b"><span>${esc(label(x[key]))}</span><div class="track"><div class="fill" style="width:${(x.n / max) * 100}%"></div></div><span>${x.n}</span></div>`).join('') || L("<div class=\"muted\">No data</div>", "<div class=\"muted\">데이터 없음</div>"); };
  $('#main').innerHTML = `
    <div class="bar"><h2>${L("Overview", "오버뷰")}</h2><span class="muted">${esc(st.me.name)} · ${new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</span></div>
    <div class="ov">${card('mine')}${card('unassigned', true)}${card('sla', true)}${card('sensitive')}${card('incidents', true)}${card('open')}${card('pending')}</div>
    <div class="kpis">
      <div class="kpi"><div class="muted">${L("Created today", "오늘 접수")}</div><div class="v">${todayN}</div></div>
      <div class="kpi"><div class="muted">${L("Inquiries (7 days)", "7일 문의")}</div><div class="v">${k.total || 0}</div></div>
      <div class="kpi"><div class="muted">${L("Avg. first response (7 days)", "평균 첫 응답 (7일)")}</div><div class="v">${dur(k.avg_first_response_sec)}</div></div>
      <div class="kpi"><div class="muted">${L("AI auto-replies (7 days)", "AI 자동 답장 (7일)")}</div><div class="v">${k.total ? Math.round((k.auto_replied / k.total) * 100) : 0}%</div></div>
      <div class="kpi"><div class="muted">${L("CSAT (7 days)", "만족도 (7일)")}</div><div class="v">${k.avg_csat ? k.avg_csat.toFixed(1) : '-'}</div></div>
    </div>
    <div class="grid2">
      <div class="card"><h3>${L("Recent inquiries (open)", "최근 들어온 문의 (진행 중)")}</h3>${recent.slice(0, 8).map((t) => `<div style="padding:5px 0;border-bottom:1px solid var(--line)"><a href="#/t/${t.id}">#${t.id}</a> ${catPill(t.category)} ${esc(t.subject || '')} <span class="muted">· ${LANG[t.lang] || ''} · ${esc(agentName(t.assignee))} · ${fmt(t.created_at)}</span></div>`).join('') || L("<div class=\"muted\">No open inquiries</div>", "<div class=\"muted\">진행 중인 문의가 없어요</div>")}
        <div style="margin-top:8px"><a href="#/?view=open">${L("View all →", "전체 보기 →")}</a></div></div>
      <div class="card"><h3>${L("By category (7 days)", "유형별 (7일)")}</h3><div class="bars">${bars(r.by_category, 'category', catName)}</div><h3 style="margin-top:12px">${L("By language (7 days)", "언어별 (7일)")}</h3><div class="bars">${bars(r.by_lang, 'lang', (l) => LANG[l] || l || '-')}</div></div>
    </div>`;
}

(async function init() {
  try {
    const me = await api('GET', '/me');
    st.me = me.agent; st.env = me.environment; st.brand = me.brand || {}; await reloadMeta();
    try { st.prefs = JSON.parse(st.me.prefs || '{}'); } catch { st.prefs = {}; }
    if (st.prefs.game_env) st.filters.game_env = st.prefs.game_env;
    // 화면 언어 맞추기: 상담사 설정 > 설치 언어 > 영어. 다르면 한 번 다시 불러옴
    //   (상담사 설정이 없으면 이 브라우저에서 고른 언어(로그인 화면 토글) → 없으면 설치 언어)
    let picked = null; try { picked = localStorage.getItem('kd_lang_pick'); } catch { /* 저장소를 못 쓰면 영어 그대로 */ }
    const want = (st.prefs.ui_lang || picked || me.ui_lang) === 'ko' ? 'ko' : 'en';
    if (want !== KD_LANG) { try { localStorage.setItem('kd_lang', want); if (localStorage.getItem('kd_lang') === want) { location.reload(); return; } } catch { /* 그대로 */ } }
    $('#me').innerHTML = `<span>${esc(st.me.name)} · ${ROLE[st.me.role]}</span><button id="mePw" title="${L("Change password", "비밀번호 바꾸기")}">${L("Password", "비밀번호")}</button><button id="meOut">${L("Sign out", "로그아웃")}</button>`;
    $('#meOut').onclick = async () => { await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }); location.href = '/login'; };
    $('#mePw').onclick = changePassword;
    $('#ver').textContent = 'v' + me.version;
    if (st.brand.name) { $('#brandName').textContent = st.brand.name; document.title = `${st.brand.name} · K Desk`; }
    if (st.env === 'local') { $('#envb').innerHTML = `<span class="env env-${st.env}">${st.env.toUpperCase()}</span>`; document.body.classList.add('is-dev'); document.title = `[${st.env.toUpperCase()}] K Desk`; }
    if (isAdmin()) $('#navDev').style.display = '';
  } catch (e) {
    if (e.status === 401) { location.href = '/login'; return; }
    $('#main').innerHTML = L("<div class=\"empty\">Couldn't load. Please refresh.</div>", "<div class=\"empty\">불러오지 못했어요. 새로고침해 주세요.</div>");
    return;
  }
  $('#search').onkeydown = (e) => { if (e.key === 'Enter') { st.q = e.target.value.trim(); location.hash = '#/'; refresh(); } };
  window.onhashchange = refresh;
  refresh();
  setInterval(() => { if (!document.hidden && !document.body.classList.contains('nosb')) loadViews(); }, 20000);
})();
