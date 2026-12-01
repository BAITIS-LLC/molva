# Сайт МОЛВА — исходный код

В архиве — исходники сайта и API, конфигурация Replit и копии публичных фотографий и видео сайта. Установленные зависимости, секреты, база данных, заявки пользователей и содержимое, сохранённое через админ-панель, в архив не включены.

## Запуск в Replit

1. Распакуйте архив в рабочую область Replit.
2. В каталоге `platform` выполните `pnpm install --frozen-lockfile`.
3. Запустите API-сервер из каталога `platform`:

   `BRAND=molva REGION=ru DEMO_MODE=0 SOCIAL_STUB=0 OIDC_STUB=0 NODE_ENV=development PORT=8080 pnpm exec tsx server/classroom/src/replit-main.ts`

4. В другом процессе из каталога `platform` запустите сайт:

   `VITE_BRAND=molva CLASSROOM_API_PORT=8080 pnpm --filter @saitory/classroom run dev -- --host 0.0.0.0`

Для работы реального сайта серверу нужны PostgreSQL, `DATABASE_URL`, `SESSION_SECRET` и подключённое файловое хранилище. В Replit хранилище подключается через настройки проекта; секреты нужно добавить через Replit Secrets, а не в файлы архива.

## Публичные изображения и видео

Папка `public-media` содержит копии публичных файлов сайта. В рабочей версии сервер отдаёт их из Object Storage; для другого окружения загрузите эти файлы в его публичное хранилище с теми же именами.

## Структура

- `platform/apps/classroom` — веб-сайт.
- `platform/server/classroom` — API и серверная логика.
- `platform/packages` — общие пакеты.
- `replit-artifact/artifact.toml` — настройки веб-артефакта Replit.
