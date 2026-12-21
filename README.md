# SalesJack QuoteBridge

**Live Interactive Workbench:** <https://roboht.github.io/salesjack-quotebridge/>

An independent React and TypeScript prototype bridging unstructured lumberyard material lists and estimating takeoffs (`demo.salesjack.com`) to SalesJack's real External Quotes API v1.0.0 (`api.salesjack.com/v1/openapi.json`), paired with a zero-CORS OpenAPI sandbox, a BullMQ idempotency chaos lab, and a role-scoped Radar Q&A and 24-case golden eval harness.

![SalesJack QuoteBridge Takeoff to /v1/quotes Pipeline](docs/uat/01-takeoff-pipeline.png)

## Why I built this

SalesJack's production app (`app.salesjack.com/auth`) is invite-only, so I drove every public product surface directly: the interactive Contractor Portal and Dealer AR demo at `demo.salesjack.com`, the live OpenAPI 3.1.0 spec at `api.salesjack.com/v1/openapi.json`, and the public AEO report tool. Four concrete engineering details stood out:

1. **Unparsed contractor material uploads (`demo.salesjack.com`):** In the Contractor Portal order flow, clicking *"Upload a list instead — Photo, takeoff PDF or spreadsheet"* stubs `framing-list.jpg` with the note *"Dan builds the order from this."* Meanwhile, the Ask modal already hints at resolving shorthand like *"hangers"* against prior-lot ERP invoices (`INV-11790` → `Simpson LUS28`).
2. **Zero-CORS External API (`api.salesjack.com/v1/openapi.json`):** The OpenAPI spec intentionally emits no CORS headers so bearer secrets never sit in client JavaScript, which also disables Swagger UI *"Try it out."* Integrators still have to navigate strict `numeric(14,4)` `DecimalString` wire values (never JSON floats), Z-only ISO-8601 UTC timestamps, explicit lead resolution (`GET /v1/leads` instead of fuzzy writes), `422 sandbox_cannot_create_lead`, and query-string `externalId` transport (avoiding Azure front-end `%2F` path decoding).
3. **`SourceSystemInput` spec vs regex drift (`openapi.json`):** The schema description specifies *"Lowercase letters, digits, underscore, and hyphen only"*, while the regex pattern is `^[A-Za-z0-9_-]+$` (allowing uppercase letters). If an estimating tool sends `"PlanSwift"` on Revision 1 and `"planswift"` on Revision 2, case-sensitive `(sourceSystem, externalId)` upserts silently duplicate the quote.
4. **Demo data reconciliation & RBAC retrieval:** On `demo.salesjack.com`, `Q-4412` shows framing line items that sum to `$4,620.32` under a `$7,412.00` category header, and `Ask ⌘K` only offers three scripted buttons with no role switcher.

## What this repo includes

### 1. Takeoff → `/v1/quotes` Extraction & Catalog Resolver (`src/lib/extractor.ts`, `src/lib/decimal.ts`)
- Parses contractor field text / OCR notes, PlanSwift CSV takeoffs (including fractional `LF` quantities like `132.375` and `286.625` and negative return credits), and Marvin OMS specialty window quote emails (`Q-24817`).
- Resolves contextual references like *"same joist hangers we used on Lot 7"* via prior-lot invoice history (`INV-11790` → `Simpson LUS28`), flags out-of-stock SKUs (`LVL17511`) with one-click in-stock alternates (`LVL17514`), gates unmapped custom timber for estimator review, and computes every line and category subtotal with pure `BigInt` scaled-by-10,000 `numeric(14,4)` arithmetic (`Decimal4`) so nothing round-trips through IEEE-754 floats.

### 2. Zero-CORS OpenAPI v1.0.0 Sandbox & BullMQ Chaos Lab (`src/lib/openapi-sandbox.ts`, `src/lib/bullmq-sim.ts`)
- Spec-faithful in-browser implementation of `/v1/ping`, `/v1/leads`, `/v1/quotes`, `/v1/quotes/{id}`, `/v1/quotes/{id}/void`, and `/v1/requests` with `sjk_<env>_<key_id>_<secret>` auth, scope enforcement (`401`/`403`), transactional `(sourceSystem, externalId)` upserts, `line.externalId` UUID preservation, optional strict-lowercase `sourceSystem` guard, and copyable production `curl` commands targeting `https://api.salesjack.com`.
- Deterministic 5-scenario BullMQ worker simulator comparing Naive vs Guarded workers under lost HTTP 200 ACKs, 429/503 spikes, `sourceSystem` case drift, non-retryable 422 DLQ routing, and Revision 2 line reconciliation.

