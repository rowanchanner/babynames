'use strict';

const ACCENTS = ['#ff7eb3', '#ff758c', '#ffb86c', '#b388ff', '#5ad1ff', '#57e6b8', '#ffd166', '#f78fb3'];
const STORAGE_KEY = 'flosbaby.likes';
const API = (gender, n) =>
  `https://randomuser.me/api/?inc=name&nat=us,gb,au,ca,nz,ie,fr,de&results=${n}` +
  (gender === 'all' ? '' : `&gender=${gender}`);

/* ---- meanings dictionary built from names.js ---- */
const DATA = window.NAME_DATA || [];
const MEANINGS = {};
DATA.forEach(([name, g, meaning, origin]) => {
  MEANINGS[name.toLowerCase()] = { meaning, origin, gender: g === 'f' ? 'female' : 'male' };
});

const els = {
  stack: document.getElementById('cardStack'),
  likesBtn: document.getElementById('likesBtn'),
  likesCount: document.getElementById('likesCount'),
  undoBtn: document.getElementById('undoBtn'),
  likeBtn: document.getElementById('likeBtn'),
  nopeBtn: document.getElementById('nopeBtn'),
  toggle: document.getElementById('genderToggle'),
  pill: document.getElementById('segPill'),
  drawer: document.getElementById('drawer'),
  scrim: document.getElementById('drawerScrim'),
  likedList: document.getElementById('likedList'),
  emptyLikes: document.getElementById('emptyLikes'),
  clearLikes: document.getElementById('clearLikes'),
};

const state = {
  gender: 'female',
  queue: [],
  seen: new Set(),
  history: [],
  likes: loadLikes(),
  fetching: false,
  animating: false,
};

/* ---------------- storage ---------------- */
function loadLikes() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function saveLikes() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.likes)); } catch {}
  els.likesCount.textContent = state.likes.length;
}

/* ---------------- helpers ---------------- */
const accent = () => ACCENTS[Math.floor(Math.random() * ACCENTS.length)];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function meaningFor(name) {
  const m = MEANINGS[name.toLowerCase()];
  if (m) return { meaning: m.meaning, origin: m.origin, known: true };
  return { meaning: 'a name waiting for its own story', origin: '', known: false };
}

function makeItem(name, gender) {
  const info = meaningFor(name);
  return { name, gender, accent: accent(), meaning: info.meaning, origin: info.origin, known: info.known };
}

function addToQueue(name, gender) {
  const key = name.toLowerCase();
  if (state.seen.has(key)) return false;
  state.seen.add(key);
  state.queue.push(makeItem(name, gender));
  return true;
}

/* ---------------- name supply ----------------
   Live source: randomuser.me (real, random names).
   Plus we fold in curated names so most cards have meanings.
   Offline: falls back entirely to the curated dictionary. */
function curatedFor(gender) {
  return DATA
    .filter(([, g]) => gender === 'all' || (g === 'f') === (gender === 'female'))
    .map(([name, g]) => ({ name, gender: g === 'f' ? 'female' : 'male' }));
}

async function refill(target = 12) {
  if (state.fetching) return;
  state.fetching = true;
  const g = state.gender;
  const added = [];

  // 1) try the live API
  try {
    const res = await fetch(API(g, 8), { cache: 'no-store' });
    if (!res.ok) throw new Error('bad status');
    const data = await res.json();
    (data.results || []).forEach(r => {
      const gender = r.gender || (MEANINGS[r.name.first.toLowerCase()]?.gender) || (Math.random() < .5 ? 'female' : 'male');
      if (addToQueue(r.name.first, g === 'all' ? gender : g)) added.push(1);
    });
  } catch { /* offline — curated only */ }

  // 2) fold in curated names for guaranteed meanings / offline support
  const pool = shuffle(curatedFor(g));
  for (const c of pool) {
    if (state.queue.length >= target) break;
    addToQueue(c.name, c.gender);
  }

  // 3) keep the freshly added chunk shuffled so it doesn't feel grouped
  state.fetching = false;
}

