# Наши игры — Telegram Mini App

Общий список игр и кино для компании до 5 человек: оценки 1–10, комментарии, обложки, статистика.

- **Бот:** [@ratings_GE_bot](https://t.me/ratings_GE_bot) — кнопка меню «Игры» открывает приложение.
- **Фронтенд:** GitHub Pages — https://cocojambo300.github.io/game-ratings/
- **Бэкенд:** Supabase — Postgres + Storage + Edge Function `api` (`supabase/`).
- Деплой всего — GitHub Actions (`.github/workflows/deploy.yml`) на каждый push в `main`.

> В `tgcloud/` лежит альтернативный бэкенд для Telegram Serverless (доступ к нему выдают по заявке).
> Если доступ появится, его можно задеплоить командой `npm run deploy` (см. `AGENTS.md`).

## Как это устроено

```
Telegram ── открывает ──> GitHub Pages (React-приложение)
                              │  POST /functions/v1/api
                              │  заголовок X-Telegram-Init-Data
                              ▼
                       Supabase Edge Function `api`
                         1. проверяет подпись initData токеном бота
                         2. находит группу пользователя (до 5 человек)
                         3. работает только с её записями и обложками
```

Таблицы закрыты RLS без политик: публичный ключ Supabase ничего не может прочитать напрямую.
Токен бота хранится только в секретах Supabase/GitHub и никогда не попадает во фронтенд.

## Первичная настройка (всё можно сделать с телефона)

1. **Supabase.** На https://supabase.com войдите через GitHub → *New project*:
   имя `game-ratings`, придумайте и **сохраните пароль базы**, регион — ближайший (например, Frankfurt).
2. **Project ref** — кусок адреса проекта: `supabase.com/dashboard/project/<ref>`.
3. **Access token:** https://supabase.com/dashboard/account/tokens → *Generate new token*.
4. **Секреты GitHub:** https://github.com/CocoJambo300/game-ratings/settings/secrets/actions → *New repository secret*:

   | Имя | Значение |
   |---|---|
   | `SUPABASE_ACCESS_TOKEN` | токен из шага 3 |
   | `SUPABASE_DB_PASSWORD` | пароль базы из шага 1 |
   | `TELEGRAM_BOT_TOKEN` | токен бота: @BotFather → `/mybots` → Ratings → *API Token* |
   | `ALLOWED_USERS` | `id1:Имя1,id2:Имя2` — Telegram ID и имена вас двоих; первому доступна админ-панель |

5. **Переменная GitHub** (вкладка *Variables* там же): `SUPABASE_PROJECT_REF` = ref из шага 2.
6. **Запустить деплой:** *Actions → Deploy → Run workflow* (или любой push в `main`).

Свой Telegram ID можно узнать, открыв приложение: пока белый список не заполнен, оно показывает
«Сервер не настроен» и ваш ID.

## Локальная разработка

Нужен Node.js 18+.

```powershell
npm install
npm run dev
```

Откройте http://localhost:5173 — вне Telegram приложение работает на демо-данных (`MockProvider`, localStorage).

| Параметр URL | Что делает |
|---|---|
| `?as=2` | войти вторым пользователем |
| `?denied=1` | показать экран «Нет доступа» |
| `?members=5&reset=1` | группа из 2–5 человек |
| `?groups=2` | вторая группа и переключатель |
| `?access=none` | экраны до открытия списка: `none`, `rejected`, `invite` |
| `?reset=1` | вернуть демо-данные |

```powershell
npm test        # тесты: логика UI, Edge Function (подпись initData, белый список, действия), tgcloud
npm run build   # проверка типов и сборка в dist/
```

## Структура

| Путь | Что там |
|---|---|
| `src/domain/` | типы, сортировка, фильтры, статистика, валидация (чистые функции) |
| `src/data/` | `DataProvider` и реализации: `SupabaseProvider`, `ServerlessProvider`, `MockProvider` |
| `src/screens/`, `src/components/` | экраны и компоненты |
| `src/telegram/` | обёртки Telegram WebApp: тема, BackButton, MainButton, haptic |
| `supabase/migrations/` | схема БД и бакет `covers` |
| `supabase/functions/api/` | Edge Function: `index.ts` (HTTP), `service.ts` (логика), `initData.ts` (проверка подписи) |
| `tgcloud/` | альтернативный бэкенд для Telegram Serverless |
| `test/` | тесты серверной части |
