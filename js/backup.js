/* پشتیبان‌گیری (تنظیمات ← پشتیبان‌گیری): همه‌ی فایل‌ها و مشتری‌ها به‌صورت متن کپی می‌شود.
   (ذخیره‌ی فایل Excel/PDF داخل APK کار نمی‌کرد؛ کپی متن همه‌جا کار می‌کند.) */
const Backup = (() => {
  async function copyText(text) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* روش بعدی */ }
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand && document.execCommand('copy'); ta.remove(); return !!ok;
    } catch (e) { return false; }
  }
  async function exportAll(ctx) {
    const toast = (m, t) => ctx && ctx.showToast && ctx.showToast(m, t);
    if (!Backend.isActive()) { toast('برای پشتیبان‌گیری باید وارد حساب شوی.', 'error'); return false; }
    let listings, clients;
    try { [listings, clients] = await Promise.all([Backend.getListings(), Backend.getClients()]); }
    catch (err) { toast('خطا: ' + Backend.faErr(err), 'error'); return false; }
    if (!listings.length && !clients.length) { toast('هنوز فایل یا مشتری‌ای ثبت نکرده‌ای.', 'error'); return false; }
    const done = await copyText(BackupCore.toText(BackupCore.buildSheets(listings, clients)));
    toast(done ? 'کپی شد ✓ حالا در یادداشت گوشی یا «پیام‌های ذخیره‌شده»ی تلگرام بچسبان.' : 'کپی نشد؛ دوباره امتحان کن.', done ? 'success' : 'error');
    return done;
  }
  return { exportAll };
})();
if (typeof globalThis !== 'undefined') globalThis.Backup = Backup;
if (typeof module !== 'undefined' && module.exports) module.exports = Backup;
