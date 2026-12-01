/* ============================================================
   ГрузовоЗофф — логика приложения (чистый JS, без фреймворков)
   База данных — localStorage (таблицы: users, requests, reviews)
   ============================================================ */
'use strict';

/* ---------- Константы ---------- */
const ADMIN_LOGIN = 'admin';
const ADMIN_PASSWORD = 'gruzovik2024';
const CARGO_TYPES = ['Хрупкое','Скоропортящееся','Требуется рефрижератор','Животные','Жидкость','Мебель','Мусор'];
const STATUSES = ['Новая','В работе','Выполнено','Отменена'];
const PAGE_SIZE = 5;

const DB = {
  users: 'gz_users',
  requests: 'gz_requests',
  reviews: 'gz_reviews',
  session: 'gz_session',
};

/* ---------- Утилиты базы ---------- */
function load(key, fallback){
  try{
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  }catch(e){ return fallback; }
}
function save(key, value){ localStorage.setItem(key, JSON.stringify(value)); }
function getUsers(){ return load(DB.users, []); }
function setUsers(v){ save(DB.users, v); }
function getRequests(){ return load(DB.requests, []); }
function setRequests(v){ save(DB.requests, v); }
function getReviews(){ return load(DB.reviews, []); }
function setReviews(v){ save(DB.reviews, v); }
function uid(){ return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,7); }
function esc(s){
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function fmtDate(iso){
  const d = new Date(iso);
  if(isNaN(d)) return iso;
  return d.toLocaleString('ru-RU', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'});
}

/* ---------- Демо-данные (первый запуск) ---------- */
function seed(){
  if(localStorage.getItem(DB.users) !== null) return;
  const users = [
    {id: uid(), login:'петров', password:'123456', fio:'Петров Иван Сергеевич', phone:'+7(916)-123-45-67', email:'petrov@example.com', createdAt: new Date().toISOString()},
    {id: uid(), login:'сидорова', password:'123456', fio:'Сидорова Анна Павловна', phone:'+7(925)-987-65-43', email:'sidorova@example.com', createdAt: new Date().toISOString()},
  ];
  setUsers(users);

  const now = Date.now();
  const day = 86400000;
  const requests = [
    {id: uid(), userLogin:'петров', dateTime: new Date(now + 2*day).toISOString().slice(0,16), weight:120, dims:{l:120,w:80,h:60}, from:'Москва, ул. Ленина, 5', to:'Тверь, пр. Победы, 12', type:'Мебель', status:'Новая', createdAt: new Date(now - 1*day).toISOString()},
    {id: uid(), userLogin:'петров', dateTime: new Date(now + 4*day).toISOString().slice(0,16), weight:45, dims:{l:60,w:40,h:40}, from:'Москва, ул. Тверская, 10', to:'Москва, ул. Арбат, 3', type:'Хрупкое', status:'В работе', createdAt: new Date(now - 2*day).toISOString()},
    {id: uid(), userLogin:'петров', dateTime: new Date(now - 3*day).toISOString().slice(0,16), weight:200, dims:{l:150,w:100,h:90}, from:'Санкт-Петербург, Невский пр., 20', to:'Москва, ул. Ленина, 5', type:'Требуется рефрижератор', status:'Выполнено', createdAt: new Date(now - 6*day).toISOString()},
    {id: uid(), userLogin:'сидорова', dateTime: new Date(now + 1*day).toISOString().slice(0,16), weight:30, dims:{l:50,w:50,h:50}, from:'Казань, ул. Баумана, 7', to:'Казань, ул. Пушкина, 15', type:'Животные', status:'Новая', createdAt: new Date(now - 5*3600000).toISOString()},
    {id: uid(), userLogin:'сидорова', dateTime: new Date(now + 5*day).toISOString().slice(0,16), weight:80, dims:{l:100,w:60,h:50}, from:'Москва, ул. Ленина, 5', to:'Москва, свалка-полигон, 2', type:'Мусор', status:'Новая', createdAt: new Date(now - 2*3600000).toISOString()},
    {id: uid(), userLogin:'сидорова', dateTime: new Date(now - 5*day).toISOString().slice(0,16), weight:15, dims:{l:40,w:30,h:30}, from:'Москва, ул. Арбат, 3', to:'Москва, ул. Тверская, 10', type:'Жидкость', status:'Отменена', createdAt: new Date(now - 7*day).toISOString()},
  ];
  setRequests(requests);

  const doneReq = requests.find(r => r.status === 'Выполнено');
  if(doneReq){
    setReviews([{id: uid(), requestId: doneReq.id, userLogin:'петров', rating:5, text:'Очень аккуратно перевезли холодильник, всё доехало в целости. Спасибо!', createdAt: new Date(now - 2*day).toISOString()}]);
  } else {
    setReviews([]);
  }
}

/* ---------- Сессия ---------- */
function getSession(){ return load(DB.session, null); }
function setSession(s){ if(s) save(DB.session, s); else localStorage.removeItem(DB.session); }
function currentUser(){
  const s = getSession();
  if(!s) return null;
  if(s.role === 'admin') return {login: ADMIN_LOGIN, role:'admin', fio:'Администратор'};
  const u = getUsers().find(x => x.login === s.login);
  return u ? {...u, role:'user'} : null;
}

/* ---------- Тосты (всплывающие сообщения) ---------- */
function toast(msg, type){
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' ' + type : '');
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 350); }, 3200);
}

