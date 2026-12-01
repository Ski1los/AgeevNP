/* ============================================================
   «Буккроссинг» — интерфейс (роутер с адресной строкой, вкладки,
   формы, панель администратора). Все данные из «базы» выводятся
   только через esc() — эквивалент подготовленных выражений.
   ============================================================ */
'use strict';

/* ---------- Утилиты ---------- */
const $ = id => document.getElementById(id);
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function fmtDateTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/* ---------- Тосты: автозакрытие 4 с + ручной крестик ---------- */
function toast(msg, type) {
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' ' + type : '');
  el.innerHTML = '<span>' + esc(msg) + '</span><button type="button" class="toast-x" aria-label="Закрыть сообщение">×</button>';
  el.querySelector('.toast-x').addEventListener('click', () => el.remove());
  $('toasts').appendChild(el);
  setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 300); }, 4000);
}

/* ---------- Модальное окно ---------- */
function openModal(title, bodyHTML, actions) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = bodyHTML;
  const act = $('modalActions');
  act.innerHTML = '';
  (actions || []).forEach(a => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + (a.cls || 'btn-outline');
    b.textContent = a.label;
    b.addEventListener('click', () => { if (a.onClick) a.onClick(); if (a.keep !== true) closeModal(); });
    act.appendChild(b);
  });
  $('modalBackdrop').hidden = false;
}
function closeModal() { $('modalBackdrop').hidden = true; }
$('modalBackdrop').addEventListener('click', e => { if (e.target.id === 'modalBackdrop') closeModal(); });

/* ============================================================
   Роутер: #/маршрут?параметры — номер страницы и текст фильтров
   сохраняются в адресной строке (работает кнопка «Назад»)
   ============================================================ */
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [route, query] = h.split('?');
  const params = {};
  new URLSearchParams(query || '').forEach((v, k) => { params[k] = v; });
  return { route: route || 'home', params };
}
function setHash(route, params) {
  const q = new URLSearchParams(params).toString();
  location.hash = '#/' + route + (q ? '?' + q : '');
}

const PROTECTED = { cards: 'user', create: 'user', admin: 'admin' };

