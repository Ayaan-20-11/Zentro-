# Security Policy

## Project Security Status

**Zentro is currently an early-stage e-commerce prototype.**

Zentro combines a client-side storefront (`HTML`, `CSS`, `Vanilla JavaScript`, and `localStorage`) with a zero-dependency local Node.js HTTP server ([`server/server.mjs`](server/server.mjs)) and atomic JSON-file order persistence ([`server/orders-store.mjs`](server/orders-store.mjs)). The server enforces public-allowlist static serving with path-traversal and symlink-escape checks, request size limits, security headers (`X-Content-Type-Options: nosniff`), and configurable CORS options (`corsOrigin`). However, Zentro does **not** yet provide:

- Production-grade authentication, user accounts, or session management
- Authorization or access-control rules on the `/api/orders` endpoints (`GET`, `POST`, `DELETE`)
- A hardened production database or encrypted storage at rest
- TLS/HTTPS termination or real payment processing

Do not deploy the current prototype to the public internet with sensitive user data, personal order details, or real transactions. Security hardening (including DOM XSS prevention, server input validation, and future authentication/access controls) is tracked in [`README.md`](README.md).

---

## Supported Versions

Because Zentro is in active early prototyping without versioned releases yet, only the latest state of the `main` branch receives fixes.

| Branch / Version | Supported |
| :--- | :--- |
| `main` (latest prototype) | Best-effort fixes |

---

## Reporting a Vulnerability

**Please do not disclose security vulnerabilities publicly** (such as in public GitHub Issues, Pull Requests, or comments) before they have been reviewed and addressed. Public disclosure before a fix is available puts users and contributors at unnecessary risk.

### How to Report Privately

1. **Email (Private Fallback & Direct Contact):**
   Email the maintainer privately at [avkapoor2011@gmail.com](mailto:avkapoor2011@gmail.com) before creating any public issue.
2. **GitHub Private Vulnerability Reporting (If Enabled):**
   If enabled on the repository, you may also check **Security → Advisories** at [`https://github.com/Ayaan-20-11/Zentro-/security/advisories`](https://github.com/Ayaan-20-11/Zentro-/security/advisories) (direct form: [`https://github.com/Ayaan-20-11/Zentro-/security/advisories/new`](https://github.com/Ayaan-20-11/Zentro-/security/advisories/new)) to submit a private vulnerability report. If that option is unavailable, use the email address above.

### What to Include in Your Report

To help evaluate and reproduce the issue quickly, please include:

- A clear description of the vulnerability and the affected component, file(s), or flow
- Step-by-step instructions to reproduce the issue
- Potential security impact (for example, DOM XSS, path traversal, symlink escape, CORS/header misconfiguration, request body handling, or unauthorized order data exposure)
- A minimal supporting proof of concept, if safe to provide
- Browser/environment details, if relevant
- Any suggested fix or mitigation, if you have one

### What to Expect

- Reports will be reviewed privately by the repository maintainer to determine whether the issue applies to the current codebase and how to address it.
- Zentro is a maintainer-run early prototype without a formal security response team, so no fixed response-time or fix-timeline SLA is guaranteed.
- Please allow time for a fix to be prepared and merged before sharing details publicly.
