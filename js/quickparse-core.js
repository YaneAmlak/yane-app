'use strict';
/* ============================================================
   «مشتری الان می‌خواهد» و ثبت سریع — منطق خالص (بدون DOM)
   parse(text, opts)  : متن/صدای فارسی → { type, areas, size, floor, age, price, deposit, rent, features, phone, name }
   (جستجوی فایل‌ها با همان موتور ListingsCore.matchDetail انجام می‌شود)
   ============================================================ */
const QuickParse = (() => {
  const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
  const faDigits = (s) => String(s).replace(/\d/g, (d) => FA[d]).replace(/\./g, '٫');

  /* ---------- نرمال‌سازی ---------- */
  function normalize(s) {
    let t = String(s == null ? '' : s)
      .replace(/[۰-۹]/g, (d) => FA.indexOf(d)).replace(/[٠-٩]/g, (d) => AR.indexOf(d))
      .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ۀ/g, 'ه')
      .replace(/[\u200c\u200f\u200e]/g, ' ')
      .replace(/[٫]/g, '.').replace(/٬/g, ',')
      .replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
    return t.replace(/\s+/g, ' ').trim();
  }

  /* ---------- عدد حرفی → رقم (برای صدا) ---------- */
  const UNITS = { صفر: 0, یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, شیش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10, یازده: 11, دوازده: 12, سیزده: 13, چهارده: 14, پانزده: 15, شانزده: 16, هفده: 17, هجده: 18, نوزده: 19 };
  const TENS = { بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, هفتاد: 70, هشتاد: 80, نود: 90 };
  const HUND = { صد: 100, یکصد: 100, دویست: 200, سیصد: 300, چهارصد: 400, پانصد: 500, ششصد: 600, هفتصد: 700, هشتصد: 800, نهصد: 900 };
  const wordVal = (w) => (w in UNITS ? UNITS[w] : w in TENS ? TENS[w] : w in HUND ? HUND[w] : w === 'نیم' ? 0.5 : null);

  function wordsToDigits(text) {
    const tk = text.split(' '), out = [];
    for (let i = 0; i < tk.length; i++) {
      let v = wordVal(tk[i]);
      if (v === null || (tk[i] === 'نیم' && false)) { out.push(tk[i]); continue; }
      // «یک» و «نه» اگر تنها و بدون واحد بعدی‌اند، همچنان عدد حساب می‌شوند (بی‌ضرر)
      let sum = v, j = i + 1;
      while (j < tk.length) {
        if (wordVal(tk[j]) !== null) { sum += wordVal(tk[j]); j++; continue; }
        if (tk[j] === 'و' && j + 1 < tk.length && wordVal(tk[j + 1]) !== null) { sum += wordVal(tk[j + 1]); j += 2; continue; }
        break;
      }
      out.push(String(sum)); i = j - 1;
    }
    return out.join(' ');
  }

  /* ---------- گزینه‌های لمسیِ فرم فایل (در همان ستون «ویژگی‌ها» به‌صورت متن ذخیره می‌شوند؛ نیازی به اسکیوال نیست) ---------- */
  const OPTION_GROUPS = [
    { key: 'bedrooms', title: 'تعداد خواب', single: true, items: [{ v: '۱ خواب', t: '۱' }, { v: '۲ خواب', t: '۲' }, { v: '۳ خواب', t: '۳' }, { v: '۴ خواب و بیشتر', t: '۴ و بیشتر' }] },
    { key: 'amenities', title: 'امکانات (چند مورد)', single: false, items: [{ v: 'پارکینگ', t: 'پارکینگ' }, { v: 'انباری', t: 'انباری' }, { v: 'آسانسور', t: 'آسانسور' }, { v: 'بالکن', t: 'بالکن' }] },
    { key: 'floor', title: 'کف', single: true, items: [{ v: 'کف سرامیک', t: 'سرامیک' }, { v: 'کف پارکت', t: 'پارکت' }, { v: 'کف موزاییک', t: 'موزاییک' }, { v: 'کف سنگ', t: 'سنگ' }] },
    { key: 'cabinet', title: 'کابینت', single: true, items: [{ v: 'کابینت ام‌دی‌اف', t: 'ام‌دی‌اف' }, { v: 'کابینت ممبران', t: 'ممبران' }, { v: 'کابینت هایگلاس', t: 'هایگلاس' }, { v: 'کابینت چوب', t: 'چوب' }, { v: 'بدون کابینت', t: 'ندارد' }] },
    { key: 'bath', title: 'سرویس بهداشتی', single: true, items: [{ v: 'سرویس ایرانی', t: 'ایرانی' }, { v: 'سرویس فرنگی', t: 'فرنگی' }, { v: 'سرویس ایرانی و فرنگی', t: 'هر دو' }] },
    { key: 'hvac', title: 'گرمایش و سرمایش (چند مورد)', single: false, items: [{ v: 'پکیج و رادیاتور', t: 'پکیج و رادیاتور' }, { v: 'کولر گازی', t: 'کولر گازی' }, { v: 'کولر آبی', t: 'کولر آبی' }] }
  ];
  const groupOf = (v) => OPTION_GROUPS.find((g) => g.items.some((i) => i.v === v));
  const DETECT = [
    [/(\d)\s*خواب(?:ه)?/, (m) => (Number(m[1]) >= 4 ? '۴ خواب و بیشتر' : faDigits(m[1]) + ' خواب')],
    [/پارکینگ/, 'پارکینگ'], [/انباری/, 'انباری'], [/آسانسور/, 'آسانسور'], [/بالکن|تراس/, 'بالکن'],
    [/کف\s*سرامیک|سرامیک/, 'کف سرامیک'], [/کف\s*پارکت|پارکت/, 'کف پارکت'], [/کف\s*موزاییک|موزاییک/, 'کف موزاییک'], [/کف\s*سنگ/, 'کف سنگ'],
    [/ممبران|ممبرین|membrane/i, 'کابینت ممبران'], [/ام\s*دی\s*اف|mdf/i, 'کابینت ام‌دی‌اف'], [/های\s*گلاس|هایگلاس/, 'کابینت هایگلاس'], [/کابینت\s*چوب/, 'کابینت چوب'], [/بدون\s*کابینت|کابینت\s*ندارد/, 'بدون کابینت'],
    [/سرویس\s*ایرانی\s*و\s*فرنگی|هر\s*دو\s*سرویس/, 'سرویس ایرانی و فرنگی'], [/سرویس\s*ایرانی/, 'سرویس ایرانی'], [/سرویس\s*فرنگی/, 'سرویس فرنگی'],
    [/پکیج|رادیاتور/, 'پکیج و رادیاتور'], [/کولر\s*گازی|اسپلیت/, 'کولر گازی'], [/کولر\s*آبی/, 'کولر آبی']
  ];
  const FEATURES = ['نوساز', 'بازسازی شده', 'بازسازی', 'لابی', 'سونا', 'استخر', 'روف گاردن'];
  function packFeatures(options, note) { return (options || []).concat(note && String(note).trim() ? [String(note).trim()] : []).filter(Boolean).join('، '); }
  function unpackFeatures(str) {
    const known = new Map(); OPTION_GROUPS.forEach((g) => g.items.forEach((i) => known.set(normalize(i.v), i.v)));
    const options = [], rest = [];
    String(str || '').split(/[،,\n]+/).map((x) => x.trim()).filter(Boolean).forEach((tk) => { const k = known.get(normalize(tk)); if (k && !options.includes(k)) options.push(k); else if (!k) rest.push(tk); });
    return { options, note: rest.join('، ') };
  }
  const STOP = new Set(('مشتری میخواد می خواد میخواهد می خواهد دنبال به دنبال یه یک آپارتمان خونه ملک ویلا تا حدود حدودا حداکثر حداقل از با در برای خرید فروش بفروش رهن رهنی اجاره اجاره ای متر متری مترمربع میلیارد میلیون تومان تومن و طبقه ساله بودجه بودجش قیمت نیاز داره دارد هست من ما فایل آقای خانم مالک اسم شماره تلفن موبایل زیر بالای کمتر بیشتر اطراف نزدیک همکف بدون دارای کف کابینت سرویس خواب خوابه حدودی هم یا که را رو'.split(' ')));
  const toVal = { میلیارد: 1e9, میلیون: 1e6, تومان: 1, تومن: 1, هزار: 1e3 };

  /* ---------- تجزیه ---------- */
  function parse(raw, opts) {
    const o = opts || {};
    let t = normalize(raw).replace(/(\d+(?:\.\d+)?)\s*و\s*نیم/g, (m, n) => String(Number(n) + 0.5));
    t = wordsToDigits(t);
    const res = { type: 'sale', areas: [], size: null, sizeMode: 'about', floor: null, age: null, price: null, deposit: null, rent: null, features: [], options: [], phone: '', name: '' };
    if (!t) return res;

    // شماره‌ی موبایل
    t = t.replace(/(?:\+98|0098|0)?9[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}/, (m) => { const d = m.replace(/\D/g, '').replace(/^(0098|98)/, ''); res.phone = '0' + d.replace(/^0/, ''); return ' '; });

    // نوع
    if (/(رهن|اجاره|ودیعه)/.test(t)) res.type = 'rent';

    // «۲ میلیارد و ۵۰۰ میلیون» و «۲ میلیارد و نیم» → یک مبلغ (قبلاً بخش دوم نادیده گرفته می‌شد)
    t = t.replace(/(\d+(?:\.\d+)?)\s*میلیارد\s*و\s*(\d+(?:\.\d+)?)\s*میلیون/g, (m, a, b) => String(Number(a) * 1000 + Number(b)) + ' میلیون');
    t = t.replace(/(\d+(?:\.\d+)?)\s*(میلیارد|میلیون)\s*و\s*(?:نیم|0\.5)(?![\d.])/g, (m, a, u) => String(Number(a) + 0.5) + ' ' + u);
    // مبلغ‌ها (با واحد)؛ نقش با کلمه‌ی پیش از آن
    t = t.replace(/(\d+(?:\.\d+)?)\s*(میلیارد|میلیون|تومان|تومن)[هی]?/g, (m, n, u, off, whole) => {
      const val = Math.round(Number(n) * toVal[u]);
      const before = whole.slice(Math.max(0, off - 14), off);
      if (/اجاره[^\d]*$/.test(before)) res.rent = val;
      else if (/(رهن|ودیعه|پیش)[^\d]*$/.test(before)) res.deposit = val;
      else if (res.price == null) res.price = val;
      return ' ';
    });

    // متراژ، طبقه، سن
    // «از/حداقل/بالای ۶۰ متر» = حداقل · «تا/حداکثر/زیر ۶۰ متر» = حداکثر · بدون کلمه = «حدود ۶۰ متر»
    t = t.replace(/(?:(حداقل|بالای|بیشتر از|از|حداکثر|زیر|کمتر از|تا)\s+)?(\d+(?:\.\d+)?)\s*(?:متر مربع|مترمربع|متری|متر)/, (m, q, n) => {
      res.size = Number(n);
      res.sizeMode = /^(حداقل|بالای|بیشتر از|از)$/.test(q || '') ? 'min' : /^(حداکثر|زیر|کمتر از|تا)$/.test(q || '') ? 'max' : 'about';
      return ' ';
    });
    t = t.replace(/طبقه\s*(\d+)/, (m, n) => { res.floor = Number(n); return ' '; });
    t = t.replace(/(\d+)\s*ساله/, (m, n) => { res.age = Number(n); return ' '; });
    if (/همکف/.test(t)) { res.floor = 0; t = t.replace(/همکف/, ' '); }

    // نوع رهن/اجاره بدون برچسب: تنها مبلغ → رهن
    if (res.type === 'rent' && res.price != null) { if (res.deposit == null) res.deposit = res.price; res.price = null; }
    if (res.type === 'sale' && res.deposit != null && res.price == null) res.price = res.deposit;

    // گزینه‌های فرم (کف، کابینت، سرویس، گرمایش‌وسرمایش، خواب، امکانات)
    DETECT.forEach(([re, val]) => {
      const m = t.match(re); if (!m) return;
      const v = typeof val === 'function' ? val(m) : val;
      t = t.replace(re, ' ');
      const g = groupOf(v);
      if (g && g.single && res.options.some((x) => groupOf(x) === g)) return;
      if (!res.options.includes(v)) res.options.push(v);
    });
    // ویژگی‌ها
    FEATURES.forEach((f) => { if (t.includes(f)) { if (!res.features.includes(f)) res.features.push(f); t = t.split(f).join(' '); } });
    if (res.features.includes('بازسازی شده')) res.features = res.features.filter((x) => x !== 'بازسازی');

    // نام
    const nm = t.match(/(?:آقای|خانم|سرکار خانم|جناب|دکتر|مهندس|حاج آقا|حاجی|مالک|اسم|به نام)\s+([آ-ی]{2,})/);
    if (nm && !STOP.has(nm[1])) { res.name = nm[1]; t = t.replace(nm[0], ' '); }

    // محله: ابتدا از فهرست محله‌های شناخته‌شده (فایل‌های خودِ مشاور)
    const known = (o.knownAreas || []).map((a) => String(a || '').trim()).filter(Boolean).sort((a, b) => b.length - a.length);
    const nt = ' ' + t + ' ';
    const hits = [];
    known.forEach((a) => { const na = normalize(a); if (na.length >= 2 && nt.includes(' ' + na + ' ') && !hits.some((h) => h.includes(na) || na.includes(h))) hits.push(na); });
    if (hits.length) res.areas = hits.sort((a, b) => nt.indexOf(' ' + a + ' ') - nt.indexOf(' ' + b + ' '));
    else {
      // باقی‌مانده بعد از حذف واژه‌های اضافی؛ جداکننده‌ها محله‌ها را جدا می‌کنند
      const parts = t.split(/[،,؛;\n]+/).map((seg) => seg.split(' ').filter((w) => w && !STOP.has(w) && !/^\d+(\.\d+)?$/.test(w)).join(' ').trim()).filter((s) => s.length >= 2);
      res.areas = parts;
    }
    return res;
  }

  /* ---------- برچسب‌های فارسی ---------- */
  function short(n) {
    if (n >= 1e9) { const b = Math.round(n / 1e8) / 10; return faDigits(b) + ' میلیارد'; }
    if (n >= 1e6) return faDigits(Math.round(n / 1e6)) + ' میلیون';
    return faDigits(n) + ' تومان';
  }
  function chips(req) {
    const c = [];
    c.push(req.type === 'rent' ? 'رهن و اجاره' : 'فروش');
    (req.areas || []).forEach((a) => c.push(a));
    if (req.size != null) c.push((req.sizeMode === 'min' ? 'از ' : req.sizeMode === 'max' ? 'تا ' : 'حدود ') + faDigits(req.size) + ' متر');
    if (req.type === 'sale' && req.price != null) c.push('تا ' + short(req.price));
    if (req.type === 'rent') { if (req.deposit != null) c.push('رهن تا ' + short(req.deposit)); if (req.rent != null) c.push('اجاره تا ' + short(req.rent)); }
    return c;
  }

  /* ---------- درخواست → مشتری (برای «ذخیره به عنوان مشتری») ---------- */
  function toClient(req) {
    return {
      name: req.name || '', phone: req.phone || '', intent: req.type === 'rent' ? 'rent' : 'buy',
      budgetMax: req.type === 'rent' ? req.deposit : req.price, rentMax: req.type === 'rent' ? req.rent : null,
      areas: (req.areas || []).join('، '),
      minSize: req.size == null ? req.size : req.sizeMode === 'min' ? req.size : req.sizeMode === 'max' ? null : Math.round(req.size * 0.9),
      maxSize: req.size != null && req.sizeMode === 'max' ? req.size : req.size != null && req.sizeMode === 'about' ? Math.round(req.size * 1.15) : null,
      sizeAbout: req.size != null && req.sizeMode === 'about' ? req.size : null, mustHaves: (req.options || []).concat(req.features || []).join('، ')
    };
  }

  return { normalize, wordsToDigits, parse, chips, short, faDigits, toClient, OPTION_GROUPS, packFeatures, unpackFeatures };
})();

if (typeof globalThis !== 'undefined') globalThis.QuickParse = QuickParse;
if (typeof module !== 'undefined' && module.exports) module.exports = QuickParse;
