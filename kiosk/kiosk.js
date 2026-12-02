// קיוסק לחנויות: מבוסס על אותם נתונים ומחירים של הקטלוג (shared/catalog-data.js)

// ---------- הגדרות ----------
const IDLE_SECONDS = 75;          // בלי נגיעה - מופיע "עדיין כאן?"
const IDLE_COUNTDOWN = 15;        // ואז חוזר למסך הפתיחה
const RELOAD_AFTER_HOURS = 6;     // במסך הפתיחה טוענים מחדש כדי לקבל מחירים ותמונות מעודכנים
const NANO_COST = 150;            // עלות ציפוי ננו, כמו בקטלוג

const params = new URLSearchParams(location.search);
const SHOW_PRICES = params.get('price') !== '0';
const STORE_KEY = (params.get('store') || '').toLowerCase().trim();

const ATTRACT_PHOTOS = [
  'MTI-718/1.jpg', 'MTI-727/2.jpg', 'MTI-742/1.jpg', 'MTI-721/2.jpg', 'MTI-769/1.jpg', 'MTI-724/1.jpg',
  'MTI-726/2.jpg', 'MTI-749/4.jpg', 'MTI-728/3.jpg', 'MTI-769/2.jpg', 'MTI-765/3.jpg', 'MTI-726/3.jpg'
];

const FAMILIES = [
  { id: 'front', title: 'בין שני קירות', sub: 'מקלחון חזיתי', photo: 'MTI-727/2.jpg',
    cats: ['מקלחון חזיתי'] },
  { id: 'corner', title: 'פינתי', sub: 'מקלחון בפינת החדר', photo: 'MTI-742/1.jpg',
    cats: ['מקלחון פינתי'] },
  { id: 'bath', title: 'אמבטיון', sub: 'מחיצה מעל האמבטיה', photo: 'MTI-769/1.jpg',
    cats: ['אמבטיון סגירה חלקית', 'אמבטיון סגירה מלאה חזיתי', 'אמבטיון סגירה מלאה פינתי'] },
  { id: 'slide', title: 'דלתות הזזה', sub: 'נפתח בלי לתפוס מקום', photo: 'MTI-880/4.jpg',
    cats: ['מקלחון הזזה צינור חזיתי', 'מקלחון הזזה CNC חזיתי', 'מקלחון הזזה CNC פינתי', 'מקלחון הזזה מסילה מוסתרת חזיתי', 'מקלחון הזזה מסילה מוסתרת פינתי'] }
];

// שם קצר לקטגוריה בתוך המשפחה (לכפתורי הסינון)
const CHIP_LABEL = {
  'אמבטיון סגירה חלקית': 'סגירה חלקית',
  'אמבטיון סגירה מלאה חזיתי': 'סגירה מלאה, חזיתי',
  'אמבטיון סגירה מלאה פינתי': 'סגירה מלאה, פינתי',
  'מקלחון הזזה צינור חזיתי': 'צינור עליון',
  'מקלחון הזזה CNC חזיתי': 'CNC חזיתי',
  'מקלחון הזזה CNC פינתי': 'CNC פינתי',
  'מקלחון הזזה מסילה מוסתרת חזיתי': 'מסילה מוסתרת, חזיתי',
  'מקלחון הזזה מסילה מוסתרת פינתי': 'מסילה מוסתרת, פינתי'
};

// ---------- עזרים ----------
const $ = id => document.getElementById(id);
const enc = p => p.split('/').map(encodeURIComponent).join('/');
const money = n => Math.round(n).toLocaleString('he-IL');
const splitName = m => { const [code, ...rest] = m.name.split(' - '); return { code, desc: rest.join(' - ') }; };
const isCorner = m => !!(showerCategory(m) || {}).isCorner;
const depthsOf = m => m.depths || m.widths;
const closest = (list, target) => list.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
const renderSrc = m => `../${enc(`מקלחונים/2D/MTI-${m.id}.jpg`)}`;
const fallbackSrc = m => `../${enc(m.file)}`;
const glassSrc = g => `../${enc(`סוגי זכוכיות/${g.name}.jpeg`)}`;
const colorSrc = c => `../${enc(c.file)}`;
const photosOf = m => ((typeof KIOSK_GALLERY !== 'undefined' && KIOSK_GALLERY[`MTI-${m.id}`]) || []).map(n => `./gallery/MTI-${m.id}/${n}`);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function track(name, p) { try { gtag('event', name, Object.assign({ surface: 'kiosk' }, p || {})); } catch (e) {} }

