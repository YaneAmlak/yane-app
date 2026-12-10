'use strict';
/* ============================================================
   «مشتری الان می‌خواهد» (صفحه‌ی جستجوی لحظه‌ای) + «ثبت سریع با متن یا صدا» در فرم‌ها
   منطق در quickparse-core.js؛ اینجا فقط صفحه و اتصال‌هاست.
   ============================================================ */
const QuickFind = (() => {
  const QP = QuickParse, LC = ListingsCore;
  let ctx = null, all = [], loaded = false, timer = null, prevText = '', lastReq = null;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MIC = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  const CHAT = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1.4-4A8 8 0 1 1 8 18.6z"/></svg>';
  const PHONE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>';
  const EXAMPLE = '۸۵ متر، جردن، تا ۶ میلیارد';

  function init(c) {
    ctx = c;
    const grid = document.querySelector('.home-grid');
    if (grid) grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]'); if (!b) return;
      if (b.dataset.action === 'quick-find') open(b.dataset.qf);
      else if (b.dataset.action === 'more') toggleMore();
    });
    const nav = $('bottom-nav');
    if (nav) nav.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bn="more"]'); if (!b) return;
      e.stopImmediatePropagation();
      ctx.showScreen('home');
      toggleMore(true);
    }, true);
    const ta = $('qf-text'), mic = $('qf-mic'), sec = $('screen-quickfind');
    if (!ta || !mic || !sec) return;
    if (typeof Voice !== 'undefined') Voice.attach({ textarea: ta, button: mic, status: $('qf-status') });
    ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 220); });
    // حالت «در حال گوش دادن»: وقتی دکمه‌ی صدا فعال است، کارت بزرگ گوش‌دادن نشان داده می‌شود
    new MutationObserver(() => { sec.classList.toggle('is-listening', mic.classList.contains('is-listening')); })
      .observe(mic, { attributes: true, attributeFilter: ['class'] });
    $('qf-done').addEventListener('click', () => { if (mic.classList.contains('is-listening')) mic.click(); run(); });
    $('qf-cancel').addEventListener('click', () => { if (mic.classList.contains('is-listening')) mic.click(); ta.value = prevText; run(); });
    sec.addEventListener('click', onClick);
  }

  function toggleMore(open) {
    const g = document.querySelector('.home-grid'); if (!g) return;
    const on = open === true ? true : !g.classList.contains('qf-more');
    g.classList.toggle('qf-more', on);
    const b = g.querySelector('[data-action="more"]');
    if (b) { b.setAttribute('aria-expanded', on ? 'true' : 'false'); const t = b.querySelector('.qf-more-t'); if (t) t.textContent = on ? 'بستن' : 'بیشتر'; }
    if (on && b) setTimeout(() => { try { b.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { /* بی‌اثر */ } }, 40);
  }

  async function load() {
    try { all = await Backend.getListings(); loaded = true; } catch (e) { all = []; loaded = false; }
  }
  const knownAreas = () => Array.from(new Set(all.filter((l) => l.status === 'active').map((l) => l.area).filter(Boolean)));

  /* ---------- باز کردن صفحه ---------- */
  function open(mode) {
    ctx.showScreen('quickfind');
    const ta = $('qf-text'); if (!ta) return;
    if (mode === 'voice') { const mic = $('qf-mic'); if (mic && !mic.hidden) mic.click(); else ta.focus(); }
    else if (mode === 'text') setTimeout(() => ta.focus(), 60);
  }
  async function render() {
    const ta = $('qf-text'); if (!ta) return;
    prevText = ta.value;
    paintHint();
    await load();
    run();
  }

  /* ---------- اجرا ---------- */
  function run() {
    const ta = $('qf-text'); if (!ta) return;
    const text = ta.value.trim();
    const chipsBox = $('qf-understood'), out = $('qf-results');
    if (!text) { lastReq = null; chipsBox.hidden = true; paintHint(); return; }
    const req = QP.parse(text, { knownAreas: knownAreas() });
    lastReq = req;
    $('qf-chips').innerHTML = QP.chips(req).map((c) => `<span class="qf-chip">${esc(c)}</span>`).join('');
    chipsBox.hidden = false;
    // همان موتور تطبیقِ صفحه‌ی مشتری و فایل؛ درخواست مثل یک «مشتری‌ی موقت» است
    const c = QP.toClient(req);
    const rows = all.map((l) => ({ listing: l, m: LC.matchDetail(l, c) }));
    const res = rows.filter((x) => x.m.level === 'match').sort((a, b) => b.m.score - a.m.score);
    const near = rows.filter((x) => x.m.level === 'near').sort((a, b) => b.m.score - a.m.score).slice(0, 5);
    out.innerHTML = (res.length ? '' : emptyHtml(c)) + (res.length || near.length ? resultsHtml(res, near, req) : '') + saveHtml();
  }

  const hasBudget = (r) => (r.type === 'sale' ? r.price != null : (r.deposit != null || r.rent != null));
  function paintHint() {
    $('qf-results').innerHTML = `<div class="qf-hint"><b>مثال:</b> ${EXAMPLE}<br>بنویس یا دکمه‌ی «بگو» را بزن؛ فایل‌های مناسب همین‌جا می‌آید.</div>`;
  }

  function cardHtml(r, req, isNear) {
    const l = r.listing, T = LC.TYPES[l.type] || LC.TYPES.sale;
    const tag = isNear ? { text: 'نزدیک', kind: 'warn' }
      : r.m.warns.length ? { text: r.m.warns[0], kind: 'warn' }
      : { text: hasBudget(req) ? 'در بودجه' : (!(req.areas || []).length && req.size != null ? 'متراژ نزدیک' : 'مطابق درخواست'), kind: 'ok' };
    const call = l.ownerPhone
      ? `<a class="qf-btn" href="tel:${esc(l.ownerPhone)}">${PHONE}تماس با مالک</a>`
      : '<button type="button" class="qf-btn is-off" disabled>شماره‌ی مالک ثبت نشده</button>';
    return `<article class="qf-card">
      <button type="button" class="qf-card-main" data-qf-open="${esc(l.id)}">
        <span class="qf-card-top"><span><b class="qf-card-title">${esc(T.label)} در ${esc(l.area)}</b><span class="qf-card-spec">${esc(LC.specText(l))}</span></span><span class="qf-tag ${tag.kind}">${esc(tag.text)}</span></span>
        <span class="qf-card-price">${esc(LC.priceText(l))}</span>
        ${isNear ? r.m.misses.map((t) => `<span class="qf-miss">${esc(t)}</span>`).join('') : ''}
      </button>
      <div class="qf-card-actions"><button type="button" class="qf-btn dark" data-qf-send="${esc(l.id)}">${CHAT}ارسال برای مشتری</button>${call}</div>
    </article>`;
  }
  function resultsHtml(res, near, req) {
    const head = res.length ? `<div class="qf-res-head"><b>${QP.faDigits(res.length)} فایل مناسب پیدا شد</b><span>مناسب‌ترین اول</span></div>` : '';
    const nh = near.length ? `<div class="qf-res-head"><b>نزدیک به مناسب</b><span>${QP.faDigits(near.length)} فایل، با دلیل</span></div>${near.map((r) => cardHtml(r, req, true)).join('')}` : '';
    return head + res.map((r) => cardHtml(r, req, false)).join('') + nh;
  }
  const saveHtml = () => '<button type="button" class="qf-save" data-qf-save>ذخیره به عنوان مشتری</button>';
  function emptyHtml(c) {
    if (!all.length) return `<div class="qf-empty"><b>هنوز فایلی ثبت نکرده‌ای</b><p>اول فایل‌هایت را ثبت کن تا اینجا پیدا شوند.</p><button type="button" class="qf-primary" data-qf-go="listings">رفتن به فایل‌ها</button></div>`;
    return `<div class="qf-empty"><b>فایل مناسبی پیدا نشد</b>${LC.explainNoListings(c, all).map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
  }

  /* ---------- کلیک‌ها ---------- */
  async function onClick(e) {
    const t = e.target.closest('[data-qf-open],[data-qf-send],[data-qf-save],[data-qf-go]');
    if (!t) return;
    if (t.dataset.qfOpen) { ctx.openListing(t.dataset.qfOpen); return; }
    if (t.dataset.qfSend) {
      const l = all.find((x) => String(x.id) === t.dataset.qfSend); if (!l) return;
      const asText = () => window.open('https://wa.me/?text=' + encodeURIComponent(LC.buildMessage(1, l)), '_blank', 'noopener');
      if (ctx.makeCard) ctx.makeCard(l, { onText: asText }); else asText();
      return;
    }
    if (t.dataset.qfGo) { ctx.showScreen(t.dataset.qfGo); return; }
    if (t.hasAttribute('data-qf-save') && lastReq) ctx.newClient(QP.toClient(lastReq));
  }

  /* ============================================================
     ثبت سریع داخل فرم‌های «مشتری جدید» و «فایل جدید»
     ============================================================ */
  function quickBoxHtml() {
    return `<div class="qe-box">
      <label for="qe-text" class="qe-label">ثبت سریع: بنویس یا بگو</label>
      <div class="qe-row"><textarea id="qe-text" rows="2" placeholder="مثال: ${EXAMPLE}" autocomplete="off"></textarea>
        <button type="button" id="qe-mic" class="qe-mic" aria-label="شروع گفتن">${MIC}<span>بگو</span></button></div>
      <div id="qe-status" class="qe-status" aria-live="polite"></div>
      <button type="button" id="qe-fill" class="qe-fill">پر کردن فرم از روی متن</button>
      <div id="qe-note" class="qe-note" aria-live="polite"></div>
    </div>`;
  }

  function setMoney(body, id, n) {
    const el = body.querySelector('#' + id), u = body.querySelector('#' + id + '-unit');
    if (!el || n == null) return false;
    const m = Utils.moneyInit(n, n >= 1e9 ? 'b' : 't');
    if (u) u.value = m.unit;
    el.value = m.text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.classList.add('qe-filled');
    return true;
  }
  function setVal(body, id, v, fire) {
    const el = body.querySelector('#' + id);
    if (!el || v == null || v === '') return false;
    el.value = String(v);
    el.dispatchEvent(new Event(fire || 'input', { bubbles: true }));
    if (el.tagName !== 'SELECT') el.classList.add('qe-filled');
    return true;
  }

  function applyClient(body, r) {
    const done = [];
    if (setVal(body, 'cf-name', r.name)) done.push('نام');
    if (setVal(body, 'cf-phone', r.phone)) done.push('شماره');
    setVal(body, 'cf-intent', r.type === 'rent' ? 'rent' : 'buy', 'change'); done.push('نوع نیاز');
    if (setMoney(body, 'cf-budget', r.type === 'rent' ? r.deposit : r.price)) done.push(r.type === 'rent' ? 'رهن' : 'بودجه');
    if (r.type === 'rent' && setMoney(body, 'cf-rent', r.rent)) done.push('اجاره');
    if (setVal(body, 'cf-areas', r.areas.join('، '))) done.push('محله');
    if (r.size != null) {   // «حدود/از/تا» → حداقل و حداکثر فرم
      const sm = r.sizeMode, lo = sm === 'min' ? r.size : sm === 'max' ? '' : Math.round(r.size * 0.9), hi = sm === 'max' ? r.size : sm === 'about' ? Math.round(r.size * 1.15) : '';
      const a = setVal(body, 'cf-size', lo), b = setVal(body, 'cf-maxsize', hi);
      if (a || b) done.push('متراژ');
    }
    if (setVal(body, 'cf-must', r.options.concat(r.features).join('، '))) done.push('موارد مهم');
    return done;
  }
  function applyListing(body, r) {
    const done = [];
    setVal(body, 'lf-type', r.type === 'rent' ? 'rent' : 'sale', 'change'); done.push('نوع');
    if (setVal(body, 'lf-area', r.areas.join('، '))) done.push('محله');
    if (setVal(body, 'lf-size', r.size)) done.push('متراژ');
    if (setVal(body, 'lf-floor', r.floor)) done.push('طبقه');
    if (setVal(body, 'lf-age', r.age)) done.push('سن بنا');
    if (r.type === 'rent') {
      if (setMoney(body, 'lf-deposit', r.deposit)) done.push('رهن');
      if (setMoney(body, 'lf-rent', r.rent)) done.push('اجاره');
    } else if (setMoney(body, 'lf-price', r.price)) done.push('قیمت');
    const hit = new Set();
    r.options.forEach((v) => {
      const el = Array.from(body.querySelectorAll('.opt')).find((b) => b.dataset.v === v); if (!el) return;
      const grp = el.closest('.opt-grp');
      if (grp.dataset.single === '1') grp.querySelectorAll('.opt').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
      el.classList.add('on'); el.setAttribute('aria-pressed', 'true'); grp.classList.add('qe-filled'); hit.add(grp.dataset.grp);
    });
    QP.OPTION_GROUPS.forEach((g) => { if (hit.has(g.key)) done.push(g.title.replace(/\s*\(.*\)/, '')); });
    if (r.features.length) {
      const nt = body.querySelector('#lf-notes');
      if (nt) { nt.value = (nt.value ? nt.value + '، ' : '') + r.features.join('، '); nt.classList.add('qe-filled'); done.push('توضیحات'); }
    }
    if (setVal(body, 'lf-owner', r.name)) done.push('نام مالک');
    if (setVal(body, 'lf-ophone', r.phone)) done.push('شماره‌ی مالک');
    const more = body.querySelector('#lf-more');   // اگر جزئیات اختیاری پر شد، بخش «جزئیات بیشتر» باز شود
    if (more && more.hidden && (done.length > 4 || done.some((x) => ['طبقه', 'سن بنا', 'توضیحات', 'نام مالک', 'شماره‌ی مالک'].includes(x)) || more.querySelector('.opt.on'))) {
      more.hidden = false; const mb = body.querySelector('#lf-more-btn'); if (mb) mb.setAttribute('aria-expanded', 'true');
    }
    return done;
  }

  function wireQuickBox(body, kind) {
    const ta = body.querySelector('#qe-text'), mic = body.querySelector('#qe-mic'), note = body.querySelector('#qe-note');
    if (!ta) return;
    if (!loaded) load();
    if (typeof Voice !== 'undefined') Voice.attach({ textarea: ta, button: mic, status: body.querySelector('#qe-status') });
    const fill = () => {
      if (typeof Voice !== 'undefined') Voice.stopAll();
      const r = QP.parse(ta.value, { knownAreas: knownAreas() });
      const known = knownAreas().map((k) => QP.normalize(k));
      const hasAny = r.size != null || r.price != null || r.deposit != null || r.rent != null || r.name || r.phone || r.floor != null || r.age != null || r.features.length || r.options.length
        || r.areas.some((a) => known.includes(a));   // فقط یک کلمه‌ی بی‌ربط (مثل «سلام») محله حساب نمی‌شود
      if (!ta.value.trim() || !hasAny) { note.textContent = 'چیزی نفهمیدم. مثلاً بنویس: «' + EXAMPLE + '».'; note.classList.add('is-err'); return; }
      const done = kind === 'client' ? applyClient(body, r) : applyListing(body, r);
      note.classList.remove('is-err');
      note.textContent = 'پر شد: ' + done.join('، ') + '. کادرهای سبز را بررسی کن و ذخیره بزن.';
    };
    body.querySelector('#qe-fill').addEventListener('click', fill);
    // بعد از تمام شدن صدا، فرم خودکار پر می‌شود
    let lastFilled = '';
    const autoFill = () => { const v = ta.value.trim(); if (v && v !== lastFilled) { lastFilled = v; fill(); } };
    if (mic) new MutationObserver((muts) => {
      muts.forEach((m) => { if (m.oldValue && m.oldValue.includes('is-listening') && !mic.classList.contains('is-listening')) setTimeout(autoFill, 200); });
    }).observe(mic, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    body.querySelector('#qe-fill').addEventListener('click', () => { lastFilled = ta.value.trim(); });
    // کادر رنگی بعد از دست‌زدن کاربر عادی می‌شود
    body.addEventListener('input', (ev) => { if (ev.isTrusted && ev.target.classList) ev.target.classList.remove('qe-filled'); });
  }

  /* ---------- گزینه‌های لمسی (کف، کابینت، …) ---------- */
  function wireOptions(body) {
    body.addEventListener('click', (e) => {
      const b = e.target.closest('.opt'); if (!b || !body.contains(b)) return;
      const grp = b.closest('.opt-grp'), was = b.classList.contains('on');
      if (grp.dataset.single === '1') grp.querySelectorAll('.opt').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
      b.classList.toggle('on', !was); b.setAttribute('aria-pressed', String(!was));
      grp.classList.remove('qe-filled');
    });
  }
  function selectedOptions(body) {
    const on = new Set(Array.from(body.querySelectorAll('.opt.on')).map((b) => b.dataset.v));
    const out = [];
    QP.OPTION_GROUPS.forEach((g) => g.items.forEach((i) => { if (on.has(i.v)) out.push(i.v); }));
    return out;
  }

  /* نوار «بگو / متن» کنار عنوان فرم‌ها؛ کادر ثبت سریع پیش‌فرض بسته است و با این دکمه‌ها باز می‌شود */
  function quickBarHtml() {
    return '<div class="fm-bar" id="fm-bar"><button type="button" class="fm-qb" id="fm-q-voice">' + MIC + ' بگو</button><button type="button" class="fm-qb" id="fm-q-text">✍️ متن</button></div>';
  }
  function wireQuickBar(body) {
    const bar = body.querySelector('#fm-bar'), box = body.querySelector('#fm-quick');
    if (!bar || !box) return;
    const title = body.parentElement && body.parentElement.querySelector('.sheet-title');
    if (title) { title.classList.add('fm-title'); title.appendChild(bar); }
    bar.querySelector('#fm-q-text').addEventListener('click', () => { box.hidden = false; const ta = box.querySelector('#qe-text'); if (ta) ta.focus(); });
    bar.querySelector('#fm-q-voice').addEventListener('click', () => { box.hidden = false; const m = box.querySelector('#qe-mic'); if (m) m.click(); });
  }

  /* تب‌های فرم فایل: یک گروه در هر لحظه؛ نقطه‌ی سبز یعنی داخل آن تب چیزی پر شده */
  function wireFormTabs(body) {
    const tabs = Array.from(body.querySelectorAll('[data-fm-tab]')), panes = Array.from(body.querySelectorAll('[data-fm-pane]'));
    if (!tabs.length) return;
    const show = (k) => { tabs.forEach((t) => t.classList.toggle('on', t.dataset.fmTab === k)); panes.forEach((p) => { p.hidden = p.dataset.fmPane !== k; }); };
    const filled = (p) => Array.from(p.querySelectorAll('input[type="text"], input[type="tel"], textarea')).some((x) => x.value.trim()) || !!p.querySelector('.opt.on') || !!p.querySelector('input[type="checkbox"]:checked');
    const dots = () => tabs.forEach((t) => { const p = panes.find((x) => x.dataset.fmPane === t.dataset.fmTab); t.classList.toggle('has', !!p && filled(p)); });
    tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.fmTab)));
    body.addEventListener('input', dots);
    body.addEventListener('change', dots);
    body.addEventListener('click', () => setTimeout(dots, 0));
    const fill = body.querySelector('#qe-fill'); if (fill) fill.addEventListener('click', () => setTimeout(dots, 250));
    show(tabs[0].dataset.fmTab); dots();
  }

  return { init, open, render, toggleMore, quickBoxHtml, quickBarHtml, wireQuickBar, wireFormTabs, wireQuickBox, wireOptions, selectedOptions };
})();
if (typeof globalThis !== 'undefined') globalThis.QuickFind = QuickFind;