/* ---------- Модальное окно ---------- */
function openModal(title, bodyHTML, actions){
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = bodyHTML;
  const act = document.getElementById('modalActions');
  act.innerHTML = '';
  (actions || []).forEach(a => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + (a.cls || 'btn-outline');
    b.textContent = a.label;
    b.addEventListener('click', () => { if(a.onClick) a.onClick(); if(a.keep !== true) closeModal(); });
    act.appendChild(b);
  });
  document.getElementById('modalBackdrop').hidden = false;
}
function closeModal(){ document.getElementById('modalBackdrop').hidden = true; }
document.getElementById('modalBackdrop').addEventListener('click', e => {
  if(e.target.id === 'modalBackdrop') closeModal();
});

/* ---------- Навигация / роутер ---------- */
let currentView = 'home';
const PROTECTED = {create:true, my:true};
function showView(name){
  const user = currentUser();
  // Защита страниц
  if(PROTECTED[name] && !user){
    toast('Сначала войдите в систему', 'err');
    name = 'login';
  }
  if(name === 'admin' && (!user || user.role !== 'admin')){
    toast('Доступ только для администратора (admin / gruzovik2024)', 'err');
    name = 'login';
  }
  currentView = name;
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  document.querySelectorAll('[data-nav]').forEach(b => {
    if(b.classList.contains('nav-btn') || b.classList.contains('bnav')){
      b.classList.toggle('active', b.dataset.nav === name);
    }
  });
  if(name === 'my') renderMy();
  if(name === 'admin') renderAdmin();
  window.scrollTo({top:0, behavior:'smooth'});
  renderHeader();
}
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-nav]');
  if(btn) showView(btn.dataset.nav);
});

/* ---------- Шапка ---------- */
function renderHeader(){
  const user = currentUser();
  const box = document.getElementById('headerUser');
  const bnavAuth = document.getElementById('bnavAuth');
  if(!user){
    box.innerHTML = '<button type="button" class="btn btn-ghost btn-sm" data-nav="login">Войти</button>' +
                    '<button type="button" class="btn btn-primary btn-sm" data-nav="register">Регистрация</button>';
    bnavAuth.innerHTML = '<span>👤</span>Вход';
    bnavAuth.dataset.nav = 'login';
  } else {
    const letter = esc(user.login[0].toUpperCase());
    const label = user.role === 'admin' ? 'Админ' : esc(user.login);
    box.innerHTML = '<span class="user-chip"><span class="avatar">' + letter + '</span>' + label + '</span>' +
                    '<button type="button" class="btn btn-outline btn-sm" id="logoutBtn">Выйти</button>';
    document.getElementById('logoutBtn').addEventListener('click', logout);
    bnavAuth.innerHTML = '<span>🚪</span>Выйти';
    bnavAuth.dataset.nav = '';
    bnavAuth.onclick = logout;
  }
}
function logout(){
  setSession(null);
  toast('Вы вышли из системы');
  showView('home');
}