function imgWithFallback(m, cls) {
  return `<img class="${cls || ''}" src="${renderSrc(m)}" alt="${esc(m.name)}" loading="lazy"
    onerror="this.onerror=null; this.src='${fallbackSrc(m)}'" />`;
}

// ---------- מצב ----------
const state = { family: null, chip: 'all', model: null, w1: null, w2: 0, h: SHOWER_STANDARD_HEIGHT, color: null, glass: 0, nano: false, stage: 'render', photo: 0 };
const loadedAt = Date.now();

// ---------- מיתוג חנות ----------
function storeInfo() {
  if (!STORE_KEY) return null;
  const s = DEFAULT_STORES_MAP[STORE_KEY];
  const name = params.get('name') || (s ? s.name : STORE_KEY.toUpperCase());
  const logo = s ? s.logo.replace(/^\.\//, '../') : `../stores/${STORE_KEY}.png`;
  return { name, logo };
}

function renderBrand() {
  const store = storeInfo();
  const mti = '<img src="../mtilogo.jpg" alt="MTI ISRAEL" />';
  const storeImg = store ? `<img src="${store.logo}" alt="${esc(store.name)}" onerror="this.remove()" />` : '';
  document.querySelectorAll('[data-brand]').forEach(el => {
    el.innerHTML = store ? `${storeImg}<span class="sep"></span>${mti}` : mti;
  });
  $('attractLogos').innerHTML = store ? `${storeImg}${mti}` : mti;
}

// ---------- מסכים ----------
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
  const page = document.querySelector(`#${id} .page, #${id} .panel-scroll`);
  if (page && id !== 'models') page.scrollTop = 0;
}

function buildMosaic() {
  const cols = window.innerWidth > window.innerHeight ? 5 : 3;
  const html = [];
  for (let c = 0; c < cols; c++) {
    const list = ATTRACT_PHOTOS.slice(c * 2).concat(ATTRACT_PHOTOS.slice(0, c * 2));
    const imgs = list.map(p => `<img src="./gallery/${p}" alt="" />`).join('');
    html.push(`<div class="col" style="animation-delay:-${c * 9}s">${imgs}${imgs}</div>`);
  }
  $('mosaic').innerHTML = html.join('');
}

function startSession() {
  track('kiosk_start');
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } catch (e) {}
  show('families');
  armIdle();
}

function endSession(reason) {
  track('kiosk_end', { reason: reason || 'button' });
  closeSummary();
  $('idleModal').classList.remove('on');
  clearTimeout(idleTimer); clearInterval(countdownTimer);
  Object.assign(state, { family: null, chip: 'all', model: null, color: null, glass: 0, nano: false, stage: 'render', photo: 0 });
  if ((Date.now() - loadedAt) / 3600000 > RELOAD_AFTER_HOURS) { location.reload(); return; }
  show('attract');
}

// ---------- משפחות ----------
function renderFamilies() {
  $('familyGrid').innerHTML = FAMILIES.map(f => {
    const count = CATALOG_DATA.models.filter(m => f.cats.includes(m.cat)).length;
    return `
      <button class="family" onclick="openFamily('${f.id}')">
        <img src="./gallery/${f.photo}" alt="" />
        <div class="cap"><b>${f.title}</b><span>${f.sub} · ${count} דגמים</span></div>
      </button>`;
  }).join('');
}

function openFamily(id) {
  state.family = FAMILIES.find(f => f.id === id);
  state.chip = 'all';
  track('kiosk_family', { family: id });
  $('familyTitle').innerText = state.family.title;
  $('familyLead').innerText = 'בחרו דגם כדי לעצב אותו: גוון, זכוכית ומידות.';
  renderChips();
  renderModels();
  show('models');
  document.querySelector('#models .page').scrollTop = 0;
}

function renderChips() {
  const cats = state.family.cats.filter(c => CATALOG_DATA.models.some(m => m.cat === c));
  const box = $('familyChips');
  if (cats.length < 2) { box.innerHTML = ''; return; }
  box.innerHTML = [['all', 'הכל']].concat(cats.map(c => [c, CHIP_LABEL[c] || c]))
    .map(([v, label]) => `<button class="chip ${state.chip === v ? 'on' : ''}" onclick="setChip('${esc(v)}')">${esc(label)}</button>`).join('');
}

function setChip(v) { state.chip = v; renderChips(); renderModels(); }

