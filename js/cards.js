'use strict';
/* ============================================================
   کارت ملک — سمت مشاور: ساخت لینک برای مشتری + صفحه‌ی «بازدیدها»
   Cards.init({ $id, showSheet, showDialog, showToast, openClient, baseHref })
   Cards.render()            ← صفحه‌ی بازدیدها
   Cards.openCreate(listing) ← از جزئیات فایل
   ============================================================ */
const Cards = (() => {
  const K = CardsCore, C = ClientsCore, Q = QuickNoteCore, L = ListingsCore;
  let ctx = null;
  const st = { rows: [], clients: [], filter: 'all' };
  const esc = (s) => Utils.esc(s);
  const $ = (id) => ctx.$id(id);

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      try {
        const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
      } catch (e2) { return false; }
    }
  }
  /* بله لینک اشتراک رسمی ندارد: منوی اشتراک سیستم (اگر بود) وگرنه کپی پیام */
  async function shareBale(text) {
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const ok = await copyText(text);
    ctx.showToast(ok ? 'پیام کپی شد؛ در بله بچسبان ✓' : 'کپی نشد', ok ? 'success' : 'error');
  }
  const waUrl = (phone, text) => 'https://wa.me/' + K.intlPhone(phone || '') + '?text=' + encodeURIComponent(text);
  const urlOf = (card) => K.cardUrl(ctx.baseHref(), card.token);

  function init(c) {
    ctx = c; $('cw-list').addEventListener('click', onClick); $('cw-notify').addEventListener('click', openNotify);
  }

  /* ---------- اعلان روی گوشی (سرور وقتی اپ بسته است اعلان می‌فرستد) ---------- */
  async function openNotify() {
    if (!Backend.isActive()) { ctx.showToast('برای این بخش باید وارد حساب شوی.', 'error'); return; }
    let cfg = {};
    try { cfg = (await Backend.getSetting('card_notify', {})) || {}; } catch (e) { /* خالی */ }
    ctx.showSheet({
      title: '🔔 اعلان روی گوشی',
      html: `<div class="pn-card">
          <div class="pn-row"><span class="pn-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 16V11a6 6 0 10-12 0v5l-2 2h16zM10 21h4"/></svg></span>
            <div class="rd-grow"><b>اعلان روی گوشی</b><small>وقتی مشتری «می‌خواهم ببینم» بزند، حتی با اپ بسته خبر می‌گیری. فقط روی آخرین مرورگری که فعال کنی می‌آید.</small></div>
            <button type="button" class="ad-switch" id="pn-switch" aria-label="اعلان روی گوشی" disabled><i></i></button></div>
          <div class="pn-note" id="pn-note"></div>
          <button type="button" class="btn btn-ghost pn-test" id="pn-test">ارسال تست</button></div>`,
      onMount(body) {
        const q = (s) => body.querySelector(s);
        /* ---- اعلان روی گوشی ---- */
        const NOTES = {
          unsupported: 'این مرورگر اعلان مستقیم را پشتیبانی نمی‌کند؛ از Chrome یا برنامه‌ی نصب‌شده استفاده کن.',
          install: 'روی آیفون اول اپ را به صفحه‌ی اصلی اضافه کن (Share ← Add to Home Screen) و از همان آیکن باز کن.',
          denied: 'اجازه‌ی اعلان برای این سایت بسته است؛ از تنظیمات مرورگر (Site settings ← Notifications) فعالش کن.',
          on: 'فعال است ✓ — «ارسال تست» را بزن تا ببینی.',
          off: ''
        };
        const sw = q('#pn-switch'), note = q('#pn-note');
        const paintPush = async () => {
          const s = await Push.status();
          sw.classList.toggle('on', s.state === 'on');
          sw.disabled = s.state === 'unsupported' || s.state === 'install' || s.state === 'denied';
          note.textContent = NOTES[s.state] || '';
          note.hidden = !note.textContent;
        };
        paintPush();
        sw.onclick = async () => {
          sw.disabled = true;
          try {
            if (sw.classList.contains('on')) { await Push.disable(); ctx.showToast('اعلان روی گوشی خاموش شد', 'success'); }
            else { await Push.enable(); ctx.showToast('اعلان روی گوشی فعال شد ✓', 'success'); }
          } catch (err) { ctx.showToast(err && err.userFacing ? err.message : 'خطا: ' + Backend.faErr(err), 'error'); }
          sw.disabled = false; paintPush();
        };
        q('#pn-test').onclick = async () => {
          try { await Backend.sendCardNotifyTest(); ctx.showToast('تست فرستاده شد؛ تا چند ثانیه‌ی دیگر اعلان می‌رسد', 'success'); }
          catch (err) { ctx.showToast(err && err.userFacing ? err.message : 'خطا: ' + Backend.faErr(err), 'error'); }
        };
      }
    });
  }

  /* ---------- صفحه‌ی «خبر مشتری‌ها» ----------
     خودکار پر می‌شود (مشاور چیزی وارد نمی‌کند): خبرها به‌ترتیب اهمیت — «می‌خواهد ببیند»، «لینک را دید»،
     «هنوز باز نشده»، «غیرفعال». مدیریت لینک (کپی، ارسال دوباره، توقف، حذف) پشت «⋯» هر ردیف است. */
  async function render() {
    if (!Backend.isActive()) { $('cw-body').style.display = 'none'; $('cw-guard').textContent = 'این بخش فقط با ورود به حساب کار می‌کند.'; return; }
    $('cw-guard').textContent = ''; $('cw-body').style.display = '';
    try {
      const [cards, events, clients, listings] = await Promise.all([Backend.getCards(), Backend.getCardEvents(), Backend.getClients(), Backend.getListings()]);
      st.clients = clients;
      st.rows = K.summarize(cards, events, clients, listings);
    } catch (err) { $('cw-guard').textContent = 'خطا در بارگذاری: ' + Backend.faErr(err); return; }
    paint();
    if (K.unseenCount(st.rows.map((r) => ({ seen: r.unseen === 0 }))) > 0) Backend.markCardEventsSeen().catch(() => {});   // نشان «جدید» همین‌بار دیده می‌شود
  }

  const IC = {
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
    hand: '<path d="M12 21c-4 0-7-3-7-7V8a1.5 1.5 0 013 0v3V5a1.5 1.5 0 013 0v5V4a1.5 1.5 0 013 0v6V6a1.5 1.5 0 013 0v8c0 4-3 7-7 7z"/>',
    link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
    send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
    folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
    pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8l6 4-6 4z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
    dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'
  };
  const ic = (k, s) => `<svg width="${s || 15}" height="${s || 15}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;

  const EXPLAIN_SHORT = 'این صفحه خودکار پر می‌شود. هر وقت مشتری لینک ملک را باز کند، اینجا می‌بینی.';
  const EXPLAIN_EMPTY = `<div class="cw-empty"><b>این صفحه خودکار پر می‌شود؛ چیزی را خودت وارد نمی‌کنی.</b>
    <ol><li>از جزئیات فایل «ارسال به مشتری» را بزن و لینک را بفرست.</li>
    <li>هر وقت مشتری لینک را باز کرد یا گفت «می‌خواهم ببینم»، خبرش اینجا می‌آید.</li>
    <li>روی خبر بزن و زنگ بزن.</li></ol></div>`;

  const clientOf = (r) => st.clients.find((x) => String(x.id) === String(r.card.clientId));
  const whenText = (at) => (at ? Utils.faDateShort(at) + ' ' + Utils.faTime(at) : '');
  function newsRow(kind, r, w) {
    const cl = clientOf(r);
    const name = r.clientName || (w && w.name) || '';
    const who = name ? esc(name) : (kind === 'idle' || kind === 'off' ? 'لینک عمومی' : 'یک مشتری (لینک عمومی)');
    const phone = cl && cl.phone ? cl.phone : (w && w.phone) || '';
    const t = esc(r.listingTitle);
    let text, sub, icon = 'eye', fresh = false;
    if (kind === 'want') { text = `<b>${who}</b> می‌خواهد ${t} را ببیند`; sub = whenText(w.at) + (r.opens ? ' · ' + Utils.faDigits(r.opens) + ' بار لینک را باز کرد' : ''); icon = 'hand'; fresh = !w.seen; }
    else if (kind === 'view') { text = `<b>${who}</b> ${t} را دید`; sub = (r.opens > 1 ? Utils.faDigits(r.opens) + ' بار · ' : '') + 'آخرین: ' + whenText(r.lastAt); fresh = r.unseen > 0; }
    else if (kind === 'idle') { text = `لینک ${t} برای <b>${who}</b>`; sub = 'هنوز باز نشده'; icon = 'link'; }
    else { text = `لینک ${t} · ${who}`; sub = 'غیرفعال'; icon = 'pause'; }
    const call = phone && kind !== 'off' ? `<a class="nw-call" href="tel:${esc(phone)}" aria-label="تماس">${ic('phone', 17)}</a>` : '';
    return `<div class="nw-row ${kind}${fresh ? ' new' : ''}"><span class="nw-ic">${ic(icon, 18)}</span>
      <div class="nw-main"><div class="nw-t">${text}${fresh ? ' <i class="st bad">جدید</i>' : ''}</div><div class="nw-s">${esc(sub)}</div></div>${call}
      <button type="button" class="nw-more" data-cw-menu="${esc(r.card.id)}" aria-label="گزینه‌های لینک">${ic('dots', 20)}</button></div>`;
  }
  function paint() {
    const rows = st.rows, live = rows.filter((r) => !r.revoked);
    const wants = [];
    live.forEach((r) => (r.wants || []).forEach((w) => wants.push({ r, w })));
    wants.sort((a, b) => String(b.w.at || '').localeCompare(String(a.w.at || '')));
    const views = live.filter((r) => r.opens > 0 && !(r.wants && r.wants.length));
    const idle = live.filter((r) => r.opens === 0 && !(r.wants && r.wants.length));
    const off = rows.filter((r) => r.revoked);
    const sec = (title, items) => (items.length ? `<div class="nw-h">${title}<em>${Utils.faDigits(items.length)}</em></div>${items.join('')}` : '');
    $('cw-summary').innerHTML = rows.length ? EXPLAIN_SHORT : '';
    $('cw-list').innerHTML = !rows.length ? EXPLAIN_EMPTY
      : sec('می‌خواهد ببیند', wants.map((x) => newsRow('want', x.r, x.w)))
        + sec('لینک را دیدند', views.map((r) => newsRow('view', r)))
        + sec('هنوز باز نشده', idle.map((r) => newsRow('idle', r)))
        + sec('غیرفعال', off.map((r) => newsRow('off', r)));
  }

  /* مدیریت یک لینک (پشت «⋯») */
  function openMenu(row) {
    const id = esc(row.card.id);
    const b = (attr, icon, label, cls) => `<button type="button" class="vr-b${cls ? ' ' + cls : ''}" ${attr}="${id}">${ic(icon, 15)}${label}</button>`;
    ctx.showSheet({
      title: 'لینک ملک',
      html: `<div class="oc-sub" style="margin-bottom:10px">${esc(row.listingTitle)} · ${esc(row.clientName || 'لینک عمومی')}</div>
        <div class="nw-menu">${b('data-cw-copy', 'link', 'کپی لینک', 'p')}${b('data-cw-wa', 'send', 'ارسال دوباره با واتساپ')}${b('data-cw-tg', 'send', 'تلگرام')}${b('data-cw-bale', 'send', 'بله')}
        ${row.card.clientId ? `<button type="button" class="vr-b" data-cw-client="${esc(row.card.clientId)}">${ic('folder')}پرونده‌ی مشتری</button>` : ''}
        ${b('data-cw-toggle', row.revoked ? 'play' : 'pause', row.revoked ? 'فعال‌سازی دوباره‌ی لینک' : 'غیرفعال کردن لینک (دیگر باز نمی‌شود)')}
        ${b('data-cw-del', 'trash', 'حذف لینک', 'd')}</div>`,
      onMount(body, close) { body.addEventListener('click', (e) => { const x = e.target.closest('button'); if (!x) return; if (!x.dataset.cwCopy) close(); return act(x.dataset); }); }
    });
  }
  async function onClick(e) {
    const m = e.target.closest('[data-cw-menu]');
    if (m) { const row = st.rows.find((r) => String(r.card.id) === String(m.dataset.cwMenu)); if (row) openMenu(row); }
  }
  async function act(d) {
    if (d.cwClient) { ctx.openClient(d.cwClient); return; }
    const id = d.cwCopy || d.cwWa || d.cwTg || d.cwBale || d.cwToggle || d.cwDel;
    const row = st.rows.find((r) => String(r.card.id) === String(id));
    if (!row) return;
    try {
      if (d.cwCopy) { ctx.showToast((await copyText(urlOf(row.card))) ? 'لینک کپی شد ✓' : 'کپی نشد', 'success'); return; }
      if (d.cwWa || d.cwTg || d.cwBale) {
        const cl = clientOf(row);
        const links = K.shareLinks({ clientName: row.clientName, listingTitle: row.listingTitle, body: row.listing ? K.bodyLines(row.listing) : null, advisor: [row.card.contactName, row.card.contactAgency].filter(Boolean).join(' · '), url: urlOf(row.card) }, cl && cl.phone);
        if (d.cwBale) { await shareBale(links.text); return; }
        window.open(d.cwWa ? links.wa : links.tg, '_blank', 'noopener');
        return;
      }
      if (d.cwToggle) {
        const revoke = !row.revoked;
        await Backend.revokeCard(row.card.id, revoke);
        row.revoked = revoke; row.card.revokedAt = revoke ? new Date().toISOString() : null; paint();
        ctx.showToast(revoke ? 'لینک غیرفعال شد؛ دیگر باز نمی‌شود' : 'لینک دوباره فعال شد', 'success'); return;
      }
      if (d.cwDel) {
        const ok = await ctx.showDialog({ title: 'حذف لینک', message: 'لینک و تاریخچه‌ی دیده‌شدنش حذف شود؟ لینک دیگر باز نمی‌شود.', buttons: [{ label: 'انصراف', value: false }, { label: 'حذف', value: true, kind: 'btn-danger' }] });
        if (!ok) return;
        await Backend.deleteCard(row.card.id);
        st.rows = st.rows.filter((r) => r !== row); paint(); ctx.showToast('حذف شد', 'success');
      }
    } catch (err) { ctx.showToast('خطا: ' + Backend.faErr(err), 'error'); }
  }

  /* ---------- «ارسال به مشتری»: ساخت لینک و فرستادن (از جزئیات فایل، پرونده‌ی مشتری، «مشتری الان می‌خواهد»)
     opts.clientId → برای همان مشتری و اگر نام/شماره‌ی خودت قبلاً ثبت شده، با یک لمس ساخته می‌شود.
     opts.onText   → دکمه‌ی «به‌جای لینک، فقط متن پیام» ---------- */
  async function openCreate(listing, opts) {
    opts = opts || {};
    if (!Backend.isActive()) { ctx.showToast('برای ارسال لینک باید وارد حساب شوی.', 'error'); return; }
    let clients = [], notes = [], saved = {}, rc = {};
    try {
      [clients, notes, saved, rc] = await Promise.all([Backend.getClients(), Backend.getClientNotesIndex(), Backend.getSetting('card_contact', {}).catch(() => ({})), Backend.getSetting('rc_settings', {}).catch(() => ({}))]);
    } catch (err) { /* بدون فهرست مشتری هم می‌شود لینک عمومی ساخت */ }
    saved = saved || {}; rc = rc || {}; clients = clients || []; notes = notes || [];
    const title = L.TYPES[listing.type].label + ' · ' + listing.area;
    const hasContact = !!(saved.name && saved.phone);
    const preClient = opts.clientId !== undefined && opts.clientId !== null && opts.clientId !== '' ? String(opts.clientId) : null;
    const auto = hasContact && (preClient !== null || !clients.length);
    ctx.showSheet({
      title: 'ارسال به مشتری',
      html: `<div id="cc-form">
        <div class="oc-sub" style="margin-bottom:8px">${esc(title)} — مشتری فقط مشخصات کلی را می‌بیند؛ نشانی و اطلاعات مالک هرگز نمایش داده نمی‌شود.</div>
        <div class="set-row" id="cc-clientbox"${clients.length && preClient === null ? '' : ' hidden'}><label>برای کدام مشتری؟ (اختیاری؛ تا بدانی چه کسی دیده)</label>
          <div id="cc-clients" class="chip-row" style="margin:0 0 8px;flex-wrap:wrap"></div>
          <input type="search" id="cc-search" placeholder="جستجوی مشتری" autocomplete="off" style="width:100%"></div>
        <details class="cc-note-d"><summary>افزودن پیام کوتاه برای مشتری (اختیاری)</summary><textarea id="cc-note" rows="3" style="width:100%;resize:vertical" placeholder="مثلاً: نور و موقعیتش را حتماً ببین"></textarea></details>
        <div id="cc-who" class="cc-who"${hasContact ? '' : ' hidden'}><span>با نام <b>${esc(saved.name || '')}</b> · ${esc(Utils.faText ? Utils.faText(saved.phone || '') : saved.phone || '')}</span><button type="button" class="vr-b" id="cc-edit">تغییر</button></div>
        <div id="cc-contact"${hasContact ? ' hidden' : ''}>
          <div class="info-note" style="margin:6px 0">فقط یک‌بار لازم است؛ مشتری با این نام و شماره می‌تواند به تو زنگ بزند.</div>
          <div class="set-row"><label>نام شما *</label><input type="text" id="cc-name" autocomplete="off" value="${esc(saved.name || '')}"></div>
          <div class="set-row"><label>شماره‌ی تماس شما *</label><input type="text" id="cc-phone" inputmode="tel" autocomplete="off" value="${esc(saved.phone || '')}"></div>
          <div class="set-row"><label>نام املاک (اختیاری)</label><input type="text" id="cc-agency" autocomplete="off" placeholder="مثلاً: املاک ..." value="${esc(saved.agency || rc.agency || '')}"></div></div>
        <button type="button" class="btn btn-primary" id="cc-create">ساخت لینک و ارسال</button>
        ${opts.onText ? '<button type="button" class="btn btn-ghost cc-textonly" id="cc-text">به‌جای لینک، فقط متن پیام</button>' : ''}</div>
        <div id="cc-result" style="display:none">
          <div class="info-note" style="margin:6px 0">لینک ساخته شد ✓ برای مشتری بفرست. هر وقت مشتری لینک را باز کند، در «خبر مشتری‌ها» می‌بینی.</div>
          <div id="cc-url" class="oc-sub" style="direction:ltr;text-align:left;word-break:break-all;margin:8px 0"></div>
          <div class="btn-row"><button type="button" class="btn btn-primary" id="cc-wa">💬 واتساپ</button><button type="button" class="btn btn-ghost" id="cc-copy">📋 کپی لینک</button></div>
          <div class="btn-row" style="margin-top:8px"><button type="button" class="btn btn-ghost" id="cc-tg">✈️ تلگرام</button><button type="button" class="btn btn-ghost" id="cc-bale">💬 بله</button></div></div>`,
      onMount(body, close) {
        const q = (s) => body.querySelector(s);
        let sel = preClient, search = '';
        const paintClients = () => {
          const list = search.trim() ? Q.searchClients(clients, search, 6) : Q.recentClients(clients, notes, 6);
          const cur = clients.find((c) => String(c.id) === String(sel));
          const shown = cur && !list.some((c) => String(c.id) === String(cur.id)) ? [cur].concat(list) : list;
          q('#cc-clients').innerHTML = `<button type="button" class="chip${sel === null ? ' active' : ''}" data-cc-client="none">🌐 لینک عمومی</button>` +
            shown.map((c) => `<button type="button" class="chip${String(c.id) === String(sel) ? ' active' : ''}" data-cc-client="${esc(c.id)}">${esc(c.name)}</button>`).join('');
        };
        q('#cc-clients').onclick = (e) => { const b = e.target.closest('[data-cc-client]'); if (b) { sel = b.dataset.ccClient === 'none' ? null : b.dataset.ccClient; paintClients(); } };
        q('#cc-search').oninput = () => { search = q('#cc-search').value; paintClients(); };
        paintClients();
        q('#cc-edit').onclick = () => { q('#cc-contact').hidden = false; q('#cc-who').hidden = true; };
        if (q('#cc-text')) q('#cc-text').onclick = () => { close(); opts.onText(); };
        const create = async () => {
          const btn = q('#cc-create');
          try {
            const v = K.validateCard({ listingId: listing.id, clientId: sel, note: q('#cc-note').value, contactName: q('#cc-name').value, contactAgency: q('#cc-agency').value, contactPhone: q('#cc-phone').value });
            btn.disabled = true;
            const row = await Backend.createCard(v);
            Backend.setSetting('card_contact', { name: v.contactName || '', agency: v.contactAgency || '', phone: v.contactPhone }).catch(() => {});
            const cl = clients.find((c) => String(c.id) === String(sel));
            const url = K.cardUrl(ctx.baseHref(), row.token);
            const links = K.shareLinks({ clientName: cl ? cl.name : '', listingTitle: title, body: K.bodyLines(listing), advisor: [v.contactName, v.contactAgency].filter(Boolean).join(' · '), url }, cl && cl.phone);
            q('#cc-form').style.display = 'none'; q('#cc-result').style.display = '';
            q('#cc-url').textContent = K.shortLabel(url);
            q('#cc-copy').onclick = async () => ctx.showToast((await copyText(url)) ? 'لینک کپی شد ✓' : 'کپی نشد', 'success');
            q('#cc-wa').onclick = () => window.open(links.wa, '_blank', 'noopener');
            q('#cc-tg').onclick = () => window.open(links.tg, '_blank', 'noopener');
            q('#cc-bale').onclick = () => shareBale(links.text);
          } catch (err) { btn.disabled = false; q('#cc-form').style.display = ''; q('#cc-contact').hidden = false; q('#cc-who').hidden = true; ctx.showToast(err && err.userFacing ? err.message : 'خطا: ' + Backend.faErr(err), 'error'); }
        };
        q('#cc-create').onclick = create;
        if (auto) create();   // مشتری مشخص (یا بدون فهرست مشتری) و نام/شماره‌ی ثبت‌شده: بدون هیچ سؤالی
      }
    });
  }

  return { init, render, openCreate };
})();