/* ---------- Валидация ---------- */
function setErr(id, msg){
  const el = document.getElementById(id);
  if(!el) return;
  el.textContent = msg || '';
  el.classList.toggle('show', !!msg);
  const inputId = id.replace('err-','');
  const input = document.getElementById(inputId);
  if(input) input.classList.toggle('invalid', !!msg);
}
function showAlert(id, msg, ok){
  const el = document.getElementById(id);
  el.hidden = !msg;
  el.className = 'form-alert ' + (ok ? 'ok-box' : 'error-box');
  el.textContent = msg || '';
}
const RE_LOGIN = /^[А-Яа-яЁё]{6,}$/;
const RE_FIO = /^[А-Яа-яЁё\s]+$/;
const RE_PHONE = /^\+7\(\d{3}\)-\d{3}-\d{2}-\d{2}$/;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* Маска телефона +7(XXX)-XXX-XX-XX */
function phoneMask(input){
  input.addEventListener('input', () => {
    let d = input.value.replace(/\D/g, '');
    if(d.startsWith('8')) d = '7' + d.slice(1);
    if(!d.startsWith('7')) d = '7' + d;
    d = d.slice(0, 11);
    let out = '+7';
    if(d.length > 1) out += '(' + d.slice(1,4);
    if(d.length >= 4) out += ')';
    if(d.length > 4) out += '-' + d.slice(4,7);
    if(d.length > 7) out += '-' + d.slice(7,9);
    if(d.length > 9) out += '-' + d.slice(9,11);
    input.value = d.length <= 1 ? '+7' : out;
  });
}

/* ---------- Регистрация ---------- */
function validateRegister(){
  const login = document.getElementById('regLogin').value.trim();
  const password = document.getElementById('regPassword').value;
  const fio = document.getElementById('regFio').value.trim();
  const phone = document.getElementById('regPhone').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  let ok = true;

  if(!login){ setErr('err-regLogin','Логин обязателен для заполнения'); ok=false; }
  else if(!RE_LOGIN.test(login)){ setErr('err-regLogin','Логин: только кириллица, не менее 6 символов'); ok=false; }
  else setErr('err-regLogin','');

  if(!password){ setErr('err-regPassword','Пароль обязателен для заполнения'); ok=false; }
  else if(password.length < 6){ setErr('err-regPassword','Пароль: минимум 6 символов'); ok=false; }
  else setErr('err-regPassword','');

  if(!fio){ setErr('err-regFio','ФИО обязательно для заполнения'); ok=false; }
  else if(!RE_FIO.test(fio) || fio.trim().length < 5){ setErr('err-regFio','ФИО: только символы кириллицы и пробелы'); ok=false; }
  else setErr('err-regFio','');

  if(!phone){ setErr('err-regPhone','Телефон обязателен для заполнения'); ok=false; }
  else if(!RE_PHONE.test(phone)){ setErr('err-regPhone','Телефон: формат +7(XXX)-XXX-XX-XX'); ok=false; }
  else setErr('err-regPhone','');

  if(!email){ setErr('err-regEmail','Электронная почта обязательна для заполнения'); ok=false; }
  else if(!RE_EMAIL.test(email)){ setErr('err-regEmail','Введите корректный адрес электронной почты'); ok=false; }
  else setErr('err-regEmail','');

  return ok ? {login, password, fio, phone, email} : null;
}

