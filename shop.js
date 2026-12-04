// موقع متجر رواسي: يقرأ data/catalog.json اللي ينشره تطبيق الإدارة، ويعرض القطع والسلة والطلب.
const DATA = 'data/catalog.json';
const LS = { cart: 'rawasi.shop.cart', fav: 'rawasi.shop.fav', buyer: 'rawasi.shop.buyer', theme: 'rawasi.shop.theme', orders: 'rawasi.shop.orders' };

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => Math.round(Number(n) || 0).toLocaleString('en-US') + ' د.ع';
// أسعار الكمية (قسم التوزيعات): 50 قطعة بسعر، 100 قطعة بسعر أقل…
const isBulk = (p) => !!(p && p.tiers && p.tiers.length);
const tierFor = (p, qty) => {
  let best = null;
  for (const t of (p && p.tiers) || []) if (qty >= t.qty) best = t;
  return best;
};
const lineTotal = (p, qty) => {
  const t = tierFor(p, qty);
  return Math.round(t ? (qty * t.price) / t.qty : qty * p.price);
};
const unitOf = (p, qty) => (qty ? lineTotal(p, qty) / qty : p.price);
const read = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v ?? d;
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

// توحيد الحروف العربية للبحث: أ إ آ ← ا، ة ← ه، ى ← ي، وحذف التشكيل.
const norm = (s) => String(s || '').toLowerCase().replace(/[ً-ٰٟ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').trim();

const ICON = {
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  bag: 'M5 8h14l-1.2 11H6.2zM9 8V6a3 3 0 0 1 6 0v2',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  share: 'M12 4v11M8 8l4-4 4 4M5 13v6h14v-6',
  check: 'm5 12 4.5 4.5L19 7',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  copy: 'M8 8h12v12H8zM16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3',
  chev: 'm15 6-6 6 6 6',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  ig: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17.5 6.5h.01',
  wa: 'M4 20l1.3-4A8 8 0 1 1 8 18.7zM9 9.5c.3 2 2.5 4.3 4.8 4.9l1.2-1.1 1.8.8c-.3 1.3-1.5 2-2.7 1.8-3.2-.6-6-3.4-6.5-6.5-.2-1.2.5-2.4 1.8-2.7l.8 1.8z',
};
const icon = (n, size = 20) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;

const state = {
  data: null,
  error: '',
  cat: 'all',
  sort: 'featured',
  onlyAvail: false,
  q: '',
  cart: read(LS.cart, []), // [{id, qty}]
  fav: read(LS.fav, []),
  route: { name: '', id: '' },
};

let lastFetch = 0;
async function load({ silent = false } = {}) {
  try {
    const res = await fetch(DATA + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status === 404 ? 'empty' : 'HTTP ' + res.status);
    const data = await res.json();
    const changed = !state.data || state.data.updatedAt !== data.updatedAt;
    // سعر مكتوب بالاختصار (0.5 = 500 دينار)
    for (const p of data.products || []) { const x = Number(p.price); if (x > 0 && x < 1000 && !Number.isInteger(x)) p.price = Math.round(x * 1000); }
    state.data = data;
    state.error = '';
    lastFetch = Date.now();
    if (changed) {
      clampCart();
      renderAll();
    }
  } catch (e) {
    if (!state.data) {
      state.error = e.message === 'empty' ? 'empty' : 'net';
      renderAll();
    } else if (!silent) toast('تعذر التحديث، تأكد من الإنترنت');
  }
}

const products = () => state.data?.products || [];
const byId = (id) => products().find((p) => p.id === id);
const imgUrl = (src) => (!src ? '' : /^https?:/.test(src) ? src : 'data/' + src);

// ---------- السلة ----------
function saveCart() {
  write(LS.cart, state.cart);
  updateBadges();
}
function cartQty(id) {
  return state.cart.find((l) => l.id === id)?.qty || 0;
}
function setQty(id, qty) {
  const p = byId(id);
  const max = p ? Math.max(p.max, 0) : 0;
  const q = Math.max(0, Math.min(qty, max || 0));
  const i = state.cart.findIndex((l) => l.id === id);
  if (q <= 0) {
    if (i >= 0) state.cart.splice(i, 1);
  } else if (i >= 0) state.cart[i].qty = q;
  else state.cart.push({ id, qty: q });
  saveCart();
  return q;
}
function addToCart(id, qty = 1) {
  const p = byId(id);
  if (!p || p.status === 'out') return toast('هذه القطعة نفدت');
  const before = cartQty(id);
  const after = setQty(id, before + qty);
  if (after === before) return toast(`ما يصير أكثر من ${p.max} من هذه القطعة`);
  toast(`انضافت للسلة: ${p.name}`, { href: '#/cart', label: 'افتح السلة' });
  bump('#cartCount');
}
// بعد كل تحديث للبيانات: نصحح الكميات حسب المتوفر.
function clampCart() {
  let changed = false;
  for (const l of state.cart) {
    const p = byId(l.id);
    const max = p && p.status !== 'out' ? p.max : 0;
    if (l.qty > max) {
      l.over = true;
      changed = true;
    } else delete l.over;
  }
  if (changed) write(LS.cart, state.cart);
}
function cartLines() {
  return state.cart.map((l) => ({ ...l, p: byId(l.id) })).filter((l) => l.p);
}
function cartTotals() {
  const lines = cartLines().filter((l) => l.p.status !== 'out');
  const items = lines.reduce((s, l) => s + lineTotal(l.p, Math.min(l.qty, l.p.max)), 0);
  const count = lines.reduce((s, l) => s + Math.min(l.qty, l.p.max), 0);
  const fee = count ? Number(state.data?.store?.deliveryFee) || 0 : 0;
  return { lines, items, count, fee, total: items + fee };
}

function toggleFav(id) {
  const i = state.fav.indexOf(id);
  if (i >= 0) state.fav.splice(i, 1);
  else {
    state.fav.push(id);
    bump('#favCount');
  }
  write(LS.fav, state.fav);
  updateBadges();
  for (const b of document.querySelectorAll(`[data-fav="${CSS.escape(id)}"]`)) {
    b.classList.toggle('on', state.fav.includes(id));
    b.setAttribute('aria-pressed', state.fav.includes(id));
  }
}

function updateBadges() {
  const n = state.cart.reduce((s, l) => s + (byId(l.id) ? l.qty : 0), 0);
  const c = $('#cartCount');
  c.textContent = n;
  c.hidden = !n;
  const f = state.fav.filter((id) => byId(id)).length;
  const fc = $('#favCount');
  fc.textContent = f;
  fc.hidden = !f;
}
function bump(sel) {
  const el = $(sel);
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

// ---------- البطاقات ----------
function badges(p) {
  const out = [];
  if (p.status === 'out') out.push('<span class="tag tag-out">نفدت</span>');
  else {
    if (p.was) out.push(`<span class="tag tag-sale">خصم ${Math.round((1 - p.price / p.was) * 100)}%</span>`);
    if (p.status === 'low') out.push(`<span class="tag tag-low">${p.left === 1 ? 'آخر قطعة' : `باقي ${p.left}`}</span>`);
    else if (p.isNew) out.push('<span class="tag tag-new">وصل جديد</span>');
  }
  return out.join('');
}
function priceHtml(p, cls = '') {
  return `<span class="price ${cls}">${money(p.price)}</span>${p.was ? `<s class="was">${money(p.was)}</s>` : ''}`;
}
function photo(p, { eager = false, cls = 'card-img' } = {}) {
  const src = imgUrl(p.imgs?.[0]);
  return src
    ? `<img class="${cls}" src="${esc(src)}" alt="${esc(p.name)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" width="560" height="700">`
    : `<div class="${cls} img-empty" aria-hidden="true"><span>${esc((p.name || 'ر').trim()[0])}</span></div>`;
}
function card(p, i = 0) {
  const fav = state.fav.includes(p.id);
  const href = `#/p/${encodeURIComponent(p.id)}`;
  return `<article class="card${p.status === 'out' ? ' is-out' : ''}">
    <div class="card-media">
      <a href="${href}" tabindex="-1" aria-hidden="true">${photo(p, { eager: i < 4 })}</a>
      <div class="tags">${badges(p)}</div>
      <button type="button" class="fav${fav ? ' on' : ''}" data-fav="${esc(p.id)}" aria-pressed="${fav}" aria-label="${fav ? 'شيل من المفضلة' : 'أضف للمفضلة'}: ${esc(p.name)}">${icon('heart', 18)}</button>
    </div>
    <div class="card-body">
      <a class="card-name" href="${href}">${esc(p.name)}</a>
      ${isBulk(p) ? `<small class="card-tier">${p.tiers.map((t) => `${t.qty} قطعة بـ ${money(t.price)}`).join(' · ')}</small>` : ''}
      <div class="card-foot"><div class="card-price">${priceHtml(p)}${isBulk(p) ? '<small class="per">للقطعة</small>' : ''}</div>${p.status === 'out' ? '' : isBulk(p) ? `<a class="quick" href="${href}" aria-label="اختار كمية ${esc(p.name)}">${icon('plus', 18)}</a>` : `<button type="button" class="quick" data-add="${esc(p.id)}" aria-label="أضف ${esc(p.name)} للسلة">${icon('plus', 18)}</button>`}</div>
    </div>
  </article>`;
}
const grid = (list) => `<div class="grid">${list.map(card).join('')}</div>`;
const rail = (list) => `<div class="rail" tabindex="0">${list.map(card).join('')}</div>`;

// ---------- الفرز والبحث ----------
function filtered() {
  let list = products().slice();
  if (state.cat !== 'all') list = list.filter((p) => p.cat === state.cat);
  if (state.onlyAvail) list = list.filter((p) => p.status !== 'out');
  if (state.q) {
    const words = norm(state.q).split(/\s+/).filter(Boolean);
    list = list.filter((p) => {
      const hay = norm(p.name + ' ' + p.cat + ' ' + (p.desc || ''));
      return words.every((w) => hay.includes(w));
    });
  }
  const outLast = (a, b) => (a.status === 'out') - (b.status === 'out');
  if (state.sort === 'new') list.sort((a, b) => outLast(a, b) || (a.added < b.added ? 1 : -1));
  else if (state.sort === 'low') list.sort((a, b) => outLast(a, b) || a.price - b.price);
  else if (state.sort === 'high') list.sort((a, b) => outLast(a, b) || b.price - a.price);
  return list;
}

// ---------- الصفحة الرئيسية ----------
function heroPick() {
  const list = products().filter((p) => p.imgs?.length && p.status !== 'out');
  return list.find((p) => p.feat) || list.find((p) => p.drop) || list[0];
}

function countdown(endsAt) {
  const end = new Date(endsAt).getTime();
  const left = end - Date.now();
  if (!endsAt || !Number.isFinite(end) || left <= 0) return '';
  const d = Math.floor(left / 864e5);
  const h = Math.floor((left % 864e5) / 36e5);
  const m = Math.floor((left % 36e5) / 6e4);
  const parts = [];
  if (d) parts.push(`${d} ${d === 1 ? 'يوم' : d === 2 ? 'يومين' : d <= 10 ? 'أيام' : 'يوم'}`);
  if (h) parts.push(`${h} ساعة`);
  if (!d) parts.push(`${m} دقيقة`);
  return parts.join(' و');
}

function topbar() {
  const s = state.data?.store || {};
  const drop = state.data?.drop;
  const cd = drop?.endsAt ? countdown(drop.endsAt) : '';
  const msg = cd ? `${esc(drop.name)}: تنتهي بعد ${cd}` : esc(s.announcement || '');
  $('#topbar').innerHTML = msg ? `<div class="topbar">${cd ? icon('clock', 16) : ''}<span>${msg}</span></div>` : '';
}

// ---------- مؤثرات الواجهة (مثل موقع الغدير) ----------
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function heroWords() {
  return (state.data?.categories || []).slice(0, 8);
}
function heroSlides() {
  const first = heroPick();
  const rest = products().filter((p) => p.imgs?.length && p.status !== 'out' && p !== first && (p.feat || p.hot || p.isNew));
  const more = products().filter((p) => p.imgs?.length && p.status !== 'out' && p !== first && !rest.includes(p));
  return [first, ...rest, ...more].filter(Boolean).slice(0, 6);
}
let fxTimers = [];
let fxShown = false; // الظهور التدريجي والعدّاد بس بأول فتحة، مو مع كل تحديث للصفحة
function enhance() {
  fxTimers.forEach(clearInterval);
  fxTimers = [];
  const still = calm();
  // كلمة تتبدل بالعنوان
  const sw = $('#swap');
  if (sw && sw.children.length > 1 && !still) {
    let i = 0;
    const w = sw.children;
    fxTimers.push(setInterval(() => {
      w[i].classList.remove('on');
      i = (i + 1) % w.length;
      w[i].classList.add('on');
    }, 2200));
  }
  // صور البطل تتبدل بنعومة مع اسم القطعة
  const media = $('.hero-media');
  const imgs = media ? [...media.querySelectorAll('.hero-img')] : [];
  const slides = heroSlides();
  if (imgs.length > 1 && !still) {
    let k = 0;
    fxTimers.push(setInterval(() => {
      imgs[k].classList.remove('on');
      k = (k + 1) % imgs.length;
      imgs[k].classList.add('on');
      const p = slides[k];
      if (!p) return;
      media.href = `#/p/${encodeURIComponent(p.id)}`;
      media.setAttribute('aria-label', p.name);
      const n = $('#heroName'), pr = $('#heroPrice');
      if (n) n.textContent = p.name;
      if (pr) pr.innerHTML = money(p.price);
    }, 4200));
  }
  const first = !fxShown && !!$('.hero');
  if (first) fxShown = true;
  // الأرقام تعدّ لفوگ
  if (!still && first) document.querySelectorAll('[data-count]').forEach((b) => {
    const to = Number(b.dataset.count) || 0;
    b.style.minWidth = b.getBoundingClientRect().width + 'px';
    let t0 = null;
    const step = (t) => { if (!t0) t0 = t; const k = Math.min(1, (t - t0) / 1200); b.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  // البطاقات تظهر بنعومة وانت تنزل
  const items = document.querySelectorAll('#main .card, #main .cat, #main .sec-head, #main .steps li, #main .fact');
  if (!still && first && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }), { rootMargin: '0px 0px -8% 0px' });
    items.forEach((el, i) => { el.classList.add('rv'); el.style.setProperty('--d', `${(i % 4) * 70}ms`); io.observe(el); });
  }
}

// ---------- مؤثرات من موقع الغدير: البوابة، العرض الدوّار، المدار، الجدار، التبويب الزجاجي، الأصوات ----------
let gateOpen = (() => {
  try {
    return !location.hash.replace('#', '') && innerHeight >= 560 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
})();
const pick = (n, f = () => true) => products().filter((p) => p.imgs?.length && p.status !== 'out' && f(p)).slice(0, n);

function spotlightPicks() {
  const seen = new Set();
  const out = [];
  for (const p of [...pick(12, (p) => p.feat || p.hot), ...pick(12, (p) => p.isNew), ...pick(12)]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
    if (out.length >= 8) break;
  }
  return out;
}
function spotlightHtml() {
  const list = spotlightPicks();
  if (list.length < 3) return '';
  return `<section class="sec spot" aria-labelledby="spotT"><div class="sec-head ctr"><p class="eyebrow">مختارات رواسي</p><h2 id="spotT">قطع تستاهل نظرة</h2></div>
    <div class="feat" id="feat">${list.map((p) => `<div class="fi"><a class="ftile" href="#/p/${encodeURIComponent(p.id)}" draggable="false">
      <img class="bk" src="${esc(imgUrl(p.imgs[0]))}" alt="" loading="lazy" decoding="async" draggable="false">
      <img class="pic" src="${esc(imgUrl(p.imgs[0]))}" alt="${esc(p.name)}" loading="lazy" decoding="async" draggable="false">
      <span class="fcap"><b>${esc(p.name)}</b><span>${money(p.price)}</span></span></a></div>`).join('')}</div>
    <div class="fnav"><button type="button" class="farr prev" aria-label="السابق"></button><div class="fdots">${list.map((_, i) => `<button type="button" aria-label="${i + 1}"></button>`).join('')}</div><button type="button" class="farr next" aria-label="التالي"></button></div>
  </section>`;
}
function orbitHtml() {
  const list = pick(8);
  if (list.length < 5) return '';
  const s = state.data?.store || {};
  const sentence = (state.data?.categories || []).slice(0, 5).join(' • ') || 'رواسي';
  return `<section class="sec ring" aria-labelledby="ringT"><div class="sec-head ctr"><p class="eyebrow">من بيت رواسي</p><h2 id="ringT">كل قطعة تدور حول بيتك</h2></div>
    <div class="orbit"><div class="disc" aria-hidden="true"><svg viewBox="0 0 1000 1000"><defs><path id="arcp" d="M500,500 m-455,0 a455,455 0 1,1 910,0 a455,455 0 1,1 -910,0"/></defs><text><textPath href="#arcp" startOffset="100%">${esc((`${s.name || 'متجر رواسي'} • ${sentence} • `).repeat(3))}</textPath></text></svg></div>
    <img class="hub" src="logo.jpg" alt="">
    <div class="spin">${list.map((p, k) => `<a class="oi" href="#/p/${encodeURIComponent(p.id)}" style="--a:${(360 / list.length) * k}deg" aria-label="${esc(p.name)}"><span class="ob"><img src="${esc(imgUrl(p.imgs[0]))}" alt="" loading="lazy" decoding="async"></span></a>`).join('')}</div></div>
  </section>`;
}
function wallHtml() {
  const pool = products().filter((p) => p.imgs?.length);
  if (pool.length < 9) return '';
  const rows = [[], [], []];
  pool.slice(0, 36).forEach((p, n) => rows[n % 3].push(p));
  return `<section class="sec wall" aria-labelledby="wallT"><div class="sec-head ctr"><p class="eyebrow">معرض رواسي</p><h2 id="wallT">شاشة ما توگف</h2><p class="sec-sub">مرّر فوقها حتى توگف، واضغط أي قطعة حتى تشوفها.</p></div>
    <div class="wallv"><div class="wallp">${rows.map((r) => `<div class="wr"><div class="wt">${[0, 1].map((copy) => r.map((p) => `<a class="wi" href="#/p/${encodeURIComponent(p.id)}" ${copy ? 'tabindex="-1" aria-hidden="true"' : `aria-label="${esc(p.name)}"`}><img src="${esc(imgUrl(p.imgs[0]))}" alt="" loading="lazy" decoding="async"><span class="wcap">${esc(p.name)}</span></a>`).join('')).join('')}</div></div>`).join('')}</div></div>
  </section>`;
}

// البوابة: شاشة بشعار رواسي فوق الصفحة، تنشال وانت تنزل
let gateRaf = 0;
let gateFinish = null;
function setupGate() {
  if ($('#door')) { if (!$('#gateSpacer') && gateFinish) gateFinish(); return; }
  if (!gateOpen) return;
  if (!$('#gateSpacer')) { gateOpen = false; return; }
  const imgs = heroSlides().slice(0, 5);
  const s = state.data?.store || {};
  const door = document.createElement('div');
  door.className = 'door';
  door.id = 'door';
  door.setAttribute('aria-hidden', 'true');
  door.innerHTML = `<div class="dc"><div class="dlogo">${imgs.map((p, i) => `<img class="${i ? '' : 'on'}" src="${esc(imgUrl(p.imgs[0]))}" alt="">`).join('')}<img class="dmark" src="logo.jpg" alt=""></div>
    <b class="dname">${esc(s.name || 'متجر رواسي')}</b><small class="dtag">${esc(s.tagline || 'سيراميك وديكور وتحف دينية')}</small></div>
    <span class="dh"><span>انزل حتى تنفتح</span><i></i></span>`;
  document.body.appendChild(door);
  let k = 0;
  const pics = [...door.querySelectorAll('.dlogo img:not(.dmark)')];
  const t = pics.length > 1 ? setInterval(() => { pics[k].classList.remove('on'); k = (k + 1) % pics.length; pics[k].classList.add('on'); }, 1800) : 0;
  const finish = (gateFinish = () => {
    gateFinish = null;
    clearInterval(t);
    removeEventListener('scroll', onScroll);
    const sp = $('#gateSpacer');
    const h = sp ? sp.offsetHeight : 0;
    gateOpen = false;
    door.remove();
    if (sp) { sp.remove(); window.scrollBy(0, -h); }
  });
  const upd = () => {
    gateRaf = 0;
    const sp = $('#gateSpacer');
    if (!sp) return finish();
    const run = sp.offsetHeight;
    const p = Math.max(0, Math.min(1, scrollY / run));
    door.style.transform = `translate3d(0,${-p * 104}%,0)`;
    door.style.setProperty('--p', p);
    if (p >= 1) finish();
  };
  const onScroll = () => { if (!gateRaf) gateRaf = requestAnimationFrame(upd); };
  addEventListener('scroll', onScroll, { passive: true });
  door.addEventListener('click', () => window.scrollTo({ top: $('#gateSpacer')?.offsetHeight || 0, behavior: 'smooth' }));
  upd();
}

// العرض الدوّار: القطعة بالنص كبيرة، والجيران يبيّنون، بالسحب أو الأسهم
function setupSpotlight() {
  const feat = $('#feat');
  if (!feat) return;
  const slides = [...feat.children];
  const nav = feat.nextElementSibling;
  const dots = nav ? [...nav.querySelectorAll('.fdots button')] : [];
  let cur = -1, want = -1;
  const pad = () => {
    const cw = feat.clientWidth;
    feat.style.paddingInlineStart = Math.max(0, (cw - slides[0].offsetWidth) / 2) + 'px';
    feat.style.paddingInlineEnd = Math.max(0, (cw - slides[slides.length - 1].offsetWidth) / 2) + 'px';
  };
  const nearest = () => {
    const r = feat.getBoundingClientRect(), mid = r.left + r.width / 2;
    let best = 0, bd = 1e9;
    slides.forEach((sl, i) => { const b = sl.getBoundingClientRect(); const d = Math.abs(b.left + b.width / 2 - mid); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const mark = (force) => {
    const b = nearest();
    if (b === cur && !force) return;
    cur = b;
    slides.forEach((sl, i) => sl.classList.toggle('on', i === b));
    dots.forEach((d, i) => d.setAttribute('aria-current', i === b ? 'true' : 'false'));
  };
  const go = (i) => {
    i = Math.max(0, Math.min(slides.length - 1, i));
    want = i;
    setTimeout(() => { want = -1; }, 900);
    const b = slides[i].getBoundingClientRect(), r = feat.getBoundingClientRect();
    feat.scrollBy({ left: b.left + b.width / 2 - (r.left + r.width / 2), behavior: calm() ? 'auto' : 'smooth' });
  };
  nav?.querySelector('.prev')?.addEventListener('click', () => go((want < 0 ? cur : want) - 1));
  nav?.querySelector('.next')?.addEventListener('click', () => go((want < 0 ? cur : want) + 1));
  dots.forEach((d, i) => d.addEventListener('click', () => go(i)));
  let tm = 0;
  feat.addEventListener('scroll', () => { clearTimeout(tm); tm = setTimeout(() => mark(), 60); }, { passive: true });
  addEventListener('resize', () => { if (!feat.isConnected) return; pad(); mark(true); });
  // السحب: أي دفعة قصيرة تحرك قطعة وحدة
  let drag = null, moved = false;
  const dirNext = () => { if (slides.length < 2) return -1; const a = slides[0].getBoundingClientRect(), b = slides[1].getBoundingClientRect(); return b.left + b.width / 2 < a.left + a.width / 2 ? -1 : 1; };
  feat.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, s: feat.scrollLeft, id: e.pointerId, from: want < 0 ? cur : want }; moved = false; });
  feat.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { drag = null; return; }
      if (Math.abs(dx) > 6) { moved = true; feat.classList.add('dragging'); try { feat.setPointerCapture(e.pointerId); } catch {} }
    }
    if (moved) feat.scrollLeft = drag.s - dx;
  });
  const end = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag, was = moved;
    drag = null;
    feat.classList.remove('dragging');
    if (!was) return;
    const ds = feat.scrollLeft - d.s;
    go(d.from + (Math.abs(ds) > 30 ? (Math.sign(ds) === dirNext() ? 1 : -1) : 0));
  };
  feat.addEventListener('pointerup', end);
  feat.addEventListener('pointercancel', end);
  feat.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  pad();
  mark(true);
  if (document.fonts?.ready) document.fonts.ready.then(() => { pad(); mark(true); });
}

