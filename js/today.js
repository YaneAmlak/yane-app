'use strict';
/* ============================================================
   صفحه‌ی «امروز» — بالای صفحه‌ی اصلی در نسخه‌ی CRM
   Today.init({ $id, showToast, openClient }) ؛ Today.render()
   ============================================================ */
const Today = (() => {
  const C = ClientsCore, T = TodayCore;
  const SHOW = 5;   // حداکثر ردیف در هر بخش
  let ctx = null;
  const st = { clients: [], notes: [], more: {}, loaded: false, dealsDue: 0, cardsNew: 0, wants: [], pays: [], sub: null, plan: null, support: null, hide: {} };
  const esc = (s) => Utils.esc(s);

  function init(c) {
    ctx = c;
    ctx.$id('today-box').addEventListener('click', onClick);
    const hp = ctx.$id('hm2-plan'); if (hp) hp.addEventListener('click', onClick);
  }

  async function render() {
    const box = ctx && ctx.$id('today-box'); if (!box) return;
    if (!Backend.isActive()) { box.innerHTML = ''; return; }
    try {
      const [clients, notes] = await Promise.all([Backend.getClients(), Backend.getClientNotesIndex()]);
      st.clients = clients; st.notes = notes; st.loaded = true;
      st.hide = loadHide(C.isoDate(new Date()));
      st.dealsDue = await countDealsDue();
      st.cardsNew = await countCardsNew();
        st.sub = ctx.subWarn ? await ctx.subWarn() : null;
      st.wants = await loadWants();
      st.pays = await loadPays();
      st.support = ctx.supportUnread ? await ctx.supportUnread().catch(() => null) : null;   // پشتیبانی؛ خطا یا نبودن جدول = نمایش داده نشود
      st.listingsN = await countListings();
      st.plan = ctx.planDue ? await ctx.planDue().catch(() => null) : null;   // برنامه‌ی روزانه؛ خطا یا نبودن جدول = نمایش داده نشود
    } catch (err) {
      if (!st.loaded) { box.innerHTML = '<div class="info-note">امروز: ' + esc(Backend.faErr(err)) + '</div>'; return; }
    }
    paint();
  }

  async function countListings() {
    try { const l = await Backend.getListings(); return (l || []).filter((x) => x.status === 'active').length; } catch (e) { return 0; }
  }

  /* ---------- طرح جدید صفحه‌ی خانه: برنامه‌ی امروز ---------- */
  const DONE_KEY = 'yane-hm2-done';
  function doneToday() { try { const o = JSON.parse(localStorage.getItem(DONE_KEY) || '{}'); return o.d === C.isoDate(new Date()) ? (o.n || 0) : 0; } catch (e) { return 0; } }
  function bumpDone(delta) { try { localStorage.setItem(DONE_KEY, JSON.stringify({ d: C.isoDate(new Date()), n: Math.max(0, doneToday() + delta) })); } catch (e) { /* بی‌اثر */ } }
  const CHECK_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const CLOCK_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
  const SV = (p, w) => `<svg width="${w || 22}" height="${w || 22}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const PERSON_SVG = SV('<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>');
  const EYE_SVG = SV('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>');
  const DOC_SVG = SV('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>');
  const LIST_SVG = SV('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>');
  const CHEV_SVG = SV('<path d="M15 6l-6 6 6 6"/>', 20);
  const faD = (n) => Utils.faDigits(n);
  const needOf = (c) => esc((C.INTENTS && C.INTENTS[c.intent]) || C.stageLabel(c.stage) || '');

  function hmRow(o) {
    // سمت چپ: دکمه‌ی تماس (سبز)؛ اگر شماره نیست، «انجام شد». سمت راست: مربع رنگیِ آیکون (در ردیف «تاریخ پیگیری»، همان دکمه‌ی «فردا»)
    const tel = o.tel ? `<a class="hm2-call" href="tel:${esc(o.tel)}" data-today-tel="1" aria-label="تماس">${PHONE_SVG}</a>` : '';
    const act = !tel && o.done ? `<button type="button" class="hm2-act" data-hm2-done="${esc(o.done.key)}" data-td-mode="${o.done.mode}" data-td-token="${esc(o.done.token || '')}" aria-label="انجام شد">${CHECK_SVG}</button>` : '';
    const icon = o.snooze
      ? `<button type="button" class="hm2-ic amber" data-today-snooze="${esc(o.snooze)}" aria-label="پیگیری فردا">${CLOCK_SVG}</button>`
      : `<span class="hm2-ic ${o.bar}">${o.icon || PERSON_SVG}</span>`;
    return `<div class="hm2-row" data-bar="${o.bar}" ${o.attr || ''}>${icon}<div class="hm2-main"><div class="hm2-t">${o.title}</div><div class="hm2-s"${o.subColor ? ` style="color:${o.subColor}"` : ''}>${o.sub}</div></div><div class="hm2-acts">${tel}${act}</div></div>`;
  }

  function paintHm2(d) {
    const plan = ctx.$id('hm2-plan');
    if (!plan) return;
    const last = T.lastContactMap(st.notes);
    const clientRow = (c, bar, sub, subColor, key, mode, token, snooze) => hmRow({
      bar, title: esc(c.name) + (needOf(c) ? ' · ' + needOf(c) : ''), sub: esc(sub), subColor,
      attr: `data-today-open="${esc(c.id)}"`, tel: c.phone, done: snooze ? null : { key, mode, token }, snooze: snooze ? c.id : null
    });
    const rows = [];
    d.overdue.forEach((c) => rows.push(clientRow(c, 'red', C.followupText(c), 'var(--danger)', 'f:' + c.id, 'd')));
    d.dueToday.forEach((c) => rows.push(clientRow(c, 'indigo', 'پیگیری امروز', 'var(--indigo)', 'f:' + c.id, 'd')));
    d.cold.forEach((x) => rows.push(clientRow(x.client, 'amber', T.coldText(x.days), 'var(--muted)', 'a:' + x.client.id, 't', T.attToken(x.client, last), true)));
    d.nofu.forEach((x) => rows.push(clientRow(x.client, 'amber', 'تاریخ پیگیری بعدی را مشخص کن', 'var(--muted)', 'a:' + x.client.id, 't', T.attToken(x.client, last), true)));
    if (d.cardsOn) rows.push(hmRow({ bar: 'sky', title: faD(st.cardsNew) + ' خبر جدید از مشتری‌ها', sub: 'ببین کی باز کرد', icon: EYE_SVG, attr: 'data-today-cards="1"', done: { key: 'cards', mode: 'd', token: '' } }));
    if (d.dealsOn) rows.push(hmRow({ bar: 'sky', title: faD(st.dealsDue) + ' یادآوری قرارداد', sub: 'رادار تمدید و پیام بعد از معامله', icon: DOC_SVG, attr: 'data-today-deals="1"', done: { key: 'deals', mode: 'd', token: '' } }));

    const SHOWN = 4;
    const p = st.plan;
    const planOver = d.planOn ? (p.overdue || 0) : 0, planOpen = d.planOn ? (p.open || 0) : 0;
    const remaining = d.dueToday.length + planOpen;          // کارهای امروز
    const overdueN = d.overdue.length + planOver;            // عقب‌افتاده‌ی مشتری‌ها + عقب‌افتاده‌ی برنامه‌ی روزانه
    const planSub = !d.planOn ? 'برای امروز برنامه‌ای نداری؛ بگو یا بنویس' : (p.overdue ? faD(p.overdue) + ' کار عقب‌افتاده' + (p.open ? ' · ' + faD(p.open) + ' کار امروز' : '') : faD(p.open || p.total) + ' کار برای امروز');
    const planCard = d.planAvail ? `<button type="button" class="hm2-card" data-today-plan="1"><span class="hm2-ic indigo">${LIST_SVG}</span><span class="hm2-main"><span class="hm2-t">برنامه‌ی روزانه</span><span class="hm2-s" style="color:var(--indigo)">${planSub}</span></span><span class="hm2-chev">${CHEV_SVG}</span></button>` : '';
    const chips = (remaining ? `<span class="hm2-chip ok">${faD(remaining)} کار مانده</span>` : '') + (overdueN ? `<span class="hm2-chip bad">${faD(overdueN)} عقب‌افتاده</span>` : '');
    plan.innerHTML = (rows.length || planCard)
      ? `<div class="hm2-sec"><div class="hm2-sec-t"><b>برنامه‌ی امروز</b>${chips}</div><button type="button" data-hm2-go="clients">همه ›</button></div>`
        + (rows.length ? `<div class="hm2-list">${rows.slice(0, SHOWN).join('')}${rows.length > SHOWN ? `<button type="button" class="hm2-more" data-hm2-go="clients">و ${faD(rows.length - SHOWN)} مورد دیگر</button>` : ''}</div>` : '') + planCard
      : (st.clients.length
        ? '<div class="hm2-empty"><b>کارهای امروز تمام شد 🎉</b><span>همه‌چیز به‌روز است</span></div>'
        : '<div class="hm2-empty"><b>هنوز مشتری ثبت نکرده‌ای</b><span>با دکمه‌ی + اولین مشتری را اضافه کن</span></div>');
  }

  /* یادآوری‌های قرارداد/معامله (رادار تمدید + پیام بعد از معامله)؛ اگر جدول هنوز ساخته نشده یا خطا بود، ۰ */
  async function countDealsDue() {
    try {
      if (typeof DealsCore === 'undefined') return 0;
      const [deals, saved] = await Promise.all([Backend.getDeals(), Backend.getSetting('deal_settings', {}).catch(() => ({}))]);
      return DealsCore.buildReminders(deals, C.isoDate(new Date()), { leadDays: DealsCore.normalizeSettings(saved || {}).leadDays }).due.length;
    } catch (e) { return 0; }
  }

  /* بازدیدهای دیده‌نشده‌ی کارت ملک؛ اگر جدول هنوز ساخته نشده یا خطا بود، ۰ */
  async function countCardsNew() {
    try { return Backend.countUnseenCardEvents ? await Backend.countUnseenCardEvents() : 0; } catch (e) { return 0; }
  }

  /* درخواست‌های «می‌خواهم ببینم»ِ دیده‌نشده؛ تا زدن «دیدم» روی صفحه‌ی خانه می‌مانند */
  async function loadWants() {
    try { return typeof CardAlert !== 'undefined' ? await CardAlert.load() : []; } catch (e) { return []; }
  }

  /* درخواست‌های پرداخت در انتظار (فقط مدیر): بالای همه؛ تا تایید/رد می‌ماند */
  async function loadPays() {
    try { return typeof PayAlert !== 'undefined' ? await PayAlert.load() : []; } catch (e) { return []; }
  }
  function paysRowHtml() {
    return st.pays.slice(0, 3).map((q) => `<div class="td-alert td-pay" data-today-pay="1">
      <div class="td-main"><div class="td-kicker">💳 درخواست پرداخت</div><div class="td-name">${esc(PayAlert.titleOf(q))}</div><div class="td-sub">${esc(PayAlert.subOf(q))}</div></div>
      <button class="td-alert-btn" data-today-pay="1">بررسی</button></div>`).join('')
      + (st.pays.length > 3 ? `<div class="td-note" data-today-pay="1"><b>و ${Utils.faDigits(st.pays.length - 3)} درخواست پرداخت دیگر</b></div>` : '');
  }

  /* ---------- پنهان‌کردن با ✕ (بدون سوال؛ فقط یک «برگردان» کوتاه) ---------- */
  const HIDE_KEY = 'yane-today-hide';
  function loadHide(today) {
    try {
      const raw = typeof localStorage !== 'undefined' ? JSON.parse(localStorage.getItem(HIDE_KEY) || '{}') : {};
      return T.prune(raw && typeof raw === 'object' ? raw : {}, today);
    } catch (e) { return {}; }
  }
  function saveHide() { try { if (typeof localStorage !== 'undefined') localStorage.setItem(HIDE_KEY, JSON.stringify(st.hide)); } catch (e) { /* بی‌اثر */ } }
  const xBtn = (key, mode, token) => `<button type=\"button\" class=\"td-x\" data-td-hide=\"${esc(key)}\" data-td-mode=\"${mode}\" data-td-token=\"${esc(token || '')}\" aria-label=\"پنهان کن\">✕</button>`;
  function showUndo(undo, msg) {
    const root = ctx && ctx.$id ? ctx.$id('toast-root') : null;
    if (!root || typeof document === 'undefined') return;
    const t = document.createElement('div');
    t.className = 'toast td-undo';
    t.innerHTML = '<span>' + (msg || 'پنهان شد') + '</span><button type=\"button\">برگردان</button>';
    let gone = false;
    const rm = () => { if (!gone) { gone = true; t.remove(); } };
    t.querySelector('button').addEventListener('click', () => { undo(); rm(); });
    root.appendChild(t);
    setTimeout(rm, 5000);
  }
  function hideItem(key, mode, token) {
    const today = C.isoDate(new Date());
    st.hide = T.hideEntry(st.hide, key, mode, today, token);
    saveHide(); paint();
    showUndo(() => { delete st.hide[key]; saveHide(); paint(); });
  }

  function markDone(key, mode, token) {
    st.hide = T.hideEntry(st.hide, key, mode, C.isoDate(new Date()), token);
    saveHide(); bumpDone(1); paint();
    showUndo(() => { delete st.hide[key]; saveHide(); bumpDone(-1); paint(); }, 'انجام شد ✓');
  }

  const PHONE_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/></svg>';

  /* درخواست‌های «می‌خواهم ببینم»: بنر قرمز یک‌خطی؛ تا زدن «دیدم» می‌ماند */
  function wantsRowHtml() {
    return st.wants.map((a) => `<div class="td-alert" data-today-cards="1">
      <div class="td-main"><div class="td-kicker">درخواست تازه</div><div class="td-name">${esc(CardsCore.alertText(a).replace('🙋 ', ''))}</div></div>
      ${a.telHref ? `<a class="td-alert-btn" href="${esc(a.telHref)}" data-today-tel="1" aria-label="تماس">تماس</a>` : ''}<button class="td-alert-btn ghost" data-today-want-seen="${esc(a.eventId)}">دیدم</button></div>`).join('');
  }

  /* ردیف‌های داخل نوار «امروز»: هر کدام یک ✕ دارند */
  const note = (attr, key, title, sub, cls) => `<div class="td-note has-x${cls ? ' ' + cls : ''}" ${attr}="1"><b>${title}</b><span>${sub}</span>${xBtn(key, 'd')}</div>`;

  /* برنامه‌ی روزانه: کارهای باز امروز + عقب‌افتاده؛ با لمس، تب «برنامه روزانه» باز می‌شود */
  function planRowHtml() {
    const p = st.plan; if (!p || !p.total) return '';
    const sub = p.overdue ? Utils.faDigits(p.overdue) + ' کار از روزهای قبل عقب‌افتاده' + (p.open ? ' · ' + Utils.faDigits(p.open) + ' کار امروز' : '') : 'برای امروز برنامه‌ریزی کرده‌ای';
    return note('data-today-plan', 'plan', '📅 ' + Utils.faDigits(p.total) + ' کار در برنامه‌ی روزانه', sub, 'td-plan' + (p.overdue ? ' td-warn' : ''));
  }

  /* پشتیبانی: کاربر = پاسخ جدید؛ مدیر = پیام‌های منتظر جواب؛ با لمس صفحه‌ی پشتیبانی باز می‌شود */
  function supportRowHtml() {
    const s = st.support; if (!s || !s.count) return '';
    const t = s.admin ? Utils.faDigits(s.count) + ' پیام پشتیبانی منتظر جواب' : Utils.faDigits(s.count) + ' پاسخ جدید از پشتیبانی';
    return `<div class="td-note td-warn" data-today-support="1"><b>💬 ${t}</b><span>برای دیدن بزن</span></div>`;
  }

  /* هشدار پایان اشتراک: بیرون از نوار می‌ماند (مهم و کم‌پیش‌آمد) */
  function subRowHtml() {
    return st.sub ? `<div class="td-note td-warn" data-today-sub="1"><b>اشتراکت ${st.sub.days > 0 ? Utils.faDigits(st.sub.days) + ' روز دیگر' : 'امروز'} تمام می‌شود</b><span>قبل از موعد تمدید کن؛ روزها به پایان اشتراک اضافه می‌شود</span></div>` : '';
  }

  const CAL_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>';

  /* انتخاب دستی روز/تاریخ پیگیری (شمسی) + میان‌بُرهای فردا / ۳ روز / هفته */
  function openPicker(id) {
    const c = st.clients.find((x) => String(x.id) === String(id));
    if (!c || !ctx.showSheet) return;
    ctx.showSheet({
      title: 'پیگیری بعدی — ' + c.name,
      html: `<div class="chip-row" style="margin:0 0 10px;flex-wrap:wrap">
          <button type="button" class="chip" data-td-d="1">فردا</button><button type="button" class="chip" data-td-d="3">۳ روز دیگر</button>
          <button type="button" class="chip" data-td-d="7">هفته‌ی دیگر</button><button type="button" class="chip" data-td-d="14">۲ هفته دیگر</button></div>
        <div class="set-row"><label>یا تاریخ دلخواه</label>${JDate.html('td-date', C.addDaysISO(1))}</div>
        <div class="dialog-btns"><button class="btn btn-ghost" id="td-cancel">انصراف</button><button class="btn btn-primary" id="td-ok">ثبت</button></div>`,
      onMount(body, close) {
        const jd = body.querySelector('#td-date');
        body.querySelectorAll('[data-td-d]').forEach((b) => b.addEventListener('click', () => {
          JDate.set(jd, C.addDaysISO(Number(b.dataset.tdD)));
          body.querySelectorAll('[data-td-d]').forEach((x) => x.classList.toggle('active', x === b));
        }));
        body.querySelector('#td-cancel').onclick = close;
        body.querySelector('#td-ok').onclick = async () => {
          const d = JDate.get(jd);
          if (!d) { ctx.showToast('تاریخ را کامل و معتبر انتخاب کن', 'error'); return; }
          if (JDate.isPast(d)) { ctx.showToast('تاریخ پیگیری نباید گذشته باشد', 'error'); return; }
          try {
            const saved = await Backend.putClient({ id: c.id, nextFollowupDate: d });
            Object.assign(c, saved); close(); ctx.showToast('پیگیری ' + c.name + ' برای ' + JDate.label(d) + ' ثبت شد', 'success'); paint();
          } catch (err) { ctx.showToast('خطا: ' + Backend.faErr(err), 'error'); }
        };
      }
    });
  }

  function rowHtml(c, sub, color, extra, hideKey, mode, token) {
    const tel = c.phone ? `<a class="td-call" href="tel:${esc(c.phone)}" data-today-tel="1" aria-label="تماس">${PHONE_SVG}</a>` : '';
    return `<div class="td-row" data-today-open="${esc(c.id)}">
      <span class="rd-avatar sm">${esc((c.name || '؟').trim().charAt(0))}</span>
      <div class="td-main"><div class="td-name">${esc(c.name)}</div><div class="td-sub" style="color:${color};${extra || ''}">${esc(sub)}</div></div>
      <button class="td-snooze" data-today-snooze="${esc(c.id)}">فردا</button><button class="td-snooze td-cal" data-today-pick="${esc(c.id)}" aria-label="انتخاب روز و تاریخ دلخواه">${CAL_SVG}</button>${tel}${hideKey ? xBtn(hideKey, mode, token) : ''}</div>`;
  }

  /* بخش بازشونده‌ی «سرد شده» / «پیگیری تعیین نشده» (بعد از زدن دکمه‌ی «مشتری نیاز به توجه دارد») */
  function section(key, title, list, rowFn) {
    if (!list.length) return '';
    const shown = st.more['sec_' + key] ? list : list.slice(0, SHOW);
    const rest = list.length - shown.length;
    return `<div class="td-sec"><div class="td-name" style="margin:2px 0 6px">${title} (${Utils.faDigits(list.length)})</div>${shown.map(rowFn).join('')}`
      + (rest > 0 ? `<button class="btn btn-ghost btn-sm" data-today-more="sec_${key}">و ${Utils.faDigits(rest)} مورد دیگر</button>` : '') + '</div>';
  }

  /* همه‌ی یادآوری‌های کم‌اهمیت‌تر در یک نوار «امروز» (بسته)؛ چیپ‌ها تعداد هر دسته را نشان می‌دهند */
  function paint() {
    const box = ctx.$id('today-box');
    const today = C.isoDate(new Date());
    const hid = (k, token) => T.isHidden(st.hide, k, today, token);
    const r = T.buildToday(st.clients, st.notes, today);
    const last = T.lastContactMap(st.notes);
    const attOk = (c) => !hid('a:' + c.id, T.attToken(c, last));
    const overdue = r.overdue.filter((c) => !hid('f:' + c.id));
    const dueToday = r.today.filter((c) => !hid('f:' + c.id));
    const cold = r.cold.filter((x) => attOk(x.client)), nofu = r.noFollowup.filter((x) => attOk(x.client));
    const extra = cold.length + nofu.length;
    const planOn = !!(st.plan && st.plan.total) && !hid('plan');
    const planAvail = !!st.plan && !hid('plan');   // کارت «برنامه‌ی روزانه» حتی بدون کار هم نشان داده می‌شود
    const cardsOn = st.cardsNew > 0 && !hid('cards');
    const dealsOn = st.dealsDue > 0 && !hid('deals');
    const dot = ctx.$id('dp-dot');
    if (dot) { const n = st.plan && st.plan.total ? st.plan.total : 0; dot.textContent = n ? Utils.faDigits(n) : ''; dot.hidden = !n; }

    const urgent = paysRowHtml() + supportRowHtml() + wantsRowHtml() + subRowHtml();
    const items = (planOn ? 1 : 0) + overdue.length + dueToday.length + extra + (cardsOn ? 1 : 0) + (dealsOn ? 1 : 0);
    const hmData = { overdue, dueToday, cold, nofu, planOn, planAvail, cardsOn, dealsOn };
    if (!items) { box.innerHTML = urgent; paintHm2(hmData); return; }
    const chip = (cls, n, label) => (n ? `<span class="td-chip ${cls}">${Utils.faDigits(n)} ${label}</span>` : '');
    const pills = chip('plan', planOn ? 1 : 0, 'کار') + chip('bad', overdue.length, 'عقب‌افتاده') + chip('fu', dueToday.length, 'پیگیری')
      + chip('att', extra, 'توجه') + chip('more', cardsOn ? 1 : 0, 'بازدید') + chip('more', dealsOn ? 1 : 0, 'قرارداد');

    const due = overdue.map((c) => ({ c, sub: C.followupText(c), color: 'var(--danger)' })).concat(dueToday.map((c) => ({ c, sub: 'پیگیری امروز', color: 'var(--amber)' })));
    const shownDue = st.more.due ? due : due.slice(0, SHOW);
    const restDue = due.length - shownDue.length;
    const dueHtml = shownDue.map((x) => rowHtml(x.c, x.sub, x.color, 'font-weight:700', 'f:' + x.c.id, 'd')).join('')
      + (restDue > 0 ? `<button class="btn btn-ghost btn-sm" data-today-more="due">و ${Utils.faDigits(restDue)} مورد دیگر</button>` : '');
    const attRow = (x, sub, color) => rowHtml(x.client, sub, color, '', 'a:' + x.client.id, 't', T.attToken(x.client, last));
    const extraHtml = !extra ? '' : (st.more.extra
      ? section('cold', 'سرد شده', cold, (x) => attRow(x, T.coldText(x.days), 'var(--muted)'))
        + section('nofu', 'پیگیری تعیین نشده', nofu, (x) => attRow(x, 'تاریخ پیگیری بعدی را مشخص کن', 'var(--muted)'))
      : `<button class="btn btn-ghost btn-sm" data-today-more="extra">${Utils.faDigits(extra)} مشتری${due.length ? ' دیگر' : ''} نیاز به توجه ${extra === 1 ? 'دارد' : 'دارند'}</button>`);
    const cardsHtml = cardsOn ? note('data-today-cards', 'cards', Utils.faDigits(st.cardsNew) + ' خبر جدید از مشتری‌ها', 'ببین کی باز کرد و کی می‌خواهد ملک را ببیند') : '';
    const dealsHtml = dealsOn ? note('data-today-deals', 'deals', Utils.faDigits(st.dealsDue) + ' یادآوری قرارداد و معامله', 'رادار تمدید و پیام‌های بعد از معامله') : '';
    const open = !!st.more.open;
    box.innerHTML = urgent;
    paintHm2(hmData);
  }

  async function onClick(e) {
    if (e.target.closest('[data-today-tel]')) return;   // خودِ لینک تماس
    const hd = e.target.closest('[data-hm2-done]');
    if (hd) { e.stopPropagation(); markDone(hd.dataset.hm2Done, hd.dataset.tdMode, hd.dataset.tdToken); return; }
    const go = e.target.closest('[data-hm2-go]');
    if (go) { if (ctx.go) ctx.go(go.dataset.hm2Go); return; }
    const hx = e.target.closest('[data-td-hide]');
    if (hx) { e.stopPropagation(); hideItem(hx.dataset.tdHide, hx.dataset.tdMode, hx.dataset.tdToken); return; }
    const ws = e.target.closest('[data-today-want-seen]');
    if (ws) { e.stopPropagation(); if (typeof CardAlert !== 'undefined') CardAlert.dismiss([ws.dataset.todayWantSeen]); return; }
    if (e.target.closest('[data-td-toggle]')) { st.more.open = !st.more.open; paint(); return; }
    if (e.target.closest('[data-today-deals]')) { if (ctx.openDeals) ctx.openDeals(); return; }
    if (e.target.closest('[data-today-support]')) { if (ctx.openSupport) ctx.openSupport(); return; }
    if (e.target.closest('[data-today-plan]')) { if (ctx.openPlan) ctx.openPlan(); return; }
    if (e.target.closest('[data-today-pay]')) { if (ctx.openAdmin) ctx.openAdmin(); return; }
    if (e.target.closest('[data-today-sub]')) { if (ctx.openSub) ctx.openSub(); return; }
    if (e.target.closest('[data-today-cards]')) { if (ctx.openCards) ctx.openCards(); return; }
    const more = e.target.closest('[data-today-more]');
    if (more) { st.more[more.dataset.todayMore] = true; paint(); return; }
    const pk = e.target.closest('[data-today-pick]');
    if (pk) { e.stopPropagation(); openPicker(pk.dataset.todayPick); return; }
    const sn = e.target.closest('[data-today-snooze]');
    if (sn) {
      const c = st.clients.find((x) => String(x.id) === sn.dataset.todaySnooze); if (!c) return;
      sn.disabled = true;
      try {
        const saved = await Backend.putClient({ id: c.id, nextFollowupDate: C.addDaysISO(1) });
        Object.assign(c, saved); ctx.showToast('پیگیری ' + c.name + ' برای فردا (' + JDate.label(C.addDaysISO(1)) + ') ثبت شد', 'success'); paint();
      } catch (err) { sn.disabled = false; ctx.showToast('خطا: ' + Backend.faErr(err), 'error'); }
      return;
    }
    const open = e.target.closest('[data-today-open]');
    if (open) ctx.openClient(open.dataset.todayOpen);
  }

  return { init, render, cardsNew: () => st.cardsNew || 0 };
})();
if (typeof globalThis !== 'undefined') globalThis.Today = Today;