document.getElementById('registerForm').addEventListener('submit', e => {
  e.preventDefault();
  showAlert('regAlert','');
  const data = validateRegister();
  if(!data){
    showAlert('regAlert','Исправьте ошибки в форме — все поля обязательны.');
    return;
  }
  const users = getUsers();
  if(users.some(u => u.login.toLowerCase() === data.login.toLowerCase())){
    setErr('err-regLogin','Такой логин уже занят. Придумайте другой.');
    showAlert('regAlert','Логин уже используется другим пользователем.');
    return;
  }
  users.push({id: uid(), ...data, createdAt: new Date().toISOString()});
  setUsers(users);
  setSession({login: data.login, role:'user'});
  toast('Регистрация прошла успешно! Добро пожаловать, ' + data.login, 'ok');
  document.getElementById('registerForm').reset();
  showView('create');
});

/* ---------- Авторизация ---------- */
document.getElementById('loginForm').addEventListener('submit', e => {
  e.preventDefault();
  showAlert('loginAlert','');
  const login = document.getElementById('loginLogin').value.trim();
  const password = document.getElementById('loginPassword').value;
  let ok = true;
  if(!login){ setErr('err-loginLogin','Введите логин'); ok=false; } else setErr('err-loginLogin','');
  if(!password){ setErr('err-loginPassword','Введите пароль'); ok=false; } else setErr('err-loginPassword','');
  if(!ok) return;

  // Администратор
  if(login === ADMIN_LOGIN && password === ADMIN_PASSWORD){
    setSession({login: ADMIN_LOGIN, role:'admin'});
    toast('Добро пожаловать, администратор!', 'ok');
    document.getElementById('loginForm').reset();
    showView('admin');
    return;
  }
  if(login === ADMIN_LOGIN){
    showAlert('loginAlert','Неверный пароль администратора.');
    setErr('err-loginPassword','Неверный пароль');
    return;
  }
  const user = getUsers().find(u => u.login === login);
  if(!user){
    showAlert('loginAlert','Пользователь с таким логином не найден. Проверьте логин или зарегистрируйтесь.');
    setErr('err-loginLogin','Логин не найден');
    return;
  }
  if(user.password !== password){
    showAlert('loginAlert','Неверный пароль. Попробуйте ещё раз.');
    setErr('err-loginPassword','Неверный пароль');
    return;
  }
  setSession({login: user.login, role:'user'});
  toast('С возвращением, ' + user.login + '!', 'ok');
  document.getElementById('loginForm').reset();
  showView('my');
});

/* ---------- Создание заявки ---------- */
const reqTypeEl = document.getElementById('reqType');
reqTypeEl.addEventListener('change', () => {
  document.getElementById('trashWarn').hidden = reqTypeEl.value !== 'Мусор';
});

document.getElementById('createForm').addEventListener('submit', e => {
  e.preventDefault();
  showAlert('createAlert','');
  const user = currentUser();
  if(!user){ showView('login'); return; }

  const dateTime = document.getElementById('reqDateTime').value;
  const weight = parseFloat(document.getElementById('reqWeight').value);
  const l = parseFloat(document.getElementById('reqL').value);
  const w = parseFloat(document.getElementById('reqW').value);
  const h = parseFloat(document.getElementById('reqH').value);
  const from = document.getElementById('reqFrom').value.trim();
  const to = document.getElementById('reqTo').value.trim();
  const type = reqTypeEl.value;
  let ok = true;

  if(!dateTime){ setErr('err-reqDateTime','Укажите дату и время перевозки'); ok=false; } else setErr('err-reqDateTime','');
  if(!weight || weight <= 0){ setErr('err-reqWeight','Укажите вес груза больше 0'); ok=false; } else setErr('err-reqWeight','');
  if(!l || !w || !h || l<=0 || w<=0 || h<=0){ setErr('err-reqDims','Заполните все габариты (длина, ширина, высота)'); ok=false; } else setErr('err-reqDims','');
  if(!from){ setErr('err-reqFrom','Укажите адрес отправления'); ok=false; } else setErr('err-reqFrom','');
  if(!to){ setErr('err-reqTo','Укажите адрес доставки'); ok=false; } else setErr('err-reqTo','');
  if(!type){ setErr('err-reqType','Выберите тип груза из списка'); ok=false; } else setErr('err-reqType','');
  if(!ok){
    showAlert('createAlert','Заполните все поля заявки корректно.');
    return;
  }

  const requests = getRequests();
  requests.unshift({
    id: uid(), userLogin: user.login, dateTime, weight,
    dims:{l,w,h}, from, to, type, status:'Новая',
    createdAt: new Date().toISOString(),
  });
  setRequests(requests);
  toast('Заявка отправлена на рассмотрение администратору!', 'ok');
  if(type === 'Мусор') toast('Напомним: для груза «Мусор» стоимость будет увеличена (утилизация).');
  document.getElementById('createForm').reset();
  document.getElementById('trashWarn').hidden = true;
  showView('my');
});