// الجدار: قطعة وحدة تضوي كل شوية
let wallTimer = 0;
function setupWall() {
  clearInterval(wallTimer);
  const view = $('.wallv');
  if (!view || calm()) return;
  const spark = () => {
    if (!view.isConnected) return clearInterval(wallTimer);
    const r = view.getBoundingClientRect(), mx = r.left + r.width * 0.2, Mx = r.right - r.width * 0.2;
    const c = [...view.querySelectorAll('.wi:not(.lit)')].filter((b) => { const q = b.getBoundingClientRect(); return q.left > mx && q.right < Mx && q.width > 0; });
    if (!c.length) return;
    const b = c[Math.floor(Math.random() * c.length)];
    b.classList.add('lit');
    setTimeout(() => b.classList.remove('lit'), 4200);
  };
  const run = (on) => { clearInterval(wallTimer); if (on) { spark(); wallTimer = setInterval(spark, 1900); } };
  if ('IntersectionObserver' in window) new IntersectionObserver((es) => run(es[0].isIntersecting), { threshold: 0.2 }).observe(view);
}

// التبويب الزجاجي: كبسولة تنزلق للقسم المختار
let segLast = null;
function setupSeg() {
  const box = $('.chips.seg');
  const ind = box?.querySelector('.seg-ind');
  if (!box || !ind) return;
  const place = (anim) => {
    const a = box.querySelector('.chip.on');
    if (!a) { ind.style.opacity = 0; return; }
    const to = { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight };
    const from = anim && segLast && !calm() ? segLast : null;
    ind.style.transition = 'none';
    const set = (r) => { ind.style.opacity = 1; ind.style.width = r.w + 'px'; ind.style.height = r.h + 'px'; ind.style.transform = `translate(${r.x}px,${r.y}px)`; };
    set(from || to);
    if (from) { void ind.offsetWidth; ind.style.transition = ''; set(to); } else { void ind.offsetWidth; ind.style.transition = ''; }
    segLast = to;
  };
  place(true);
  if (window.ResizeObserver) new ResizeObserver(() => box.isConnected && place(false)).observe(box);
}

