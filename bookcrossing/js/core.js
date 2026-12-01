/* ============================================================
   «Буккроссинг» — общее ядро для всех страниц (многостраничный сайт).
   Каждая страница — отдельный .html файл; общие: шапка, тосты,
   модальные окна, переходы. Состояние сессии живёт в «базе»
   (localStorage), поэтому вход сохраняется при переходах.
   ============================================================ */
'use strict';

/* Текущая страница (задаётся атрибутом data-page у <body>) */
const PAGE = document.body.dataset.page || '';

/* Переход между страницами (в автотестах перехватывается) */
function goto(url) {
  if (window.__testMode) { window.__lastNav = url; return; }
  window.location.href = url;
}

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
function setErr(id, msg) {
  const el = $(id);
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('show', !!msg);
  const input = $(id.replace('err-', ''));
  if (input) input.classList.toggle('invalid', !!msg);
}

/* ---------- Тосты: автозакрытие 4 с + ручной крестик ---------- */
function toast(msg, type) {
  const box = $('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' ' + type : '');
  el.innerHTML = '<span>' + esc(msg) + '</span><button type="button" class="toast-x" aria-label="Закрыть сообщение">×</button>';
  el.querySelector('.toast-x').addEventListener('click', () => el.remove());
  box.appendChild(el);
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
if ($('modalBackdrop')) {
  $('modalBackdrop').addEventListener('click', e => { if (e.target.id === 'modalBackdrop') closeModal(); });
}

/* ---------- Шапка и выход ---------- */
function doLogout(e) {
  if (e) e.preventDefault();
  db.logout();
  toast('Вы вышли из системы');
  goto('index.html');
}
function renderHeader() {
  const user = db.currentUser();
  const box = $('headerUser');
  const bnavAuth = $('bnavAuth');
  if (!box) return;
  if (!user) {
    box.innerHTML =
      '<a class="btn btn-ghost btn-sm" href="login.html">Войти</a>' +
      '<a class="btn btn-primary btn-sm" href="register.html">Регистрация</a>';
    if (bnavAuth) {
      bnavAuth.innerHTML = '<span>👤</span>Вход';
      bnavAuth.setAttribute('href', 'login.html');
      bnavAuth.onclick = null;
    }
  } else {
    const label = user.role === 'admin' ? 'Админ' : esc(user.login);
    const letter = esc((user.login[0] || '?').toUpperCase());
    box.innerHTML =
      '<span class="user-chip"><span class="avatar">' + letter + '</span>' + label + '</span>' +
      '<button type="button" class="btn btn-outline btn-sm" id="logoutBtn">Выйти</button>';
    $('logoutBtn').addEventListener('click', doLogout);
    if (bnavAuth) {
      bnavAuth.innerHTML = '<span>🚪</span>Выйти';
      bnavAuth.setAttribute('href', 'index.html');
      bnavAuth.onclick = doLogout;
    }
  }
}

/* ---------- Защита страниц: проверка при загрузке каждой страницы ---------- */
db.seedIfNeeded(); // первичное заполнение базы (на каждой странице, идемпотентно)
(function guard() {
  const user = db.currentUser();
  if ((PAGE === 'cards' || PAGE === 'create') && !user) goto('login.html');
  if (PAGE === 'admin' && (!user || !db.isAdmin())) goto('login.html');
})();

renderHeader();
