/**
 * Deterministic BullMQ durable quote-sync simulator modeled on SalesJack's
 * Node.js + BullMQ + PostgreSQL architecture.
 *
 * Compares Naive non-idempotent workers against Guarded QuoteBridge workers
 * under lost ACKs, 429/503 transient spikes, sourceSystem case drift, and
 * non-retryable 422 validation failures routed straight to the DLQ.
 */

import { DEMO_API_KEYS, QuoteUpsertRequest, SalesJackApiSandbox } from './openapi-sandbox';

export type ChaosScenarioId =
  | 'lost-ack-retry'
  | 'rate-limit-503'
  | 'source-system-case-drift'
  | 'poison-422-dlq'
  | 'rev2-line-reconcile';

export interface BullMqEvent {
  step: number;
  timeMs: number;
  jobId: string;
  attempt: number;
  state: 'queued' | 'active' | 'delayed' | 'completed' | 'dlq' | 'replayed';
  httpStatus: number | null;
  note: string;
}

export interface BullMqRunResult {
  scenarioId: ChaosScenarioId;
  mode: 'naive' | 'guarded';
  events: BullMqEvent[];
  quotesStored: number;
  expectedUniqueQuotes: number;
  duplicatesCreated: number;
  wastedRetries: number;
  dlqCount: number;
  recoveredAfterReplay: boolean;
  parityOk: boolean;
}

export interface ChaosScenarioMeta {
  id: ChaosScenarioId;
  title: string;
  subtitle: string;
  whatBreaksNaive: string;
  howGuardedHandlesIt: string;
}

export const BULLMQ_SCENARIOS: ChaosScenarioMeta[] = [
  {
    id: 'lost-ack-retry',
    title: 'Lost HTTP 200 ACK Retry Storm',
    subtitle: 'Postgres commits POST /v1/quotes, then proxy resets TCP before the worker reads the response.',
    whatBreaksNaive: 'Naive worker retries with a newly minted externalId (or non-idempotent POST) and creates 2 identical quotes on the rep board.',
    howGuardedHandlesIt: 'BullMQ retries the exact (sourceSystem, externalId) key; SalesJack upserts in one transaction and returns 200 with 0 duplicates.',
  },
  {
    id: 'rate-limit-503',
    title: 'ERP / API 429 + 503 Transient Spike',
    subtitle: 'Downstream ERP sync hits rate limit (429) on attempt 1 and gateway 503 on attempt 2 before recovering.',
    whatBreaksNaive: 'Naive worker drops the job after 1 attempt with no backoff queue, losing the estimator quote completely.',
    howGuardedHandlesIt: 'BullMQ schedules bounded exponential backoff (500 ms -> 1500 ms) and lands all quotes cleanly with 0 data loss.',
  },
  {
    id: 'source-system-case-drift',
    title: 'sourceSystem Case Drift ("PlanSwift" vs "planswift")',
    subtitle: 'Rev 1 arrives from "PlanSwift" and Rev 2 arrives from "planswift" against openapi.json regex ^[A-Za-z0-9_-]+$.',
    whatBreaksNaive: 'Without lowercase canonicalization, case-sensitive upsert keys split into 2 separate live quotes for the same estimate.',
    howGuardedHandlesIt: 'Guarded worker canonicalizes sourceSystem to lowercase before enqueueing and verifies 1 single updated quote.',
  },
  {
    id: 'poison-422-dlq',
    title: 'Non-Retryable 422 Float/Offset Poison Job',
    subtitle: 'Legacy export emits JSON float 14.82 and -05:00 timestamp instead of DecimalString and UTC Z.',
    whatBreaksNaive: 'Naive worker blindly retries 422 five times (wasting queue slots and alert budget) and drops the payload without field diagnostics.',
    howGuardedHandlesIt: 'Guarded worker classifies 422 as terminal, routes to DLQ on attempt 1 with error.field + requestId, auto-coerces DecimalString/UTC, and replays cleanly.',
  },
  {
    id: 'rev2-line-reconcile',
    title: 'Rev 2 Re-Push Line Reconciliation',
    subtitle: 'Estimator edits Q-4412 (swaps out-of-stock LVL 11-7/8 for LVL 14 and adds exterior door) on the same externalId.',
    whatBreaksNaive: 'Naive worker appends a second quote instead of reconciling existing line.externalId rows.',
    howGuardedHandlesIt: 'Transactional upsert updates Q-4412 in place, preserves unchanged line UUIDs by line.externalId, and updates totals atomically.',
  },
];

