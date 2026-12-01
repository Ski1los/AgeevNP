БУККРОССИНГ — как запустить (3 строки):
1) Откройте index.html в браузере (двойной клик) или выполните «node server.js» и откройте http://localhost:8000. Страницы сайта: index.html, register.html, login.html, cards.html, create.html, admin.html.
2) Тестовые пользователи (пароль у всех «Пароль123»): петров, сидорова, козлова, васильев, николаева; администратор: admin / bookworm (входит через login.html).
3) N — порядковый номер в списке группы — задаётся константой N в js/config.js: от него зависят акцентный цвет (N mod 6) и размер страницы списка (3 + N mod 5).
База данных — localStorage браузера (ключи bk_*); полный сброс данных: очистить ключи bk_* в DevTools → Application → Local Storage.
Макеты дизайна — папка design/ (HTML, 390×844), диаграмма БД — docs/database-diagram.svg, подробности — README.md.
