'use strict';
/* ============================================================
   فایل‌های ملکی — منطق خالص (بدون DOM/دیتابیس؛ قابل تست در Node)
   ============================================================ */
const ListingsCore = (() => {
  const U = (typeof Utils !== 'undefined') ? Utils : require('./utils.js');
  const CC = (typeof ClientsCore !== 'undefined') ? ClientsCore : require('./clients-core.js');

  /* «رهن» و «اجاره» یکی شده‌اند: نوع واحد rent با برچسب «رهن و اجاره». کلید mortgage فقط برای داده‌ی قدیمی می‌ماند (در رابط دیده نمی‌شود) */
  const TYPES = { sale: { label: 'فروش', icon: '🏷️' }, rent: { label: 'رهن و اجاره', icon: '🏠' }, mortgage: { label: 'رهن و اجاره', icon: '🏠' } };
  const TYPE_KEYS = ['sale', 'rent'];
  const normType = (t) => (t === 'mortgage' ? 'rent' : t);
  const STATUSES = { active: 'فعال', reserved: 'رزرو', closed: 'بسته‌شده' };
  const INTENT_TO_TYPE = { buy: 'sale', mortgage: 'rent', rent: 'rent' };
  const bad = (m) => Object.assign(new Error(m), { userFacing: true });

  const floorText = (f) => (f === null || f === undefined) ? '' : (f === 0 ? 'همکف' : f < 0 ? 'زیرزمین' : 'طبقه ' + U.faDigits(f));

  /* ورودی فرم → ردیف تمیز؛ خطا با throw (userFacing) */
  function validateListing(f) {
    f = Object.assign({}, f, { type: normType(f.type) });
    if (!TYPES[f.type]) throw bad('نوع فایل را انتخاب کن.');
    const area = String(f.area || '').trim();
    if (!area) throw bad('محله را وارد کن.');
    const num = (v, lo, hi, label) => {
      if (v === '' || v == null) return null;
      const n = Math.round(Number(v));
      if (!isFinite(n) || n < lo || n > hi) throw bad(label + ' معتبر نیست.');
      return n;
    };
    const money = (v, label) => { if (v === '' || v == null) return null; const n = Math.round(Number(v)); if (!isFinite(n) || n < 0) throw bad(label + ' معتبر نیست.'); return n; };
    const row = {
      type: f.type, area, size: num(f.size, 1, 20000, 'متراژ'), floor: num(f.floor, -3, 100, 'طبقه'), age: num(f.age, 0, 200, 'سن بنا'),
      price: f.type === 'sale' ? money(f.price, 'قیمت') : null,
      deposit: f.type === 'sale' ? null : money(f.deposit, 'ودیعه'),
      rentMonthly: f.type === 'sale' ? null : money(f.rentMonthly, 'اجاره'),
      features: String(f.features || '').trim() || null,
      ownerName: String(f.ownerName || '').trim() || null,
      ownerPhone: CC.normalizePhone(f.ownerPhone) || null,
      address: String(f.address || '').trim() || null
    };
    row.collabOpen = f.collabOpen === true;
    row.collabSharePct = null;
    if (row.collabOpen) {
      row.collabSharePct = num(f.collabSharePct, 1, 99, 'درصد سهم');
      if (row.collabSharePct === null) throw bad('درصد سهم همکار را وارد کن.');
    }
    if (row.size === null) throw bad('متراژ را وارد کن.');
    if (row.type === 'sale' && row.price === null) throw bad('قیمت فروش را وارد کن.');
    if (row.type !== 'sale' && row.deposit === null && row.rentMonthly === null) throw bad('رهن یا اجاره را وارد کن.');
    if (row.ownerPhone && !CC.isMobile(row.ownerPhone) && row.ownerPhone.length < 7) throw bad('شماره‌ی مالک معتبر نیست.');
    return row;
  }

  const areaKey = (s) => U.norm(String(s || '')).replace(/\s+/g, '');
  const within = (a, b, pct) => a != null && b != null && Math.abs(a - b) <= Math.max(a, b) * pct;

  /* فایل تکراری: همان نوع و محله، متراژ نزدیک، و قیمت نزدیک */
  function isSimilar(a, b) {
    if (!a || !b || a.type !== b.type) return false;
    const ka = areaKey(a.area), kb = areaKey(b.area);
    if (!ka || !kb || !(ka.includes(kb) || kb.includes(ka))) return false;
    if (a.size == null || b.size == null || Math.abs(a.size - b.size) > 3) return false;
    if (a.floor != null && b.floor != null && a.floor !== b.floor) return false;
    if (a.type === 'sale') return a.price == null || b.price == null || within(a.price, b.price, 0.05);
    const dep = a.deposit == null || b.deposit == null || within(a.deposit, b.deposit, 0.05);
    const rent = a.rentMonthly == null || b.rentMonthly == null || within(a.rentMonthly, b.rentMonthly, 0.05);
    return dep && rent;
  }
  const findSimilar = (list, row, ignoreId) => (list || []).find((l) => l.id !== ignoreId && isSimilar(l, row)) || null;

  /* ---------- محله: جداکردن چند محله، یکسان‌سازی املا، و «محله‌ی نزدیک» ---------- */
  const GENERIC = new Set(['شرق', 'غرب', 'شمال', 'شمالی', 'جنوب', 'جنوبی', 'میدان', 'خیابان', 'بلوار', 'محله', 'کوچه', 'فاز', 'نبش', 'شهرک', 'منطقه', 'بالا', 'پایین']);
  const splitAreas = (s) => String(s || '').split(/[،,;؛\n/\\|]+|\sو\s/).map((x) => U.norm(x)).filter((x) => x.replace(/\s/g, '').length >= 2);
  const tokens = (p) => p.split(' ').filter((t) => t.length >= 3 && !GENERIC.has(t));
  /* خروجی: { rel: 'unspecified' | 'exact' | 'near' | 'none', want, part } */
  function areaRel(listingArea, wantedStr) {
    const wants = splitAreas(wantedStr);
    if (!wants.length) return { rel: 'unspecified' };
    const parts = splitAreas(listingArea);
    let near = null;
    for (const w of wants) {
      for (const p of parts) {
        const kw = w.replace(/\s/g, ''), kp = p.replace(/\s/g, '');
        if (kp.includes(kw) || kw.includes(kp)) return { rel: 'exact', want: w, part: p };
        if (!near) { const tp = new Set(tokens(p)); if (tokens(w).some((t) => tp.has(t))) near = { rel: 'near', want: w, part: p }; }
      }
    }
    return near || { rel: 'none' };
  }

  /* ---------- تطبیق فایل و مشتری (دقیق، با دلیل) ----------
     level: 'match' (مناسب) | 'near' (نزدیک به مناسب؛ ۱ یا ۲ اختلاف کوچک با دلیل روشن در misses) | 'none'
     بودجه: تا ۱۰٪ بالاتر = مناسب با هشدار؛ تا ۳۰٪ بالاتر = نزدیک. متراژ: تا ۱۰٪ کمتر از حداقل = نزدیک. محله‌ی هم‌ریشه = نزدیک. */
  const BUDGET_WARN = 1.1, BUDGET_NEAR = 1.3, SIZE_NEAR = 0.9;
  const pct = (have, want) => Math.round((have / want - 1) * 100);
  function matchDetail(l, c) {
    const none = { level: 'none', ok: false, score: 0, reasons: [], warns: [], misses: [] };
    if (!l || !c || l.status !== 'active') return none;
    if (c.stage === 'won' || c.stage === 'lost') return none;
    if (INTENT_TO_TYPE[c.intent] !== normType(l.type)) return none;
    let score = 0, dead = false; const reasons = [], warns = [], misses = [];
    const aboutSize = c.sizeAbout || (c.minSize && c.maxSize ? Math.round((c.minSize + c.maxSize) / 2) : null);   // مشتری ذخیره‌شده با بازه → نزدیکی به وسط بازه
    const money = (have, want, lab, okText) => {
      if (!want || have == null) return;
      if (have <= want) { score += 2; reasons.push(okText); return; }
      const r = have / want, d = have - want;
      if (r <= BUDGET_WARN) { score += 1; warns.push((lab ? lab + ' ' : '') + CC.fmtShort(d) + ' بالاتر از بودجه'); }
      else if (r <= BUDGET_NEAR) misses.push((lab || 'قیمت') + ' ' + U.faDigits(pct(have, want)) + '٪ بالاتر از بودجه‌ی مشتری (' + CC.fmtShort(have) + ' در برابر ' + CC.fmtShort(want) + ')');
      else dead = true;
    };
    if (normType(l.type) === 'sale') money(l.price, c.budgetMax, '', 'در بودجه');
    else { money(l.deposit, c.budgetMax, 'رهن', 'رهن در بودجه'); money(l.rentMonthly, c.rentMax, 'اجاره', 'اجاره در بودجه'); }
    const ar = areaRel(l.area, c.areas);
    if (ar.rel === 'exact') { score += 2; reasons.push('محله‌ی دلخواه'); }
    else if (ar.rel === 'near') misses.push('محله‌ی نزدیک: «' + ar.part + '» (مشتری: «' + ar.want + '»)');
    else if (ar.rel === 'none') dead = true;
    if (c.minSize && l.size != null) {
      if (l.size >= c.minSize) { score += 1; reasons.push('متراژ کافی'); }
      else if (l.size >= c.minSize * SIZE_NEAR) misses.push(U.faDigits(c.minSize - l.size) + ' متر کمتر از حداقل متراژ مشتری (' + U.faDigits(c.minSize) + ')');
      else dead = true;
    }
    if (c.maxSize && l.size != null && l.size > c.maxSize) {
      if (l.size <= c.maxSize * 1.1) misses.push(U.faDigits(l.size - c.maxSize) + ' متر بیشتر از متراژ خواسته‌شده (' + U.faDigits(c.maxSize) + ')');
      else dead = true;
    }
    if (aboutSize && l.size != null && !dead) {      // هرچه به متراژ خواسته‌شده نزدیک‌تر، بالاتر
      score += Math.max(0, 1 - Math.abs(l.size - aboutSize) / aboutSize);
      if (l.size >= c.minSize && l.size <= c.maxSize) { reasons.length && reasons[reasons.length - 1] === 'متراژ کافی' && reasons.pop(); reasons.push('متراژ نزدیک'); }
    }
    if (dead || misses.length > 2) return none;
    const level = misses.length ? 'near' : 'match';
    return { level, ok: level === 'match', score: score - misses.length * 2, reasons, warns, misses };
  }
  const matchScore = (l, c) => matchDetail(l, c);

  const bySc = (a, b) => b.m.score - a.m.score;
  function matchClientsForListing(l, clients) {
    return (clients || []).map((c) => ({ client: c, m: matchDetail(l, c) })).filter((x) => x.m.level === 'match').sort(bySc);
  }
  function nearClientsForListing(l, clients) {
    return (clients || []).map((c) => ({ client: c, m: matchDetail(l, c) })).filter((x) => x.m.level === 'near').sort(bySc);
  }
  function matchListingsForClient(c, listings) {
    return (listings || []).map((l) => ({ listing: l, m: matchDetail(l, c) })).filter((x) => x.m.level === 'match').sort(bySc);
  }
  function nearListingsForClient(c, listings) {
    return (listings || []).map((l) => ({ listing: l, m: matchDetail(l, c) })).filter((x) => x.m.level === 'near').sort(bySc);
  }

  /* ---------- «چرا پیدا نشد؟» ---------- */
  const typeLabel = (t) => (normType(t) === 'sale' ? 'خرید' : 'رهن و اجاره');
  function explainNoClients(l, clients) {
    const act = (clients || []).filter((c) => c.stage !== 'won' && c.stage !== 'lost');
    if (!act.length) return ['هنوز مشتری فعالی ثبت نکرده‌ای.'];
    const same = act.filter((c) => INTENT_TO_TYPE[c.intent] === normType(l.type));
    if (!same.length) return ['هیچ مشتری فعالِ «' + typeLabel(l.type) + '» نداری.'];
    let nb = 0, na = 0, ns = 0, nl = 0, maxB = 0; const wantMins = [];
    const sale = normType(l.type) === 'sale';
    same.forEach((c) => {
      const have = sale ? l.price : l.deposit;
      if (c.budgetMax && have != null && have > c.budgetMax * BUDGET_NEAR) { nb++; maxB = Math.max(maxB, c.budgetMax); }
      else if (!sale && c.rentMax && l.rentMonthly != null && l.rentMonthly > c.rentMax * BUDGET_NEAR) nb++;
      if (areaRel(l.area, c.areas).rel === 'none') na++;
      if (c.minSize && l.size != null && l.size < c.minSize * SIZE_NEAR) { ns++; wantMins.push(c.minSize); }
      if (c.maxSize && l.size != null && l.size > c.maxSize * 1.1) nl++;
    });
    const out = ['از ' + U.faDigits(same.length) + ' مشتریِ «' + typeLabel(l.type) + '»:'];
    if (nb) out.push(U.faDigits(nb) + ' نفر بودجه‌ی خیلی کمتری ' + (nb === 1 ? 'دارد' : 'دارند') + (maxB ? ' (بیشترین بودجه‌ی آن‌ها ' + CC.fmtShort(maxB) + '، ' + (sale ? 'قیمت' : 'رهن') + ' فایل ' + CC.fmtShort(sale ? l.price : l.deposit) + ')' : '') + '.');
    if (na) out.push(U.faDigits(na) + ' نفر محله‌ی دیگری ' + (na === 1 ? 'می‌خواهد.' : 'می‌خواهند.'));
    if (ns) out.push(U.faDigits(ns) + ' نفر متراژ بیشتری ' + (ns === 1 ? 'می‌خواهد' : 'می‌خواهند') + ' (از ' + U.faDigits(Math.min(...wantMins)) + (Math.max(...wantMins) > Math.min(...wantMins) ? ' تا ' + U.faDigits(Math.max(...wantMins)) : '') + ' متر؛ این فایل ' + U.faDigits(l.size) + ').');
    if (nl) out.push(U.faDigits(nl) + ' نفر متراژ کمتری ' + (nl === 1 ? 'می‌خواهد.' : 'می‌خواهند.'));
    if (out.length === 1) out.push('معیارهای مشتری‌ها با این فایل نمی‌خواند.');
    return out;
  }
  function explainNoListings(c, listings) {
    const act = (listings || []).filter((l) => l.status === 'active');
    if (!act.length) return ['هنوز فایل فعالی ثبت نکرده‌ای.'];
    const same = act.filter((l) => normType(l.type) === INTENT_TO_TYPE[c.intent]);
    if (!same.length) return ['فایل فعالِ «' + typeLabel(INTENT_TO_TYPE[c.intent]) + '» نداری.'];
    const out = [];
    const inArea = same.filter((l) => { const r = areaRel(l.area, c.areas).rel; return r === 'exact' || r === 'unspecified'; });
    if (!inArea.length) {
      const names = Array.from(new Set(same.reduce((a, l) => a.concat(String(l.area).split(/[،,;؛\n/]+/).map((x) => x.trim()).filter(Boolean)), []))).slice(0, 5).join('، ');
      out.push('در «' + String(c.areas || '').trim() + '» فایلی نداری. محله‌های فایل‌هایت: ' + names + '.');
      return out;
    }
    const sale = INTENT_TO_TYPE[c.intent] === 'sale';
    const key = (l) => (sale ? l.price : l.deposit);
    const priced = inArea.filter((l) => key(l) != null).sort((a, b) => key(a) - key(b));
    if (c.budgetMax && priced.length && key(priced[0]) > c.budgetMax * BUDGET_NEAR) out.push('ارزان‌ترین فایل آن محله ' + CC.fmtShort(key(priced[0])) + ' است؛ بودجه‌ی مشتری ' + CC.fmtShort(c.budgetMax) + '.');
    const sized = inArea.filter((l) => l.size != null).sort((a, b) => b.size - a.size);
    if (c.minSize && sized.length && sized[0].size < c.minSize * SIZE_NEAR) out.push('بزرگ‌ترین فایل آن محله ' + U.faDigits(sized[0].size) + ' متر است؛ مشتری حداقل ' + U.faDigits(c.minSize) + ' متر می‌خواهد.');
    if (!out.length) out.push('فایل‌های آن محله با ترکیب بودجه و متراژ مشتری نمی‌خواند.');
    return out;
  }

  function priceText(l) {
    if (l.type === 'sale') return l.price != null ? 'قیمت: ' + CC.fmtShort(l.price) + ' تومان' : '';
    const p = [];
    if (l.deposit != null) p.push('رهن: ' + CC.fmtShort(l.deposit) + ' تومان');
    if (l.rentMonthly != null) p.push('اجاره: ' + CC.fmtShort(l.rentMonthly) + ' تومان');
    return p.join(' | ');
  }
  function specText(l) {
    return [l.size != null ? U.faDigits(l.size) + ' متر' : '', floorText(l.floor), l.age != null ? U.faDigits(l.age) + ' ساله' : ''].filter(Boolean).join(' | ');
  }

  /* پیام آماده برای هر سطح. سطح ۳ فقط آدرس دارد؛ شماره/نام مالک هرگز در پیام نمی‌آید. */
  function buildMessage(level, l) {
    const head = TYPES[l.type].icon + ' ' + TYPES[l.type].label + ' ملک در ' + l.area;
    const lines = [head, specText(l), priceText(l)].filter(Boolean);
    if (level >= 2 && l.features) lines.push('ویژگی‌ها: ' + l.features);
    if (level >= 3) lines.push(l.address ? '📍 آدرس: ' + l.address : '📍 آدرس دقیق را هنگام هماهنگی بازدید می‌دهم.');
    if (level < 3) lines.push('برای اطلاعات بیشتر و هماهنگی بازدید پیام بدهید.');
    return lines.join('\n');
  }

  function sortListings(list) {
    const rank = { active: 0, reserved: 1, closed: 2 };
    return (list || []).slice().sort((a, b) => (rank[a.status] - rank[b.status]) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }
  function matchesQuery(l, q) {
    /* کد رهگیری آگهی (مثل Y-124) مستقیم همان فایل را پیدا می‌کند */
    const code = /^\s*y[-\s]?(\d{1,12})\s*$/i.exec(U.toLatinDigits(String(q || '')));
    if (code) return String(l.id) === code[1];
    const n = U.norm(q || ''); if (!n) return true;
    return U.norm([l.area, l.features, l.ownerName, l.address].join(' ')).includes(n);
  }

  const collabShareText = (pct) => pct ? 'سهم همکار: ' + U.faDigits(pct) + '٪' : '';
  /* لیست مشترک: فیلتر نوع (all = همه) و جستجو */
  function filterCollab(list, type, q) {
    return (list || []).filter((l) => (!type || type === 'all' || l.type === type) && matchesQuery(l, q));
  }

  const COLLAB_STATUS = { requested: 'منتظر پاسخ', accepted: 'تأیید شده', rejected: 'رد شده', done: 'انجام شد', cancelled: 'لغو شد' };
  const normDigits = (s) => String(s || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  /* مشخصات مشتری برای درخواست همکاری: بدون شماره تماس */
  function validateCollabRequest(text) {
    const s = String(text || '').trim();
    if (s.length < 3) throw bad('مشخصات مشتری را بنویس (بودجه، محله، زمان خرید).');
    if (s.length > 500) throw bad('مشخصات مشتری حداکثر ۵۰۰ حرف باشد.');
    const n = normDigits(s).replace(/(\d)[\s.\-،,]+(?=\d)/g, '$1');
    if (/(^|\D)(0|\+?98)9\d{9}(\D|$)/.test(n) || /(^|\D)0\d{10}(\D|$)/.test(n)) throw bad('شماره یا اطلاعات تماس مشتری را ننویس.');
    return s;
  }
  function validateCollabContact(text) {
    const s = String(text || '').trim();
    if (s.length > 200) throw bad('راه تماس حداکثر ۲۰۰ حرف باشد.');
    return s || null;
  }
  /* تعداد درخواست‌های بی‌پاسخ برای صاحب فایل */
  const collabPendingCount = (mine) => (mine || []).filter((c) => c.role === 'owner' && c.status === 'requested').length;
  /* آیا برای این فایل درخواست فعالی (منتظر یا تأییدشده) دارم؟ */
  const hasActiveCollab = (mine, listingId) => (mine || []).some((c) => c.role === 'advisor' && String(c.listingId) === String(listingId) && (c.status === 'requested' || c.status === 'accepted'));

  /* سهم‌ها: درصد = سهم مشاور مشتری‌دار؛ بقیه برای صاحب فایل */
  function splitCommission(total, pct) {
    if (total == null || pct == null || !isFinite(total) || !isFinite(pct)) return null;
    const advisor = Math.round(total * pct / 100);
    return { advisor, owner: total - advisor };
  }
  /* ورودی میلیون تومان → تومان؛ خالی = null */
  function validateCommission(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;
    const n = CC.parseDecimal(raw);
    if (isNaN(n) || n < 0 || n > 1e6) throw bad('مبلغ کمیسیون معتبر نیست.');
    return Math.round(n * 1e6);
  }
  function ratingText(avg, count) {
    if (!count) return 'بدون امتیاز';
    return '⭐ ' + Number(avg).toFixed(1).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace('.', '٫') + ' (' + U.faDigits(count) + ' نظر)';
  }

  return { splitCommission, validateCommission, ratingText, COLLAB_STATUS, validateCollabRequest, validateCollabContact, collabPendingCount, hasActiveCollab, collabShareText, filterCollab, TYPES, TYPE_KEYS, normType, STATUSES, INTENT_TO_TYPE, floorText, validateListing, isSimilar, findSimilar, matchScore, matchDetail, areaRel, matchClientsForListing, nearClientsForListing, matchListingsForClient, nearListingsForClient, explainNoClients, explainNoListings, priceText, specText, buildMessage, sortListings, matchesQuery };
})();

if (typeof globalThis !== 'undefined') globalThis.ListingsCore = ListingsCore;
if (typeof module !== 'undefined' && module.exports) module.exports = ListingsCore;