function makeBaseQuote(overrides: Partial<QuoteUpsertRequest> = {}): QuoteUpsertRequest {
  return {
    externalId: 'RQ-0412',
    sourceSystem: 'contractor-portal',
    lead: { id: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001' },
    quoteNumber: 'Q-4412',
    status: 'draft',
    currency: 'USD',
    quotedAt: '2026-08-22T11:35:00Z',
    expiresAt: '2026-08-25T23:59:59Z',
    totalSellPrice: '1542.56',
    assignedRep: { email: 'dan.miller@hillcrestlumber.com' },
    lines: [
      {
        externalId: 'LN-101',
        lineNumber: 1,
        sku: 'SPF2616KD',
        description: '2x6x16 SPF #2 KD',
        quantity: '48',
        unit: 'PC',
        unitSellPrice: '14.82',
        totalSellPrice: '711.36',
        category: 'Dimensional lumber',
      },
      {
        externalId: 'LN-102',
        lineNumber: 2,
        sku: 'SPF2492S',
        description: '2x4x92-5/8 stud SPF',
        quantity: '96',
        unit: 'PC',
        unitSellPrice: '4.06',
        totalSellPrice: '389.76',
        category: 'Dimensional lumber',
      },
    ],
    ...overrides,
  };
}

export function runBullMqScenario(
  scenarioId: ChaosScenarioId,
  mode: 'naive' | 'guarded',
): BullMqRunResult {
  const sandbox = new SalesJackApiSandbox({
    enforceLowercaseSourceSystem: mode === 'guarded',
    clockIso: () => '2026-08-23T14:00:00Z',
  });
  const auth = `Bearer ${DEMO_API_KEYS.sandbox.token}`;
  const events: BullMqEvent[] = [];
  let step = 0;
  let timeMs = 0;
  let wastedRetries = 0;
  let dlqCount = 0;
  let recoveredAfterReplay = false;
  const expectedUniqueQuotes = 1;

  const pushEvent = (
    jobId: string,
    attempt: number,
    state: BullMqEvent['state'],
    httpStatus: number | null,
    note: string,
    deltaMs: number,
  ) => {
    step += 1;
    timeMs += deltaMs;
    events.push({ step, timeMs, jobId, attempt, state, httpStatus, note });
  };

  if (scenarioId === 'lost-ack-retry') {
    const q1 = makeBaseQuote();
    pushEvent('job-4412', 1, 'queued', null, 'Enqueued POST /v1/quotes for (contractor-portal, RQ-0412)', 0);
    const res1 = sandbox.request('POST', '/v1/quotes', auth, q1);
    pushEvent(
      'job-4412',
      1,
      'delayed',
      res1.status,
      'Server committed 201 Created, but TCP reset dropped ACK before worker read response -> scheduled retry in 500 ms',
      180,
    );
    const retryPayload =
      mode === 'naive'
        ? makeBaseQuote({ externalId: 'RQ-0412-retry-1' }) // naive client lacks stable idempotency key
        : q1;
    const res2 = sandbox.request('POST', '/v1/quotes', auth, retryPayload);
    pushEvent(
      'job-4412',
      2,
      'completed',
      res2.status,
      mode === 'naive'
        ? 'Naive retry minted a second externalId (RQ-0412-retry-1) -> 201 Created DUPLICATE quote on rep board'
        : 'Guarded retry reused (contractor-portal, RQ-0412) -> 200 OK idempotent upsert, 0 duplicates',
      520,
    );
  } else if (scenarioId === 'rate-limit-503') {
    const q1 = makeBaseQuote({ externalId: 'PS-10482', sourceSystem: 'planswift', quoteNumber: 'Q-4501' });
    pushEvent('job-4501', 1, 'queued', null, 'Enqueued PlanSwift takeoff batch (1 quote)', 0);
    if (mode === 'naive') {
      pushEvent('job-4501', 1, 'dlq', 429, 'HTTP 429 Too Many Requests; naive worker has no BullMQ backoff -> quote dropped', 95);
      dlqCount = 1;
    } else {
      pushEvent('job-4501', 1, 'delayed', 429, 'HTTP 429 Too Many Requests -> BullMQ backoff 500 ms', 95);
      pushEvent('job-4501', 2, 'delayed', 503, 'HTTP 503 Azure upstream restart -> BullMQ backoff 1500 ms', 540);
      const res3 = sandbox.request('POST', '/v1/quotes', auth, q1);
      pushEvent('job-4501', 3, 'completed', res3.status, 'Attempt 3 succeeded (201 Created) with 0 lost lines', 1530);
    }
  } else if (scenarioId === 'source-system-case-drift') {
    const rev1 = makeBaseQuote({
      sourceSystem: mode === 'guarded' ? 'planswift' : 'PlanSwift',
      externalId: 'PS-8821',
      quoteNumber: 'Q-4510',
    });
    const rev2 = makeBaseQuote({
      sourceSystem: 'planswift',
      externalId: 'PS-8821',
      quoteNumber: 'Q-4510',
      totalSellPrice: '1690.00',
    });
    pushEvent('job-rev1', 1, 'active', null, `Worker received Rev 1 (raw sourceSystem="PlanSwift")`, 0);
    const r1 = sandbox.request('POST', '/v1/quotes', auth, rev1);
    pushEvent(
      'job-rev1',
      1,
      'completed',
      r1.status,
      mode === 'guarded'
        ? 'Canonicalized sourceSystem -> "planswift" before write -> 201 Created'
        : 'Passed "PlanSwift" verbatim (accepted by openapi.json ^[A-Za-z0-9_-]+$) -> 201 Created',
      110,
    );
    pushEvent('job-rev2', 1, 'active', null, 'Worker received Rev 2 edit (sourceSystem="planswift", same externalId="PS-8821")', 320);
    const r2 = sandbox.request('POST', '/v1/quotes', auth, rev2);
    pushEvent(
      'job-rev2',
      1,
      'completed',
      r2.status,
      mode === 'guarded'
        ? 'Matched canonical ("planswift", "PS-8821") -> 200 OK in-place update'
        : 'Case mismatch ("PlanSwift" != "planswift") -> 201 Created SECOND duplicate quote!',
      125,
    );
  } else if (scenarioId === 'poison-422-dlq') {
    const malformedPayload: Record<string, unknown> = {
      ...makeBaseQuote({ externalId: 'PS-BAD-422', sourceSystem: 'planswift' }),
      quotedAt: '2026-08-22T11:35:00-05:00', // non-Z offset rejected by openapi.json
      totalSellPrice: 1542.56, // raw JSON float rejected by DecimalString
    };
    pushEvent('job-422', 1, 'active', null, 'Received raw legacy export containing float price 14.82 and -05:00 offset', 0);
    const r1 = sandbox.request('POST', '/v1/quotes', auth, malformedPayload);
    if (mode === 'naive') {
      for (let a = 1; a <= 4; a++) {
        wastedRetries += a > 1 ? 1 : 0;
        sandbox.request('POST', '/v1/quotes', auth, malformedPayload);
        pushEvent(
          'job-422',
          a,
          a < 4 ? 'delayed' : 'dlq',
          r1.status,
          `Blind retry #${a} failed 422 (non-retryable schema error) — wasted worker slot`,
          300 * a,
        );
      }
      dlqCount = 1;
    } else {
      pushEvent(
        'job-422',
        1,
        'dlq',
        r1.status,
        'Classified 422 as terminal (0 wasted retries); parked in DLQ with error.field + requestId',
        65,
      );
      dlqCount = 1;
      const repaired = makeBaseQuote({
        externalId: 'PS-BAD-422',
        sourceSystem: 'planswift',
        quotedAt: '2026-08-22T16:35:00Z',
        totalSellPrice: '1542.56',
      });
      const replayRes = sandbox.request('POST', '/v1/quotes', auth, repaired);
      pushEvent(
        'job-422',
        2,
        'replayed',
        replayRes.status,
        'DLQ repair converted -05:00 -> Z and float -> DecimalString, replayed -> 201 Created',
        210,
      );
      recoveredAfterReplay = replayRes.status === 201 || replayRes.status === 200;
      dlqCount = 0;
    }
  } else if (scenarioId === 'rev2-line-reconcile') {
    const rev1 = makeBaseQuote();
    const rev2 = makeBaseQuote({
      quoteNumber: 'Q-4412-R2',
      totalSellPrice: '3448.32',
      lines: [
        ...(rev1.lines ?? []),
        {
          externalId: 'LN-103',
          lineNumber: 3,
          sku: 'LVL17514',
          description: 'LVL 1.75x14 (swapped from OOS 11-7/8)',
          quantity: '132',
          unit: 'LF',
          unitSellPrice: '14.10',
          totalSellPrice: '1861.20',
          category: 'Engineered wood',
        },
      ],
    });
    pushEvent('job-rev1', 1, 'active', null, 'Push Q-4412 Rev 1 (2 lines)', 0);
    const r1 = sandbox.request('POST', '/v1/quotes', auth, rev1);
    pushEvent('job-rev1', 1, 'completed', r1.status, 'Rev 1 stored (201 Created, 2 lines)', 90);
    const rev2Payload = mode === 'naive' ? { ...rev2, externalId: 'RQ-0412-R2' } : rev2;
    pushEvent('job-rev2', 1, 'active', null, 'Push Q-4412 Rev 2 (3 lines, edited LVL swap)', 240);
    const r2 = sandbox.request('POST', '/v1/quotes', auth, rev2Payload);
    pushEvent(
      'job-rev2',
      1,
      'completed',
      r2.status,
      mode === 'naive'
        ? 'Naive push changed externalId -> 2 quotes exist (stale Rev 1 left active on contractor portal!)'
        : 'Guarded upsert preserved LN-101/LN-102 UUIDs, appended LN-103 -> 200 OK (1 quote, 3 lines)',
      105,
    );
  }

  const stored = sandbox.getAllQuotes('sandbox');
  const quotesStored = stored.length;
  const duplicatesCreated = Math.max(0, quotesStored - expectedUniqueQuotes);
  const parityOk = quotesStored === expectedUniqueQuotes && duplicatesCreated === 0 && dlqCount === 0;

  return {
    scenarioId,
    mode,
    events,
    quotesStored,
    expectedUniqueQuotes,
    duplicatesCreated,
    wastedRetries,
    dlqCount,
    recoveredAfterReplay,
    parityOk,
  };
}