// המחיר הנמוך ביותר לדגם: המידה הקטנה, גובה סטנדרטי, הגוון והזכוכית הזולים, בלי ננו
function fromPrice(m) {
  const colors = CATALOG_DATA.colors.filter(c => showerColorAllowed(m, c));
  const mult = Math.min(...colors.map(c => c.mult));
  const color = colors.find(c => c.mult === mult);
  const glassCost = Math.min(...CATALOG_DATA.glasses.map(g => g.cost));
  return showerRetailPrice({
    model: m, width1: Math.min(...m.widths), width2: isCorner(m) ? Math.min(...depthsOf(m)) : 0,
    height: SHOWER_STANDARD_HEIGHT, color, glassCostPerM2: glassCost
  });
}

function renderModels() {
  const list = CATALOG_DATA.models.filter(m => state.family.cats.includes(m.cat) && (state.chip === 'all' || m.cat === state.chip));
  $('modelGrid').innerHTML = list.map(m => {
    const { code, desc } = splitName(m);
    const from = SHOW_PRICES ? `<div class="from num">החל מ-<strong>${money(fromPrice(m))}</strong> ₪</div>` : '';
    return `
      <button class="model-card" onclick="openModel('${m.id}')">
        <div class="pic">${imgWithFallback(m)}</div>
        <b>${esc(desc)}</b>
        <span class="code">${esc(code)}</span>
        ${from}
      </button>`;
  }).join('');
}

// ---------- עיצוב דגם ----------
function openModel(id) {
  const m = CATALOG_DATA.models.find(x => x.id === id);
  state.model = m;
  state.w1 = closest(m.widths, isCorner(m) ? 90 : 100);
  state.w2 = isCorner(m) ? closest(depthsOf(m), 90) : 0;
  state.h = SHOWER_STANDARD_HEIGHT;
  // שומרים גוון וזכוכית שכבר נבחרו, אם הם קיימים בדגם הזה
  const allowed = CATALOG_DATA.colors.filter(c => showerColorAllowed(m, c));
  if (!state.color || !allowed.includes(state.color)) state.color = allowed[0];
  state.stage = 'render';
  state.photo = 0;
  track('select_model', { category: m.cat, model: splitName(m).code });

  const { code, desc } = splitName(m);
  $('dCode').innerText = code;
  $('dName').innerText = desc;
  $('dCat').innerText = m.cat;
  $('tabPhotos').style.display = photosOf(m).length ? '' : 'none';
  $('tabPhotos').innerText = `תמונות מהשטח (${photosOf(m).length})`;

  renderSwatches();
  renderGlasses();
  renderDims();
  renderNano();
  renderStage();
  updatePrice();
  show('design');
}

function renderSwatches() {
  const m = state.model;
  const colors = CATALOG_DATA.colors.filter(c => showerColorAllowed(m, c));
  // שורה אחת: מספר העמודות כמספר הגוונים (לפחות 5, כדי שגוון בודד לא יתנפח)
  $('swatches').style.gridTemplateColumns = `repeat(${Math.max(colors.length, 5)}, minmax(0, 1fr))`;
  $('swatches').innerHTML = colors.map(c => {
    const idx = CATALOG_DATA.colors.indexOf(c);
    return `
      <button class="swatch ${c === state.color ? 'on' : ''}" onclick="pickColor(${idx})">
        <span class="ring"><img src="${colorSrc(c)}" alt="" /></span>${esc(c.name)}
      </button>`;
  }).join('');
  $('colorName').innerText = state.color.name;
}

function renderGlasses() {
  $('glasses').innerHTML = CATALOG_DATA.glasses.map((g, i) => `
    <button class="glass ${i === state.glass ? 'on' : ''}" onclick="pickGlass(${i})">
      <img src="${glassSrc(g)}" alt="" loading="lazy" />${esc(g.name)}
    </button>`).join('');
  $('glassName').innerText = CATALOG_DATA.glasses[state.glass].name;
}

function stepper(key, label, list, value, hint) {
  const i = list.indexOf(value);
  return `
    <div class="stepper">
      <label>${label}</label>
      <div class="row">
        <button aria-label="הגדלה" data-step="${key}" data-dir="1" ${i >= list.length - 1 ? 'disabled' : ''}>+</button>
        <output class="num">${value}<small>ס"מ</small></output>
        <button aria-label="הקטנה" data-step="${key}" data-dir="-1" ${i <= 0 ? 'disabled' : ''}>−</button>
      </div>
      <div class="hint">${hint}</div>
    </div>`;
}

