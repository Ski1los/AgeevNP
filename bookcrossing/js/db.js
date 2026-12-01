/* ============================================================
   «Буккроссинг» — слой данных (эмуляция сервера и БД).
   localStorage выступает базой (ключи bk_*), этот файл —
   «сервером»: права и ограничения проверяются ЗДЕСЬ, а не в UI
   (обычный пользователь не может опубликовать/удалить чужую
   карточку, даже подставив её номер).
   Соответствие «настоящему» стеку:
   • таблицы  → массивы объектов с числовыми PK;
   • CHECK/UNIQUE/NOT NULL → проверки в валидаторах ниже;
   • подготовленные выражения → все «запросы» идут через функции
     с нормализацией параметров, а вывод экранируется в app.js;
   • пароль → SHA-256 + случайная соль (в базе хэша нет).
   ============================================================ */
'use strict';

/* ---------- Справочники (нормальная форма: коды не дублируются) ---------- */
const REF_TYPES = [
  { id: 1, code: 'share', name: 'Готов поделиться' },
  { id: 2, code: 'want',  name: 'Хочу в свою библиотеку' },
];
const REF_STATUSES = [
  { id: 1, code: 'new',      name: 'На рассмотрении' },
  { id: 2, code: 'active',   name: 'Активная' },
  { id: 3, code: 'rejected', name: 'Отклонена' },
  { id: 4, code: 'archived', name: 'В архиве' },
];
const REF_BINDINGS = [
  { id: 1, name: 'Твёрдый' },
  { id: 2, name: 'Мягкий' },
];
const REF_CONDITIONS = [
  { id: 1, name: 'Идеальное' },
  { id: 2, name: 'Нормальное' },
  { id: 3, name: 'Требует внимания' },
  { id: 4, name: 'Потёрта обложка' },
  { id: 5, name: 'Есть подписи внутри' },
];

const KEYS = {
  users: 'bk_users', cards: 'bk_cards', events: 'bk_events',
  session: 'bk_session', locks: 'bk_locks', refs: 'bk_refs',
};

/* ---------- Хранилище (шам для Node-тестов) ---------- */
const __mem = {};
function __store() {
  if (typeof localStorage !== 'undefined') return localStorage;
  return {
    getItem: k => (k in __mem ? __mem[k] : null),
    setItem: (k, v) => { __mem[k] = String(v); },
    removeItem: k => { delete __mem[k]; },
  };
}
function load(key, fallback) {
  try { const raw = __store().getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch (e) { return fallback; }
}
function save(key, value) { __store().setItem(key, JSON.stringify(value)); }

function uid() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }
function nextId(list) { return list.reduce((m, x) => Math.max(m, x.id), 0) + 1; }

