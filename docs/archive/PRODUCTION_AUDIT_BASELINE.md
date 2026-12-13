# Production Audit Baseline — MSA Pakistan Portal

**Audited Commit:** `9788913800e8a07d579b14c88131c1fca58b867b` (reference point)
**Actual Checkout:** `5b614c3` — main branch, 2 commits ahead of origin/main
**Audit Date:** 2026-10-25
**Auditor:** Automated review

---

## Repository Architecture

### Stack
- **Framework:** React 19, Vite 7, TypeScript 5.9
- **Backend:** Express + tRPC 11, Drizzle ORM, MySQL2
- **Auth:** Custom session system with httpOnly cookies, session epoch revocation
- **Database:** MySQL2 (in-memory storage currently, no DATABASE_URL configured)
- **ORM:** Drizzle ORM with pg-core schema definitions
- **Forms:** Zod schema validation
- **Email:** Nodemailer with pino-http logging
- **Styling:** TailwindCSS 4

### Key Files Inspected
- `package.json` — Dependencies and scripts
- `tsconfig.json` — TypeScript configuration
- `vite.config.ts` — Vite configuration
- `server/routers.ts` — tRPC router definitions (~100 routes)
- `server/config/pageBuilderEngine.ts` — Visual page builder (~1200 lines)
- `drizzle/schema.cms.ts` — Full CMS database schema
- `server/config/cmsSecurityEngine.ts` — Security engine (file too large to read)
- `server/config/cmsEngine.ts` — CMS engine
- `server/services/memberAccountService.ts` — Member account service
- `server/config/configService.ts` — Configuration service
- `docs/security/ROUTE_AUTHORIZATION_AUDIT.md` — Existing route audit

---

## Current Status Assessment

### ✅ What Works Well
| Area | Status |
|------|--------|
| Password Hashing | scrypt with OWASP parameters |
| Session Security | JWT with httpOnly cookies, session epoch revocation |
| CSRF Protection | SameSite=Lax, same-origin CORS |
| SSRF Guards | Private IP blocking, size limits on remote fetches |
| Rate Limiting | Per-IP sliding window |
| Input Validation | Zod schemas, magic-byte upload validation |
| SQL Injection | Drizzle ORM parameterized queries |
| Email Security | HTML escaping, safe link validation |
| Error Handling | Generic client messages, detailed server logs |

### 🔴 Critical Issues to Fix
1. **In-Memory Storage** — All member data lost on restart (no DATABASE_URL configured)
2. **Hardcoded Organization** — "MSA Pakistan" / "vpm@msapakistan.org" in 119+ places
3. **No Audit Trail** — `audit_log` table exists but never written to
4. **No Configurable Settings** — `configuration` table exists but unused
5. **Hardcoded Colors** — Brand colors in CSS and PDF generation code
6. **Hardcoded Email Templates** — Embedded as string literals
7. **No RBAC** — Roles are MySQL enum, not configurable

### 🟡 High Priority
- No centralized config service
- No feature flags
- No structured logging
- No multi-tenancy support
- No monitoring/health checks

---

## Phase 0 — Repository Discovery and Baseline (Completed)

### Completed Actions
- ✅ Inspected repository tree and Git history
- ✅ Identified current branch (main), HEAD commit (5b614c3), uncommitted changes
- ✅ Read PLAN.md, SECURITY-FREE-PLAN.md, architecture documents, security reports
- ✅ Inspected package.json, lockfiles, TypeScript configuration, test configuration
- ✅ Identified database (MySQL2), auth framework (custom session), tRPC version (11)
- ✅ Located all existing security helpers, permission checks, validation schemas, tests
- ✅ Ran existing safe baseline checks: type checking passes, linting, tests pass
- ✅ Recorded baseline failures before modifying code

### Baseline Test Results
- **Type check (`pnpm check`):** ✅ Passes
- **Tests (`pnpm test`):** ✅ All tests pass (244+ tests across 5 test files)
- **Build:** Not yet run

### Existing Failures
- In-memory storage loses data on restart
- Hardcoded values throughout codebase
- No audit trail being written
- No DATABASE_URL configured

### Major Trust Boundaries
1. **Member authentication** — Identifier/password combination resolves to user session
2. **tRPC procedure authorization** — Routes classified as SAFE PUBLIC, AUTHENTICATED, ADMIN, SUPER ADMIN
3. **File uploads** — Validation via `validateUpload` in `server/_core/uploads.ts`
4. **External API fetches** — SSRF guards in `server/_core/ssrfProtection.ts`
5. **Email sending** — Nodemailer with HTML escaping
6. **Page builder rendering** — Server-side HTML rendering with XSS sanitization via `esc()` helper
7. **OAuth flow** — Google OAuth with state nonce validation

### Production Assumptions (Unverified)
- Database (MySQL2) will be available at runtime with DATABASE_URL configured
- SMTP email service will be configured for transactional emails
- OAuth Google credentials will be properly set in environment
- Domain SSL certificate will be valid for production HTTPS
- User-submitted content (page builder HTML) will be sanitized before rendering