// أصوات ناعمة للأزرار (تنصنع بالمتصفح، بلا ملفات). زر بالزاوية يطفيها ويتذكر.
function setupSounds() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'calm-btn';
  btn.setAttribute('aria-label', 'أصوات الأزرار: تشغيل أو إيقاف');
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path class="w1" d="M16 9.5a3.5 3.5 0 0 1 0 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path class="w2" d="M18.5 7a7 7 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path class="x" d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span class="tip">أصوات الأزرار</span>';
  document.body.appendChild(btn);
  let on = true, ac = null;
  try { on = localStorage.getItem('rawasi.sfx') !== 'off'; } catch {}
  const show = () => btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  show();
  const ctx = () => { if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ac = new C(); } if (ac.state === 'suspended') ac.resume(); return ac; };
  const tone = (f1, f2, dur, vol, delay = 0) => {
    const c = ctx(); if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f1, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  };
  const swish = (up) => {
    const c = ctx(); if (!c) return;
    const t = c.currentTime, n = Math.floor(c.sampleRate * 0.32), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / n);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(up ? 500 : 1800, t); f.frequency.exponentialRampToValueAtTime(up ? 1800 : 500, t + 0.3);
    g.gain.value = 0.05; s.connect(f); f.connect(g); g.connect(c.destination); s.start(t);
  };
  const ui = (k, force) => {
    if (!on && !force) return;
    if (k === 'tap') tone(1250, 900, 0.07, 0.035);
    else if (k === 'select') { tone(660, 0, 0.16, 0.04); tone(990, 0, 0.22, 0.035, 0.07); }
    else if (k === 'add') { tone(880, 0, 0.12, 0.04); tone(1320, 0, 0.18, 0.035, 0.08); }
    else if (k === 'open') swish(true);
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    on = !on; show();
    try { on ? localStorage.removeItem('rawasi.sfx') : localStorage.setItem('rawasi.sfx', 'off'); } catch {}
    if (on) ui('select');
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('button, a, label, select, input[type=checkbox]');
    if (!el || btn.contains(el)) return;
    if (el.matches('[data-add], .quick, .btn-buy')) ui('add');
    else if (el.matches('.chip, .catc, .fdots button, .farr')) ui('select');
    else if (el.matches('.card-media a, .card-name, .ftile, .oi, .wi, .hero-media')) ui('open');
    else ui('tap');
  }, true);
  btn.classList.add('hint');
  setTimeout(() => btn.classList.remove('hint'), 5000);
}

