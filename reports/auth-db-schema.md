# Snapshot-и сохтори DB барои auth

Сана: 2026-12-21. Snapshot танҳо барои хондан аз `backend/danatel.db` гирифта шуд.
Қиматҳои сутунҳои шахсӣ (email, phone, token ва ғайра) сабт нашуданд.

## Ҷадвалҳои вобаста

| Ҷадвал | Шумори сатр | Сутунҳои асосӣ |
|---|---:|---|
| `users` | 10 | `id`, `telegram_id`, `username`, `full_name`, `language`, `is_admin`, `created_at`, `phone`, `password_hash`, `balance`, `token_version`, `email` |
| `orders` | 11 | `id`, `user_id`, `game_id`, `product_id`, `amount_tjs`, `status`, `payment_method`, `created_at`, `updated_at` |
| `balance_transactions` | 13 | `id`, `user_id`, `admin_id`, `kind`, `amount`, `balance_after`, `order_id`, `created_at` |
| `login_block_logs` | 0 | `id`, `phone_masked`, `ip_masked`, `endpoint`, `retry_after`, `created_at` |
| `revoked_tokens` | 0 | `id`, `jti`, `user_id`, `reason`, `expires_at`, `created_at` |

## Хулоса

Модели нав танҳо ҷадвалҳои `auth_identities` ва `email_login_challenges`-ро илова
мекунанд ва ба `users` сутуни `email_verified` илова мешавад. Ин тағйирот additive аст;
foreign key-и order/balance ва `is_admin` нигоҳ дошта мешаванд. Пеш аз production
миграцияи schema бояд бо backup-и оператор ва санҷиши PostgreSQL иҷро шавад.
