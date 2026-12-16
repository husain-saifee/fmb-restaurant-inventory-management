# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-16

### Added
- **Backend test suite & seed script**: Added Node built-in `node:test` integration coverage (`backend/tests/server.test.js`) and deterministic sample data generator (`backend/seed.js`) with `--reset` and `--help` flags.
- **Missing API endpoints**: Implemented `GET /health`, `GET /budget/:week_start_date`, `PUT /expenditures/:id`, `DELETE /expenditures/:id`, `GET /finalize_day/:date`, and `DELETE /finalize_day/:date`.
- **Server-side day finalization lock**: Finalized dates now reject mutations across `/daily_usage`, `/daily_ingredient_usage`, and `/expenditures` with HTTP `409`.
- **Frontend tests & env helpers**: Added `frontend/src/utils/api.js`, `frontend/src/utils/format.js`, Jest `moduleNameMapper` + `TextEncoder` setup, and React Testing Library coverage in `frontend/src/App.test.js`.
- **Calm ledger UI & dark theme**: Replaced fixed overlapping panels and harsh styling with a warm linen/botanical pine color palette, adaptive `prefers-color-scheme: dark` tokens, tabular numerals, and responsive mobile tables.

### Fixed
- **SQL parameter binding (`POST /daily_usage`)**: Fixed `dbRun` dropping bound query parameters (`NOT NULL constraint failed: daily_usage.date`), and added atomic recipe ingredient stock deduction.
- **UI crash on ingredient/expenditure creation**: Returned created row payloads from `POST /ingredients` and `POST /expenditures` so `InventoryBudget` no longer appends `undefined`.
- **UI crash & infinite render loop (`Management`)**: Attached recipe `ingredients` to `GET /menu_items` and replaced the `useEffect` aggregation loop with `useMemo` over saved daily records.
- **Direct usage & expenditure routing (`Management`)**: Aligned `POST /daily_ingredient_usage` to accept `ingredient_name` or `name` (with positive-quantity checks and accurate `INSERT` `lastID`) and fixed `addOtherExpenditure` to post to `/expenditures`.
- **Weekly report boundary & scope**: Fixed the off-by-one 6-day window in `GET /reports/weekly/:week_start_date` to cover the full 7-day range `[start, start + 6]`, guarded invalid dates (`400`), and included both direct ingredient usage and other expenditures.
- **Calendar & navigation bugs**: Fixed Sunday/UTC week-start drift (`getWeekStartDate`), removed duplicate inner `<nav>` bars with broken `/home` and `/reports` links, and replaced `Papa.unparse` object export with flat tabular rows.
- **Database path & startup race**: Resolved `DB_PATH` relative to `backend/` instead of `process.cwd()`, serialized transactions, and awaited schema migrations before serving requests.

### Removed
- Removed unused Create React App template files (`App.css`, `logo.svg`, `reportWebVitals.js`, `index.css`, empty `src/images/`, duplicate `frontend/.gitignore`) and consolidated repository tracking at the root.