// دائرة "شوف" تلحق الماوس فوق صور القطع
function setupCursor() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || calm()) return;
  const cur = document.createElement('div');
  cur.className = 'cur';
  cur.setAttribute('aria-hidden', 'true');
  cur.textContent = 'شوف';
  document.body.appendChild(cur);
  addEventListener('mousemove', (e) => {
    cur.style.setProperty('--x', e.clientX + 'px');
    cur.style.setProperty('--y', e.clientY + 'px');
    const over = e.target.closest?.('.card-media a, .hero-media, .cat-img');
    cur.classList.toggle('on', !!over && !e.target.closest('button'));
  }, { passive: true });
  document.addEventListener('mouseleave', () => cur.classList.remove('on'));
}

function homeHtml() {
  const d = state.data;
  const s = d.store || {};
  const all = products();
  const hero = heroPick();
  const drop = d.drop ? all.filter((p) => p.drop) : [];
  const fresh = all.filter((p) => p.isNew && p.status !== 'out' && !p.drop).slice(0, 12);
  const hot = all.filter((p) => p.hot && p.status !== 'out').slice(0, 12);
  const available = all.filter((p) => p.status !== 'out').length;
  const browsing = state.q || state.cat !== 'all';

  const heroHtml = `<section class="hero" aria-labelledby="heroTitle">
      <div class="hero-text">
        <h1 id="heroTitle" class="hero-title">${esc(s.tagline || s.name || 'متجر رواسي')}</h1>
        ${heroWords().length > 1 ? `<p class="hero-swap" aria-hidden="true">قطع <span class="swap" id="swap">${heroWords().map((w, i) => `<span${i ? '' : ' class="on"'}>${esc(w)}</span>`).join('')}</span> مختارة لبيتك</p>` : ''}
        <p class="hero-tag">${esc(s.about || '')}</p>
        <div class="hero-cta"><a class="btn btn-buy" href="#all" data-scroll="all">تصفّح القطع</a>${s.instagram ? `<a class="btn btn-line" href="https://instagram.com/${esc(s.instagram)}" target="_blank" rel="noopener">${icon('ig', 18)}<span>@${esc(s.instagram)}</span></a>` : ''}</div>
        <p class="hero-meta"><span><b data-count="${available}">${available}</b> قطعة متوفرة</span><span><b data-count="${(d.categories || []).length}">${(d.categories || []).length}</b> أقسام</span>${s.deliveryNote ? `<span>${esc(s.deliveryNote)}</span>` : ''}</p>
      </div>
      <a class="hero-media" ${hero ? `href="#/p/${encodeURIComponent(hero.id)}" aria-label="${esc(hero.name)}"` : 'aria-hidden="true" tabindex="-1"'}>
        ${hero ? photo(hero, { eager: true, cls: 'hero-img on' }) : '<div class="hero-img img-empty"></div>'}
        ${heroSlides().slice(1).map((p) => photo(p, { cls: 'hero-img' })).join('')}
        ${hero ? `<span class="hero-pill"><b id="heroName">${esc(hero.name)}</b><span id="heroPrice">${money(hero.price)}</span></span>` : ''}
      </a>
    </section>`;

  const section = (id, title, sub, body) => `<section class="sec" id="${id}" aria-labelledby="${id}T"><div class="sec-head"><h2 id="${id}T">${title}</h2>${sub ? `<p class="sec-sub">${sub}</p>` : ''}</div>${body}</section>`;

  const cats = d.categories || [];
  const counts = Object.fromEntries(cats.map((c) => [c, all.filter((p) => p.cat === c).length]));
  const list = filtered();
  const allSec = `<section class="sec sec-all" id="all" aria-labelledby="allT">
    <div class="sec-head row"><h2 id="allT">${state.q ? `نتائج "${esc(state.q)}"` : state.cat === 'all' ? 'كل القطع' : esc(state.cat)}</h2><span class="sec-count">${list.length} قطعة</span></div>
    <div class="filters">
      <div class="chips seg" role="group" aria-label="الأقسام"><span class="seg-ind" aria-hidden="true"></span>
        <button type="button" class="chip${state.cat === 'all' ? ' on' : ''}" data-cat="all" aria-pressed="${state.cat === 'all'}">الكل <small>${all.length}</small></button>
        ${cats.map((c) => `<button type="button" class="chip${state.cat === c ? ' on' : ''}" data-cat="${esc(c)}" aria-pressed="${state.cat === c}">${esc(c)} <small>${counts[c]}</small></button>`).join('')}
      </div>
      <div class="filter-row">
        <label class="switch"><input type="checkbox" id="onlyAvail" ${state.onlyAvail ? 'checked' : ''}><span>المتوفر فقط</span></label>
        <label class="sort"><span class="sr">ترتيب</span><select id="sort">
          ${[['featured', 'المقترح'], ['new', 'الأحدث'], ['low', 'السعر: الأقل'], ['high', 'السعر: الأعلى']].map(([v, l]) => `<option value="${v}"${state.sort === v ? ' selected' : ''}>${l}</option>`).join('')}
        </select></label>
      </div>
    </div>
    ${list.length ? grid(list) : `<div class="empty"><p>${state.q ? 'ما لقينا قطعة بهذا الاسم. جرّب كلمة ثانية أو شيل الفلتر.' : 'ما بهذا القسم قطع متوفرة حالياً.'}</p><button type="button" class="btn btn-line" data-reset>اعرض كل القطع</button></div>`}
  </section>`;

  const steps = `<section class="sec how" aria-labelledby="howT">
    <div class="sec-head"><h2 id="howT">شلون تطلب؟</h2>${s.orderNote ? `<p class="sec-sub">${esc(s.orderNote)}</p>` : ''}</div>
    <ol class="steps">
      <li><b>اختار قطعك</b><span>ضيفها للسلة، وتقدر تغيّر الكمية بأي وقت.</span></li>
      <li><b>اكتب معلوماتك</b><span>الاسم والهاتف والعنوان، وينحفظون لطلبك الجاي.</span></li>
      <li><b>احجز بالدايركت</b><span>نجهّز لك رسالة الحجز، ترسلها لنا بدايركت الانستقرام @${esc(s.instagram || 'rawaas_y')} ونأكد حجزك هناك.</span></li>
    </ol>
    <div class="facts">
      <div class="fact">${icon('truck', 22)}<div><b>التوصيل ${s.deliveryFee ? money(s.deliveryFee) : ''}</b><span>${esc(s.deliveryNote || 'لكل المحافظات')}</span></div></div>
      ${s.dmHours ? `<div class="fact">${icon('clock', 22)}<div><b>الرد على الرسائل</b><span>${esc(s.dmHours)}</span></div></div>` : ''}
    </div>
  </section>`;

  const catTiles = cats.length > 1 ? `<section class="sec sec-cats" aria-labelledby="catsT"><div class="sec-head"><h2 id="catsT">الأقسام</h2></div><div class="cats">
    ${cats.map((c) => {
      const pick = all.find((p) => p.cat === c && p.imgs?.length && p.status !== 'out') || all.find((p) => p.cat === c && p.imgs?.length);
      const fan = all.filter((p) => p.cat === c && p.imgs?.length).sort((a, b) => (a.status === 'out') - (b.status === 'out')).slice(0, 3);
      return `<button type="button" class="cat catc" data-cat="${esc(c)}"><span class="fan">${fan.length ? fan.map((p, n) => `<img class="f${n}" src="${esc(imgUrl(p.imgs[0]))}" alt="" loading="lazy" decoding="async">`).join('') : `<span class="fan-empty">${esc(c.trim()[0] || 'ر')}</span>`}</span><b>${esc(c)}</b><small>${counts[c]} قطعة</small></button>`;
    }).join('')}
  </div></section>` : '';

  const mq = cats.length > 1 ? `<div class="mq" aria-hidden="true"><div>${[0, 1].map(() => cats.map((c) => `<span>${esc(c)}</span><i>✦</i>`).join('')).join('')}</div></div>` : '';
  if (browsing) return allSec;
  return [
    gateOpen ? '<div class="gate-spacer" id="gateSpacer" aria-hidden="true"></div>' : '',
    heroHtml,
    mq,
    spotlightHtml(),
    catTiles,
    drop.length ? section('drop', esc(d.drop.name || 'النزلة الحالية'), d.drop.endsAt && countdown(d.drop.endsAt) ? `تنتهي بعد ${countdown(d.drop.endsAt)}. الحجز حسب الأسبقية.` : 'كمية محدودة، والحجز حسب الأسبقية.', grid(drop)) : '',
    fresh.length >= 3 ? section('new', 'وصل حديثاً', '', rail(fresh)) : '',
    hot.length >= 3 ? section('hot', 'الأكثر طلباً', 'القطع اللي يكثر عليها الطلب', rail(hot)) : '',
    orbitHtml(),
    allSec,
    wallHtml(),
    steps,
  ].join('');
}

