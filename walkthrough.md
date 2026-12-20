# Security Summary

Helping Hands Foundation has been audited and hardened across secrets handling, input validation, authentication and session controls, upload verification, client URL safety, HTTP security headers, and error handling—while preserving the approved maroon, gold, bone, and ink design, seeded NGO content, Neon PostgreSQL data, ImageKit media storage, and all admin and volunteer workflows.

### Key Protections Implemented

1. **Secrets & Environment Isolation**
   - Server credentials (`DATABASE_URL`, `IMAGEKIT_PRIVATE_KEY`, `SESSION_SECRET`, `AUTH_PEPPER`, `ADMIN_PASSCODE`, `GMAIL_APP_PASSWORD`, `GOOGLE_SHEETS_WEBHOOK_URL`) remain strictly server-side; the frontend bundle reads only `VITE_API_BASE_URL` when explicitly configured.
   - Production startup checks fail closed when required secrets, Neon connection configuration, or ImageKit keys are missing or invalid.

2. **Authentication, Sessions, CSRF & Role Isolation**
   - Administrator setup claim (`/api/auth/admin-claim`) permanently locks once configured (`409`) and enforces strong password rules with OWASP `scrypt` hashing (`N=131072`) and `AUTH_PEPPER`.
   - Login, admin login, TOTP 2FA challenges, and passcode changes enforce persistent brute-force lockouts with `Retry-After` headers on `429` responses.
   - Session tokens carry unique `jti` identifiers revoked server-side on logout and password rotations via `tokenValidAfter`.
   - Cross-site request forgery protection validates both cookie-authenticated mutations and **all pre-authentication browser mutations** (`POST`/`PUT`/`PATCH`/`DELETE` checking `Origin` and `Sec-Fetch-Site: cross-site`), blocking Login CSRF and cross-origin form submissions.
   - RFC 6238 TOTP Two-Factor Authentication with single-use `XXXX-XXXX` backup recovery codes protects administrator accounts, and registration/profile endpoints enforce strict volunteer role assignment.

3. **Input Validation, Client Link Safety & Upload Hardening**
   - Request JSON payloads enforce byte caps (`512 KB` standard / `6 MB` backup restore), strip unsafe prototype keys (`__proto__`, `constructor`, `prototype`), and validate types cleanly before parameterized PostgreSQL queries.
   - Direct ImageKit upload confirmation (`POST /api/upload/confirm`) verifies ImageKit's server-side `fileType`, authorized folder prefix (`/hhf/volunteers/` or `/hhf/public/`), private-file flag, size limit (`4 MB`), SHA-256 format, and MIME derived solely from ImageKit metadata/path rather than client-supplied values; server-side uploads re-encode raster images via ImageMagick with EXIF stripping.
   - Client router (`sanitizeClientUrl` in `Link` and `navigate`) and CMS-driven link fields (`donate_url`, social links, partner links) restrict links to safe single-slash routes, hash anchors, or `https:`/`http:` URLs, blocking `javascript:`, `data:`, `vbscript:`, and `//` protocol-relative redirects.
   - External links using `target="_blank"` enforce `rel="noopener noreferrer"`.

4. **Security Headers & Safe Error Handling**
   - Document responses set strict `Content-Security-Policy` (`frame-ancestors` scoped for AI Studio preview), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HTTPS `Strict-Transport-Security`.
   - Dynamic API endpoints (`/api/*`), `/uploads/*`, and `/api/media/*` set `X-Frame-Options: DENY` and `Cache-Control: no-store` (or sandbox CSP for served upload bytes).
   - API, Netlify serverless function, and React route error handlers sanitize error responses so stack traces and internal runtime messages are never exposed to visitors.

---

## PoC Verification

All checks ran cleanly without modifying or writing to the production Neon PostgreSQL database (`data` tests ran in an isolated `/tmp` sandbox).

| Check | Scope Verified | Outcome |
| :--- | :--- | :--- |
| Build & Type Check | `vite build` (`compile_applet`) and `tsc --noEmit` (`lint_applet`) | Passed with 0 errors |
| Dependency Audit | `bun audit` across 310 packages | 0 vulnerabilities found |
| Pre-Auth & Cookie CSRF | Cross-origin `POST /api/auth/admin-login` (`Origin: https://evil.example`) and `Sec-Fetch-Site: cross-site` `POST /api/contact` -> `403`; same-origin `POST /api/contact` -> `200` | Passed |
| Role & Admin Isolation | Unauthenticated `GET /api/admin/data` -> `401`; `/api/auth/register` ignores `role: "admin"` -> `volunteer`; volunteer Bearer -> `403` | Passed |
| API Clickjacking & Headers | `/api/*` responses include `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` | Passed |
| Client URL Sanitization | `sanitizeClientUrl` blocks `javascript:`, `data:`, `vbscript:`, and `//evil.example`, while permitting `/donate`, `#work`, and `https://` links | Passed |

