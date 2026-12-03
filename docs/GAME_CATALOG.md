# Game Catalog / Dev Docs

> Generated: **2026-12-02** · branch `game-catalog` · source: `frontend/src/catalog/catalog.json`

Public information only — no secrets, tokens or admin internals.

## Summary

| Item | Count |
|---|---|
| Mini-games | 2 |
| Shop games (donation) | 8 |
| Screenshots (annotated) | 12 |
| API endpoints | 10 |
| ID/value kinds | 83 in 8 groups |

## Games

### Пеналти (Solo) (Penalty (solo))

- Route: `/penalty` — Роҳи асосӣ; режимҳои ҳамла/ҳифз дар як саҳифа
- Files:
  - `frontend/src/pages/Penalty.tsx`
  - `frontend/src/components/PenaltyFreeAim.tsx`
  - `backend/app/routers/penalty.py`
  - `backend/app/services/penalty.py`
- Endpoints:
  - `GET /api/penalty/config`
  - `POST /api/penalty/play`
  - `GET /api/penalty/history`
- Rules:
  - Зонаҳои дарвоза: 0..5 (дар UI 1..6)
  - Шартҳо: 5/10/50/100/500 сомонӣ; ҳудуди config: min_bet..max_bet
  - Суръат: green=800ms, yellow=700ms, red=600ms
  - Натиҷа: `result` = win/loss; free-aim: outcome = goal/saved/miss
  - Маҳдуд: 30 давр / 60 сония

### Дуэл 1v1 (Penalty Duel 1v1)

- Route: `/penalty?duel=CODE` — Дар дохили саҳифаи /penalty; код = инвайт-код
- Files:
  - `frontend/src/components/PenaltyDuel.tsx`
  - `backend/app/routers/duel.py`
  - `backend/app/services/duel_service.py`
  - `backend/app/models/duel_models.py`
- Endpoints:
  - `POST /api/duel/create`
  - `POST /api/duel/{code}/accept`
  - `GET /api/duel/{duel_id}/state`
  - `POST /api/duel/{duel_id}/choose`
  - `POST /api/duel/{duel_id}/leave`
- Rules:
  - Стейкҳо: 5/10/50/100/500 сомонӣ; эскроу танҳо ҳангоми қабул
  - Инвайт-код: 4 ҳарф + 4 рақам, TTL 10 дақиқа
  - Раунд 1: шутер = бозигари A (эълонкунанда)
  - Интихоби раунд: 15 сония; ҳарду ворид → раунд ҳал мешавад
  - MAX_KICKS = 10, баъд sudden death (ҳарду лаг)
  - Интихоби пинҳони рақиб дар state ҲЕҶ ГОҲ намерасад
  - Маҳдуд: create 10, accept 20, choose 30, leave 10 / 60 с

## Shop games (donation) — 8

> **Note:** these are **purchase pages** `/game/<slug>` (top-up / donation), **not** mini-games. Data comes from `GET /api/games`. Same list is rendered on `/catalog`.
>
> **Тавзеҳ:** инҳо **саҳифаи харид** `/game/<slug>` (донат / пур кардани баланс) ҳастанд, **на** мини-бозӣ. Маълумот аз `GET /api/games`.

| # | Name | slug | Route | Currency (tj / en) | min (TJS) | Products | Player ID |
|---|---|---|---|---|---|---|---|
| 1 | Free Fire 🔥 | `free-fire` | `/game/free-fire` | алмос / diamonds | 2.50 | 17 | Player ID |
| 2 | PUBG Mobile 🎯 | `pubg-mobile` | `/game/pubg-mobile` | UC / UC | 10.16 | 33 | Character ID |
| 3 | Blood Strike 🩸 | `blood-strike` | `/game/blood-strike` | кристалл / crystals | 4.54 | 14 | Player ID |
| 4 | Arena Breakout 💚 | `arena-breakout` | `/game/arena-breakout` | тилло / gold | 8.59 | 9 | Player ID |
| 5 | Arena Breakout: Infinite 💥 | `arena-breakout-infinite` | `/game/arena-breakout-infinite` | тилло / gold | 12.31 | 12 | Player ID |
| 6 | Honor of Kings 👑 | `honor-of-kings` | `/game/honor-of-kings` | токен / tokens | 2.06 | 14 | Player ID |
| 7 | Marvel Rivals | `marvel-rivals` | `/game/marvel-rivals` | Lattice / Lattice | 9.25 | 6 | Player ID |
| 8 | Mobile Legends: Bang Bang | `mobile-legends` | `/game/mobile-legends` | алмос / diamonds | 7.39 | 11 | Player ID |

