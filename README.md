# MARKET MVP

Первая веб-версия MARKET: Next.js + Supabase Auth.

## Локальный запуск
1. Скопируйте `.env.example` в `.env.local`.
2. Вставьте публичный Supabase publishable key в `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Установите зависимости: `npm install`.
4. Запустите: `npm run dev`.

## Переменные окружения
- `NEXT_PUBLIC_SUPABASE_URL` — URL проекта Supabase.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — publishable key. Не используйте service_role/secret key в браузере.
- `NEXT_PUBLIC_SITE_URL` — адрес опубликованного сайта.

## Auth настройки Supabase
В Supabase Dashboard → Authentication → URL Configuration:
- Site URL: адрес опубликованного сайта.
- Redirect URLs: добавьте адрес сайта с путём `/auth/callback` и адрес предпросмотра хостинга.
Для подтверждения email включите Email confirmations в Authentication → Sign In / Providers → Email. Настройте SMTP для надёжной отправки писем при публичном запуске.

Телефонная OTP-регистрация не включена: для неё сначала нужен SMS-провайдер и отдельная настройка.

## Важно перед публичным запуском
- Ограничить возможность владельцу самостоятельно менять статус объявления на published; публикация только через модерацию.
- Настроить SMTP, подтверждение email, лимиты Auth и антиспам.
- Проверить RLS и все сценарии регистрации/входа/восстановления.
