# Security Policy

## Scope

Kitchen Ledger is designed for local or private-network restaurant operations using local SQLite storage. It does not ship with built-in multi-user authentication; if exposed beyond localhost, place it behind a reverse proxy with authentication and TLS.

## Reporting a Vulnerability

If you discover a security issue (such as SQL injection, path traversal, or unintended data exposure):

1. **Do not** open a public GitHub issue with exploit details.
2. Open a private GitHub Security Advisory on the repository (or contact the repository maintainer directly via GitHub).
3. Include clear reproduction steps, affected endpoint or file, and potential impact.

We will acknowledge reports within 72 hours and coordinate a fix before public disclosure.