/* ---------- Нормализация «е/ё», регистра и пробелов ---------- */
function norm(s) {
  return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/* ---------- Хэш пароля: SHA-256 + соль ---------- */
function hashPassword(password, salt) { return sha256(salt + ':' + password); }

/* ---------- Первичное заполнение базы (≥4 пользователей, ≥12 карточек) ---------- */
function seedIfNeeded() {
  if (load(KEYS.users, null)) return;

  const daysAgo = d => new Date(Date.now() - d * 86400000).toISOString();

  const mkUser = (id, login, fio, phone, email, days) => {
    const salt = uid();
    return { id, login, salt, passwordHash: hashPassword('Пароль123', salt), fio, phone, email, createdAt: daysAgo(days) };
  };
  const users = [
    mkUser(1, 'петров',    'Петров Пётр Сергеевич',    '+7(916)-123-45-67', 'petrov@example.com',    40),
    mkUser(2, 'сидорова',  'Сидорова Анна Павловна',   '+7(925)-987-65-43', 'sidorova@example.com',  35),
    mkUser(3, 'козлова',   'Козлова Мария Игоревна',   '+7(903)-555-12-08', 'kozlova@example.com',   28),
    mkUser(4, 'васильев',  'Васильев Олег Дмитриевич', '+7(911)-402-77-31', 'vasilev@example.com',   21),
    mkUser(5, 'николаева', 'Николаева Елена Андреевна','+7(926)-811-90-15', 'nikolaeva@example.com', 14),
  ];
  save(KEYS.users, users);

  // 14 карточек: все статусы; пара названий, различающихся только регистром,
  // и пара «е/ё» — для вкладки «Совпадения» (поиск без учёта регистра и е/ё).
  const C = (id, userId, type, author, title, status, extra) => Object.assign({
    id, userId, type, author, title, status,
    publisher: null, year: null, bindingId: null, conditionId: null,
    createdAt: daysAgo(10), publishedAt: null, rejectReason: null, rejectDate: null, prevStatus: null,
  }, extra || {});

  const cards = [
    C(1, 1, 'share', 'Бунин И. А.',        'Тёмные аллеи',           'active',   { publisher: 'Эксмо', year: 2018, bindingId: 1, conditionId: 2, createdAt: daysAgo(12), publishedAt: daysAgo(11) }),
    C(2, 1, 'want',  'Тургенев И. С.',     'Отцы и дети',            'active',   { createdAt: daysAgo(9), publishedAt: daysAgo(8) }),
    C(3, 2, 'want',  'Бунин И. А.',        'Темные аллеи',           'active',   { year: 2017, bindingId: 2, conditionId: 4, createdAt: daysAgo(11), publishedAt: daysAgo(10) }),
    C(4, 2, 'share', 'Толстой Л. Н.',      'Война и мир',            'active',   { publisher: 'АСТ', year: 2015, bindingId: 1, conditionId: 3, createdAt: daysAgo(9), publishedAt: daysAgo(9) }),
    C(5, 3, 'share', 'Сэлинджер Дж. Д.',   'Над пропастью во ржи',   'active',   { publisher: 'Эксмо', year: 2019, bindingId: 2, conditionId: 1, createdAt: daysAgo(8), publishedAt: daysAgo(7) }),
    C(6, 4, 'want',  'Сэлинджер Дж. Д.',   'над пропастью во ржи',   'active',   { createdAt: daysAgo(7), publishedAt: daysAgo(6) }),
    C(7, 3, 'share', 'Булгаков М. А.',     'Мастер и Маргарита',     'active',   { publisher: 'Азбука', year: 2020, bindingId: 1, conditionId: 2, createdAt: daysAgo(6), publishedAt: daysAgo(5) }),
    C(8, 4, 'want',  'Булгаков М. А.',     'Белая гвардия',          'active',   { conditionId: 5, createdAt: daysAgo(5), publishedAt: daysAgo(4) }),
    C(9, 5, 'share', 'Пушкин А. С.',       'Евгений Онегин',         'active',   { year: 2016, bindingId: 1, conditionId: 2, createdAt: daysAgo(4), publishedAt: daysAgo(4) }),
    C(10, 5, 'want', 'Чехов А. П.',        'Вишневый сад',           'active',   { createdAt: daysAgo(3), publishedAt: daysAgo(3) }),
    C(11, 1, 'share','Достоевский Ф. М.',  'Преступление и наказание','new',     { createdAt: daysAgo(1) }),
    C(12, 2, 'share','Гончаров И. А.',     'Обломов',                'new',      { publisher: 'Лениздат', year: 1984, createdAt: daysAgo(0.5) }),
    C(13, 3, 'want', 'Островский А. Н.',   'Гроза',                  'rejected', { rejectReason: 'Дубликат: аналогичная карточка уже опубликована', rejectDate: daysAgo(2), createdAt: daysAgo(2.5) }),
    C(14, 4, 'share','Толстой Л. Н.',      'Анна Каренина',          'archived', { prevStatus: 'active', publishedAt: daysAgo(6), createdAt: daysAgo(6.5) }),
  ];
  save(KEYS.cards, cards);

  // Журнал событий карточек (таблица card_events)
  const events = [];
  const ev = (cardId, type, reason, actor, when) => events.push({ id: nextId(events), cardId, type, reason: reason || null, actor, createdAt: when });
  cards.forEach(c => ev(c.id, 'created', null, users.find(u => u.id === c.userId).login, c.createdAt));
  cards.filter(c => c.publishedAt).forEach(c => ev(c.id, 'published', null, 'admin', c.publishedAt));
  const c13 = cards[12], c14 = cards[13];
  ev(c13.id, 'rejected', c13.rejectReason, 'admin', c13.rejectDate);
  ev(c14.id, 'archived', 'Снята владельцем как неактуальная', 'васильев', daysAgo(2));
  save(KEYS.events, events);

  save(KEYS.refs, {
    types: REF_TYPES, statuses: REF_STATUSES, bindings: REF_BINDINGS, conditions: REF_CONDITIONS,
  });
  save(KEYS.locks, {});
}

/* ---------- Доступ к «таблицам» ---------- */
function users() { return load(KEYS.users, []); }
function cards() { return load(KEYS.cards, []); }
function events() { return load(KEYS.events, []); }
function userById(id) { return users().find(u => u.id === id) || null; }
function userByLogin(login) { return users().find(u => u.login === login) || null; }
function cardById(id) { return cards().find(c => c.id === id) || null; }
function typeName(code) { return (REF_TYPES.find(t => t.code === code) || {}).name || code; }
function statusName(code) { return (REF_STATUSES.find(s => s.code === code) || {}).name || code; }
function refName(list, id) { return (list.find(x => x.id === id) || {}).name || null; }
function getBindings() { return REF_BINDINGS; }
function getConditions() { return REF_CONDITIONS; }

function logEvent(cardId, type, reason, actor) {
  const list = events();
  list.push({ id: nextId(list), cardId, type, reason: reason || null, actor, createdAt: new Date().toISOString() });
  save(KEYS.events, list);
}

/* ---------- Сессия ---------- */
function session() { return load(KEYS.session, null); }
function setSession(s) { if (s) save(KEYS.session, s); else __store().removeItem(KEYS.session); }
function currentUser() {
  const s = session();
  if (!s) return null;
  if (s.role === 'admin') return { login: ADMIN_LOGIN, role: 'admin', fio: 'Администратор портала' };
  const u = userById(s.userId);
  return u ? Object.assign({}, u, { role: 'user' }) : null;
}
function isAdmin() { const s = session(); return !!s && s.role === 'admin'; }

/* ============================================================
   РЕГИСТРАЦИЯ («серверная» проверка поверх клиентской)
   ============================================================ */
function validateUser(data, excludeUserId) {
  const errors = {};
  if (!data.login) errors.login = 'Логин обязателен для заполнения';
  else if (!/^[А-ЯЁа-яё]{6,}$/.test(data.login)) errors.login = 'Логин: только кириллица, не менее 6 символов';
  else if (users().some(u => norm(u.login) === norm(data.login) && u.id !== excludeUserId)) errors.login = 'Такой логин уже занят';

  if (!data.password) errors.password = 'Пароль обязателен';
  else if (data.password.length < 8 || data.password.length > 20) errors.password = 'Пароль: от 8 до 20 символов';
  else if (!/[A-ZА-ЯЁ]/.test(data.password) || !/[a-zа-яё]/.test(data.password) || !/\d/.test(data.password)) errors.password = 'Нужны заглавная и строчная буквы и цифра';

  if (!data.fio) errors.fio = 'ФИО обязательно для заполнения';
  else if (!/^[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+$/.test(data.fio)) errors.fio = 'ФИО: три слова кириллицей, каждое с заглавной буквы';

  if (!data.phone) errors.phone = 'Телефон обязателен';
  else if (!/^\+7\(\d{3}\)-\d{3}-\d{2}-\d{2}$/.test(data.phone)) errors.phone = 'Телефон: формат +7(XXX)-XXX-XX-XX';

  if (!data.email) errors.email = 'Электронная почта обязательна';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) errors.email = 'Введите корректный адрес электронной почты';

  return errors;
}

function register(data) {
  const clean = {
    login: String(data.login || '').trim(),
    password: String(data.password || ''),
    fio: String(data.fio || '').replace(/\s+/g, ' ').trim(),
    phone: String(data.phone || '').trim(),
    email: String(data.email || '').trim(),
  };
  const errors = validateUser(clean, null);
  if (Object.keys(errors).length) return { ok: false, errors };

  const list = users();
  const salt = uid();
  const u = {
    id: nextId(list), login: clean.login, salt,
    passwordHash: hashPassword(clean.password, salt), // в базе только хэш
    fio: clean.fio, phone: clean.phone, email: clean.email,
    createdAt: new Date().toISOString(),
  };
  list.push(u);
  save(KEYS.users, list);
  setSession({ userId: u.id, role: 'user' }); // автоматический вход после регистрации
  return { ok: true, user: u };
}

/* ============================================================
   АВТОРИЗАЦИЯ: 3 неудачные попытки → блокировка на 30 секунд
   (счётчик и блокировка хранятся в базе, а не в переменной
   страницы — перезагрузка блокировку не сбрасывает)
   ============================================================ */
const LOCK_LIMIT = 3, LOCK_SECONDS = 30;

function lockInfo(loginLower) {
  const locks = load(KEYS.locks, {});
  return locks[loginLower] || { fails: 0, until: 0 };
}
function setLock(loginLower, info) {
  const locks = load(KEYS.locks, {});
  locks[loginLower] = info;
  save(KEYS.locks, locks);
}
function lockRemaining(loginLower) {
  const info = lockInfo(loginLower);
  const rest = Math.ceil((info.until - Date.now()) / 1000);
  return rest > 0 ? rest : 0;
}

function login(loginName, password) {
  const key = norm(loginName);
  if (!key) return { ok: false, code: 'no_user', message: 'Введите логин' };
  if (!password) return { ok: false, code: 'bad_password', message: 'Введите пароль' };

  const rest = lockRemaining(key);
  if (rest > 0) {
    return { ok: false, code: 'locked', message: 'Вход заблокирован после 3 неудачных попыток. Осталось ' + rest + ' с.', remaining: rest };
  }

  // администратор входит через ту же форму
  if (key === norm(ADMIN_LOGIN)) {
    if (password === ADMIN_PASSWORD) { setLock(key, { fails: 0, until: 0 }); setSession({ role: 'admin' }); return { ok: true, role: 'admin' }; }
    return failAttempt(key, 'Неверный пароль администратора');
  }

  const u = users().find(x => norm(x.login) === key);
  if (!u) return failAttempt(key, 'Пользователь с таким логином не найден');

  if (hashPassword(password, u.salt) !== u.passwordHash) return failAttempt(key, 'Неверный пароль');

  setLock(key, { fails: 0, until: 0 });
  setSession({ userId: u.id, role: 'user' });
  return { ok: true, role: 'user', user: u };
}
function failAttempt(key, message) {
  const info = lockInfo(key);
  info.fails += 1;
  let locked = false;
  if (info.fails >= LOCK_LIMIT) {
    info.until = Date.now() + LOCK_SECONDS * 1000;
    info.fails = 0;
    locked = true;
  }
  setLock(key, info);
  return {
    ok: false, code: locked ? 'locked' : (info.fails === 0 ? 'locked' : 'bad_credentials'),
    message: locked ? 'Вход заблокирован на ' + LOCK_SECONDS + ' секунд после 3 неудачных попыток.' : message,
    failsLeft: locked ? 0 : LOCK_LIMIT - info.fails,
    remaining: locked ? LOCK_SECONDS : 0,
  };
}
function logout() { setSession(null); }

/* ============================================================
   КАРТОЧКИ
   ============================================================ */
function validateCard(data) {
  const errors = {};
  if (!data.type || !REF_TYPES.some(t => t.code === data.type)) errors.type = 'Выберите роль книги';
  if (!data.author || !data.author.trim()) errors.author = 'Укажите автора книги';
  else if (data.author.trim().length < 2) errors.author = 'Автор: минимум 2 символа';
  if (!data.title || !data.title.trim()) errors.title = 'Укажите название книги';
  if (data.year !== null && data.year !== undefined && data.year !== '') {
    const y = Number(data.year);
    // CHECK (year BETWEEN 1450 AND 2100)
    if (!Number.isInteger(y) || y < 1450 || y > 2100) errors.year = 'Год издания: целое число от 1450 до 2100';
  }
  return errors;
}

function createCard(data) {
  const me = currentUser();
  if (!me || me.role !== 'user') return { ok: false, errors: { auth: 'Только зарегистрированный пользователь может создать карточку' } };

  const clean = {
    type: data.type || '',
    author: String(data.author || '').replace(/\s+/g, ' ').trim(),
    title: String(data.title || '').replace(/\s+/g, ' ').trim(),
    publisher: String(data.publisher || '').trim() || null,
    year: data.year === '' || data.year === null || data.year === undefined ? null : Number(data.year),
    bindingId: data.bindingId ? Number(data.bindingId) : null,
    conditionId: data.conditionId ? Number(data.conditionId) : null,
  };
  const errors = validateCard(clean);
  if (Object.keys(errors).length) return { ok: false, errors };

  const list = cards();
  const c = Object.assign({ id: nextId(list), userId: me.id, status: 'new', createdAt: new Date().toISOString() }, clean, {
    publishedAt: null, rejectReason: null, rejectDate: null, prevStatus: null,
  });
  list.push(c);
  save(KEYS.cards, list);
  logEvent(c.id, 'created', null, me.login);
  return { ok: true, card: c };
}

/* Мягкое удаление: свою карточку может убрать в архив только владелец */
function archiveCard(cardId) {
  const me = currentUser();
  const c = cardById(Number(cardId));
  if (!c) return { ok: false, message: 'Карточка не найдена' };
  if (!me || me.role !== 'user' || c.userId !== me.id) return { ok: false, message: 'Недостаточно прав: чужую карточку удалить нельзя' };
  if (c.status === 'archived') return { ok: false, message: 'Карточка уже в архиве' };

  const list = cards();
  const card = list.find(x => x.id === c.id);
  card.prevStatus = card.status;
  card.status = 'archived';
  save(KEYS.cards, list);
  logEvent(card.id, 'archived', 'Убрана владельцем в архив', me.login);
  return { ok: true, card };
}

/* Восстановление из архива — владелец */
function restoreCard(cardId) {
  const me = currentUser();
  const c = cardById(Number(cardId));
  if (!c) return { ok: false, message: 'Карточка не найдена' };
  if (!me || me.role !== 'user' || c.userId !== me.id) return { ok: false, message: 'Недостаточно прав' };
  if (c.status !== 'archived') return { ok: false, message: 'Карточка не в архиве' };

  const list = cards();
  const card = list.find(x => x.id === c.id);
  card.status = card.prevStatus === 'active' ? 'new' : (card.prevStatus || 'new'); // активная возвращается через рассмотрение
  card.prevStatus = null;
  save(KEYS.cards, list);
  logEvent(card.id, 'restored', null, me.login);
  return { ok: true, card };
}

/* Полное удаление своей архивной карточки */
function deleteCard(cardId) {
  const me = currentUser();
  const c = cardById(Number(cardId));
  if (!c) return { ok: false, message: 'Карточка не найдена' };
  if (!me || me.role !== 'user' || c.userId !== me.id) return { ok: false, message: 'Недостаточно прав: чужую карточку удалить нельзя' };
  if (c.status !== 'archived') return { ok: false, message: 'Удалить навсегда можно только карточку из архива' };

  save(KEYS.cards, cards().filter(x => x.id !== c.id));
  save(KEYS.events, events().filter(e => e.cardId !== c.id));
  return { ok: true };
}

/* ---------- Действия администратора ---------- */
function adminPublish(cardId) {
  if (!isAdmin()) return { ok: false, message: 'Действие доступно только администратору' };
  const list = cards();
  const card = list.find(x => x.id === Number(cardId));
  if (!card) return { ok: false, message: 'Карточка не найдена' };
  if (card.status === 'archived') return { ok: false, message: 'Архивную карточку публиковать нельзя' };
  card.status = 'active';
  card.publishedAt = new Date().toISOString();
  card.rejectReason = null; card.rejectDate = null;
  save(KEYS.cards, list);
  logEvent(card.id, 'published', null, ADMIN_LOGIN);
  return { ok: true, card };
}
function adminReject(cardId, reason) {
  if (!isAdmin()) return { ok: false, message: 'Действие доступно только администратору' };
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) return { ok: false, message: 'Укажите причину отклонения' };
  const list = cards();
  const card = list.find(x => x.id === Number(cardId));
  if (!card) return { ok: false, message: 'Карточка не найдена' };
  card.status = 'rejected';
  card.rejectReason = cleanReason;
  card.rejectDate = new Date().toISOString();
  save(KEYS.cards, list);
  logEvent(card.id, 'rejected', cleanReason, ADMIN_LOGIN);
  return { ok: true, card };
}