function showView(route, params) {
  const user = db.currentUser();
  const need = PROTECTED[route];
  if (need === 'user' && !user) { toast('Сначала войдите в систему', 'err'); location.hash = '#/login'; return; }
  if (need === 'admin') {
    // прямой адрес #/admin без прав администратора — «сервер» не пустит
    if (!user) { toast('Сначала войдите в систему', 'err'); location.hash = '#/login'; return; }
    if (!db.isAdmin()) { toast('Панель доступна только администратору (admin / bookworm)', 'err'); location.hash = '#/cards'; return; }
  }

  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + route));
  document.querySelectorAll('[data-nav]').forEach(b => {
    if (b.classList.contains('nav-btn') || b.classList.contains('bnav')) {
      b.classList.toggle('active', b.dataset.nav === route);
    }
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
  renderHeader();

  if (route === 'cards') renderCards(params);
  if (route === 'admin') renderAdmin();
  if (route === 'home') renderHomeStats();
  if (route === 'login') startLockTicker();
}

document.addEventListener('click', e => {
  const btn = e.target.closest('[data-nav]');
  if (btn) {
    const p = parseHash();
    if (p.route === btn.dataset.nav) showView(p.route, p.params);
    else setHash(btn.dataset.nav, {});
  }
});
window.addEventListener('hashchange', () => { const p = parseHash(); showView(p.route, p.params); });

/* ---------- Шапка ---------- */
function renderHeader() {
  const user = db.currentUser();
  const box = $('headerUser');
  const bnavAuth = $('bnavAuth');
  if (!user) {
    box.innerHTML =
      '<button type="button" class="btn btn-ghost btn-sm" data-nav="login">Войти</button>' +
      '<button type="button" class="btn btn-primary btn-sm" data-nav="register">Регистрация</button>';
    bnavAuth.innerHTML = '<span>👤</span>Вход';
    bnavAuth.dataset.nav = 'login';
    bnavAuth.onclick = null;
  } else {
    const label = user.role === 'admin' ? 'Админ' : esc(user.login);
    const letter = esc((user.login[0] || '?').toUpperCase());
    box.innerHTML =
      '<span class="user-chip"><span class="avatar">' + letter + '</span>' + label + '</span>' +
      '<button type="button" class="btn btn-outline btn-sm" id="logoutBtn">Выйти</button>';
    $('logoutBtn').addEventListener('click', () => { db.logout(); toast('Вы вышли из системы'); setHash('home', {}); showView('home', {}); });
    bnavAuth.innerHTML = '<span>🚪</span>Выйти';
    bnavAuth.dataset.nav = '';
    bnavAuth.onclick = () => { db.logout(); toast('Вы вышли из системы'); setHash('home', {}); showView('home', {}); };
  }
}

/* ---------- Главная ---------- */
function renderHomeStats() {
  const all = db.cards ? db.cards() : [];
  $('statCards').textContent = all.length;
  $('statUsers').textContent = db.users().length;
}

/* ============================================================
   РЕГИСТРАЦИЯ
   ============================================================ */
const RE_LOGIN = /^[А-ЯЁа-яё]{6,}$/;
const RE_FIO_WORD = /^[А-ЯЁ][а-яё]+$/;
const RE_PHONE = /^\+7\(\d{3}\)-\d{3}-\d{2}-\d{2}$/;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function setErr(id, msg) {
  const el = $(id);
  el.textContent = msg || '';
  el.classList.toggle('show', !!msg);
  const input = $(id.replace('err-', ''));
  if (input) input.classList.toggle('invalid', !!msg);
}

/* Маска телефона: +7(XXX)-XXX-XX-XX подставляется автоматически */
$('regPhone').addEventListener('input', () => {
  let d = $('regPhone').value.replace(/\D/g, '');
  if (d.startsWith('8')) d = '7' + d.slice(1);
  if (!d.startsWith('7')) d = '7' + d;
  d = d.slice(0, 11);
  let out = '+7';
  if (d.length > 1) out += '(' + d.slice(1, 4);
  if (d.length >= 4) out += ')';
  if (d.length > 4) out += '-' + d.slice(4, 7);
  if (d.length > 7) out += '-' + d.slice(7, 9);
  if (d.length > 9) out += '-' + d.slice(9, 11);
  $('regPhone').value = d.length <= 1 ? '+7' : out;
});

/* ФИО: три слова с заглавных букв — приводим автоматически */
$('regFio').addEventListener('input', () => {
  const raw = $('regFio').value.replace(/[^А-ЯЁа-яё\s]/g, '');
  $('regFio').value = raw.split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
});

/* Живой чек-лист пароля */
const PW_RULES = {
  len: p => p.length >= 8 && p.length <= 20,
  upper: p => /[A-ZА-ЯЁ]/.test(p),
  lower: p => /[a-zа-яё]/.test(p),
  digit: p => /\d/.test(p),
};
$('regPassword').addEventListener('input', () => {
  const p = $('regPassword').value;
  document.querySelectorAll('#pwChecklist li').forEach(li => {
    li.classList.toggle('ok', PW_RULES[li.dataset.rule](p));
  });
});
$('pwEye').addEventListener('click', () => {
  const inp = $('regPassword');
  inp.type = inp.type === 'password' ? 'text' : 'password';
});

/* Проверка одного поля по потере фокуса */
function bindBlur(inputId, errId, fn) {
  $(inputId).addEventListener('blur', () => { if ($(inputId).value || $(inputId).dataset.touched) setErr(errId, fn()); });
}
function loginCheck() {
  const v = $('regLogin').value.trim();
  if (!v) return 'Логин обязателен для заполнения';
  if (!RE_LOGIN.test(v)) return 'Логин: только кириллица, не менее 6 символов';
  return '';
}
bindBlur('regLogin', 'err-regLogin', loginCheck);
bindBlur('regPassword', 'err-regPassword', () => {
  const p = $('regPassword').value;
  if (!p) return 'Пароль обязателен';
  if (!PW_RULES.len(p)) return 'Пароль: от 8 до 20 символов';
  if (!PW_RULES.upper(p) || !PW_RULES.lower(p) || !PW_RULES.digit(p)) return 'Нужны заглавная и строчная буквы и цифра';
  return '';
});
bindBlur('regPassword2', 'err-regPassword2', () => {
  if (!$('regPassword2').value) return 'Повторите пароль';
  if ($('regPassword2').value !== $('regPassword').value) return 'Пароли не совпадают';
  return '';
});
bindBlur('regFio', 'err-regFio', () => {
  const words = $('regFio').value.trim().split(/\s+/);
  if (!words[0]) return 'ФИО обязательно для заполнения';
  if (words.length !== 3 || !words.every(w => RE_FIO_WORD.test(w))) return 'ФИО: три слова кириллицей, каждое с заглавной буквы';
  return '';
});
bindBlur('regPhone', 'err-regPhone', () => {
  const v = $('regPhone').value.trim();
  if (!v) return 'Телефон обязателен';
  if (!RE_PHONE.test(v)) return 'Телефон: формат +7(XXX)-XXX-XX-XX';
  return '';
});
bindBlur('regEmail', 'err-regEmail', () => {
  const v = $('regEmail').value.trim();
  if (!v) return 'Электронная почта обязательна';
  if (!RE_EMAIL.test(v)) return 'Введите корректный адрес электронной почты';
  return '';
});

$('registerForm').addEventListener('submit', e => {
  e.preventDefault();
  ['regLogin', 'regPassword', 'regPassword2', 'regFio', 'regPhone', 'regEmail'].forEach(i => { $(i).dataset.touched = '1'; });

  const data = {
    login: $('regLogin').value.trim(),
    password: $('regPassword').value,
    fio: $('regFio').value.trim(),
    phone: $('regPhone').value.trim(),
    email: $('regEmail').value.trim(),
  };
  let ok = true;
  const eLogin = loginCheck(); setErr('err-regLogin', eLogin); if (eLogin) ok = false;
  const p = data.password;
  let ePass = '';
  if (!p) ePass = 'Пароль обязателен';
  else if (!PW_RULES.len(p)) ePass = 'Пароль: от 8 до 20 символов';
  else if (!PW_RULES.upper(p) || !PW_RULES.lower(p) || !PW_RULES.digit(p)) ePass = 'Нужны заглавная и строчная буквы и цифра';
  setErr('err-regPassword', ePass); if (ePass) ok = false;
  const ePass2 = !$('regPassword2').value ? 'Повторите пароль' : (data.password !== $('regPassword2').value ? 'Пароли не совпадают' : '');
  setErr('err-regPassword2', ePass2); if (ePass2) ok = false;
  const words = data.fio.split(/\s+/);
  const eFio = (words.length !== 3 || !words.every(w => RE_FIO_WORD.test(w))) ? 'ФИО: три слова кириллицей, каждое с заглавной буквы' : '';
  setErr('err-regFio', eFio); if (eFio) ok = false;
  const ePhone = RE_PHONE.test(data.phone) ? '' : 'Телефон: формат +7(XXX)-XXX-XX-XX';
  setErr('err-regPhone', ePhone); if (ePhone) ok = false;
  const eEmail = RE_EMAIL.test(data.email) ? '' : 'Введите корректный адрес электронной почты';
  setErr('err-regEmail', eEmail); if (eEmail) ok = false;
  if (!ok) { toast('Исправьте ошибки в форме', 'err'); return; }

  // «серверная» перепроверка (уникальность логина и все правила)
  const res = db.register(data);
  if (!res.ok) {
    Object.entries(res.errors).forEach(([k, msg]) => {
      const map = { login: 'err-regLogin', password: 'err-regPassword', fio: 'err-regFio', phone: 'err-regPhone', email: 'err-regEmail' };
      setErr(map[k], msg);
    });
    toast('Регистрация не прошла: проверьте поля', 'err');
    return;
  }
  toast('Добро пожаловать, ' + res.user.login + '! Вы вошли в систему.', 'ok');
  $('registerForm').reset();
  document.querySelectorAll('#pwChecklist li').forEach(li => li.classList.remove('ok'));
  setHash('cards', {});
});

/* ============================================================
   АВТОРИЗАЦИЯ (3 попытки → блокировка 30 с)
   ============================================================ */
let lockTimer = null;
function startLockTicker() {
  clearInterval(lockTimer);
  const key = $('loginLogin').value.trim();
  updateLockBox(key);
  lockTimer = setInterval(() => updateLockBox($('loginLogin').value.trim()), 1000);
}
function updateLockBox(key) {
  const rest = key ? db.lockRemaining(db.norm(key)) : 0;
  const info = key ? db.lockInfo(db.norm(key)) : { fails: 0 };
  $('lockBox').hidden = rest <= 0;
  if (rest > 0) {
    $('lockSeconds').textContent = rest;
    $('lockFails').textContent = Math.min(3, (info.fails || 0));
    $('loginBtn').disabled = true;
  } else {
    $('loginBtn').disabled = false;
  }
}
$('loginLogin').addEventListener('input', () => updateLockBox($('loginLogin').value.trim()));

$('loginForm').addEventListener('submit', e => {
  e.preventDefault();
  const loginName = $('loginLogin').value.trim();
  const password = $('loginPassword').value;
  setErr('err-loginLogin', loginName ? '' : 'Введите логин');
  setErr('err-loginPassword', password ? '' : 'Введите пароль');
  if (!loginName || !password) return;

  const res = db.login(loginName, password);
  if (!res.ok) {
    if (res.code === 'no_user') { setErr('err-loginLogin', res.message); toast(res.message, 'err'); }
    else if (res.code === 'locked') { toast(res.message, 'err'); }
    else { setErr('err-loginPassword', res.message); toast(res.message + (res.failsLeft ? ' Осталось попыток: ' + res.failsLeft : ''), 'err'); }
    updateLockBox(db.norm(loginName));
    return;
  }
  clearInterval(lockTimer);
  toast(res.role === 'admin' ? 'Добро пожаловать, администратор!' : 'С возвращением, ' + loginName + '!', 'ok');
  $('loginForm').reset();
  setHash(res.role === 'admin' ? 'admin' : 'cards', {});
});

/* ============================================================
   КАРТОЧКИ: вкладки + поиск/фильтр в адресной строке
   ============================================================ */
let cardsState = { tab: 'active', q: '', type: 'all', page: 1 };

function readCardsParams(params) {
  cardsState = {
    tab: ['active', 'mine', 'archive', 'matches'].includes(params.tab) ? params.tab : 'active',
    q: params.q || '',
    type: ['all', 'share', 'want'].includes(params.type) ? params.type : 'all',
    page: parseInt(params.page, 10) || 1,
  };
}
function writeCardsParams() { setHash('cards', { tab: cardsState.tab, q: cardsState.q, type: cardsState.type, page: String(cardsState.page) }); }

$('cardsTabs').addEventListener('click', e => {
  const b = e.target.closest('.tab');
  if (!b) return;
  cardsState.tab = b.dataset.tab;
  cardsState.page = 1;
  writeCardsParams();
  renderCards(cardsState);
});
let searchTimer = null;
$('cardsSearch').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    cardsState.q = $('cardsSearch').value.trim();
    cardsState.page = 1;
    writeCardsParams();
    renderCards(cardsState);
  }, 250);
});
$('cardsType').addEventListener('change', () => {
  cardsState.type = $('cardsType').value;
  cardsState.page = 1;
  writeCardsParams();
  renderCards(cardsState);
});
$('cardsPagination').addEventListener('click', e => {
  const b = e.target.closest('[data-page]');
  if (!b || b.disabled) return;
  if (b.dataset.page === 'prev') cardsState.page = Math.max(1, cardsState.page - 1);
  else if (b.dataset.page === 'next') cardsState.page = cardsState.page + 1;
  else cardsState.page = parseInt(b.dataset.page, 10);
  writeCardsParams();
  renderCards(cardsState);
});

