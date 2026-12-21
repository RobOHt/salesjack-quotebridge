# SalesJack QuoteBridge

**Live Interactive Workbench:** <https://roboht.github.io/salesjack-quotebridge/>

An independent React and TypeScript prototype bridging unstructured lumberyard material lists and estimating takeoffs (`demo.salesjack.com`) to SalesJack's real External Quotes API v1.0.0 (`api.salesjack.com/v1/openapi.json`), paired with a zero-CORS OpenAPI sandbox, a BullMQ idempotency chaos lab, and a role-scoped Radar Q&A and 24-case golden eval harness.

## Why I built this

SalesJack's production app (`app.salesjack.com/auth`) is invite-only, so I drove every public product surface directly: the interactive Contractor Portal and Dealer AR demo at `demo.salesjack.com`, the live OpenAPI 3.1.0 spec at `api.salesjack.com/v1/openapi.json`, and the public AEO report tool. Four concrete engineering details stood out:

1. **Unparsed contractor material uploads (`demo.salesjack.com`):** In the Contractor Portal order flow, clicking *"Upload a list instead — Photo, takeoff PDF or spreadsheet"* stubs `framing-list.jpg` with the note *"Dan builds the order from this."* Meanwhile, the Ask modal already hints at resolving shorthand like *"hangers"* against prior-lot ERP invoices (`INV-11790` → `Simpson LUS28`).
2. **Zero-CORS External API (`api.salesjack.com/v1/openapi.json`):** The OpenAPI spec intentionally emits no CORS headers so bearer secrets never sit in client JavaScript, which also disables Swagger UI *"Try it out."* Integrators still have to navigate strict `numeric(14,4)` `DecimalString` wire values (never JSON floats), Z-only ISO-8601 UTC timestamps, explicit lead resolution (`GET /v1/leads` instead of fuzzy writes), `422 sandbox_cannot_create_lead`, and query-string `externalId` transport (avoiding Azure front-end `%2F` path decoding).
3. **`SourceSystemInput` spec vs regex drift (`openapi.json`):** The schema description specifies *"Lowercase letters, digits, underscore, and hyphen only"*, while the regex pattern is `^[A-Za-z0-9_-]+$` (allowing uppercase letters). If an estimating tool sends `"PlanSwift"` on Revision 1 and `"planswift"` on Revision 2, case-sensitive `(sourceSystem, externalId)` upserts silently duplicate the quote.
4. **Demo data reconciliation & RBAC retrieval:** On `demo.salesjack.com`, `Q-4412` shows framing line items that sum to `$4,620.32` under a `$7,412.00` category header, and `Ask ⌘K` only offers three scripted buttons with no role switcher.

## What this repo includes

1. **Takeoff → `/v1/quotes` Extraction & Catalog Resolver (`src/lib/extractor.ts`, `src/lib/decimal.ts`):**
   - Parses contractor field text / OCR notes, PlanSwift CSV takeoffs (including fractional `LF` quantities and negative return credits), and Marvin OMS specialty window quote emails.
   - Resolves contextual references like *"same joist hangers we used on Lot 7"* via prior-lot invoice history (`INV-11790` → `Simpson LUS28`), flags out-of-stock SKUs (`LVL17511`) with one-click in-stock alternates (`LVL17514`), gates unmapped custom timber for estimator review, and computes every line and category subtotal with pure `BigInt` scaled-by-10,000 `numeric(14,4)` arithmetic (`Decimal4`) so nothing round-trips through floats.
2. **Zero-CORS OpenAPI v1.0.0 Sandbox & BullMQ Chaos Lab (`src/lib/openapi-sandbox.ts`, `src/lib/bullmq-sim.ts`):**
   - Spec-faithful in-browser implementation of `/v1/ping`, `/v1/leads`, `/v1/quotes`, `/v1/quotes/{id}`, `/v1/quotes/{id}/void`, and `/v1/requests` with `sjk_<env>_<key_id>_<secret>` auth, scope enforcement, transactional `(sourceSystem, externalId)` upserts, `line.externalId` UUID preservation, optional strict-lowercase `sourceSystem` guard, and copyable production `curl` commands.
   - Deterministic 5-scenario BullMQ worker simulator comparing Naive vs Guarded workers under lost HTTP 200 ACKs, 429/503 spikes, `sourceSystem` case drift, non-retryable 422 DLQ routing, and Revision 2 line reconciliation.
3. **Permission-Aware Radar Q&A & 24-Case Golden Eval Harness (`src/lib/radar-rbac.ts`, `src/lib/eval-harness.ts`):**
   - Interactive plain-English Radar Q&A across four roles (Northside Rep, Southside Rep, AR Specialist, VP of Sales) enforcing row-level account boundaries and column-level cost/margin redaction before retrieval, including prompt-injection defense.
   - 24-case deterministic eval harness runnable both in-browser and in CI (`npm test`), comparing Naive Baseline against Guarded QuoteBridge across extraction, OpenAPI `numeric(14,4)` compliance, BullMQ idempotency, and Radar RBAC.

## How it was tested

```bash
npm install
npm test        # 3 Vitest suites, 15 tests covering all 24 golden eval cases + API & BullMQ flows
npm run build   # Strict tsc --noEmit + Vite production build
```

## Scope and limits

- Deterministic browser prototype using fictional dealer records modeled after SalesJack's public demo (`Hillcrest Lumber` / `Apex Residential`).
- Does not replace production vision/OCR over handwritten yard tickets, multi-tenant PostgreSQL migrations, Better Auth 2FA/impersonation, or Airbyte / Azure SFTP ERP connectors (Epicor BisTrack, ECI Spruce, DMSi Agility).
- Independent work, not affiliated with SalesJack, Inc.