![Zero-CORS SalesJack External API v1.0.0 Sandbox](docs/uat/02-openapi-sandbox.png)

### 3. Permission-Aware Radar Q&A & 24-Case Golden Eval Harness (`src/lib/radar-rbac.ts`, `src/lib/eval-harness.ts`)
- Interactive plain-English Radar Q&A across four roles (`Dan Miller — Northside Rep`, `Priya Natarajan — Southside Rep`, `Jordan Reyes — AR Specialist`, `Sarah Chen — VP of Sales`) enforcing row-level account boundaries and column-level cost/margin redaction before retrieval, including prompt-injection defense.
- 24-case deterministic eval harness runnable both in-browser and in CI (`npm test`):

| Eval Suite | Naive Baseline | Guarded QuoteBridge | Key Guardrails Verified |
|---|---:|---:|---|
| Extraction & Resolution | 1 / 6 | **6 / 6** | Lumber shorthand, prior-lot `INV-11790` lookup, fractional LF + credits, Marvin email, OOS swap, unmapped human gate |
| OpenAPI `numeric(14,4)` Spec | 0 / 6 | **6 / 6** | Zero IEEE-754 drift, JSON number rejection, UTC `Z`-only regex, `sandbox_cannot_create_lead`, no fuzzy write, `sourceSystem` casing |
| BullMQ Idempotency & Replay | 0 / 6 | **6 / 6** | Lost-ACK 0 duplicates, 429/503 backoff, canonical key dedupe, 422 DLQ routing + repair, Rev 2 line UUID preservation, `%2F` query lookup |
| Radar Multi-Tenant RBAC | 2 / 6 | **6 / 6** | Rep isolation across yards, margin/cost redaction, prompt-injection block, AR cross-yard without margin leak, VP full scope |
| **Total** | **3 / 24 (12.5%)** | **24 / 24 (100%)** | **All 24 cases verified within 150 ms latency budget** |

![Permission-Aware Radar Q&A and 24-Case Golden Eval Harness](docs/uat/03-radar-rbac-evals.png)

## How it was tested

```bash
npm install
npm test        # 3 Vitest suites, 15 tests covering all 24 golden eval cases + API & BullMQ flows
npm run build   # Strict tsc --noEmit + Vite production build
```

- **Unit & Integration Tests (`npm test`):** 3 test files, 15/15 tests passing:
  - [`tests/decimal-and-extractor.test.ts`](tests/decimal-and-extractor.test.ts): `Decimal4` `numeric(14,4)` bounds, IEEE-754 float-drift prevention, `framing-list.jpg` prior-lot resolution & OOS SKU swap, PlanSwift CSV fractional quantities & credits, Marvin window email parsing, and unmapped human-review gating.
  - [`tests/openapi-and-bullmq.test.ts`](tests/openapi-and-bullmq.test.ts): Bearer auth/scopes, zero-CORS headers, `422` validation envelopes (`invalid_decimal_string`, `invalid_timestamp`, `fuzzy_lead_not_allowed`, `sandbox_cannot_create_lead`), transactional `(sourceSystem, externalId)` upserts with preserved `line.externalId` UUIDs, status-only `PATCH`, `/void`, query-string `/` handling, and all 5 BullMQ chaos scenarios.
  - [`tests/radar-rbac-and-evals.test.ts`](tests/radar-rbac-and-evals.test.ts): cross-rep isolation, cost/margin redaction, prompt-injection defense, AR vs VP permissions, and the full 24-case golden eval suite.
- **Live-URL End-to-End Browser UAT:** Driven against <https://roboht.github.io/salesjack-quotebridge/> across all four tabs, one-click `LVL17511` → `LVL17514` swap (`$6,859.78` → `$7,018.18`), transactional `POST /v1/quotes` (`201` then idempotent `200`), `PATCH` status update, `422 sandbox_cannot_create_lead` probe, BullMQ chaos comparison, Radar cross-rep RBAC refusal, and mobile viewport (`390x844`, zero horizontal overflow). Screenshots live in [`docs/uat/`](docs/uat/).

## Scope and limits

- Deterministic browser prototype using fictional dealer records modeled after SalesJack's public demo (`Hillcrest Lumber` / `Apex Residential`).
- Does not replace production vision/OCR over handwritten yard tickets, multi-tenant PostgreSQL migrations, Better Auth 2FA/impersonation, or Airbyte / Azure SFTP ERP connectors (Epicor BisTrack, ECI Spruce, DMSi Agility).
- Independent work, not affiliated with SalesJack, Inc.