/* ---------- Общие рендеры заявок ---------- */
function statusBadge(status){
  const map = {'Новая':'badge-new','В работе':'badge-work','Выполнено':'badge-done','Отменена':'badge-cancel'};
  return '<span class="badge ' + (map[status] || 'badge-new') + '">' + esc(status) + '</span>';
}
function starsHTML(n){
  return '<span class="stars">' + '★'.repeat(n) + '☆'.repeat(5-n) + '</span>';
}
function reviewFor(requestId){
  return getReviews().find(r => r.requestId === requestId);
}
function reqCardHTML(r, opts){
  opts = opts || {};
  const review = reviewFor(r.id);
  let html = '<article class="card req-card">' +
    '<div class="req-top"><div><h3>Заявка · ' + esc(r.type) + '</h3>' +
    '<p class="req-meta">Создана: ' + fmtDate(r.createdAt) + (opts.showUser ? ' · Пользователь: <b>' + esc(r.userLogin) + '</b>' : '') + '</p></div>' +
    statusBadge(r.status) + '</div>' +
    '<div class="req-body">' +
      '<div><b>Перевозка</b><span>' + fmtDate(r.dateTime) + '</span></div>' +
      '<div><b>Вес</b><span>' + esc(r.weight) + ' кг</span></div>' +
      '<div><b>Габариты</b><span>' + esc(r.dims.l) + '×' + esc(r.dims.w) + '×' + esc(r.dims.h) + ' см</span></div>' +
      '<div><b>Откуда</b><span>' + esc(r.from) + '</span></div>' +
      '<div><b>Куда</b><span>' + esc(r.to) + '</span></div>' +
    '</div>';

  if(review){
    html += '<div class="review-box"><b>Ваш отзыв:</b> ' + starsHTML(review.rating) +
            '<p style="margin:6px 0 0">' + esc(review.text) + '</p>' +
            '<p class="req-meta">' + fmtDate(review.createdAt) + '</p></div>';
  }

  html += '<div class="req-actions">';
  if(opts.canReview && r.status === 'Выполнено' && !review){
    html += '<button type="button" class="btn btn-primary btn-sm" data-review="' + r.id + '">⭐ Оставить отзыв</button>';
  }
  if(opts.admin){
    html += '<label style="font-size:13px;font-weight:700;color:var(--muted)">Статус:' +
            '<select data-status-for="' + r.id + '">' +
            STATUSES.map(s => '<option value="' + s + '"' + (s===r.status?' selected':'') + '>' + s + '</option>').join('') +
            '</select></label>' +
            '<button type="button" class="btn btn-danger btn-sm" data-delete="' + r.id + '">🗑 Удалить</button>';
  }
  html += '</div></article>';
  return html;
}

/* ---------- Мои заявки ---------- */
let myFilter = 'all';
document.getElementById('myFilters').addEventListener('click', e => {
  const b = e.target.closest('.fchip');
  if(!b) return;
  document.querySelectorAll('#myFilters .fchip').forEach(x => x.classList.toggle('active', x === b));
  myFilter = b.dataset.status;
  renderMy();
});