/* ============================================================
   ЗАПРОСЫ: списки, поиск, пагинация, совпадения
   ============================================================ */
function byDateDesc(a, b) { return new Date(b.createdAt) - new Date(a.createdAt); }

function searchFilter(list, q) {
  const nq = norm(q);
  if (!nq) return list;
  return list.filter(c => norm(c.author).includes(nq) || norm(c.title).includes(nq));
}
function typeFilter(list, type) { return type && type !== 'all' ? list.filter(c => c.type === type) : list; }

function paginate(list, page, size) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(1, page || 1), pages);
  return { items: list.slice((p - 1) * size, p * size), page: p, pages, total: list.length };
}

/* Реестр активных карточек (для вкладки «Активные») */
function activeCards(q, type, page) {
  return paginate(searchFilter(typeFilter(cards().filter(c => c.status === 'active'), type), q).sort(byDateDesc), page, PAGE_SIZE);
}
/* Свои карточки: на рассмотрении + активные (вкладка «Мои») */
function myCards(q, type, page) {
  const me = currentUser();
  if (!me) return { items: [], page: 1, pages: 1, total: 0 };
  return paginate(searchFilter(typeFilter(cards().filter(c => c.userId === me.id && (c.status === 'new' || c.status === 'active')), type), q).sort(byDateDesc), page, PAGE_SIZE);
}
/* Архив: свои архивные + отклонённые (с причиной и датой) */
function archiveCards(q, type, page) {
  const me = currentUser();
  if (!me) return { items: [], page: 1, pages: 1, total: 0 };
  return paginate(searchFilter(typeFilter(cards().filter(c => c.userId === me.id && (c.status === 'archived' || c.status === 'rejected')), type), q).sort(byDateDesc), page, PAGE_SIZE);
}