- Source of truth: `GET /api/games?lang=tj` and `?lang=en` (public, no auth)
- Stored in: `frontend/src/catalog/catalog.json` → key `shopGames`
- Rendered by: `frontend/src/pages/Catalog.tsx` (tab «Бозиҳо»)
- Images: `frontend/public/images/<slug>.webp` (all 8 exist)
- Every game requires a player id before ordering (`requires_player_id: true`)

## Screenshots (annotated)

Images live in `frontend/public/catalog/<game>/<state>.png`; the web viewer is the `/catalog` page.

### Пеналти (Solo)

**Оғоз / Idle** — `/catalog/penalty/idle.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Баланси корбар | `.pen-money-chip` | `user.balance` | `GET /api/auth/me` |
| 2 | Танзими ҳамла / ҳифз | `.pen-mode / .pen-mode-btn` | `state mode = shoot \| defend` | `—` |
| 3 | Дуэл 1v1 — гузариш ба экрани даъват | `.pen-duel-entry` | `view = duel` | `POST /api/duel/create (дар экрани навбатӣ)` |
| 4 | Чипҳои ставка 5/10/50/100/500 | `.pen-chips / .pen-chip` | `QUICK_BETS; ҳадди max аз config` | `GET /api/penalty/config` |
| 5 | Тугмаи «Бозӣ кардан» | `.pen-play` | `playMode = true` | `POST /api/penalty/play (баъди лаган)` |

**Нерӯи лаг / Power** — `/catalog/penalty/power.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Миёдаи қувва (сурх/зард/сабз) | `.pen-dock-meter (PowerMeter)` | `speed_level = green\|yellow\|red (давр 1600 мс)` | `мидор дар POST /api/penalty/play` |
| 2 | Тугмаи Shoot | `.pen-dock-shoot` | `idempotency_key = penalty-<ts>-<rand36>` | `POST /api/penalty/play` |
| 3 | Майдони дақиқ — дарозакуни ангушт | `.pen-free-aim-area` | `x, y ∈ [0..1] (аз макони ламс)` | `поле x,y → POST /api/penalty/play` |

**Ҳадафгирӣ / Aiming** — `/catalog/penalty/aiming.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Нуқтаи нишон (кӯчид) | `.pen-aim-dot` | `freeAim = {x: 0.72, y: 0.30}` | `поле x,y → POST /api/penalty/play` |
| 2 | Ламс = интихоби самт | `.pen-free-aim-area` | `pointerdown/pointermove → norm x,y` | `—` |
| 3 | Чӯбчаи дарвоза (frame) | `.pen-goal` | `сервер: x 0.15–0.85, y 0.22–0.80` | `—` |
| 4 | Миёдаи қувва ҳоло ҳаракат дорад | `.pen-dock-meter` | `running = !busy` | `—` |

**Натиҷа: ГОЛ / Result: goal** — `/catalog/penalty/result-goal.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Кортаи натиҷа (goal) | `.pen-result` | `result, coefficient, payout — аз ҷавоби сервер` | `POST /api/penalty/play (response)` |
| 2 | Ҳисоб: даврҳо / бурдҳо | `.pen-hud-stats / .pen-num` | `client state attempts / wins` | `—` |
| 3 | Баланс баъди лагад | `.pen-money-chip` | `round.balance → syncBalance` | `POST /api/penalty/play (balance)` |
| 4 | Дарвоза — нуқтаи тӯб | `.pen-goal / .pen-net` | `ball{x,y}; frame x 0.15–0.85, y 0.22–0.80` | `—` |

**Натиҷа: наҷот / Result: save** — `/catalog/penalty/result-save.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Кортаи натиҷа (save) | `.pen-result` | `result, coefficient, payout — аз ҷавоби сервер` | `POST /api/penalty/play (response)` |
| 2 | Ҳисоб: даврҳо / бурдҳо | `.pen-hud-stats / .pen-num` | `client state attempts / wins` | `—` |
| 3 | Баланс баъди лагад | `.pen-money-chip` | `round.balance → syncBalance` | `POST /api/penalty/play (balance)` |
| 4 | Дарвоза — нуқтаи тӯб | `.pen-goal / .pen-net` | `ball{x,y}; frame x 0.15–0.85, y 0.22–0.80` | `—` |

**Натиҷа: хато / Result: miss** — `/catalog/penalty/result-miss.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Кортаи натиҷа (miss) | `.pen-result` | `result, coefficient, payout — аз ҷавоби сервер` | `POST /api/penalty/play (response)` |
| 2 | Ҳисоб: даврҳо / бурдҳо | `.pen-hud-stats / .pen-num` | `client state attempts / wins` | `—` |
| 3 | Баланс баъди лагад | `.pen-money-chip` | `round.balance → syncBalance` | `POST /api/penalty/play (balance)` |
| 4 | Дарвоза — нуқтаи тӯб | `.pen-goal / .pen-net` | `ball{x,y}; frame x 0.15–0.85, y 0.22–0.80` | `—` |

