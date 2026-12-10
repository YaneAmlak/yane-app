/* پشتیبان‌گیری — منطق خالص (بدون DOM/دیتابیس؛ قابل تست): فایل‌ها و مشتری‌ها → ردیف‌ها و متن قابل کپی */
const BackupCore = (() => {
  const U = Utils, L = ListingsCore, C = ClientsCore;
  const dateOf = (iso) => (iso ? U.faDateShort(iso) : '');
  const num = (v) => (v === null || v === undefined || v === '' || !isFinite(Number(v)) ? '' : Number(v));
  const txt = (v) => (v === null || v === undefined ? '' : String(v));
  const floorCell = (f) => (f === null || f === undefined ? '' : f === 0 ? 'همکف' : f < 0 ? 'زیرزمین' : Number(f));
  const byNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

  const LISTING_HEAD = ['ردیف', 'نوع', 'محله', 'متراژ', 'طبقه', 'سن بنا (سال)', 'قیمت فروش (تومان)', 'رهن (تومان)', 'اجاره‌ی ماهانه (تومان)', 'وضعیت', 'ویژگی‌ها', 'نام مالک', 'شماره‌ی مالک', 'آدرس دقیق', 'همکاری باز', 'تاریخ ثبت'];
  const CLIENT_HEAD = ['ردیف', 'نام', 'شماره', 'قصد', 'حداکثر بودجه‌ی خرید (تومان)', 'حداکثر اجاره (تومان)', 'محله‌ها', 'حداقل متراژ', 'حداکثر متراژ', 'موارد مهم', 'مرحله', 'تاریخ پیگیری بعدی', 'دلیل از دست رفتن', 'تاریخ ثبت'];

  function listingRows(listings) {
    return (listings || []).slice().sort(byNewest).map((l, i) => [
      i + 1, (L.TYPES[l.type] || {}).label || txt(l.type), txt(l.area), num(l.size), floorCell(l.floor), num(l.age),
      num(l.price), num(l.deposit), num(l.rentMonthly), L.STATUSES[l.status] || txt(l.status), txt(l.features),
      txt(l.ownerName), txt(l.ownerPhone), txt(l.address), l.collabOpen ? 'بله' : '', dateOf(l.createdAt)
    ]);
  }
  function clientRows(clients) {
    return (clients || []).slice().sort(byNewest).map((c, i) => [
      i + 1, txt(c.name), txt(c.phone), C.INTENTS[c.intent] || txt(c.intent), num(c.budgetMax), num(c.rentMax), txt(c.areas),
      num(c.minSize), num(c.maxSize), txt(c.mustHaves), C.stageLabel(c.stage), c.nextFollowupDate ? dateOf(c.nextFollowupDate) : '',
      c.lostReason ? (C.LOST_REASONS[c.lostReason] || txt(c.lostReason)) : '', dateOf(c.createdAt)
    ]);
  }
  function buildSheets(listings, clients) {
    return [
      { name: 'فایل‌ها', rows: [LISTING_HEAD].concat(listingRows(listings)) },
      { name: 'مشتری‌ها', rows: [CLIENT_HEAD].concat(clientRows(clients)) }
    ];
  }
  /* متن قابل چسباندن در یادداشت گوشی یا «پیام‌های ذخیره‌شده»ی تلگرام: هر برگه یک تیتر، ستون‌ها با تب */
  function toText(sheets) {
    return sheets.map((sh) => '# ' + sh.name + '\n' + sh.rows.map((r) => r.join('\t')).join('\n')).join('\n\n');
  }
  return { LISTING_HEAD, CLIENT_HEAD, buildSheets, toText };
})();

if (typeof globalThis !== 'undefined') globalThis.BackupCore = BackupCore;
if (typeof module !== 'undefined' && module.exports) module.exports = BackupCore;