function footerHtml() {
  const s = state.data?.store || {};
  const upd = state.data?.updatedAt ? new Date(state.data.updatedAt) : null;
  return `<footer class="foot">
    <div class="foot-brand"><img class="brand-logo" src="logo.jpg" alt="" width="46" height="46"><div><b>${esc(s.name || 'متجر رواسي')}</b><p>${esc(s.about || '')}</p></div></div>
    <div class="foot-links">
      ${s.instagram ? `<a href="https://instagram.com/${esc(s.instagram)}" target="_blank" rel="noopener">${icon('ig', 18)}<span>@${esc(s.instagram)}</span></a>` : ''}
    </div>
    ${upd ? `<p class="foot-upd">الكميات محدّثة ${relTime(upd)}</p>` : ''}
  </footer>`;
}

function relTime(d) {
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 90) return 'قبل لحظات';
  if (s < 3600) return `قبل ${Math.round(s / 60)} دقيقة`;
  if (s < 86400) return `قبل ${Math.round(s / 3600)} ساعة`;
  return 'بتاريخ ' + d.toLocaleDateString('ar-IQ', { day: 'numeric', month: 'long' });
}

function waLink(phone, text = '') {
  let p = String(phone || '').replace(/\D/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('0')) p = '964' + p.slice(1);
  return `https://wa.me/${p}${text ? '?text=' + encodeURIComponent(text) : ''}`;
}

function renderMain() {
  const main = $('#main');
  if (state.error) {
    main.innerHTML = state.error === 'empty'
      ? `<div class="state"><img class="brand-logo big" src="logo.jpg" alt="" width="96" height="96"><h1>القطع تنزل قريباً</h1><p>نجهّز المتجر حالياً. تابعنا على الانستقرام حتى توصلك أول نزلة.</p><a class="btn" href="https://instagram.com/rawaas_y" target="_blank" rel="noopener">${icon('ig', 18)}<span>@rawaas_y</span></a></div>`
      : `<div class="state"><h1>ما قدرنا نحمّل القطع</h1><p>تأكد من الإنترنت وجرّب مرة ثانية.</p><button type="button" class="btn" data-retry>إعادة المحاولة</button></div>`;
    return;
  }
  if (!state.data) return;
  main.innerHTML = homeHtml() + footerHtml();
  enhance();
  setupGate();
  setupSpotlight();
  setupWall();
  setupSeg();
}

function renderAll() {
  if (state.data) topbar();
  renderMain();
  updateBadges();
  renderLayer();
  setMeta();
}

function setMeta() {
  const s = state.data?.store;
  if (!s) return;
  const p = state.route.name === 'p' ? byId(state.route.id) : null;
  document.title = p ? `${p.name} — ${s.name}` : `${s.name} — ${s.tagline || ''}`.replace(/ — $/, '');
}