**Ҳифзи дарвоза / Defend** — `/catalog/penalty/defend.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Минтақаҳои ҳифз 1–6 (кликбар) | `.pen-zones / .pen-zone` | `zone = 0..5 → дар UI 1..6 (↖↑↗↙↓↘)` | `поле zone → POST /api/penalty/play` |
| 2 | Дарвозаи ҳифзшаванда | `.pen-goal` | `bot_zone / keeper_zone — сервер интихоб мекунад` | `POST /api/penalty/play (bot_zone)` |
| 3 | Тугмаи ҳифз | `.pen-dock-shoot` | `mode = defend` | `POST /api/penalty/play mode=defend` |
| 4 | Баланс | `.pen-money-chip` | `user.balance` | `GET /api/auth/me` |

### Дуэл 1v1

**Менюи даъват / Invite menu** — `/catalog/duel/menu.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Чипҳои ставка | `.pen-chips (duel STAKES)` | `stake ∈ {5,10,50,100,500} — дар сервер низ тафтиш мешавад` | `POST /api/duel/create (stake_tjs)` |
| 2 | Эълон кардан (сохтани линк) | `.pen-play` | `invite_code = 4 ҳарф + 4 рақам (сервер)` | `POST /api/duel/create` |
| 3 | Коди линк барои қабул | `#duel-code (input)` | `invite_code (8 ҳарф)` | `POST /api/duel/{code}/accept` |
| 4 | Ба код қабул кардан | `.duel-join-btn` | `code ≥ 4 ҳарф` | `POST /api/duel/{code}/accept` |

**Интизори қабул / Waiting for accept** — `/catalog/duel/waiting.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Шумораи зинда 10:00 → 0:00 | `.duel-invite-timer` | `inviteLeft = expires_at(created + 10 дақ) − засти` | `GET /api/duel/{id}/state (1 с)` |
| 2 | Коди линк (8 ҳарф) | `.duel-code` | `duel.invite_code — сервер ҳосил мекунад` | `POST /api/duel/create (response)` |
| 3 | Линкро нусхабардорӣ (?duel=CODE) | `.duel-code-box / .duel-copy` | `inviteLink(invite_code)` | `—` |
| 4 | Ставкаи интихобшуда | `.duel-stake-row` | `stake (TJS)` | `—` |
| 5 | Бекор кардани эълон | `.duel-secondary` | `status = created` | `POST /api/duel/{id}/leave` |

**Ҳолати бозӣ / In game** — `/catalog/duel/game.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Индикатори нақш: Зананда / Ҳифзкунанда | `.duel-roles / .duel-role.is-me` | `shooter_id / defender_id vs myId` | `GET /api/duel/{id}/state` |
| 2 | Ҳисоб ва рақами лагад | `.duel-score-strip / .duel-last5` | `score {a,b}, round_num / 10` | `GET /api/duel/{id}/state` |
| 3 | Вақти интихоб (15 с) | `.duel-timer` | `deadline — 15 сония барои ҳар як интихоб` | `GET /api/duel/{id}/state (deadline)` |
| 4 | Тирандоз: майдони нишон | `.pen-free-aim-area (duel)` | `aim_x, aim_y ∈ [0..1], power 1..5` | `POST /api/duel/{id}/choose` |
| 5 | Док: PowerMeter + Shoot | `.duel-dock / .pen-dock-shoot` | `power = 1 (сабз) / 3 (зард) / 5 (сурх)` | `POST /api/duel/{id}/choose` |