const STATUS_BADGE = {
  new: ['badge-new', 'На рассмотрении'],
  active: ['badge-done', 'Активная'],
  rejected: ['badge-cancel', 'Отклонена'],
  archived: ['badge-arch', 'В архиве'],
};
function statusBadge(code) {
  const [cls, name] = STATUS_BADGE[code] || ['badge-new', code];
  return '<span class="badge ' + cls + '">' + esc(name) + '</span>';
}
function typeChip(code) {
  return '<span class="type-chip type-' + esc(code) + '">' + esc(db.typeName(code)) + '</span>';
}
function ownerLine(userId) {
  const u = db.userById(userId);
  if (!u) return '';
  return '<div class="owner-line">' +
    '<span class="owner-avatar" aria-hidden="true">' + esc(u.login[0].toUpperCase()) + '</span>' +
    '<span><b>' + esc(u.fio) + '</b><br><a href="tel:' + esc(u.phone) + '">' + esc(u.phone) + '</a> · <a href="mailto:' + esc(u.email) + '">' + esc(u.email) + '</a></span></div>';
}

function cardTile(c, opts) {
  opts = opts || {};
  const extra = [];
  if (c.publisher) extra.push(esc(c.publisher));
  if (c.year) extra.push(esc(c.year) + ' г.');
  if (c.bindingId) extra.push('Переплёт: ' + esc(db.refName(db.getBindings(), c.bindingId)));
  if (c.conditionId) extra.push('Состояние: ' + esc(db.refName(db.getConditions(), c.conditionId)));

  let html = '<article class="card tile-card type-' + esc(c.type) + '">' +
    '<div class="tile-top"><div><h3>' + esc(c.title) + '</h3>' +
    '<p class="tile-author">' + esc(c.author) + '</p></div>' + typeChip(c.type) + '</div>';

  if (extra.length) html += '<p class="tile-extra">' + extra.join(' · ') + '</p>';

  html += '<div class="tile-foot">';
  if (opts.showStatus) html += statusBadge(c.status);
  if (opts.showOwner) html += ownerLine(c.userId);
  else html += '<span class="req-meta">Создана: ' + fmtDate(c.createdAt) + '</span>';
  html += '</div>';

  if (c.status === 'rejected' && c.rejectReason) {
    html += '<div class="reject-box">✖ Отклонена администратором ' + fmtDateTime(c.rejectDate) +
      '<br>Причина: <b>' + esc(c.rejectReason) + '</b></div>';
  }
  if (c.status === 'archived') {
    html += '<div class="arch-box">📦 В архиве' + (c.prevStatus ? ' (была: ' + esc(statusName(c.prevStatus)) + ')' : '') + '</div>';
  }

  html += '<div class="tile-actions">';
  if (opts.canArchive && (c.status === 'new' || c.status === 'active')) {
    html += '<button type="button" class="btn btn-outline btn-sm" data-archive="' + c.id + '">📦 Убрать в архив</button>';
  }
  if (opts.canRestore && c.status === 'archived') {
    html += '<button type="button" class="btn btn-primary btn-sm" data-restore="' + c.id + '">↩ Вернуть</button>';
  }
  if (opts.canDelete && (c.status === 'archived')) {
    html += '<button type="button" class="btn btn-danger btn-sm" data-delete="' + c.id + '">🗑 Удалить навсегда</button>';
  }
  html += '</div></article>';
  return html;
}