function renderDims() {
  const m = state.model;
  const range = l => `${Math.min(...l)}–${Math.max(...l)} ס"מ`;
  let html = stepper('w1', isCorner(m) ? 'רוחב (צלע א\')' : 'רוחב', m.widths, state.w1, `אפשר ${range(m.widths)}`);
  if (isCorner(m)) html += stepper('w2', 'עומק (צלע ב\')', depthsOf(m), state.w2, `אפשר ${range(depthsOf(m))}`);
  html += stepper('h', 'גובה', SHOWER_HEIGHTS, state.h, state.h === SHOWER_STANDARD_HEIGHT ? 'גובה סטנדרטי' : `סטנדרט: ${SHOWER_STANDARD_HEIGHT} ס"מ`);
  $('dims').innerHTML = html;
}

function stepDim(key, dir) {
  const m = state.model;
  const list = key === 'w1' ? m.widths : key === 'w2' ? depthsOf(m) : SHOWER_HEIGHTS;
  const i = list.indexOf(state[key]) + dir;
  if (i < 0 || i >= list.length) return false;
  state[key] = list[i];
  renderDims();
  updatePrice();
  return true;
}

// לחיצה ארוכה על + / − ממשיכה לשנות
let holdTimer = null;
function stopHold() { clearTimeout(holdTimer); holdTimer = null; }
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-step]');
  if (!b || b.disabled) return;
  const key = b.dataset.step, dir = Number(b.dataset.dir);
  stepDim(key, dir);
  let delay = 450;
  const again = () => { if (stepDim(key, dir)) { delay = Math.max(90, delay * 0.75); holdTimer = setTimeout(again, delay); } };
  holdTimer = setTimeout(again, delay);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach(t => document.addEventListener(t, stopHold));

function pickColor(idx) { state.color = CATALOG_DATA.colors[idx]; renderSwatches(); renderTags(); updatePrice(); }
function pickGlass(i) { state.glass = i; renderGlasses(); renderTags(); updatePrice(); }
function toggleNano() { state.nano = !state.nano; renderNano(); updatePrice(); }
function renderNano() { $('nanoToggle').classList.toggle('on', state.nano); }

function currentPrice() {
  const s = state;
  return showerRetailPrice({
    model: s.model, width1: s.w1, width2: s.w2, height: s.h, color: s.color,
    glassCostPerM2: CATALOG_DATA.glasses[s.glass].cost, nano: s.nano ? NANO_COST : 0
  });
}

function updatePrice() {
  const bar = $('pricebar');
  if (!SHOW_PRICES) {
    bar.classList.add('no-price');
    $('priceLabel').innerText = 'מחיר';
    $('priceAmount').innerText = 'המוכר ישמח לתת הצעת מחיר';
    $('installLine').innerText = '';
    return;
  }
  $('priceAmount').innerHTML = `${money(currentPrice())}<small>₪</small>`;
  // כמה מוסיף הננו במידות ובבחירות הנוכחיות
  const withNano = showerRetailPrice({
    model: state.model, width1: state.w1, width2: state.w2, height: state.h, color: state.color,
    glassCostPerM2: CATALOG_DATA.glasses[state.glass].cost, nano: NANO_COST
  });
  const nanoDelta = withNano - showerRetailPrice({
    model: state.model, width1: state.w1, width2: state.w2, height: state.h, color: state.color,
    glassCostPerM2: CATALOG_DATA.glasses[state.glass].cost
  });
  $('nanoDelta').innerText = ` · תוספת ${money(nanoDelta)} ₪`;
  const inst = showerInstall(state.model, state.w1, state.w2, state.h);
  $('installLine').innerText = `+ התקנה ${money(inst.price)} ₪, משולמת למתקין`;
}

// ---------- תצוגה ----------
function setStage(mode) { state.stage = mode; state.photo = 0; renderStage(); }

function renderStage() {
  const m = state.model;
  const photos = photosOf(m);
  if (state.stage === 'photos' && !photos.length) state.stage = 'render';
  $('tabRender').classList.toggle('on', state.stage === 'render');
  $('tabPhotos').classList.toggle('on', state.stage === 'photos');
  const view = $('stageView');
  view.classList.toggle('photos', state.stage === 'photos');
  if (state.stage === 'render') {
    view.innerHTML = imgWithFallback(m, 'render');
  } else {
    const n = photos.length, i = ((state.photo % n) + n) % n;
    view.innerHTML = `
      <img class="photo" src="${photos[i]}" alt="תמונה מהשטח" />
      <div class="photo-nav">
        <button aria-label="הקודמת" onclick="stepPhoto(-1)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <span class="num">${i + 1} / ${n}</span>
        <button aria-label="הבאה" onclick="stepPhoto(1)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M15 6l-6 6 6 6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      </div>`;
  }
  renderTags();
}