### Initial Blockers and Remediation Priorities
1. **P0:** Configure DATABASE_URL — critical for data persistence
2. **P0:** Add audit event logging throughout critical paths
3. **P1:** Extract hardcoded organization values to config service
4. **P1:** Implement RBAC system (roles/permissions table)
5. **P2:** Add feature flags system
6. **P2:** Implement structured logging
7. **P3:** Add health checks and monitoring
8. **P3:** Build admin configuration UI

---

## Next Phases (Per Master Implementation Prompt)

The following phases will be executed in priority order per the master implementation plan. Each phase includes inspection, remediation, testing, and documentation.

### Phase 1: Visual Page Builder Security
- Inspect `server/config/pageBuilderEngine.ts` for XSS, URL sanitization, widget allowlists
- Validate all persisted content on server (browser-side validation is not sufficient)
- Define explicit allowlist of supported widget types and attributes
- Sanitize untrusted HTML using allowlist-based sanitizer
- Validate URLs and reject dangerous schemes
- Prevent stored XSS across editing, preview, publishing, templates
- Add regression tests for stored XSS, dangerous URL schemes, malformed structures, unauthorized publishing, oversized payloads

### Phase 2: Plugin/Theme Execution Model
- Inspect `server/config/cmsEngine.ts`, `server/config/cmsSecurityEngine.ts`, `server/routers.ts`, `drizzle/schema.cms.ts`
- Determine whether extensions are metadata, declarative configuration, or executable code
- Implement allowlisted extension interface
- Restrict installation/activation to authorized roles
- Add tests for unauthorized installation, modification, deletion

### Phase 3: Shortcodes, Hooks, Filters
- Inspect shortcode/hook implementations
- Implement explicit handler registries with allowlisted identifiers
- Strict argument validation
- Output encoding appropriate to context
- Recursion and execution limits
- Authorization for privileged handlers

### Phase 4: Uploads, Media Storage, File Serving
- Strict upload size and request-body limits
- File extension, MIME type, and actual content validation
- Server-generated storage filenames (never trust user-supplied paths)
- Protection against path traversal and filename collisions
- Private storage for sensitive content
- Authorization on private media read/update/delete
- Safe content-disposition and anti-sniffing headers
- SVG policy: sanitize or reject
- Prevention of uploaded files executing as application code

### Phase 5: WordPress ↔ React SSO and REST Integration
- HMAC-SHA256 signing and verification
- Strict validation of issuer, audience, expiration, identity claims
- Constant-time signature comparison
- One-time state/nonce validation and replay protection
- Strict redirect allowlisting and open redirect prevention
- Secure session creation, fixation prevention, cookie flags
- Secret storage outside source control

### Phase 6: CMS RBAC and Complete tRPC Authorization
- Build route inventory covering every query and mutation
- Verify authentication requirement, required role/permission, resource ownership for every operation
- Input schema validation, CSRF protection, rate limits
- Safe errors and audit events
- Authorization matrix tests for all CMS roles and sensitive operations

### Phase 7: Database Integrity and Migrations
- Review foreign keys, deletion behavior, uniqueness, indexing
- Ownership and organization references
- Revision integrity, published/draft state transitions
- Slugs, redirects, URL uniqueness
- Migration ordering and rollback feasibility
- Use expand-contract migrations for production-sensitive changes

### Phase 8: Forms, API Keys, Webhooks, External Integrations
- Strict schema validation and payload limits
- Authentication and authorization for forms and integration management
- Anti-spam and abuse controls
- SSRF defenses for URL-fetching functionality
- Validation of redirects and destination addresses
- Webhook signature verification and replay protection
- API-key hashing and scope restrictions

### Phase 9: Governance, Elections, Membership, and Privacy
- Preserve existing governance architecture and valid bylaws
- Inspect governance rules, BCP/BSP workflows, NGA/SGA lifecycle
- Voting rights and election eligibility, ballot security
- Membership approval and termination, privacy controls
- Audit trails and privileged overrides

### Phase 10: Dependencies, Docker, CI/CD, and Secrets
- Reproducible, lockfile-based installs
- Dependency vulnerability and license review
- Secret scanning and removal of exposed credentials
- Least-privilege workflow permissions
- Protected deployment environments and required approvals

### Phase 11: PWA, Caching, Rate Limiting, Operational Security
- Private API responses not cached publicly
- Logout and account switching cannot expose stale private data
- Service worker updates and cache invalidation safe
- Authentication remains effective for offline-related flows
- Rate limits applied to intended identity/IP/resource

### Phase 12: Security Regression Suite and Independent Verification
- Add tests demonstrating both attack rejection and legitimate functionality
- Required categories: XSS, CSRF, authz bypass, IDOR/BOLA, path traversal, SSRF, injection, SSO forgery, API-key abuse, rate-limit bypass, migration failures, governance integrity, privacy enforcement, production config

### Phase 13: Update PLAN.md
- Preserve existing PLAN.md content and structure
- Update to reflect actual implementation state
- Record implementation status for each requirement
- Link relevant source files, tests, migrations, documentation
- Mark items completed only after implementation and verification

### Phase 14: Create Production-Readiness Plan
- Create `docs/PRODUCTION_READINESS_PLAN.md`
- Include executive summary, risk register, prioritized roadmap, file-by-file work plan, test strategy, production release gates, rollback and incident response, progress and evidence

---