/*
   «Совпадения»: активные карточки ДРУГИХ пользователей с противоположным
   типом, у которых совпадают автор или название (без учёта регистра и е/ё).
*/
function matchesForUser() {
  const me = currentUser();
  if (!me || me.role !== 'user') return [];
  const all = cards();
  const mine = all.filter(c => c.userId === me.id && c.status === 'active');
  const result = [];
  mine.forEach(myCard => {
    all.filter(c =>
      c.userId !== me.id && c.status === 'active' &&
      ((myCard.type === 'share' && c.type === 'want') || (myCard.type === 'want' && c.type === 'share'))
    ).forEach(other => {
      const byTitle = norm(myCard.title) === norm(other.title);
      const byAuthor = norm(myCard.author) === norm(other.author);
      if (byTitle || byAuthor) {
        result.push({
          other, myCard,
          matchedBy: byTitle ? 'названию' : 'автору',
          matchCaseOnly: !byTitle ? false : myCard.title !== other.title && norm(myCard.title) === norm(other.title),
        });
      }
    });
  });
  return result.sort((a, b) => byDateDesc(a.other, b.other));
}

/* ---------- Панель администратора ---------- */
function adminQuery(f) {
  if (!isAdmin()) return { items: [], page: 1, pages: 1, total: 0 };
  let list = cards().slice();
  if (f.status && f.status !== 'all') list = list.filter(c => c.status === f.status);
  if (f.type && f.type !== 'all') list = list.filter(c => c.type === f.type);
  if (f.owner) { const n = norm(f.owner); list = list.filter(c => norm((userById(c.userId) || {}).fio).includes(n)); }
  if (f.dateFrom) { const t = new Date(f.dateFrom + 'T00:00:00'); list = list.filter(c => new Date(c.createdAt) >= t); }
  if (f.dateTo) { const t = new Date(f.dateTo + 'T23:59:59'); list = list.filter(c => new Date(c.createdAt) <= t); }
  list.sort(byDateDesc);
  return paginate(list, f.page, ADMIN_PAGE_SIZE);
}
function adminStats() {
  const all = cards();
  const st = code => all.filter(c => c.status === code).length;
  return { total: all.length, new: st('new'), active: st('active'), rejected: st('rejected'), archived: st('archived') };
}

/* ---------- Публичный объект «сервера»: весь UI обращается только сюда ---------- */
const db = {
  // база
  seedIfNeeded, users, cards, userById, cardById,
  getBindings, getConditions, typeName, statusName, refName,
  // сессия и доступ
  session, currentUser, isAdmin, login, logout,
  // регистрация и валидация
  register, validateUser, validateCard, norm, lockInfo, lockRemaining,
  // списки и запросы
  activeCards, myCards, archiveCards, matchesForUser, paginate,
  // карточки
  createCard, archiveCard, restoreCard, deleteCard,
  // админ
  adminPublish, adminReject, adminQuery, adminStats,
  // внутренний доступ к хранилищу (для автотестов)
  __store,
};

/* ---------- Экспорт для Node-тестов ---------- */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = db;
}
