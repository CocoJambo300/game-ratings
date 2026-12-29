# CONTEXT — game-ratings

> **2026-12-14: основной бэкенд — Supabase + GitHub Pages** (Telegram Serverless — бета по заявке, доступа нет).
> Репозиторий: https://github.com/CocoJambo300/game-ratings (публичный). Сайт: https://cocojambo300.github.io/game-ratings/.
> Бот: @ratings_GE_bot, кнопка меню «Игры» → сайт. Деплой: `.github/workflows/deploy.yml` (секреты и шаги — в README).
> Функция `supabase/functions/api`: initData по HMAC (токен бота из секрета), белый список ALLOWED_USERS, service role.
> Обложки: приватный бакет `covers`, `getCoverUrl` → подписанная ссылка на сутки, кеш в IndexedDB.
> Уведомления: `api/notify.ts` — после действия участника бот пишет всем остальным в группе (новая игра, оценка/комментарий, смена статуса, удаление; прочие правки — молча). Отправка фоном через `EdgeRuntime.waitUntil`, ошибки не ломают действие.
> Фильтр «Любые оценки / Ещё не оценено…» — `UnratedFilter` в `src/domain/list.ts`.
> Статусы: completed, playing, planned («Собираемся пройти»), dropped. У planned нет даты, часов и оценки в форме; он не входит в статистику (кроме блока «Статусы») и в фильтр неоценённых.
> «Кино»: фильмы и сериалы лежат в той же таблице `games`, различаются полем `kind` (game / movie / series). Тексты разделов и статусов — `src/domain/sections.ts`. `platform` для кино — «Где смотрим»: только «Дома» или «Кинотеатр», может быть пустым.
> Серии (только `kind = 'series'`, по желанию): `games.seasons` — число серий по сезонам, `episode_ratings` — массив оценок на человека и сезон, пишет SQL-функция `rate_episode`. Действия `setSeasons`, `rateEpisode`; UI — `Episodes` в карточке. На общую оценку и статистику не влияют, уведомлений нет. Оценки за пределами сезонов скрываются, а не удаляются.
> Реакции: таблица `reactions` (`rating_id`, `user_id`, `emoji`) — по одной от каждого из остальных участников, действие `setReaction` с `userId` автора оценки. Старая колонка `ratings.reaction` не используется, хранит копию до 2026-12-29. Набор эмодзи продублирован в `src/domain/types.ts` и `api/validate.ts`. О новой реакции бот пишет автору оценки, о снятии — нет.
> «Во что поиграть?» / «Что посмотреть?» — `src/domain/pick.ts`, `src/screens/Pick.tsx`. Итоги года — `src/domain/year.ts`, `src/screens/YearReview.tsx` (по дате завершения, статусы completed и dropped); с 2026-12-29 временно скрыты — `SHOW_YEAR_REVIEW` в `src/screens/Stats.tsx`.
> Часы (`hours`) — общие на группу, только для игр не в статусе planned: поле в форме и на карточке (`GameDetails.tsx`). В «Кино» часов нет (`hoursLabel: null`).
> Группы: до 5 человек (`MAX_MEMBERS` в `_shared/groups.ts` и `src/domain/access.ts`, число 5 в SQL-функции `join_group`), `Session = { me, others }`. Ссылка общая: работает для всех, пока есть места; у полной группы её нет, после выхода участника код новый. Кнопка «Добавить участника» — `AddMember` (экран `Settings`) и в боте (callback `invite`), с предупреждением `INVITE_NOTE`. Список открывается, когда в группе двое. В домашнюю тоже можно позвать: места 1–2 за владельцами, они выйти не могут, гости могут.
> Несколько групп на человека: `members` с ключом (`user_id`, `group_id`), `opened_at` — какая открывается по умолчанию. Клиент в каждом запросе шлёт `input.group`, сервер проверяет членство (`dispatch`), кнопки под уведомлениями открывают `?group=<id>`. Вступать бесплатно; первая своя группа (`groups.created_by`) бесплатна. Следующие — `NEW_GROUP_STARS` (250; если поставить 0, бесплатны до `MAX_FREE_GROUPS` своих, лимиты обычные): `newGroupLink` → счёт с payload `group:<разделы>` → бот вызывает `create_paid_group`, эти же звёзды дают группе повышенные лимиты. UI: `GroupSwitcher`, `NewGroup`; в боте — кнопка «Создать группу» (callback `new`, затем `new:<разделы>`).
> Шестерёнка справа от вкладок (`RootTabs`) открывает `src/screens/Settings.tsx`: участники (просмотр, добавить, удалить), админ-панель, новая группа, разделы, лимиты, поддержка, данные, выход. В «Статистике» — только статистика.
> Свайп влево-вправо между вкладками — `src/app/RootPager.tsx` (жест и анимация), `swipe.ts` (пороги, с тестами), `tabs.ts` (порядок вкладок). Не срабатывает на полях ввода, у краёв экрана (системный жест «назад») и на вложенных экранах.
> Название группы — `groups.name` (до `MAX_GROUP_NAME` = 30). По умолчанию «Группа N» — первый свободный номер среди групп создателя, ставит триггер `groups_default_name`. Меняет любой участник (`renameGroup`). UI: `GroupCards` в настройках и `Welcome`; в списках `GroupSwitcher` (если групп несколько).
> Удалить участника (`removeMember`, SQL `remove_member`) может только создатель — тот, кто в группе дольше всех (`joined_at`); после его выхода право переходит следующему. В домашней это Глеб, владельцев удалить нельзя. Кого можно удалить, говорит сервер (`access.removable`).
> У каждой группы свой список (`groups`, `members`, `games.group_id`). Пара из ALLOWED_USERS — «домашняя» группа (`home`), первый в секрете видит админ-панель (`adminStats`, экран `Admin`: пары и количество записей, без содержимого). Регистрация открытая: `requestAccess` создаёт список → ссылка `?start=<код>` → остальные участники. До второго участника доступны только действия из `api/access.ts`; остальное идёт в `service.ts` с `Repo` своей группы (`supabaseRepo.ts` фильтрует по `group_id`; обложки — в папке группы, у домашней — в корне).
> Имена: у двоих из ALLOWED_USERS — оттуда, у остальных — `@username` (без него имя из профиля), обновляется при каждом открытии (`displayName`, `rename`).
> Разделы группы — `groups.sections`: выбираются при создании списка (`Welcome`), меняются в настройках. Новая категория: `SECTIONS`/`SECTION_TEXT` в `src/domain/sections.ts` + `SECTION_LABELS` в `_shared/groups.ts` (миграция для списка разделов не нужна, для нового `kind` — нужна).
> Защита от злоупотреблений: дневные лимиты на человека `DAILY_LIMITS` (SQL `use_quota`; новое действие, которое что-то меняет, добавить в `WRITES` в `api/access.ts`), обложка до 300 КБ. Бесплатна только первая группа из ещё существующих, которые человек создал, даже если он из неё вышел (`countStarted`). Перед оплатой бот проверяет сумму и группу (`isPayable`), возврат (`refunded_payment`) отвязывает платёж от группы. Условия покупок — `/terms` в боте и `Terms.tsx`, тексты менять вместе.
> Резервные копии: `scripts/backup.ps1` (`-Setup` — ключ и еженедельное задание Windows, воскресенье 12:10) → `Documents\game-ratings-backups`; сам обмен — `scripts/backup.mjs`. Новую таблицу добавить в `TABLES` (следит `test/backup.test.ts`). Восстановление: новый проект + все миграции, затем SQL из `scripts/restore-sql.mjs`, обложки загрузить в бакет `covers` с теми же папками.
> Любой новый запрос к `games` обязан фильтровать по `group_id`: service role видит всё. Тесты изоляции — `test/api/groups.test.ts`.
> Лимиты на группу (`_shared/groups.ts`, копия чисел в `src/domain/access.ts`): бесплатно 200 записей и 100 загруженных обложек; когда группа в сумме отправила 250 звёзд (`payments`) — 1000 и 500; у домашней группы повышенные сразу. Обложки ссылкой не ограничены. Поддержка автора — Telegram Stars (`supportLink`, обработка в `bot/logic.ts`), вопросы об оплате — `/paysupport`.
> Сезонный дизайн — `src/season/`: новогодний включается сам 15 декабря – 14 января (`seasonOn`), вне дат — обычные цвета Telegram. Просмотр в любое время: `?season=newyear` / `?season=off`. Палитра — `season.css` + `SEASON_CHROME` (шапка, нижняя панель и MainButton Telegram), гирлянда — SVG, снег — canvas.
> `tgcloud/` не поддерживает `kind` и реакции.
> Разделы ниже про tgcloud — альтернативный бэкенд, оставлен на случай доступа.

