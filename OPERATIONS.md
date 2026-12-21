# Амалиёти deploy ва назорат

## CI

Дар GitHub барои repository variable `DEPLOY_ENABLED=true` гузоред. Баъд ин repository secrets-ро илова кунед:

- `DEPLOY_HOST` — номи host ё IP-и сервер
- `DEPLOY_USER` — корбари SSH
- `DEPLOY_PATH` — масири project, масалан `/var/www/dcn709/data/donatshop`
- `DEPLOY_WEB_ROOT` — document root-и вебсервер, масалан `/var/www/dcn709/data/www/dcn709.dcn.tj`
- `DEPLOY_SSH_KEY` — private key-и deploy
- `DEPLOY_KNOWN_HOSTS` — натиҷаи `ssh-keyscan` барои ҳамон host

`CI` баъди ҳар push санҷишҳои backend ва frontend-ро иҷро мекунад. `Deploy` танҳо баъди фаъол кардани `DEPLOY_ENABLED` кор мекунад.

## Санҷиши сервер

```bash
bash backend/scripts/healthcheck.sh
systemctl --user status danatel.service
curl -fsS http://127.0.0.1:8899/api/health

# monitoring-и автоматӣ
systemctl --user enable --now danatel-healthcheck.timer
systemctl --user list-timers danatel-healthcheck.timer
```

## DB дар прод (тағйироти 19.12.2026)

Прод ҳоло аз **SQLite** (`backend/danatel.db`) кор мекунад: пароли
PostgreSQL дар `backend/.env` нодуруст аст
(`FATAL: password authentication failed for user "danatel"`) →
`app.database._build_engine()` тибқи тарҳ ба SQLite фолбэк мекунад.
`bash backend/scripts/backup_db.sh` аввал PG-ро кӯшиш мекунад ва дар
натиҷа **худкор ба SQLite** мегузарад → бэкап ҳамеша гирифта мешавад.

Барои барқарорсозии PostgreSQL (лағзиши маъмур бо root):

```bash
sudo -u postgres psql -c "ALTER USER danatel PASSWORD 'NEW_PASSWORD';"
# баъд backend/.env (DATABASE_URL)-ро нав кунед.
# ⚠️ ПЕШ аз гузариш ба PG: маълумоти SQLite → PG миграция лозим аст,
#    вагарна базаи кӯҳна/холӣ истифода мешавад → маълумоти корбарон гум мешавад!
systemctl --user restart danatel.service
bash backend/scripts/healthcheck.sh
```

## Backup

Пеш аз migration backup гиред:

```bash
bash backend/scripts/backup_db.sh
```

Файлҳои backup ба `backups/` мераванд ва ба Git дохил намешаванд.