function paginationHTML(p, pages) {
  let html = '<button type="button" class="page-btn" data-page="prev"' + (p <= 1 ? ' disabled' : '') + '>‹</button>';
  for (let i = 1; i <= pages; i++) html += '<button type="button" class="page-btn' + (i === p ? ' active' : '') + '" data-page="' + i + '">' + i + '</button>';
  html += '<button type="button" class="page-btn" data-page="next"' + (p >= pages ? ' disabled' : '') + '>›</button>';
  return html;
}

function renderCards(params) {
  readCardsParams(params || {});
  document.querySelectorAll('#cardsTabs .tab').forEach(t => t.classList.toggle('active', t.dataset.tab === cardsState.tab));
  $('cardsSearch').value = cardsState.q;
  $('cardsType').value = cardsState.type;

  const user = db.currentUser();
  $('cardsToolbar').style.display = cardsState.tab === 'matches' ? 'none' : '';
  $('cardsSubtitle').textContent = 'Размер страницы: ' + PAGE_SIZE + ' карточки (3 + N mod 5, N = ' + N + ')';

  const list = $('cardsList');
  const empty = $('cardsEmpty');
  const pag = $('cardsPagination');
  let data, html = '';

  if (cardsState.tab === 'active') {
    data = db.activeCards(cardsState.q, cardsState.type, cardsState.page);
    html = data.items.map(c => cardTile(c, { showOwner: true, showStatus: c.status !== 'active', canArchive: user && c.userId === user.id })).join('');
    emptyTitle('В реестре пока нет карточек', 'Администратор ещё не опубликовал ни одной карточки.');
  } else if (cardsState.tab === 'mine') {
    data = db.myCards(cardsState.q, cardsState.type, cardsState.page);
    html = data.items.map(c => cardTile(c, { showStatus: true, canArchive: true })).join('');
    emptyTitle('У вас пока нет карточек', 'Создайте карточку — и она появится здесь.');
  } else if (cardsState.tab === 'archive') {
    data = db.archiveCards(cardsState.q, cardsState.type, cardsState.page);
    html = data.items.map(c => cardTile(c, { showStatus: true, canRestore: true, canDelete: true })).join('');
    emptyTitle('Архив пуст', 'Снятые и отклонённые карточки будут появляться здесь.');
  } else {
    const matches = db.matchesForUser();
    data = { items: matches, pages: 1, page: 1, total: matches.length };
    html = matches.map(m => {
      let h = '<article class="card tile-card match-card">' +
        '<div class="match-head">🤝 Совпадение по ' + esc(m.matchedBy) + (m.matchCaseOnly ? ' <span class="case-note">(различие только в регистре)</span>' : '') + '</div>' +
        '<div class="tile-top"><div><h3>' + esc(m.other.title) + '</h3><p class="tile-author">' + esc(m.other.author) + '</p></div>' + typeChip(m.other.type) + '</div>' +
        ownerLine(m.other.userId) +
        '<p class="tile-extra">Совпало с вашей карточкой: «' + esc(m.myCard.title) + '» — ' + esc(db.typeName(m.myCard.type)) + '</p>' +
        '<div class="tile-actions"><a class="btn btn-outline btn-sm" href="tel:' + esc(db.userById(m.other.userId).phone) + '">📞 Связаться</a></div>' +
        '</article>';
      return h;
    }).join('');
    emptyTitle('Совпадений пока нет', 'Создайте активную карточку — система найдёт её пару у других читателей.');
  }

  list.innerHTML = html;
  list.classList.toggle('matches-grid', cardsState.tab === 'matches');
  empty.hidden = data.items.length !== 0;
  if (data.items.length === 0) {
    $('cardsEmptyTitle').textContent = window.__emptyTitle || 'Здесь пока пусто';
    $('cardsEmptyText').textContent = window.__emptyText || '';
    empty.querySelector('[data-nav]').hidden = cardsState.tab === 'matches';
  }
  pag.innerHTML = (data.pages > 1) ? paginationHTML(data.page, data.pages) + '<span class="pag-note">' + data.total + ' карточек</span>' : '';

  function emptyTitle(t, txt) { window.__emptyTitle = t; window.__emptyText = txt; }
}