Telegram Mini App: общий список пройденных игр двух человек с оценками 1–10.
Бэкенд, БД и хостинг — Telegram Serverless (`tgcloud`). Запасной план — GitHub Pages + Supabase.

## Решения
- Фронт: Vite + TypeScript + React 19, без UI-китов и роутер-библиотек (свой стековый роутер, `src/app/router.tsx`).
- Слой данных: интерфейс `DataProvider` (`src/data/DataProvider.ts`). UI знает только его.
  - `MockProvider` — localStorage, фейковые пользователи (вне Telegram).
  - `ServerlessProvider` — этап 2. `SupabaseProvider` — запасной вариант, не реализован.
- Список грузится целиком (`listGames`); сортировка, фильтры и статистика считаются на клиенте (`src/domain/`).
- Обложки: ссылка (`coverUrl`) или загрузка → бот шлёт фото в служебный приватный канал, в БД хранятся `file_id` большой и маленькой версии. Клиент кеширует картинки в IndexedDB по `file_id` (`src/images/coverCache.ts`).
- Сжатие на клиенте: ≤480 px по длинной стороне, WebP (на iPhone, где Safari его не пишет, — JPEG), качество 0,75 (`src/images/compress.ts`).
- Пользователи и ID канала — в одном месте на сервере: `tgcloud/lib/config.js` (этап 2). Фронт получает имена через endpoint `me`.