async function ensureSupply(min = 4) {
  if (state.queue.length < min && !state.fetching) await refill();
}

/* ---------------- card element ---------------- */
function cardFor(item, role) {
  const card = document.createElement('div');
  card.className = 'card ' + (role === 'top' ? 'is-top' : 'is-back');
  card.style.setProperty('--card-accent', item.accent);
  card.style.zIndex = role === 'top' ? 5 : 4;
  if (role === 'back') card.style.transform = 'scale(0.94) translateY(14px)';

  const genderLabel = item.gender === 'female' ? '👧 Girl' : '👦 Boy';
  const originChip = item.origin ? `<span class="origin-chip">🌍 ${item.origin}</span>` : '';
  card.innerHTML = `
    <div class="card-glow"></div>
    <div class="card-band"></div>
    <span class="stamp like">Love</span>
    <span class="stamp nope">Nope</span>
    <div class="card-inner">
      <div class="initial-orb">${item.name[0]}</div>
      <h2 class="name">${item.name}</h2>
      <div class="chips">
        <span class="meta">${genderLabel}</span>
        ${originChip}
      </div>
      <p class="meaning">"${item.meaning}"</p>
    </div>`;
  return card;
}

async function mountStack() {
  await ensureSupply();
  els.stack.innerHTML = '';
  const top = state.queue[0];
  const back = state.queue[1];
  if (!top) {
    els.stack.innerHTML = `<div class="card"><div class="card-inner"><h2 class="name" style="font-size:30px">Loading…</h2></div></div>`;
    return;
  }
  if (back) els.stack.appendChild(cardFor(back, 'back'));
  const topEl = cardFor(top, 'top');
  els.stack.appendChild(topEl);
  attachDrag(topEl);
}