// ---------- الطبقة (صفحة المنتج، السلة، المفضلة، الطلب) ----------
function productHtml(p) {
  const s = state.data.store || {};
  const fav = state.fav.includes(p.id);
  const inCart = cartQty(p.id);
  const imgs = p.imgs?.length ? p.imgs : [null];
  const related = products().filter((x) => x.cat === p.cat && x.id !== p.id && x.status !== 'out').slice(0, 8);
  return `<div class="sheet sheet-product" role="dialog" aria-modal="true" aria-labelledby="pTitle">
    <button type="button" class="close" data-close aria-label="إغلاق">${icon('x', 22)}</button>
    <div class="pd">
      <div class="gallery">
        <div class="gal-track" id="galTrack" tabindex="0" aria-label="صور ${esc(p.name)}">
          ${imgs.map((src, i) => `<div class="gal-slide">${src ? `<img src="${esc(imgUrl(src))}" alt="${esc(p.name)}${imgs.length > 1 ? `، صورة ${i + 1}` : ''}" ${i ? 'loading="lazy"' : ''}>` : `<div class="img-empty"><span>${esc(p.name.trim()[0])}</span></div>`}</div>`).join('')}
        </div>
        ${imgs.length > 1 ? `<div class="gal-dots">${imgs.map((_, i) => `<button type="button" class="dot${i ? '' : ' on'}" data-slide="${i}" aria-label="صورة ${i + 1}"></button>`).join('')}</div>` : ''}
      </div>
      <div class="pd-info">
        <p class="pd-cat">${esc(p.cat)}</p>
        <h2 id="pTitle" class="pd-name">${esc(p.name)}</h2>
        <div class="pd-price">${priceHtml(p, 'big')}${p.was ? `<span class="save">توفّر ${money(p.was - p.price)}</span>` : ''}</div>
        <p class="pd-stock st-${p.status}">${p.status === 'out' ? 'نفدت هذه القطعة. تابعنا على الانستقرام حتى تعرف إذا رجعت.' : p.status === 'low' ? (p.left === 1 ? 'آخر قطعة متوفرة' : `باقي ${p.left} قطع فقط`) : 'متوفرة'}${p.drop && p.status !== 'out' ? '، ضمن النزلة الحالية' : ''}</p>
        ${p.desc ? `<p class="pd-desc">${esc(p.desc).replace(/\n/g, '<br>')}</p>` : ''}
        ${isBulk(p) ? `<div class="tiers" role="group" aria-label="أسعار الكمية">
          <b class="tiers-title">أسعار الكمية للتوزيعات</b>
          <div class="tiers-row">
            ${p.tiers.map((t) => `<button type="button" class="tier" data-setq="${t.qty}"${p.status !== 'out' && t.qty > p.max ? ' disabled' : ''}><span>${t.qty} قطعة</span><b>${money(t.price)}</b><small>${money(Math.round(t.price / t.qty))} للقطعة</small></button>`).join('')}
          </div>
          ${p.status !== 'out' && p.tiers.some((t) => t.qty > p.max) ? `<small class="muted">المتوفر حالياً ${p.max} قطعة.</small>` : ''}
        </div>` : ''}
        ${p.status === 'out' ? '' : `<div class="buy">
          <div class="stepper" role="group" aria-label="الكمية">
            <button type="button" data-step="1" aria-label="زيادة">${icon('plus', 18)}</button>
            ${isBulk(p) ? `<input id="pQty" class="qty-in" inputmode="numeric" aria-label="العدد" value="${Math.min(p.max, (p.tiers.find((t) => t.qty <= p.max) || { qty: 1 }).qty)}">` : '<output id="pQty" aria-live="polite">1</output>'}
            <button type="button" data-step="-1" aria-label="نقصان">${icon('minus', 18)}</button>
          </div>
          <button type="button" class="btn btn-buy" data-addq="${esc(p.id)}">${icon('bag', 20)}<span>${inCart ? `أضف للسلة (فيها ${inCart})` : 'أضف للسلة'}</span></button>
        </div>${isBulk(p) ? '<p class="p-total" id="pTotal" aria-live="polite"></p>' : ''}`}
        <div class="pd-actions">
          <button type="button" class="btn-text${fav ? ' on' : ''}" data-fav="${esc(p.id)}" aria-pressed="${fav}">${icon('heart', 18)}<span>المفضلة</span></button>
          <button type="button" class="btn-text" data-share="${esc(p.id)}">${icon('share', 18)}<span>مشاركة</span></button>
        </div>
        <ul class="pd-facts">
          <li>${icon('truck', 18)}<span>التوصيل ${s.deliveryFee ? money(s.deliveryFee) : ''}، ${esc(s.deliveryNote || 'لكل المحافظات')}</span></li>
          ${s.orderNote ? `<li>${icon('clock', 18)}<span>${esc(s.orderNote)}</span></li>` : ''}
        </ul>
      </div>
    </div>
    ${related.length ? `<div class="pd-related"><h3>من نفس القسم</h3>${rail(related)}</div>` : ''}
  </div>`;
}

function cartHtml() {
  const t = cartTotals();
  const all = cartLines();
  return `<div class="sheet sheet-side" role="dialog" aria-modal="true" aria-labelledby="cartT">
    <div class="side-head"><h2 id="cartT">السلة</h2><button type="button" class="close" data-close aria-label="إغلاق">${icon('x', 22)}</button></div>
    ${all.length ? `<ul class="lines">
      ${all.map((l) => {
        const out = l.p.status === 'out';
        const over = !out && l.qty > l.p.max;
        return `<li class="line${out ? ' is-out' : ''}">
          <a class="line-img" href="#/p/${encodeURIComponent(l.p.id)}">${photo(l.p, { cls: 'thumb' })}</a>
          <div class="line-body">
            <b>${esc(l.p.name)}</b>
            <span class="line-price">${isBulk(l.p) ? `${money(Math.round(unitOf(l.p, Math.min(l.qty, l.p.max))))} للقطعة · المجموع ${money(lineTotal(l.p, Math.min(l.qty, l.p.max)))}${tierFor(l.p, Math.min(l.qty, l.p.max)) ? ' <small class="tier-on">سعر الكمية</small>' : ''}` : money(l.p.price)}</span>
            ${out ? '<span class="warn">نفدت، شيلها من السلة</span>' : over ? `<span class="warn">المتوفر صار ${l.p.max} فقط</span>` : ''}
            ${out ? '' : `<div class="stepper sm" role="group" aria-label="كمية ${esc(l.p.name)}">
              <button type="button" data-cq="${esc(l.p.id)}" data-d="1" aria-label="زيادة" ${l.qty >= l.p.max ? 'disabled' : ''}>${icon('plus', 16)}</button>
              ${isBulk(l.p) ? `<input class="qty-in" inputmode="numeric" data-cqset="${esc(l.p.id)}" aria-label="العدد" value="${Math.min(l.qty, l.p.max)}">` : `<output>${Math.min(l.qty, l.p.max)}</output>`}
              <button type="button" data-cq="${esc(l.p.id)}" data-d="-1" aria-label="نقصان">${icon('minus', 16)}</button>
            </div>`}
          </div>
          <button type="button" class="line-rm" data-rm="${esc(l.p.id)}" aria-label="شيل ${esc(l.p.name)}">${icon('trash', 18)}</button>
        </li>`;
      }).join('')}
    </ul>
    <div class="sum">
      <div><span>القطع (${t.count})</span><b>${money(t.items)}</b></div>
      <div><span>التوصيل</span><b>${money(t.fee)}</b></div>
      <div class="sum-total"><span>المجموع</span><b>${money(t.total)}</b></div>
    </div>
    <div class="side-foot">
      <a class="btn btn-buy wide${t.count ? '' : ' disabled'}" href="#/checkout" ${t.count ? '' : 'aria-disabled="true" tabindex="-1"'}>أكمل الحجز</a>
      ${state.data.store.orderNote ? `<p class="hint">${esc(state.data.store.orderNote)}</p>` : ''}
    </div>` : `<div class="empty"><p>السلة فارغة. ضيف القطع اللي عجبتك وارجع هنا.</p><button type="button" class="btn" data-close>تصفّح القطع</button></div>`}
  </div>`;
}

function favHtml() {
  const list = state.fav.map(byId).filter(Boolean);
  return `<div class="sheet sheet-side" role="dialog" aria-modal="true" aria-labelledby="favT">
    <div class="side-head"><h2 id="favT">المفضلة</h2><button type="button" class="close" data-close aria-label="إغلاق">${icon('x', 22)}</button></div>
    ${list.length ? `<div class="side-scroll">${grid(list)}</div>` : `<div class="empty"><p>اضغط القلب على أي قطعة حتى تحفظها هنا وترجعلها بعدين.</p><button type="button" class="btn" data-close>تصفّح القطع</button></div>`}
  </div>`;
}

