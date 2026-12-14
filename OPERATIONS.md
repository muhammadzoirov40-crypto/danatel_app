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

## Backup

Пеш аз migration backup гиред:

```bash
bash backend/scripts/backup_db.sh
```

Файлҳои backup ба `backups/` мераванд ва ба Git дохил намешаванд.