/* Действия с карточками (права проверяет «сервер» db.js) */
$('cardsList').addEventListener('click', e => {
  const arch = e.target.closest('[data-archive]');
  if (arch) {
    openModal('Убрать карточку в архив?', '<p style="color:var(--muted);margin-top:0">Карточка скроется из реестра, её можно будет вернуть.</p>', [
      { label: 'Отмена' },
      { label: 'Убрать в архив', cls: 'btn-primary', onClick: () => {
        const res = db.archiveCard(arch.dataset.archive);
        if (res.ok) { toast('Карточка перемещена в архив', 'ok'); renderCards(cardsState); }
        else toast(res.message, 'err');
      } },
    ]);
  }
  const rest = e.target.closest('[data-restore]');
  if (rest) {
    const res = db.restoreCard(rest.dataset.restore);
    if (res.ok) { toast('Карточка возвращена на рассмотрение', 'ok'); renderCards(cardsState); }
    else toast(res.message, 'err');
  }
  const del = e.target.closest('[data-delete]');
  if (del) {
    openModal('Удалить карточку навсегда?', '<p style="color:var(--muted);margin-top:0">Действие необратимо.</p>', [
      { label: 'Отмена' },
      { label: 'Удалить', cls: 'btn-danger', onClick: () => {
        const res = db.deleteCard(del.dataset.delete);
        if (res.ok) { toast('Карточка удалена', 'ok'); renderCards(cardsState); }
        else toast(res.message, 'err');
      } },
    ]);
  }
});