function checkoutHtml() {
  const t = cartTotals();
  if (!t.count) return cartHtml();
  const b = read(LS.buyer, {});
  const govs = state.data.store.governorates || [];
  return `<div class="sheet sheet-side" role="dialog" aria-modal="true" aria-labelledby="coT">
    <div class="side-head"><a class="close back" href="#/cart" aria-label="رجوع للسلة">${icon('chev', 22)}</a><h2 id="coT">معلومات التوصيل</h2><button type="button" class="close" data-close aria-label="إغلاق">${icon('x', 22)}</button></div>
    <form class="form" id="coForm" novalidate>
      <label class="field"><span>الاسم</span><input name="name" required autocomplete="name" value="${esc(b.name || '')}"></label>
      <label class="field"><span>رقم الهاتف</span><input name="phone" required inputmode="tel" autocomplete="tel" dir="ltr" placeholder="07xx xxx xxxx" value="${esc(b.phone || '')}"></label>
      <label class="field"><span>المحافظة</span><select name="gov" required><option value="">اختار المحافظة</option>${govs.map((g) => `<option${b.gov === g ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <label class="field"><span>العنوان</span><input name="address" required autocomplete="street-address" placeholder="المنطقة، أقرب نقطة دالة" value="${esc(b.address || '')}"></label>
      <label class="field"><span>حسابك بالانستقرام <small>اختياري</small></span><input name="ig" dir="ltr" placeholder="@" value="${esc(b.ig || '')}"></label>
      <label class="field"><span>ملاحظة <small>اختياري</small></span><textarea name="note" rows="2" placeholder="مثلاً: هدية، تغليف خاص…"></textarea></label>
      <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
      <div class="sum">
        <div><span>القطع (${t.count})</span><b>${money(t.items)}</b></div>
        <div><span>التوصيل</span><b>${money(t.fee)}</b></div>
        <div class="sum-total"><span>المجموع</span><b>${money(t.total)}</b></div>
      </div>
      <p class="form-err" id="coErr" role="alert" hidden></p>
      ${state.data.store.orderUrl
        ? `<button class="btn btn-buy wide" type="submit" id="coBtn">${icon('check', 18)}<span>ثبّت الطلب</span></button>
      <p class="hint">طلبك يوصلنا مباشرة وينحجز إلك، ونجهّز رسالته حتى ترسلها لنا بدايركت الانستقرام بضغطة.${state.data.store.dmHours ? ' ' + esc(state.data.store.dmHours) + '.' : ''}</p>`
        : `<button class="btn btn-buy wide" type="submit">${icon('ig', 18)}<span>جهّز رسالة الحجز</span></button>
      <p class="hint">الحجز يتم بدايركت الانستقرام. نجهّز لك رسالة فيها قطعك ومعلوماتك، وأنت ترسلها لنا.${state.data.store.dmHours ? ' ' + esc(state.data.store.dmHours) + '.' : ''}</p>`}
    </form>
  </div>`;
}

function orderText(buyer, ref) {
  const s = state.data.store;
  const t = cartTotals();
  const lines = t.lines.map((l, i) => {
    const q = Math.min(l.qty, l.p.max);
    return `${i + 1}. ${l.p.name} × ${q} — ${money(lineTotal(l.p, q))}${tierFor(l.p, q) ? ' (سعر الكمية)' : ''}`;
  });
  return [
    `حجز من موقع ${s.name} (${ref})`,
    '',
    ...lines,
    '',
    `القطع: ${money(t.items)}`,
    `التوصيل: ${money(t.fee)}`,
    `المجموع: ${money(t.total)}`,
    '',
    `الاسم: ${buyer.name}`,
    `الهاتف: ${buyer.phone}`,
    `المحافظة: ${buyer.gov}`,
    `العنوان: ${buyer.address}`,
    buyer.ig ? `الانستقرام: ${buyer.ig}` : '',
    buyer.note ? `ملاحظة: ${buyer.note}` : '',
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim();
}

let lastOrder = null;
function doneHtml() {
  const o = lastOrder;
  if (!o) return cartHtml();
  const s = state.data.store;
  if (o.sent) {
    return `<div class="sheet sheet-side" role="dialog" aria-modal="true" aria-labelledby="doneT">
    <div class="side-head"><h2 id="doneT">وصلنا طلبك ✓</h2><button type="button" class="close" data-close aria-label="إغلاق">${icon('x', 22)}</button></div>
    <div class="side-scroll done done-ok">
      <div class="ok-badge">${icon('check', 30)}</div>
      <p class="ok-no">رقم طلبك <b>#${esc(o.no)}</b></p>
      <p>انحجزت القطع إلك. راح نتواصل وياك على رقم <b dir="ltr">${esc(o.phone)}</b> حتى نأكد الطلب ونرتب التوصيل.</p>
      ${o.changed?.length ? `<p class="warn">تعدّلت كمية: ${esc(o.changed.join('، '))} حسب المتوفر.</p>` : ''}
      <div class="sum"><div class="sum-total"><span>المجموع مع التوصيل</span><b>${money(o.total)}</b></div></div>
      <a class="btn btn-buy wide dm-big" href="https://ig.me/m/${esc(s.instagram || 'rawaas_y')}" target="_blank" rel="noopener" data-dm>${icon('ig', 20)}<span>أرسل الطلب بدايركت @${esc(s.instagram || 'rawaas_y')}</span></a>
      <p class="hint">${o.copied ? 'رسالة طلبك منسوخة جاهزة.' : 'نسخنا رسالة طلبك.'} اضغط الزر، ينفتح الدايركت مالنا بالانستقرام، والصق الرسالة (اضغط مطوّلاً ← لصق) وأرسلها.</p>
      <pre class="order-text" tabindex="0">${esc(o.text)}</pre>
      <div class="send-row"><button type="button" class="btn-text" data-copy>${icon('copy', 18)}<span>انسخ الرسالة مرة ثانية</span></button><button type="button" class="btn-text" data-close>رجوع للمتجر</button></div>
    </div>
  </div>`;
  }
  return `<div class="sheet sheet-side" role="dialog" aria-modal="true" aria-labelledby="doneT">
    <div class="side-head"><h2 id="doneT">باقي خطوة وحدة</h2><button type="button" class="close" data-close aria-label="إغلاق">${icon('x', 22)}</button></div>
    <div class="side-scroll done">
      <p>الحجز يتم بدايركت حسابنا بالانستقرام. ${o.copied ? 'نسخنا رسالة الحجز،' : 'انسخ رسالة الحجز تحت،'} افتح الدايركت والصقها، ونأكد حجزك هناك.</p>
      <ol class="steps steps-sm">
        <li><b>${o.copied ? 'تم نسخ الرسالة' : 'انسخ الرسالة'}</b><button type="button" class="btn btn-line" data-copy>${icon(o.copied ? 'check' : 'copy', 18)}<span>${o.copied ? 'انسخها مرة ثانية' : 'انسخ الرسالة'}</span></button></li>
        <li><b>افتح الدايركت والصقها</b><div class="send-row">
          <a class="btn btn-buy" href="https://ig.me/m/${esc(s.instagram || 'rawaas_y')}" target="_blank" rel="noopener" data-dm>${icon('ig', 18)}<span>افتح دايركت @${esc(s.instagram || 'rawaas_y')}</span></a>
        </div></li>
      </ol>
      <pre class="order-text" tabindex="0">${esc(o.text)}</pre>
      <p class="hint">${esc(s.orderNote || '')} الحجز ينثبت بعد ما نأكده لك بالدايركت.</p>
      <div class="send-row"><button type="button" class="btn-text" data-clear>${icon('trash', 18)}<span>فرّغ السلة</span></button><button type="button" class="btn-text" data-close>رجوع للمتجر</button></div>
    </div>
  </div>`;
}

let lastFocus = null;
function renderLayer() {
  const layer = $('#layer');
  const r = state.route;
  let html = '';
  if (state.data) {
    if (r.name === 'p') {
      const p = byId(r.id);
      html = p ? productHtml(p) : `<div class="sheet sheet-side" role="dialog" aria-modal="true"><div class="side-head"><h2>القطعة مو موجودة</h2><button type="button" class="close" data-close aria-label="إغلاق">${icon('x', 22)}</button></div><div class="empty"><p>يمكن انباعت أو انشالت من المتجر.</p><button type="button" class="btn" data-close>تصفّح القطع</button></div></div>`;
    } else if (r.name === 'cart') html = cartHtml();
    else if (r.name === 'fav') html = favHtml();
    else if (r.name === 'checkout') html = checkoutHtml();
    else if (r.name === 'done') html = doneHtml();
  }
  const open = !!html;
  if (open && layer.hidden) lastFocus = document.activeElement;
  layer.hidden = !open;
  document.body.classList.toggle('locked', open);
  layer.innerHTML = open ? `<div class="scrim" data-close></div>${html}` : '';
  if (open) {
    const first = layer.querySelector('.sheet .close, .sheet button, .sheet a');
    first?.focus({ preventScroll: true });
    layer.querySelector('.sheet')?.scrollTo?.(0, 0);
    bindGallery();
    updPTotal();
  } else if (lastFocus) {
    lastFocus.focus?.({ preventScroll: true });
    lastFocus = null;
  }
}

// المجموع الحي بصفحة منتج التوزيعات حسب العدد
function updPTotal() {
  const el = $('#pQty');
  const out = $('#pTotal');
  const p = byId(state.route.id);
  if (!el || !out || !isBulk(p)) return;
  const q = Math.max(0, Math.floor(Number(String(el.value).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))) || 0));
  const t = tierFor(p, q);
  for (const b of document.querySelectorAll('.tier')) b.classList.toggle('on', !!t && Number(b.dataset.setq) === t.qty);
  if (!q) return (out.textContent = '');
  const over = q > p.max ? ` المتوفر ${p.max} فقط.` : '';
  out.innerHTML = `${q} قطعة = <b>${money(lineTotal(p, Math.min(q, p.max)))}</b>${t ? ` <span class="tier-on">سعر الكمية</span>` : ''} <small>(${money(Math.round(unitOf(p, Math.min(q, p.max))))} للقطعة)</small>${over}`;
}

function bindGallery() {
  const track = $('#galTrack');
  if (!track) return;
  track.addEventListener('scroll', () => {
    const i = Math.round(Math.abs(track.scrollLeft) / track.clientWidth);
    document.querySelectorAll('.gal-dots .dot').forEach((d, n) => d.classList.toggle('on', n === i));
  }, { passive: true });
}

function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, id] = h.split('/');
  return { name: ['p', 'cart', 'fav', 'checkout', 'done'].includes(name) ? name : '', id: id ? decodeURIComponent(id) : '' };
}
function onRoute() {
  state.route = parseRoute();
  if (state.route.name === 'done' && !lastOrder) return closeLayer();
  renderLayer();
  setMeta();
}
function closeLayer() {
  if (location.hash && location.hash !== '#') {
    history.pushState('', document.title, location.pathname + location.search);
  }
  onRoute();
}

// ---------- إشعار صغير ----------
let toastTimer = null;
function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<a href="${action.href}">${esc(action.label)}</a>` : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    ta.remove();
    return ok;
  }
}