function renderMy(){
  const user = currentUser();
  if(!user) return;
  document.getElementById('mySubtitle').textContent = 'Заявки пользователя ' + user.login;
  let list = getRequests().filter(r => r.userLogin === user.login);
  if(myFilter !== 'all') list = list.filter(r => r.status === myFilter);
  const box = document.getElementById('myList');
  const empty = document.getElementById('myEmpty');
  box.innerHTML = list.map(r => reqCardHTML(r, {canReview:true})).join('');
  empty.hidden = list.length !== 0;
}

/* Отзыв: делегирование кликов */
document.getElementById('myList').addEventListener('click', e => {
  const btn = e.target.closest('[data-review]');
  if(btn) openReviewModal(btn.dataset.review);
});

let reviewRating = 5;
function openReviewModal(requestId){
  reviewRating = 5;
  openModal('Отзыв о качестве услуг',
    '<p style="color:var(--muted);margin-top:0">Оцените качество предоставленной услуги:</p>' +
    '<div class="rate-row" id="rateRow">' +
      [1,2,3,4,5].map(n => '<button type="button" data-rate="' + n + '" aria-label="' + n + ' звёзд">★</button>').join('') +
    '</div>' +
    '<label style="font-weight:700;font-size:14px" for="reviewText">Ваш отзыв</label>' +
    '<textarea id="reviewText" placeholder="Расскажите, как всё прошло…"></textarea>' +
    '<p class="error" id="err-reviewText"></p>',
    [
      {label:'Отмена', cls:'btn-outline'},
      {label:'Отправить отзыв', cls:'btn-primary', keep:true, onClick: () => {
        const text = document.getElementById('reviewText').value.trim();
        if(!text){
          const err = document.getElementById('err-reviewText');
          err.textContent = 'Напишите пару слов о перевозке';
          err.classList.add('show');
          return;
        }
        const reviews = getReviews();
        reviews.push({id: uid(), requestId, userLogin: currentUser().login, rating: reviewRating, text, createdAt: new Date().toISOString()});
        setReviews(reviews);
        closeModal();
        toast('Спасибо за отзыв!', 'ok');
        renderMy();
      }},
    ]);
  const paint = () => document.querySelectorAll('#rateRow button').forEach(b => b.classList.toggle('on', +b.dataset.rate <= reviewRating));
  paint();
  document.getElementById('rateRow').addEventListener('click', e => {
    const b = e.target.closest('[data-rate]');
    if(b){ reviewRating = +b.dataset.rate; paint(); }
  });
}

/* ---------- Админка ---------- */
let adminPage = 1;
let adminFilter = 'all';
let adminSearch = '';

document.getElementById('adminFilter').addEventListener('change', e => { adminFilter = e.target.value; adminPage = 1; renderAdmin(); });
document.getElementById('adminSearch').addEventListener('input', e => { adminSearch = e.target.value.trim().toLowerCase(); adminPage = 1; renderAdmin(); });

function filteredAdminRequests(){
  const users = getUsers();
  const fioOf = login => (users.find(u => u.login === login) || {}).fio || '';
  let list = getRequests();
  if(adminFilter !== 'all') list = list.filter(r => r.status === adminFilter);
  if(adminSearch){
    list = list.filter(r =>
      r.userLogin.toLowerCase().includes(adminSearch) ||
      fioOf(r.userLogin).toLowerCase().includes(adminSearch) ||
      r.from.toLowerCase().includes(adminSearch) ||
      r.to.toLowerCase().includes(adminSearch) ||
      r.type.toLowerCase().includes(adminSearch)
    );
  }
  return list;
}