/* ---------------- swipe mechanics ---------------- */
function attachDrag(card) {
  let startX = 0, startY = 0, dx = 0, dy = 0, dragging = false;
  const likeStamp = card.querySelector('.stamp.like');
  const nopeStamp = card.querySelector('.stamp.nope');

  card.addEventListener('pointerdown', (e) => {
    if (state.animating) return;
    dragging = true;
    startX = e.clientX; startY = e.clientY;
    card.style.transition = 'none';
    card.setPointerCapture?.(e.pointerId);
  });
  card.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dx = e.clientX - startX; dy = e.clientY - startY;
    card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)`;
    const s = Math.min(Math.abs(dx) / 110, 1);
    likeStamp.style.opacity = dx > 0 ? s : 0;
    nopeStamp.style.opacity = dx < 0 ? s : 0;
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    card.style.transition = '';
    if (dx > 110) commit('like');
    else if (dx < -110) commit('nope');
    else {
      card.style.transform = '';
      likeStamp.style.opacity = nopeStamp.style.opacity = 0;
    }
    dx = dy = 0;
  };
  card.addEventListener('pointerup', release);
  card.addEventListener('pointercancel', release);
}

/* ---------------- commit (incremental — no full re-render) ---------------- */
function commit(action) {
  if (state.animating || !state.queue.length) return;
  const topEl = els.stack.querySelector('.card.is-top');
  if (!topEl) return;

  state.animating = true;
  const item = state.queue.shift();
  state.history.push(item);
  if (state.history.length > 50) state.history.shift();
  if (action === 'like') addLike(item);

  // promote the card behind so it smoothly rises into place
  const backEl = els.stack.querySelector('.card.is-back');
  if (backEl) {
    backEl.classList.replace('is-back', 'is-top');
    backEl.style.zIndex = 5;
    backEl.style.transform = '';
    attachDrag(backEl);
  }

  // fly the chosen card off-screen, above everything
  topEl.classList.remove('is-top');
  topEl.style.zIndex = 6;
  topEl.classList.add(action === 'like' ? 'fly-right' : 'fly-left');

  const cleanup = () => {
    topEl.remove();
    state.animating = false;
    // add a fresh card underneath the new top
    ensureSupply().then(() => {
      const newBack = state.queue[1];
      if (newBack && !els.stack.querySelector('.card.is-back')) {
        els.stack.insertBefore(cardFor(newBack, 'back'), els.stack.firstChild);
      }
      if (!state.queue.length) mountStack();
    });
  };
  topEl.addEventListener('transitionend', cleanup, { once: true });
  setTimeout(() => { if (topEl.parentNode) cleanup(); }, 450);
}

/* ---------------- likes ---------------- */
function addLike(item) {
  if (state.likes.some(l => l.name.toLowerCase() === item.name.toLowerCase())) return;
  state.likes.unshift({
    name: item.name, gender: item.gender, accent: item.accent,
    meaning: item.meaning, origin: item.origin,
  });
  saveLikes();
  renderLiked();
  els.likesBtn.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }],
    { duration: 360, easing: 'ease-out' }
  );
}
function removeLike(name) {
  state.likes = state.likes.filter(l => l.name !== name);
  saveLikes();
  renderLiked();
}
function renderLiked() {
  els.likedList.innerHTML = '';
  els.emptyLikes.classList.toggle('show', state.likes.length === 0);
  for (const l of state.likes) {
    const li = document.createElement('li');
    li.className = 'liked-item';
    li.innerHTML = `
      <span class="liked-orb" style="background:${l.accent}">${l.name[0]}</span>
      <div class="liked-text">
        <span class="liked-name">${l.name}</span>
        <span class="liked-sub">${l.gender === 'female' ? 'girl' : 'boy'}${l.origin ? ' · ' + l.origin : ''} — ${l.meaning}</span>
      </div>
      <button class="remove-like" aria-label="Remove ${l.name}">×</button>`;
    li.querySelector('.remove-like').addEventListener('click', () => removeLike(l.name));
    els.likedList.appendChild(li);
  }
}

/* ---------------- undo ---------------- */
function undo() {
  if (state.animating) return;
  const last = state.history.pop();
  if (!last) return;
  if (state.likes[0] && state.likes[0].name === last.name) removeLike(last.name);
  state.queue.unshift(last);
  mountStack();
}

/* ---------------- gender toggle ---------------- */
function movePill(gender) {
  const order = { female: 0, all: 1, male: 2 };
  els.pill.style.transform = `translateX(${order[gender] * 100}%)`;
  const colors = {
    female: 'linear-gradient(120deg,#ff758c,#ff7eb3)',
    all: 'linear-gradient(120deg,#b388ff,#5ad1ff)',
    male: 'linear-gradient(120deg,#5ad1ff,#57e6b8)',
  };
  els.pill.style.background = colors[gender];
}
function setGender(gender) {
  if (gender === state.gender || state.animating) return;
  state.gender = gender;
  state.queue = [];
  state.seen.clear();
  state.history = [];
  [...els.toggle.querySelectorAll('.seg')].forEach(b =>
    b.classList.toggle('active', b.dataset.gender === gender));
  movePill(gender);
  mountStack();
}

/* ---------------- drawer ---------------- */
function openDrawer() {
  renderLiked();
  els.drawer.classList.add('open');
  els.scrim.classList.add('open');
  els.drawer.setAttribute('aria-hidden', 'false');
}
function closeDrawer() {
  els.drawer.classList.remove('open');
  els.scrim.classList.remove('open');
  els.drawer.setAttribute('aria-hidden', 'true');
}

/* ---------------- wire up ---------------- */
els.likeBtn.addEventListener('click', () => commit('like'));
els.nopeBtn.addEventListener('click', () => commit('nope'));
els.undoBtn.addEventListener('click', undo);
els.likesBtn.addEventListener('click', openDrawer);
els.scrim.addEventListener('click', closeDrawer);
els.clearLikes.addEventListener('click', () => { state.likes = []; saveLikes(); renderLiked(); });
els.toggle.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg');
  if (btn) setGender(btn.dataset.gender);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') commit('like');
  if (e.key === 'ArrowLeft') commit('nope');
});

/* ---------------- init ---------------- */
saveLikes();
movePill('female');
renderLiked();
mountStack();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