## Что важно из документации Serverless (прочитано 2026-12-14)
- Endpoint: `export default async function (input, ctx)`, `ctx.initData` уже проверен платформой; ответ — только JSON.
- Нет env/секретов, npm-пакетов, `Buffer`, `setTimeout`, транзакций, FK. Токен бота код не видит (`api.*`).
- Фото: `api.sendPhoto` с `new InputFile(bytes, name, {type})`, скачивание `api.getFileContent(file_id)`.
- Схема: `tgcloud/schema.js`, применение — `npx tgcloud migrate`; деплой — `npx tgcloud push` (не собирает фронт).

## Сервер (`tgcloud/`)
- `schema.js` — таблицы `games`, `ratings` (uniqueIndex game_id+user_id, check-ограничения).
- `lib/config.js` — MEMBERS (id+имя двоих) и COVER_CHANNEL_ID. Пока нули → endpoints отвечают NOT_CONFIGURED.
- `lib/auth.js` — `requireMember(ctx)`: белый список по `ctx.initData.user.id`, иначе `EndpointError` FORBIDDEN.
- `lib/validate.js`, `lib/dto.js`, `lib/members.js` — без SDK, покрыты тестами в `test/server/`.
- `lib/games.js` — запросы; upsert оценки raw SQL `ON CONFLICT (game_id, user_id)`; удаление: сначала оценки, потом игра.
- Endpoints: `me`, `listGames`, `createGame`, `updateGame`, `deleteGame`, `setMyRating` (этап 3: `uploadCover`, `getCover`).
- `handlers/message.js` — отвечает в личке Telegram ID пользователя (для настройки).
- Справка SDK: `docs/tgcloud-sdk.md`, `AGENTS.md` (созданы `tgcloud init`, CLI 0.3.0).

## Локальный запуск
`npm install`, `npm run dev` → http://localhost:5173.
Параметры: `?as=2` — второй пользователь, `?denied=1` — экран «Нет доступа», `?reset=1` — сброс демо-данных.

## Этапы
1. ✅ Скаффолдинг, MockProvider, все экраны.
2. ✅ Схема БД + endpoints + белый список + ServerlessProvider (код готов; на платформе не проверен — нет бота).
3. Обложки через служебный канал.
4. Статистика (расчёт уже есть в `src/domain/stats.ts`, экран готов) — доводка.
5. Деплой, @BotFather, README.