function stepPhoto(d) { state.photo += d; renderStage(); }

// החלקה בין התמונות מהשטח
let swipeX = null;
document.addEventListener('pointerdown', e => { if (e.target.closest('#stageView.photos')) swipeX = e.clientX; });
document.addEventListener('pointerup', e => {
  if (swipeX === null) return;
  const dx = e.clientX - swipeX; swipeX = null;
  if (Math.abs(dx) > 60) stepPhoto(dx > 0 ? 1 : -1);   // בעברית: החלקה ימינה = הבאה
});

function renderTags() {
  if (!state.model) return;
  const g = CATALOG_DATA.glasses[state.glass];
  $('stageTags').innerHTML = `
    <span class="tag"><img src="${colorSrc(state.color)}" alt="" />פרזול ${esc(state.color.name)}</span>
    <span class="tag"><img src="${glassSrc(g)}" alt="" />זכוכית ${esc(g.name)}</span>`;
}

// ---------- סיכום ו-QR ----------
function summaryRows() {
  const s = state, m = s.model;
  const dims = isCorner(m) ? `${s.w1} × ${s.w2} ס"מ, גובה ${s.h}` : `${s.w1} ס"מ, גובה ${s.h}`;
  const rows = [
    ['דגם', splitName(m).code],
    ['סוג', m.cat],
    ['מידות', dims],
    ['גוון פרזול', s.color.name],
    ['זכוכית', CATALOG_DATA.glasses[s.glass].name],
    ['ציפוי ננו', s.nano ? 'כן' : 'לא']
  ];
  if (SHOW_PRICES) {
    rows.push(['מחיר מחירון', `${money(currentPrice())} ₪ (לא כולל מע״מ)`]);
    rows.push(['התקנה', `${money(showerInstall(m, s.w1, s.w2, s.h).price)} ₪, למתקין`]);
  }
  return rows;
}

function summaryUrl() {
  const s = state;
  const q = new URLSearchParams({ m: s.model.id, w: s.w1, h: s.h, c: CATALOG_DATA.colors.indexOf(s.color), g: s.glass, n: s.nano ? 1 : 0 });
  if (s.w2) q.set('d', s.w2);
  if (STORE_KEY) q.set('store', STORE_KEY);
  if (!SHOW_PRICES) q.set('price', '0');
  return new URL(`my.html?${q}`, location.href).href;
}

function openSummary() {
  const { desc } = splitName(state.model);
  $('sumTitle').innerText = desc;
  $('sumSpec').innerHTML = summaryRows().map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
  const box = $('qr');
  box.innerHTML = '';
  try {
    new QRCode(box, { text: summaryUrl(), width: 460, height: 460, colorDark: '#1b2023', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
  } catch (e) {
    box.innerText = 'לא ניתן להציג קוד כרגע';
  }
  $('summaryModal').classList.add('on');
  track('kiosk_summary', { model: splitName(state.model).code, value: SHOW_PRICES ? currentPrice() : 0, currency: 'ILS' });
}

function closeSummary() { $('summaryModal').classList.remove('on'); }

// ---------- חזרה אוטומטית להתחלה ----------
let idleTimer = null, countdownTimer = null;
function armIdle() {
  clearTimeout(idleTimer);
  if ($('attract').classList.contains('on')) return;
  idleTimer = setTimeout(askStillHere, IDLE_SECONDS * 1000);
}
function askStillHere() {
  let left = IDLE_COUNTDOWN;
  $('idleCount').innerText = left;
  $('idleModal').classList.add('on');
  countdownTimer = setInterval(() => {
    left -= 1;
    $('idleCount').innerText = left;
    if (left <= 0) { clearInterval(countdownTimer); endSession('idle'); }
  }, 1000);
}
function stillHere() {
  clearInterval(countdownTimer);
  $('idleModal').classList.remove('on');
  armIdle();
}
['pointerdown', 'keydown', 'wheel'].forEach(t => document.addEventListener(t, () => {
  if (!$('idleModal').classList.contains('on')) armIdle();
}, { passive: true }));

// בלי תפריט לחיצה ימנית / לחיצה ארוכה
document.addEventListener('contextmenu', e => e.preventDefault());

// ---------- הפעלה ----------
renderBrand();
buildMosaic();
renderFamilies();
window.addEventListener('resize', () => { clearTimeout(window.__mz); window.__mz = setTimeout(buildMosaic, 300); });