// ---------- الأحداث ----------
function bind() {
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('button, a');
    if (!t) {
      if (e.target.closest('[data-close]')) closeLayer();
      return;
    }
    const d = t.dataset;
    if (d.close !== undefined) {
      e.preventDefault();
      return closeLayer();
    }
    if (d.fav) return toggleFav(d.fav);
    if (d.add) return addToCart(d.add, 1);
    if (d.setq) {
      const el = $('#pQty');
      if (el) el.value = d.setq;
      return updPTotal();
    }
    if (d.addq) {
      const qe = $('#pQty');
      const q = Number(qe?.value ?? qe?.textContent) || 1;
      addToCart(d.addq, q);
      return renderLayer();
    }
    if (d.step) {
      const out = $('#pQty');
      const p = byId(state.route.id);
      if (!out || !p) return;
      const cur = Number(out.value ?? out.textContent) || 1;
      const next = Math.max(1, Math.min(p.max - cartQty(p.id) || 1, cur + Number(d.step)));
      if ('value' in out && out.tagName === 'INPUT') out.value = next;
      else out.textContent = next;
      return updPTotal();
    }
    if (d.cq) {
      setQty(d.cq, cartQty(d.cq) + Number(d.d));
      clampCart();
      return renderLayer();
    }
    if (d.rm) {
      setQty(d.rm, 0);
      return renderLayer();
    }
    if (d.cat) {
      state.cat = d.cat;
      renderMain();
      return $('#all')?.scrollIntoView({ block: 'start' });
    }
    if (d.reset !== undefined) {
      state.cat = 'all';
      state.q = '';
      state.onlyAvail = false;
      $('#q').value = '';
      return renderMain();
    }
    if (d.retry !== undefined) return load();
    if (d.scroll) {
      e.preventDefault();
      return document.getElementById(d.scroll)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    if (d.slide) {
      const track = $('#galTrack');
      const i = Number(d.slide);
      track?.scrollTo({ left: -i * track.clientWidth * (getComputedStyle(track).direction === 'rtl' ? 1 : -1), behavior: 'smooth' });
      return;
    }
    if (d.share) {
      const p = byId(d.share);
      const url = location.href.split('#')[0] + '#/p/' + encodeURIComponent(d.share);
      if (navigator.share) {
        try {
          await navigator.share({ title: p?.name, text: `${p?.name} — ${money(p?.price)}`, url });
        } catch {}
      } else if (await copy(url)) toast('نسخنا رابط القطعة');
      return;
    }
    if (d.dm !== undefined && lastOrder) {
      copy(lastOrder.text); // ننسخها مرة ثانية حتى تكون جاهزة للصق بالدايركت
      return;
    }
    if (d.copy !== undefined && lastOrder) {
      lastOrder.copied = await copy(lastOrder.text);
      toast(lastOrder.copied ? 'نسخنا رسالة الحجز' : 'ما قدرنا ننسخ، حدد النص وانسخه يدوياً');
      return renderLayer();
    }
    if (d.clear !== undefined) {
      state.cart = [];
      saveCart();
      lastOrder = null;
      toast('فرّغنا السلة');
      return closeLayer();
    }
    if (t.id === 'themeBtn') return toggleTheme();
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'pQty') return updPTotal();
    if (e.target.id === 'q') {
      state.q = e.target.value.trim();
      clearTimeout(bind.qt);
      bind.qt = setTimeout(() => {
        renderMain();
        if (state.q) $('#all')?.scrollIntoView({ block: 'start' });
      }, 180);
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.dataset?.cqset) {
      const v = Math.max(0, Math.floor(Number(String(e.target.value).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))) || 0));
      setQty(e.target.dataset.cqset, v);
      clampCart();
      return renderLayer();
    }
    if (e.target.id === 'sort') {
      state.sort = e.target.value;
      renderMain();
    } else if (e.target.id === 'onlyAvail') {
      state.onlyAvail = e.target.checked;
      renderMain();
    }
  });
  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'coForm') return;
    e.preventDefault();
    const f = e.target;
    const buyer = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()]));
    const phone = buyer.phone.replace(/[\s-]/g, '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
    const err = $('#coErr');
    let msg = '';
    if (!buyer.name) msg = 'اكتب اسمك.';
    else if (!/^(\+?964|0)?7\d{9}$/.test(phone)) msg = 'اكتب رقم هاتف عراقي صحيح، مثل 07701234567.';
    else if (!buyer.gov) msg = 'اختار المحافظة.';
    else if (!buyer.address) msg = 'اكتب العنوان حتى نوصلك.';
    if (msg) {
      err.textContent = msg;
      err.hidden = false;
      return;
    }
    buyer.phone = phone;
    write(LS.buyer, { name: buyer.name, phone, gov: buyer.gov, address: buyer.address, ig: buyer.ig });
    const ref = 'R' + Date.now().toString(36).slice(-5).toUpperCase();
    const text = orderText(buyer, ref);
    const url = state.data.store.orderUrl;
    if (url) {
      const copiedEarly = await copy(text);
      const btn = $('#coBtn');
      if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'جاري الإرسال…'; }
      try {
        const items = cartTotals().lines.map((l) => ({ id: l.p.id, qty: Math.min(l.qty, l.p.max) }));
        const res = await fetch(url, { method: 'POST', body: JSON.stringify({ ref, items, website: buyer.website || '', customer: { name: buyer.name, phone, gov: buyer.gov, address: buyer.address, ig: buyer.ig, note: buyer.note } }) });
        const r = await res.json();
        if (!r.ok) throw Object.assign(new Error(r.error || 'ما وصل الطلب'), { shown: true });
        const text2 = text.replace(`(${ref})`, `(${ref}) — رقم الطلب #${r.no}`);
        const copied2 = (await copy(text2)) || copiedEarly;
        lastOrder = { sent: true, ref, no: r.no, total: r.total, changed: r.changed || [], phone, text: text2, copied: copied2, at: new Date().toISOString() };
        const hist = read(LS.orders, []);
        hist.unshift({ ref, no: r.no, at: lastOrder.at, total: r.total });
        write(LS.orders, hist.slice(0, 20));
        state.cart = [];
        saveCart();
        location.hash = '#/done';
        return;
      } catch (ex) {
        if (btn) { btn.disabled = false; btn.querySelector('span').textContent = 'ثبّت الطلب'; }
        if (ex.shown) {
          err.textContent = ex.message;
          err.hidden = false;
          return;
        }
        // ما وصل (انترنت أو خلل): نرجع لطريقة الدايركت حتى ما يضيع الطلب
      }
    }
    const copied = await copy(text);
    lastOrder = { ref, text, copied, at: new Date().toISOString() };
    const hist = read(LS.orders, []);
    hist.unshift({ ref, at: lastOrder.at, total: cartTotals().total });
    write(LS.orders, hist.slice(0, 20));
    location.hash = '#/done';
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#layer').hidden) closeLayer();
    if (e.key === 'Tab' && !$('#layer').hidden) {
      const items = [...$('#layer').querySelectorAll('.sheet a[href], .sheet button:not([disabled]), .sheet input, .sheet select, .sheet textarea, .sheet [tabindex="0"]')];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  setupCursor();
  setupSounds();
  window.addEventListener('hashchange', onRoute);
  // نحدّث الكميات لما يرجع الزبون للصفحة، وكل دقيقتين وهو فاتحها.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastFetch > 30000) load({ silent: true });
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') load({ silent: true });
  }, 120000);
  setInterval(() => state.data && topbar(), 60000);
  const head = $('#head');
  window.addEventListener('scroll', () => head.classList.toggle('scrolled', window.scrollY > 8), { passive: true });
}

// ---------- الوضع الليلي ----------
function applyTheme() {
  const t = read(LS.theme, '');
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}
function toggleTheme() {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  write(LS.theme, dark ? 'light' : 'dark');
  applyTheme();
}

applyTheme();
bind();
state.route = parseRoute();
load();
