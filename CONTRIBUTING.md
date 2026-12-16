# Contributing to Kitchen Ledger

Thank you for helping improve Kitchen Ledger.

## Development Workflow

1. Fork or branch from `main`.
2. Copy `.env.example` to `.env` if you need custom ports or database paths.
3. Install dependencies in both packages:
   - `npm --prefix backend ci`
   - `npm --prefix frontend ci`
4. Run tests before and after changes:
   - `npm --prefix backend test`
   - PowerShell: `$env:CI='true'; npm --prefix frontend test -- --watchAll=false`
   - POSIX: `CI=true npm --prefix frontend test -- --watchAll=false`
5. Verify the production frontend build passes:
   - `npm --prefix frontend run build`

## Code Guidelines

- Keep changes focused on the issue being solved; match existing style (2-space indentation, UTF-8, LF line endings via `.editorconfig`).
- Write or update tests for every bug fix and behavior change.
- Never commit `.env`, `*.db` SQLite databases, `node_modules/`, or `frontend/build/`.
- Use conventional commit prefixes (`fix:`, `feat:`, `docs:`, `test:`, `chore:`).