/* ============================================================
   НОВАЯ КАРТОЧКА
   ============================================================ */
(function fillRefs() {
  db.getBindings().forEach(b => $('cardBinding').insertAdjacentHTML('beforeend', '<option value="' + b.id + '">' + esc(b.name) + '</option>'));
  db.getConditions().forEach(c => $('cardCondition').insertAdjacentHTML('beforeend', '<option value="' + c.id + '">' + esc(c.name) + '</option>'));
})();

$('createForm').addEventListener('submit', e => {
  e.preventDefault();
  if (!db.currentUser()) { toast('Войдите в систему', 'err'); setHash('login', {}); return; }

  const typeInput = document.querySelector('input[name="cardType"]:checked');
  const data = {
    type: typeInput ? typeInput.value : '',
    author: $('cardAuthor').value,
    title: $('cardTitle').value,
    publisher: $('cardPublisher').value,
    year: $('cardYear').value,
    bindingId: $('cardBinding').value || null,
    conditionId: $('cardCondition').value || null,
  };
  let ok = true;
  if (!data.type) { setErr('err-cardType', 'Выберите роль книги'); ok = false; } else setErr('err-cardType', '');
  if (!data.author.trim()) { setErr('err-cardAuthor', 'Укажите автора книги'); ok = false; } else setErr('err-cardAuthor', '');
  if (!data.title.trim()) { setErr('err-cardTitle', 'Укажите название книги'); ok = false; } else setErr('err-cardTitle', '');
  if (data.year !== '' && data.year !== null) {
    const y = Number(data.year);
    if (!Number.isInteger(y) || y < 1450 || y > 2100) { setErr('err-cardYear', 'Год: целое число от 1450 до 2100'); ok = false; } else setErr('err-cardYear', '');
  } else setErr('err-cardYear', '');
  if (!ok) { toast('Заполните обязательные поля', 'err'); return; }

  const res = db.createCard(data);
  if (!res.ok) {
    Object.entries(res.errors || {}).forEach(([k, msg]) => {
      const map = { type: 'err-cardType', author: 'err-cardAuthor', title: 'err-cardTitle', year: 'err-cardYear' };
      setErr(map[k], msg);
    });
    return;
  }
  toast('Карточка отправлена на рассмотрение администратору!', 'ok');
  $('createForm').reset();
  cardsState.tab = 'mine'; cardsState.page = 1;
  setHash('cards', { tab: 'mine', q: '', type: 'all', page: '1' });
});

