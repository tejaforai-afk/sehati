// Browser warning shared by onboarding and Profile.
// Android browsers other than Chrome (e.g. Samsung Internet) often block reminders; iPhone needs the home-screen app.
function browserTip(lang) {
  const ua = navigator.userAgent, id = lang === 'id',
    app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (/Android/i.test(ua) && (!/Chrome\//.test(ua) || /EdgA|SamsungBrowser|OPR|; wv\)/.test(ua)))
    return {
      msg: id ? 'Browser ini sering memblokir pengingat. Buka Sehati di Chrome agar alarm bisa berbunyi.'
              : 'This browser often blocks reminders. Open Sehati in Chrome so alarms can ring.',
      btn: id ? 'Buka di Chrome' : 'Open in Chrome',
      href: 'intent://' + location.host + location.pathname + '#Intent;scheme=https;package=com.android.chrome;end'
    };
  if (/iPhone|iPad/i.test(ua) && !app)
    return {
      msg: id ? 'Di iPhone, pengingat hanya bekerja dari layar utama. Ketuk Bagikan (kotak dengan panah ke atas) › Tambah ke Layar Utama, lalu buka Sehati dari ikonnya.'
              : 'On iPhone, reminders only work from the home screen. Tap Share (square with an up arrow) › Add to Home Screen, then open Sehati from its icon.'
    };
  return null;
}
function showTips(lang) {
  const t = browserTip(lang);
  document.querySelectorAll('.tip').forEach(el => {
    el.hidden = !t || el.dataset.off === '1';
    if (el.hidden) return;
    el.textContent = '';
    const p = document.createElement('p'); p.textContent = t.msg; el.append(p);
    if (t.href) { const a = document.createElement('a'); a.href = t.href; a.textContent = t.btn; a.className = 'btn'; el.append(a); }
  });
}
