/* ثبت چند فایل با یک متن — منطق خالص (بدون DOM/دیتابیس؛ قابل تست)
   هر فایل یک خط (یا با «بعدی» وقتی با صدا می‌گویی) → همان تحلیل‌گر «ثبت سریع» برای هر خط → پیش‌نمایش با خطا و تکراری. */
const BulkCore = (() => {
  const QP = QuickParse, L = ListingsCore, C = ClientsCore, U = Utils;
  const MAX = 100;

  /* جدا کردن فایل‌ها: خط جدید، «بعدی / فایل بعدی»، «؛»؛ شماره‌ی ابتدای خط («۱-»، «2)») حذف می‌شود */
  function split(text) {
    let t = String(text == null ? '' : text).replace(/\r/g, '\n');
    t = t.replace(/(^|\s)(?:فایل\s+)?بعدی(?=\s|$)/g, '\n').replace(/[;؛]/g, '\n');
    return t.split('\n')
      .map((s) => s.replace(/^\s*(?:[-•*–—]+\s*|[0-9۰-۹٠-٩]{1,3}\s*[-).:](?=\s)\s*)/, '').trim())
      .filter((s) => s.length > 1);
  }

  function summaryOf(inp) {
    const money = (n) => (n == null || n === '' ? '' : C.fmtShort(n));
    const parts = [(L.TYPES[inp.type] || L.TYPES.sale).label, inp.area || '—'];
    if (inp.size != null && inp.size !== '') parts.push(U.faDigits(inp.size) + ' متر');
    if (inp.type === 'rent') {
      if (inp.deposit != null) parts.push('رهن ' + money(inp.deposit));
      if (inp.rentMonthly != null) parts.push('اجاره ' + money(inp.rentMonthly));
    } else if (inp.price != null) parts.push(money(inp.price));
    return parts.join(' · ');
  }

  function parseOne(raw, knownAreas) {
    const r = QP.parse(raw, { knownAreas });
    const inp = {
      type: r.type === 'rent' ? 'rent' : 'sale', area: (r.areas || []).join('، '), size: r.size, floor: r.floor, age: r.age,
      price: r.price, deposit: r.deposit, rentMonthly: r.rent,
      features: QP.packFeatures(r.options || [], (r.features || []).join('، ')), ownerName: r.name || '', ownerPhone: r.phone || ''
    };
    let row = null, error = '';
    try { row = L.validateListing(inp); } catch (e) { error = e && e.userFacing ? e.message : 'این خط خوانده نشد.'; }
    return { raw, input: inp, row, error, summary: summaryOf(inp) };
  }

  /* opts: { knownAreas: [...محله‌های شناخته‌شده], existing: [...فایل‌های ثبت‌شده] }
     خروجی: { items: [{ raw, row|null, error, dup: ''|'existing'|'batch', summary, include }], truncated } */
  function parseAll(text, opts) {
    opts = opts || {};
    const pieces = split(text), truncated = pieces.length > MAX;
    const seen = [];
    const items = pieces.slice(0, MAX).map((raw) => {
      const it = parseOne(raw, opts.knownAreas || []);
      it.dup = '';
      if (it.row) {
        if (L.findSimilar(opts.existing || [], it.row, null)) it.dup = 'existing';
        else if (seen.some((p) => L.isSimilar(p, it.row))) it.dup = 'batch';
        seen.push(it.row);
      }
      it.include = !!it.row && !it.dup;
      return it;
    });
    return { items, truncated };
  }

  return { MAX, split, parseOne, parseAll, summaryOf };
})();
if (typeof globalThis !== 'undefined') globalThis.BulkCore = BulkCore;
if (typeof module !== 'undefined' && module.exports) module.exports = BulkCore;