/* ============================================================
   ПАНЕЛЬ АДМИНИСТРАТОРА
   ============================================================ */
let admState = { owner: '', status: 'all', type: 'all', dateFrom: '', dateTo: '', page: 1 };
let admSelected = new Set();

function bindAdm(id, key, isInput) {
  const ev = isInput ? 'input' : 'change';
  $(id).addEventListener(ev, () => {
    clearTimeout($(id)._t);
    $(id)._t = setTimeout(() => {
      admState[key] = $(id).value.trim ? $(id).value.trim() : $(id).value;
      admState.page = 1;
      renderAdmin();
    }, isInput ? 250 : 0);
  });
}
bindAdm('admOwner', 'owner', true);
bindAdm('admStatus', 'status', false);
bindAdm('admType', 'type', false);
bindAdm('admDateFrom', 'dateFrom', false);
bindAdm('admDateTo', 'dateTo', false);
$('admReset').addEventListener('click', () => {
  admState = { owner: '', status: 'all', type: 'all', dateFrom: '', dateTo: '', page: 1 };
  $('admOwner').value = ''; $('admStatus').value = 'all'; $('admType').value = 'all';
  $('admDateFrom').value = ''; $('admDateTo').value = '';
  renderAdmin();
});
$('admPagination').addEventListener('click', e => {
  const b = e.target.closest('[data-page]');
  if (!b || b.disabled) return;
  const pages = Math.max(1, Math.ceil(admFilteredTotal() / ADMIN_PAGE_SIZE));
  if (b.dataset.page === 'prev') admState.page = Math.max(1, admState.page - 1);
  else if (b.dataset.page === 'next') admState.page = Math.min(pages, admState.page + 1);
  else admState.page = parseInt(b.dataset.page, 10);
  renderAdmin();
});
function admFilteredTotal() {
  return db.adminQuery(Object.assign({}, admState, { page: 1 })).total;
}

$('admSelectAll').addEventListener('change', () => {
  const data = db.adminQuery(admState);
  const pendingIds = data.items.filter(c => c.status === 'new').map(c => c.id);
  if ($('admSelectAll').checked) pendingIds.forEach(id => admSelected.add(id));
  else pendingIds.forEach(id => admSelected.delete(id));
  renderAdmin();
});
$('admPublishSelected').addEventListener('click', () => {
  if (!admSelected.size) return;
  openModal('Опубликовать выбранные карточки?', '<p style="color:var(--muted);margin-top:0">Будет опубликовано: <b>' + admSelected.size + '</b>.</p>', [
    { label: 'Отмена' },
    { label: 'Опубликовать', cls: 'btn-primary', keep: true, onClick: () => {
      let done = 0;
      admSelected.forEach(id => { if (db.adminPublish(id).ok) done++; });
      admSelected.clear();
      closeModal();
      toast('Опубликовано карточек: ' + done, 'ok');
      renderAdmin();
    } },
  ]);
});

