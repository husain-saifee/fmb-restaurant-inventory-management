<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png" />
  <img src="assets/hero-light.png" alt="Kitchen Ledger — calm restaurant inventory, daily usage, and weekly budget tracker" width="100%" />
</picture>

# Kitchen Ledger

Calm, focused restaurant inventory tracking, recipe-aware daily usage logging, and weekly budget reporting backed by Express and SQLite.

![CI](https://img.shields.io/github/actions/workflow/status/husain-saifee/fmb-restaurant-inventory-management/ci.yml?branch=main&style=flat-square&color=2f5d50&labelColor=1c201e)
![License](https://img.shields.io/github/license/husain-saifee/fmb-restaurant-inventory-management?style=flat-square&color=2f5d50&labelColor=1c201e)
![Last Commit](https://img.shields.io/github/last-commit/husain-saifee/fmb-restaurant-inventory-management?style=flat-square&color=2f5d50&labelColor=1c201e)
![Repo Size](https://img.shields.io/github/repo-size/husain-saifee/fmb-restaurant-inventory-management?style=flat-square&color=3b443e&labelColor=1c201e)
![Node](https://img.shields.io/badge/Node.js-22.x-3b443e?style=flat-square&labelColor=1c201e)
![Express](https://img.shields.io/badge/Express-4.21-3b443e?style=flat-square&labelColor=1c201e)
![React](https://img.shields.io/badge/React-19.0-3b443e?style=flat-square&labelColor=1c201e)
![SQLite](https://img.shields.io/badge/SQLite-3-3b443e?style=flat-square&labelColor=1c201e)

</div>

---

Kitchen Ledger helps small restaurant teams track ingredient stock against custom critical thresholds, deduct recipe quantities automatically as dishes are served, and monitor weekly spending against a target budget. It runs locally with zero external cloud dependencies using a single SQLite database and an uncluttered, keyboard-friendly interface.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/ui-dashboard-dark.png" />
  <img src="assets/ui-dashboard-light.png" alt="Kitchen Ledger Dashboard showing weekly budget summary, utilization bar, and ingredient stock status" width="100%" />
</picture>
<p align="center"><em>Dashboard overview: weekly budget utilization and ingredient stock health evaluated against per-item critical thresholds.</em></p>

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Quickstart](#quickstart)
- [Usage & Real Output](#usage--real-output)
- [Configuration](#configuration)
- [Project Structure](#project-structure)
- [Testing](#testing)
- [Roadmap](#roadmap)
- [Stack, Contributing & License](#stack-contributing--license)

---

## Features

- **Threshold-Aware Inventory**: Track unit prices, current quantities (including zero-stock items), and per-ingredient `critical_threshold` alerts across the Dashboard and Inventory views.
- **Recipe-Linked Menu Items**: Define dishes with exact ingredient quantities per serving so daily service entries stay aligned with pantry stock.
- **Atomic Daily Operations & Day Locking**: Record menu servings, direct ingredient usage, and miscellaneous expenses for any date, then lock the day with `Finalize Day` to prevent accidental edits (`HTTP 409` enforced on the API).
- **7-Day Weekly Reports & CSV Exports**: Review combined ingredient consumption costs and other expenditures across a full Monday–Sunday window, or export ingredients, expenditures, and daily entries to CSV.

<img src="assets/ui-management.png" alt="Daily Management page showing menu usage logging, aggregated ingredient costs, and daily summary controls" width="100%" />
<p align="center"><em>Daily Management: log dish servings, direct ingredient draws, and expenses, inspect aggregated recipe consumption, and lock finalized days.</em></p>

<img src="assets/ui-report.png" alt="Weekly Report page showing 7-day ingredient breakdown and other expenditures" width="100%" />
<p align="center"><em>Weekly Report: 7-day ingredient usage combined from menu recipes and direct draws alongside non-ingredient kitchen expenses.</em></p>

> [!NOTE]
> Currency displays in INR (`₹`) via `en-IN` locale formatting in [`frontend/src/utils/format.js`](frontend/src/utils/format.js). Because Kitchen Ledger is designed for local or private-network use, it ships without multi-user authentication; see [`SECURITY.md`](SECURITY.md) before exposing it outside localhost.

---

## Architecture

```mermaid
flowchart LR
  UI["React 19 SPA<br/>(Home, Inventory & Budget, Management, Report)"] -->|HTTP / JSON| API["Express 4 API<br/>(backend/server.js)"]
  API -->|Serialized Transactions| DB[("SQLite<br/>restaurant.db")]
  SEED["Deterministic Seeder<br/>(backend/seed.js)"] -->|Sample Data| DB
```

1. **Frontend (`frontend/`)**: Single-page React 19 app using React Router 7, Axios, PapaParse CSV export, and adaptive light/dark CSS tokens in [`frontend/src/styles/global.css`](frontend/src/styles/global.css).
2. **Backend (`backend/`)**: Express 4 ESM server exposing REST endpoints with input validation, serialized SQLite transactions (`withTransaction`), foreign key enforcement, and day-finalization guards.

---

## Quickstart

**Prerequisites**: Node.js `>= 20` (clean-room tested on `v22.13.1`) and `npm` (`11.1.0`).

**Windows PowerShell**

```powershell
git clone https://github.com/husain-saifee/fmb-restaurant-inventory-management.git; cd fmb-restaurant-inventory-management
npm --prefix backend ci && npm --prefix frontend ci
npm --prefix backend run seed
Start-Process node -ArgumentList "backend/server.js"
npm --prefix frontend start
```

**macOS / Linux (POSIX)**

```bash
git clone https://github.com/husain-saifee/fmb-restaurant-inventory-management.git && cd fmb-restaurant-inventory-management
npm --prefix backend ci && npm --prefix frontend ci
npm --prefix backend run seed
npm --prefix backend start &
npm --prefix frontend start
```

- API listens on `http://localhost:5000` (check `node backend/server.js --help` after install).
- Frontend opens on `http://localhost:3000`.
- When serving a static production build (`npm --prefix frontend run build`), use an SPA-capable static server (such as `npx serve -s frontend/build`) so client-side routes fall back to `index.html`.

---

## Usage & Real Output

### CLI & Seed Output

```text
$ node backend/server.js --help
Kitchen Ledger API Server

Usage: node server.js [--help]

Environment variables:
  PORT     HTTP listening port (default: 5000)
  DB_PATH  Path to SQLite database file (default: backend/restaurant.db)
```

Passing `--reset` to `backend/seed.js` populates a deterministic 6-ingredient, 3-menu-item week for verification or demos:

```json
{"seeded":true,"weekStart":"2026-12-14","today":"2026-12-16"}
```

### API Example (`GET /reports/weekly/2026-12-14`)

```powershell
Invoke-RestMethod http://localhost:5000/reports/weekly/2026-12-14 | ConvertTo-Json -Depth 3
```

Measured response summary from the seeded dataset:

```json
{
  "week_start_date": "2026-12-14",
  "week_end_date": "2026-12-20",
  "summary": {
    "ingredientCost": 1657.22,
    "otherExpendituresCost": 2590,
    "totalSpent": 4247.22
  }
}
```

<img src="assets/weekly-cost-breakdown.png" alt="Horizontal bar chart showing measured weekly spend breakdown across seeded ingredients and expenditures totaling ₹4,247.22" width="100%" />
<p align="center"><em>Weekly cost breakdown derived directly from the seeded SQLite database via <code>GET /reports/weekly/2026-12-14</code>.</em></p>

---

## Configuration

Copy [`.env.example`](.env.example) to `.env` if overriding defaults.

| Variable | Side | Default | Purpose |
|---|---|---|---|
| `PORT` | Backend | `5000` | HTTP port for Express API server |
| `DB_PATH` | Backend | `backend/restaurant.db` | SQLite file path (resolved relative to `backend/` if relative) |
| `REACT_APP_API_URL` | Frontend | `http://localhost:5000` | Base URL used by Axios requests in `frontend/src/utils/api.js` |

---

## Project Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/        # Bug & feature forms + security contact redirect
│   ├── workflows/ci.yml       # Backend + frontend test and build CI workflow
│   ├── dependabot.yml         # Weekly npm dependency updates
│   └── pull_request_template.md
├── assets/                    # Verified UI, CLI, derived chart, and hero assets
├── backend/
│   ├── tests/server.test.js   # Node built-in API integration suite
│   ├── package.json
│   ├── seed.js                # Deterministic sample dataset seeder
│   └── server.js              # Express REST API & SQLite transaction layer
├── frontend/
│   ├── public/                # HTML shell, manifest, icons
│   ├── src/
│   │   ├── pages/             # Home, InventoryBudget, Management, Report
│   │   ├── styles/global.css  # Light/dark tokens & responsive layout
│   │   ├── utils/             # API URL helper, local dates, INR & CSV helpers
│   │   ├── App.js
│   │   └── App.test.js        # React Testing Library workflow tests
│   └── package.json
├── .editorconfig
├── .env.example
├── .gitattributes
├── .gitignore
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
├── README.md
└── SECURITY.md
```

---

## Testing

**Run backend integration tests**

```bash
npm --prefix backend test
```

**Run frontend component tests & production build**

```powershell
$env:CI='true'; npm --prefix frontend test -- --watchAll=false
npm --prefix frontend run build
```

<details>
<summary>Clean-room verification log (7/7 backend, 5/5 frontend, production build green)</summary>

```text
> backend@1.0.0 test
> node --test tests/server.test.js
# tests 7 | # pass 7 | # fail 0 (duration_ms 6938.2832)

> frontend@0.1.0 test
> react-scripts test
Test Suites: 1 passed, 1 total
Tests:       5 passed, 5 total

> frontend@0.1.0 build
> react-scripts build
Compiled successfully.
  98.05 kB  build/static/js/main.6e026c90.js
  2.98 kB   build/static/css/main.0a0385a9.css
```

</details>

<img src="assets/cli-tests.png" alt="Captured terminal output of server CLI help and 7 passing backend integration tests" width="100%" />
<p align="center"><em>Real CLI help and <code>node --test</code> execution output rendered via Rich.</em></p>

---

## Roadmap

- [x] Repair SQLite parameter binding, atomic recipe stock deductions, and day-finalization enforcement
- [x] Implement missing budget, expenditure update/delete, and 7-day weekly report endpoints
- [x] Replace crashing React state/effect patterns and add integration + RTL test coverage
- [x] Redesign interface around a low-clutter light/dark ledger theme
- [ ] Add inline Edit/Delete UI controls for ingredients and menu items (backend `PUT`/`DELETE` routes already implemented)
- [ ] Add optional manual light/dark theme toggle alongside `prefers-color-scheme`
- [ ] Add authentication middleware for multi-device deployments

---

## Stack, Contributing & License

- **Backend**: Node.js, Express `4.21`, `sqlite3` `5.1`, `cors` `2.8`
- **Frontend**: React `19.0`, React Router `7.4`, Axios `1.8`, PapaParse `5.5`, Create React App (`react-scripts` `5.0.1`)
- **Contributing**: See [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`CHANGELOG.md`](CHANGELOG.md).
- **License**: Released under the [MIT License](LICENSE).