**Лаги раунд / Round kick** — `/catalog/duel/kick.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Баннери лагад: Гол / Ҳифз / Мимо | `.duel-kick-banner .duel-banner-head` | `last_kick.result = goal \| saved \| wide\|over\|post\|bar` | `GET /api/duel/{id}/state (last_kick)` |
| 2 | Нуқтаи ҳадаф (лағжиши тӯб) | `.duel-target-marker` | `aim_x, aim_y` | `—` |
| 3 | Нуқтаи диви дарвозабон | `.duel-dive-marker` | `defender_dive_x, defender_dive_y` | `—` |
| 4 | Хати раванди тӯб | `.duel-trail (svg)` | `аз нуқтаи тӯб то ҳадаф` | `—` |
| 5 | Ҳисоби нав | `.duel-score-strip` | `score {a,b}` | `GET /api/duel/{id}/state` |

**Натиҷаи дуэл / Duel result** — `/catalog/duel/result.png`

| # | Element | CSS class / selector | Data source | API |
|---|---|---|---|---|
| 1 | Ҷамъбаст | `.duel-result / .duel-result-title` | `winner_id, status = finished` | `GET /api/duel/{id}/state` |
| 2 | Ҳисоби ниҳоӣ | `.duel-result-score` | `score {a,b} — 10 лагад ё sudden death` | `—` |
| 3 | Пардохт (ставка×2 − 10% комиссия) | `.duel-payout` | `payout = pot − commission` | `finish/leave → BalanceTransaction` |
| 4 | Бозгашт ба меню | `.duel-result-actions` | `resetToMenu()` | `—` |

## API endpoints

Swagger: `/api/docs` (protected: `DOCS_ACCESS=admin` by default; `?docs_token=<DOCS_TOKEN>` or `Authorization: Bearer <admin JWT>`).

### `GET /api/penalty/config`

Қоидаҳои оммавии бозӣ / **Public game rules** — `public`

Response example:

```json
{
  "enabled": true,
  "min_bet": "1.00",
  "max_bet": "500.00",
  "zones": 6,
  "modes": [
    "shoot",
    "defend"
  ],
  "mode_coefficients": {
    "shoot": "2.00",
    "defend": "2.10"
  },
  "tiers": [
    {
      "min_bet": "1.00",
      "max_bet": "9.99",
      "win_prob": 0.42,
      "coefficient": "5.00"
    }
  ]
}
```

### `POST /api/penalty/play`

Як даври пурра (нархи шарт аз баланс) / **Play one full round (bet from balance)** — `auth`, rate limit 30 / 60 с

Request example — Ҳамла (shoot):

```json
{
  "mode": "shoot",
  "bet": "10.00",
  "zone": 4,
  "x": 0.62,
  "y": 0.35,
  "speed": 0.81,
  "speed_level": "green",
  "idempotency_key": "penalty-1733100000000-a1b2c3"
}
```

Request example — Ҳифз (defend):

```json
{
  "mode": "defend",
  "bet": "10.00",
  "zone": 2,
  "idempotency_key": "penalty-1733100000001-d4e5f6"
}
```

Response example:

```json
{
  "round_id": 1051,
  "mode": "shoot",
  "result": "win",
  "goal": true,
  "zone": 4,
  "bot_zone": 1,
  "keeper_zone": 1,
  "x": 0.62,
  "y": 0.35,
  "speed": "green",
  "speed_level": 0,
  "outcome": "goal",
  "miss_reason": null,
  "ball": {
    "x": 0.62,
    "y": 0.35
  },
  "keeper": {
    "x": 0.33,
    "y": 0.5
  },
  "bet": "10.00",
  "coefficient": "2.00",
  "payout": "20.00",
  "balance": "990.00"
}
```

Errors: `22 = баланс нокифоя`; `403 = бозӣ ғайрифаъол`; `429 = маҳдуд`

### `GET /api/penalty/history`

Охирин даврҳои корбар (аз навтарин) / **Caller's own latest rounds** — `auth`, rate limit 30 / 60 с

Response example:

```json
[
  {
    "id": 1051,
    "mode": "shoot",
    "result": "win",
    "bet": "10.00",
    "zone": 4,
    "bot_zone": 1,
    "coefficient": "2.00",
    "payout": "20.00",
    "created_at": "2026-12-02T10:15:04"
  }
]
```

### `POST /api/duel/create`

Эълони дуэл + инвайт-код (пул баста намешавад) / **Create duel + invite code (no escrow yet)** — `auth`, rate limit 10 / 60 с

Request example — Стейк:

```json
{
  "stake_tjs": "50.00"
}
```

Response example:

```json
{
  "duel_id": 77,
  "status": "created",
  "invite_code": "RKOP1185",
  "stake_tjs": "50.00",
  "player_a_id": 1,
  "player_b_id": null,
  "kicks_taken": 0,
  "round_num": 0,
  "sudden_death": false,
  "score": {
    "a": 0,
    "b": 0
  },
  "shooter_id": null,
  "defender_id": null,
  "my_role": null,
  "my_choice_submitted": false,
  "opponent_choice_submitted": false,
  "my_choice": null,
  "deadline": null,
  "last_kick": null,
  "winner_id": null,
  "finished": false,
  "payout_paid": false,
  "forfeit": null
}
```

Errors: `422 = баланс нокифоя`; `429 = маҳдуд`

### `POST /api/duel/{code}/accept`

Қабул бо инвайт-код → эскроу + раунди 1 / **Accept by invite code → escrow + round 1** — `auth`, rate limit 20 / 60 с

Path params:

```json
{
  "code": "RKOP1185"
}
```

Response example:

```json
{
  "duel_id": 77,
  "status": "active",
  "invite_code": "RKOP1185",
  "stake_tjs": "50.00",
  "player_a_id": 1,
  "player_b_id": 2,
  "kicks_taken": 0,
  "round_num": 1,
  "sudden_death": false,
  "score": {
    "a": 0,
    "b": 0
  },
  "shooter_id": 1,
  "defender_id": 2,
  "my_role": "defender",
  "my_choice_submitted": false,
  "opponent_choice_submitted": false,
  "my_choice": null,
  "deadline": "2026-12-02T12:01:15",
  "last_kick": null,
  "winner_id": null,
  "finished": false,
  "payout_paid": false,
  "forfeit": null
}
```

Errors: `422 = баланс нокифоя`; `429 = маҳдуд`

### `GET /api/duel/{duel_id}/state`

Ҳолати дуэл барои polling (1 с); интихоби рақиб пинҳон / **Duel state (poll 1 s); opponent's pending choice hidden** — `auth`

Path params:

```json
{
  "duel_id": 77
}
```

Response example:

```json
{
  "duel_id": 77,
  "status": "active",
  "invite_code": "RKOP1185",
  "stake_tjs": "50.00",
  "player_a_id": 1,
  "player_b_id": 2,
  "kicks_taken": 1,
  "round_num": 2,
  "sudden_death": false,
  "score": {
    "a": 1,
    "b": 0
  },
  "shooter_id": 2,
  "defender_id": 1,
  "my_role": "shooter",
  "my_choice_submitted": false,
  "opponent_choice_submitted": true,
  "my_choice": null,
  "deadline": "2026-12-02T12:01:15",
  "last_kick": {
    "round_num": 1,
    "shooter_id": 1,
    "defender_id": 2,
    "aim_x": 0.62,
    "aim_y": 0.35,
    "power": 3,
    "dive_x": 0.33,
    "dive_y": 0.5,
    "result": "goal",
    "goal": true,
    "decided_at": "2026-12-02T12:00:45"
  },
  "winner_id": null,
  "finished": false,
  "payout_paid": false,
  "forfeit": null
}
```

### `POST /api/duel/{duel_id}/choose`

Интихоби пинҳони раунд (shooter: aim+power / defender: dive) / **Secret round choice (shooter: aim+power / defender: dive)** — `auth`, rate limit 30 / 60 с

Path params:

```json
{
  "duel_id": 77
}
```

Request example — Тирифт (shooter):

```json
{
  "aim_x": 0.62,
  "aim_y": 0.35,
  "power": 3,
  "idempotency_key": "duel-1733100000000-a1b2c3"
}
```

Request example — Дарвозабон (defender):

```json
{
  "dive_x": 0.33,
  "dive_y": 0.5,
  "idempotency_key": "duel-1733100000001-d4e5f6"
}
```

Response example:

```json
{
  "duel_id": 77,
  "status": "active",
  "invite_code": "RKOP1185",
  "stake_tjs": "50.00",
  "player_a_id": 1,
  "player_b_id": 2,
  "kicks_taken": 2,
  "round_num": 3,
  "sudden_death": false,
  "score": {
    "a": 1,
    "b": 1
  },
  "shooter_id": 1,
  "defender_id": 2,
  "my_role": "shooter",
  "my_choice_submitted": false,
  "opponent_choice_submitted": false,
  "my_choice": null,
  "deadline": "2026-12-02T12:02:30",
  "last_kick": {
    "round_num": 2,
    "shooter_id": 2,
    "defender_id": 1,
    "aim_x": 0.41,
    "aim_y": 0.62,
    "power": 4,
    "dive_x": 0.55,
    "dive_y": 0.4,
    "result": "saved",
    "goal": false,
    "decided_at": "2026-12-02T12:01:58"
  },
  "winner_id": null,
  "finished": false,
  "payout_paid": false,
  "forfeit": null
}
```

Errors: `429 = маҳдуд`

### `POST /api/duel/{duel_id}/leave`

Тарк кардан = тағйирёфта; пардохт ба ғолиб / **Leave = forfeit; payout to the winner** — `auth`, rate limit 10 / 60 с

Path params:

```json
{
  "duel_id": 77
}
```

Response example:

```json
{
  "cancelled": false,
  "forfeit": true,
  "loser_id": 2,
  "already_paid": false,
  "winner_id": 1,
  "pot": "100.00",
  "commission": "10.00",
  "payout": "90.00"
}
```

Errors: `429 = маҳдуд`

### `GET /api/auth/me/balance`

Баланси ҷорӣ (танҳо аз сервер) / **Current balance (server-side only)** — `auth`

Response example:

```json
{
  "user_id": 1,
  "balance": "1000.00"
}
```

### `GET /api/games`

Рӯйхати бозиҳои мағоза (нархи шахсӣ барои вурудкунанда) / **Shop games list (personal price when logged in)** — `public`

Response example:

```json
[
  {
    "id": 1,
    "slug": "pubg",
    "name": "PUBG Mobile",
    "emoji": "🎮",
    "currency": "UC",
    "requires_player_id": true,
    "player_id_label": "ID-и бозӣ",
    "image_url": "/images/games/pubg.png",
    "image_pad": true,
    "min_price_tjs": "9.00",
    "products_count": 6,
    "is_popular": true
  }
]
```

## ID / value kinds (83 rows in 8 groups)

> Earlier drafts said "81" — that was a miscount: the group totals 7+3+13+23+13+6+12+6 already sum to **83**. After merging 4 representation duplicates (A5+G1+G2 JWT token, E11+G3+G4 order token, A1+A2 user id, D1+D2 zone id) there are **77** strictly distinct underlying kinds; the table below keeps one row per code/site so every `file:line` stays actionable.

### Group A — Шиносаи корбар / сессия (Auth / session identity) — 7

| # | Kind | Example | Source |
|---|---|---|---|
| A1 | User id (PK `users.id`, ҳамчун JWT `sub`) | `42` | `backend/app/models/__init__.py:33, backend/app/security.py:217` |
| A2 | JWT `sub` claim (лафзи ҳатмӣ) | `"42"` | `backend/app/security.py:107` |
| A3 | JWT `jti` (token id, бекоркунанда) | `a3f1c9d0e5b6472f8d1c0b7a6e5f4d32` | `backend/app/security.py:85` |
| A4 | `token_version` / JWT `tv` (кушодани токенҳои кӯҳна) | `3` | `backend/app/models/__init__.py:48, backend/app/security.py:199` |
| A5 | Access token string (Bearer) | `eyJhbGciOiJIUzI1NiJ9…` | `backend/app/security.py:89, frontend/src/api/client.ts:148` |
| A6 | `telegram_id` (ягона, ихтиёрӣ) | `"123456789"` | `backend/app/models/__init__.py:34` |
| A7 | `phone` (шуноси вуруд) | `"+992900000000"` | `backend/app/models/__init__.py:36` |

### Group B — Калишҳои такрорнашавӣ (idempotency) (Idempotency keys) — 3

| # | Kind | Example | Source |
|---|---|---|---|
| B1 | Пеналти: калиши idempotency барои як давр | `penalty-1733100000000-k3j9x2` | `frontend/src/components/PenaltyFreeAim.tsx:75` |
| B2 | Дуэл: калиши idempotency барои интихоби раунд | `duel-1733100000000-ab12cd` | `frontend/src/components/PenaltyDuel.tsx:497` |
| B3 | Фармоиш: `client_token` (idempotency-и пардохт) | `8f2b1c… (String(64), unique)` | `backend/app/models/__init__.py:407` |

### Group C — Шиносаҳои дуэл 1v1 (Duel 1v1 identifiers) — 13

| # | Kind | Example | Source |
|---|---|---|---|
| C1 | Duel id (`duels.id`) | `17` | `backend/app/models/duel_models.py:32` |
| C2 | Инвайт-код (4 ҳарф + 4 рақам) | `ABCD1234` | `backend/app/models/duel_models.py:42, backend/app/services/duel_service.py:119-128` |
| C3 | Рақами раунд (`round_num`, 1..10, 11+ = sudden death) | `7` | `backend/app/models/duel_models.py:99` |
| C4 | `player_a_id` (эълонкунанда) | `42` | `backend/app/models/duel_models.py:33` |
| C5 | `player_b_id` (рақиб, nullable) | `77` | `backend/app/models/duel_models.py:36` |
| C6 | `winner_id` | `42` | `backend/app/models/duel_models.py:49` |
| C7 | `shooter_id` (тирифтани раунд) | `42` | `backend/app/models/duel_models.py:100` |
| C8 | `defender_id` (дарвозабони раунд) | `77` | `backend/app/models/duel_models.py:101` |
| C9 | Duel kick row id (`duel_kicks.id`) | `301` | `backend/app/models/duel_models.py:94` |
| C10 | Duel state snapshot id (`duel_state_snapshots.id`) | `155` | `backend/app/models/duel_models.py:123` |
| C11 | `shooter_idem` (калиши нигоҳдоштаи тир) | `duel-…-ab12cd` | `backend/app/models/duel_models.py:136` |
| C12 | `defender_idem` (калиши нигоҳдоштаи дивер) | `duel-…-ff90ee` | `backend/app/models/duel_models.py:142` |
| C13 | Стейкҳои иҷозат (`STAKES_ALLOWED`) | `5, 10, 50, 100, 500` | `backend/app/services/duel_service.py:65, frontend/src/components/PenaltyDuel.tsx:38` |

### Group D — Ҳадафҳои бозии Пеналти (Penalty gameplay values) — 23

| # | Kind | Example | Source |
|---|---|---|---|
| D1 | Зонаи серверӣ 0..5 (аз x,y ҳисоб мешавад) | `4` | `backend/app/services/penalty.py:56, 500-505, backend/app/models/__init__.py:657` |
| D2 | Зонаи UI 1..6 (индекси `ZONE_LABELS` + 1) | `5 (лейбл ↓)` | `frontend/src/pages/Penalty.tsx:38, 1058` |
| D3 | Тирифт `x` / `aim_x` (0..1) | `0.72` | `backend/app/services/penalty.py:499, backend/app/models/__init__.py:669` |
| D4 | Тирифт `y` / `aim_y` (0..1) | `0.31` | `backend/app/services/penalty.py:499, backend/app/models/__init__.py:670` |
| D5 | Нишони топ `ball_x` / `ball_y` | `0.68, 0.29` | `backend/app/models/__init__.py:671-672` |
| D6 | Парвози дарвозабон `keeper_x` / `keeper_y` | `0.55, 0.40` | `backend/app/models/__init__.py:673-674` |
| D7 | Суръати хом `speed` (0..1, ихтиёрӣ) | `0.83` | `backend/app/services/penalty.py:499, frontend/src/types/index.ts:384` |
| D8 | `speed_level` = "green" (суст) | `"green"` | `frontend/src/components/PenaltyFreeAim.tsx:18, backend/app/games/penalty_logic.py:49` |
| D9 | `speed_level` = "yellow" (миёна) | `"yellow"` | `backend/app/games/penalty_logic.py:50` |
| D10 | `speed_level` = "red" (тез) | `"red"` | `backend/app/games/penalty_logic.py:51` |
| D11 | `FLIGHT_MS` барои ҳар сатҳ (800 / 700 / 600 ms) | `800, 700, 600` | `frontend/src/pages/Penalty.tsx:73-77` |
| D12 | Нерӯи дуэл `power` (1..5) | `4` | `backend/app/models/duel_models.py:104` |
| D13 | `POWER_BY_SPEED` (1:green, 2:green, 3:yellow, 4:yellow, 5:red) | `{1:"green", …, 5:"red"}` | `frontend/src/components/PenaltyDuel.tsx:39, backend/app/services/duel_service.py:73` |
| D14 | Режими бозӣ `mode` (`shoot` / `defend`) | `"shoot"` | `backend/app/services/penalty.py:57, backend/app/models/__init__.py:653` |
| D15 | Стейк 1 — `win_prob` 0.45 (1–10) | `0.45` | `backend/app/services/penalty.py:72` |
| D16 | Стейк 2 — `win_prob` 0.42 (10.01–50) | `0.42` | `backend/app/services/penalty.py:73` |
| D17 | Стейк 3 — `win_prob` 0.38 (50.01–200) | `0.38` | `backend/app/services/penalty.py:74` |
| D18 | Стейк 4 — `win_prob` 0.33 (200.01–500) | `0.33` | `backend/app/services/penalty.py:75` |
| D19 | Кэффициенти пардохт | `"2.00"` | `backend/app/services/penalty.py:72-76` |
| D20 | Натиҷаи давр `result` (`win` / `loss`) | `"win"` | `backend/app/models/__init__.py:660` |
| D21 | `outcome` (free-aim) (`miss` / `saved` / `goal`) | `"saved"` | `backend/app/models/__init__.py:667, backend/app/games/penalty_logic.py:99,126` |
| D22 | `miss_reason` (`wide` / `over` / `post` / `bar`) | `"post"` | `backend/app/games/penalty_logic.py:70-74, backend/app/services/duel_service.py:83` |
| D23 | `save_prob` (float 0..1) | `0.4127` | `backend/app/models/__init__.py:675, backend/app/games/penalty_logic.py:125` |

### Group E — Пул / танга / транзаксия / фармоиш (Balance / coins / orders) — 13

| # | Kind | Example | Source |
|---|---|---|---|
| E1 | Баланси корбар (`users.balance`, Numeric(14,2)) | `150.00` | `backend/app/models/__init__.py:53` |
| E2 | Тангаи корбар (`users.coins`) | `340` | `backend/app/models/__init__.py:60` |
| E3 | ID-и транзаксияи пул (`balance_transactions.id`) | `9021` | `backend/app/models/__init__.py:123` |
| E4 | Навъи транзаксияи пул (`credit`/`debit`/`refund`/`bonus`) | `"debit"` | `backend/app/models/__init__.py:104-107` |
| E5 | ID-и транзаксияи танга (`coin_transactions.id`) | `517` | `backend/app/models/__init__.py:187` |
| E6 | Навъи транзаксияи танга (`cashback`…`spin_reward`) | `"cashback"` | `backend/app/models/__init__.py:161-168` |
| E7 | ID-и фармоиш (`orders.id`) | `4410` | `backend/app/models/__init__.py:371` |
| E8 | Маблағи фармоиш `amount_tjs` | `49.00` | `backend/app/models/__init__.py:390` |
| E9 | DC Wallet `dc_invoice_id` | `"inv_9f3c…"` | `backend/app/models/__init__.py:397` |
| E10 | DC Wallet `transaction_id` | `"tx_7712…"` | `backend/app/models/__init__.py:399` |
| E11 | Фармоиш: `access_token` (пуррагардонии IDOR, ягона) | `"9c1e…" (String(64))` | `backend/app/models/__init__.py:411` |
| E12 | ID-и дархости пурра (`balance_requests.id`) | `233` | `backend/app/models/__init__.py:577` |
| E13 | Истинодаи DC top-up `dc_ref` (ягона) | `"ref_5a0b…"` | `backend/app/models/__init__.py:584` |

### Group F — Каталоги мағоза (Shop catalog identifiers) — 6

| # | Kind | Example | Source |
|---|---|---|---|
| F1 | ID-и бозӣ (`games.id`) | `5` | `backend/app/models/__init__.py:219` |
| F2 | Slug-и бозӣ (роҳи `/game/:slug`) | `"free-fire"` | `backend/app/models/__init__.py:220` |
| F3 | ID-и маҳсулот (`products.id`) | `88` | `backend/app/models/__init__.py:265` |
| F4 | `sku`-и маҳсулот (калиши каталоги FireLoot) | `"FF-DIAM-100"` | `backend/app/models/__init__.py:290` |
| F5 | ID-и сатри ID-и нигоҳдошта (`game_ids.id`) | `612` | `backend/app/models/__init__.py:455` |
| F6 | `game_ids.player_id` (матни ID-и бозӣ) | `"123456789"` | `backend/app/models/__init__.py:463` |

### Group G — Сарлавияҳо, калишҳои браузер, rate-limit (Headers, storage keys, rate limits) — 12

| # | Kind | Example | Source |
|---|---|---|---|
| G1 | Сарлавияи `Authorization: Bearer` | `Bearer eyJhbGci…` | `frontend/src/api/client.ts:148` |
| G2 | localStorage `danatel_token` | `JWT string` | `frontend/src/api/client.ts:86` |
| G3 | Сарлавияи `X-Order-Token` | `order access token` | `frontend/src/api/client.ts:151, 287` |
| G4 | localStorage `danatel_ot_<orderId>` | `"9c1e…"` | `frontend/src/api/client.ts:101` |
| G5 | Калиши rate-limit (шакли IP): `bucket:ip` | `penalty_play:37.27.245.10` | `backend/app/ratelimit.py:69` |
| G6 | Калиши rate-limit (шакли корбар): `bucket:bucket:id` | `duel_choose:duel_choose:42` | `backend/app/ratelimit.py:69` |
| G7 | Пеналти — play: 30 / 60 с | `30 / 60 s` | `backend/app/routers/penalty.py:41-42, 180` |
| G8 | Пеналти — history: 30 / 60 с | `30 / 60 s` | `backend/app/routers/penalty.py:43` |
| G9 | Дуэл — create: 10 / 60 с | `10 / 60 s` | `backend/app/routers/duel.py:113-116` |
| G10 | Дуэл — accept: 20 / 60 с | `20 / 60 s` | `backend/app/routers/duel.py:193-195` |
| G11 | Дуэл — choose: 30 / 60 с | `30 / 60 s` | `backend/app/routers/duel.py:35, 383-385` |
| G12 | Дуэл — leave: 10 / 60 с | `10 / 60 s` | `backend/app/routers/duel.py:452-454` |

### Group H — Номгузории релиз / деплой (Release / deploy naming) — 6

| # | Kind | Example | Source |
|---|---|---|---|
| H1 | Стампи релиз `STAMP = date +%Y%m%d%H%M%S` | `20261202143055` | `deploy.sh:8` |
| H2 | Рӯйхати асосии релизҳо | `$APP_ROOT/releases` | `deploy.sh:6` |
| H3 | Роҳи релиз дар сервер | `…/releases/20261202143055` | `deploy.sh:34` |
| H4 | Симлинк `current` (релизи фаъол) | `…/frontend/current` | `deploy.sh:45` |
| H5 | Нигоҳдошт: 3 релизи охирин (`ls … tail -n +4`) | `3` | `deploy.sh:48` |
| H6 | Стампи деплойи танҳо frontend (ҳамон формат) | `20261202143055` | `frontend/scripts/deploy-frontend.sh:10, 30` |

## Access control

- Backend docs: `ENABLE_DOCS` (master flag) + `DOCS_ACCESS` (default `admin`, values: `admin` / `public` / `off`) + optional `DOCS_TOKEN` for browser access via `?docs_token=`.
- Frontend `/catalog`: admin-only by default in production; open in dev (`import.meta.env.DEV`) or when `VITE_CATALOG_ACCESS=public`.