function renderAdmin() {
  const st = db.adminStats();
  $('adminStats').innerHTML =
    '<div class="stat"><strong>' + st.total + '</strong><span>Всего</span></div>' +
    '<div class="stat st-new"><strong>' + st.new + '</strong><span>На рассмотрении</span></div>' +
    '<div class="stat st-active"><strong>' + st.active + '</strong><span>Активные</span></div>' +
    '<div class="stat st-rej"><strong>' + st.rejected + '</strong><span>Отклонены</span></div>' +
    '<div class="stat st-arch"><strong>' + st.archived + '</strong><span>В архиве</span></div>';

  const data = db.adminQuery(admState);
  const body = $('admBody');
  body.innerHTML = data.items.map(c => {
    const u = db.userById(c.userId) || { fio: '—', login: '—' };
    const canPick = c.status === 'new';
    const statusLine = c.status === 'rejected' && c.rejectReason
      ? statusBadge(c.status) + '<br><small class="cell-note">' + esc(c.rejectReason) + '<br>' + fmtDate(c.rejectDate) + '</small>'
      : statusBadge(c.status);
    return '<tr data-id="' + c.id + '">' +
      '<td data-label="Выбор"><input type="checkbox" class="row-check" data-check="' + c.id + '"' + (canPick ? '' : ' disabled') + (admSelected.has(c.id) ? ' checked' : '') + ' aria-label="Выбрать карточку ' + esc(c.title) + '"></td>' +
      '<td data-label="Карточка"><b>' + esc(c.title) + '</b><br><small>' + esc(c.author) + '</small></td>' +
      '<td data-label="Владелец">' + esc(u.fio) + '<br><small>@' + esc(u.login) + '</small></td>' +
      '<td data-label="Тип">' + typeChip(c.type) + '</td>' +
      '<td data-label="Статус">' + statusLine + '</td>' +
      '<td data-label="Дата">' + fmtDate(c.createdAt) + '</td>' +
      '<td data-label="Действия"><div class="row-actions">' +
        (c.status !== 'active' && c.status !== 'archived' ? '<button type="button" class="btn btn-primary btn-sm" data-publish="' + c.id + '">✔ Опубликовать</button>' : '') +
        (c.status !== 'rejected' && c.status !== 'archived' && c.status !== 'active' ? '<button type="button" class="btn btn-danger btn-sm" data-reject="' + c.id + '">✖ Отклонить</button>' : '') +
      '</div></td></tr>';
  }).join('');
  $('admEmpty').hidden = data.items.length !== 0;
  $('admCount').textContent = 'Показано ' + data.items.length + ' из ' + data.total + ' · страница ' + data.page + ' из ' + data.pages + ' (по ' + ADMIN_PAGE_SIZE + ' строк)';

  $('admPagination').innerHTML = (data.pages > 1) ? paginationHTML(data.page, data.pages) : '';
  $('selCount').textContent = admSelected.size;
  $('admPublishSelected').disabled = admSelected.size === 0;
  const allPending = data.items.filter(c => c.status === 'new');
  $('admSelectAll').checked = allPending.length > 0 && allPending.every(c => admSelected.has(c.id));
}

$('admBody').addEventListener('change', e => {
  const chk = e.target.closest('[data-check]');
  if (!chk) return;
  if (chk.checked) admSelected.add(Number(chk.dataset.check));
  else admSelected.delete(Number(chk.dataset.check));
  $('selCount').textContent = admSelected.size;
  $('admPublishSelected').disabled = admSelected.size === 0;
});
$('admBody').addEventListener('click', e => {
  const pub = e.target.closest('[data-publish]');
  if (pub) {
    const res = db.adminPublish(pub.dataset.publish);
    if (res.ok) { toast('Карточка «' + res.card.title + '» опубликована', 'ok'); renderAdmin(); }
    else toast(res.message, 'err');
  }
  const rej = e.target.closest('[data-reject]');
  if (rej) {
    openModal('Отклонить карточку', '<p style="color:var(--muted);margin-top:0">Карточка «<b>' + esc(db.cardById(Number(rej.dataset.reject)).title) + '</b>». Причина отклонения обязательна:</p>' +
      '<textarea id="rejectReason" placeholder="Например: дубликат, некорректные данные"></textarea>' +
      '<p class="error" id="err-rejectReason"></p>', [
      { label: 'Отмена' },
      { label: 'Отклонить', cls: 'btn-danger', keep: true, onClick: () => {
        const reason = $('rejectReason').value.trim();
        if (!reason) { setErr('err-rejectReason', 'Укажите причину отклонения'); return; }
        const res = db.adminReject(rej.dataset.reject, reason);
        if (res.ok) { closeModal(); toast('Карточка отклонена: причина сохранена', 'ok'); renderAdmin(); }
        else toast(res.message, 'err');
      } },
    ]);
  }
});

/* ---------- Инициализация ---------- */
db.seedIfNeeded();
const p0 = parseHash();
showView(p0.route, p0.params);

document.getElementById('demoUserBtn').addEventListener('click', () => {
  const res = db.login('петров', 'Пароль123');
  if (res.ok) { toast('Вы вошли как петров', 'ok'); setHash('cards', {}); }
});
document.getElementById('demoAdminBtn').addEventListener('click', () => {
  const res = db.login('admin', 'bookworm');
  if (res.ok) { toast('Вы вошли как администратор', 'ok'); setHash('admin', {}); }
});