function renderAdmin(){
  const all = getRequests();
  const counts = {all: all.length};
  STATUSES.forEach(s => counts[s] = all.filter(r => r.status === s).length);
  document.getElementById('adminStats').innerHTML =
    '<div class="stat"><strong>' + counts.all + '</strong><span>Всего</span></div>' +
    '<div class="stat"><strong>' + counts['Новая'] + '</strong><span>Новые</span></div>' +
    '<div class="stat"><strong>' + counts['В работе'] + '</strong><span>В работе</span></div>' +
    '<div class="stat"><strong>' + counts['Выполнено'] + '</strong><span>Выполнено</span></div>' +
    '<div class="stat"><strong>' + counts['Отменена'] + '</strong><span>Отменена</span></div>';

  const list = filteredAdminRequests();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if(adminPage > pages) adminPage = pages;
  const slice = list.slice((adminPage-1)*PAGE_SIZE, adminPage*PAGE_SIZE);

  document.getElementById('adminList').innerHTML = slice.map(r => reqCardHTML(r, {admin:true, showUser:true})).join('');
  document.getElementById('adminEmpty').hidden = list.length !== 0;
  document.getElementById('adminCount').textContent = 'Показано ' + slice.length + ' из ' + list.length + ' заявок · страница ' + adminPage + ' из ' + pages;

  let pag = '<button type="button" class="page-btn" data-page="prev"' + (adminPage<=1?' disabled':'') + '>‹</button>';
  for(let i=1;i<=pages;i++){
    pag += '<button type="button" class="page-btn' + (i===adminPage?' active':'') + '" data-page="' + i + '">' + i + '</button>';
  }
  pag += '<button type="button" class="page-btn" data-page="next"' + (adminPage>=pages?' disabled':'') + '>›</button>';
  document.getElementById('adminPagination').innerHTML = pag;
}

document.getElementById('adminPagination').addEventListener('click', e => {
  const b = e.target.closest('[data-page]');
  if(!b || b.disabled) return;
  const pages = Math.max(1, Math.ceil(filteredAdminRequests().length / PAGE_SIZE));
  if(b.dataset.page === 'prev') adminPage = Math.max(1, adminPage - 1);
  else if(b.dataset.page === 'next') adminPage = Math.min(pages, adminPage + 1);
  else adminPage = +b.dataset.page;
  renderAdmin();
});

/* Смена статуса и удаление (делегирование) */
document.getElementById('adminList').addEventListener('change', e => {
  const sel = e.target.closest('[data-status-for]');
  if(!sel) return;
  const requests = getRequests();
  const r = requests.find(x => x.id === sel.dataset.statusFor);
  if(!r) return;
  r.status = sel.value;
  setRequests(requests);
  toast('Статус заявки изменён на «' + sel.value + '»', 'ok');
  renderAdmin();
});
document.getElementById('adminList').addEventListener('click', e => {
  const btn = e.target.closest('[data-delete]');
  if(!btn) return;
  const id = btn.dataset.delete;
  openModal('Удалить заявку?',
    '<p style="color:var(--muted);margin-top:0">Заявка будет удалена безвозвратно. Продолжить?</p>',
    [
      {label:'Отмена', cls:'btn-outline'},
      {label:'Удалить', cls:'btn-danger', onClick: () => {
        setRequests(getRequests().filter(r => r.id !== id));
        setReviews(getReviews().filter(r => r.requestId !== id));
        toast('Заявка удалена', 'ok');
        renderAdmin();
      }},
    ]);
});

/* ---------- Главная: чипы типов груза + демо-вход ---------- */
document.getElementById('cargoChips').innerHTML =
  CARGO_TYPES.map(t => '<span class="chip">' + esc(t) + '</span>').join('');

document.getElementById('demoUserBtn').addEventListener('click', () => {
  setSession({login:'петров', role:'user'});
  toast('Вы вошли как петров', 'ok');
  showView('my');
});
document.getElementById('demoAdminBtn').addEventListener('click', () => {
  setSession({login: ADMIN_LOGIN, role:'admin'});
  toast('Вы вошли как администратор', 'ok');
  showView('admin');
});

/* ---------- Инициализация ---------- */
seed();
phoneMask(document.getElementById('regPhone'));
renderHeader();
showView('home');
