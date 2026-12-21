import { describe, expect, it } from 'vitest';
import {
  buildCurlCommand,
  DEMO_API_KEYS,
  QuoteRecord,
  SalesJackApiSandbox,
} from '../src/lib/openapi-sandbox';
import { BULLMQ_SCENARIOS, runBullMqScenario } from '../src/lib/bullmq-sim';

const AUTH_SANDBOX = `Bearer ${DEMO_API_KEYS.sandbox.token}`;
const AUTH_LIVE = `Bearer ${DEMO_API_KEYS.live.token}`;
const AUTH_READONLY = `Bearer ${DEMO_API_KEYS.readonly.token}`;
const APEX_LEAD_ID = '2f8c7a10-4b3e-4d1f-9a21-1042apex0001';

describe('SalesJack External API v1.0.0 Sandbox', () => {
  it('enforces Bearer auth, scopes, and zero CORS headers', () => {
    const sb = new SalesJackApiSandbox();
    const unauth = sb.request('GET', '/v1/ping');
    expect(unauth.status).toBe(401);
    expect(unauth.headers['access-control-allow-origin']).toBeUndefined();

    const ping = sb.request('GET', '/v1/ping', AUTH_SANDBOX);
    expect(ping.status).toBe(200);
    expect((ping.body as { orgName: string }).orgName).toBe('Hillcrest Lumber');

    const forbidden = sb.request('POST', '/v1/quotes', AUTH_READONLY, {});
    expect(forbidden.status).toBe(403);
    expect((forbidden.body as { error: { code: string } }).error.code).toBe('insufficient_scope');
  });

  it('rejects float numbers, non-Z offsets, fuzzy leads, and sandbox lead creation', () => {
    const sb = new SalesJackApiSandbox();

    const floatRes = sb.request('POST', '/v1/quotes', AUTH_SANDBOX, {
      externalId: 'Q-FLOAT',
      sourceSystem: 'planswift',
      lead: { id: APEX_LEAD_ID },
      lines: [{ quantity: 48, unitSellPrice: 14.82 }],
    });
    expect(floatRes.status).toBe(422);
    expect((floatRes.body as { error: { code: string } }).error.code).toBe('invalid_decimal_string');

    const tzRes = sb.request('POST', '/v1/quotes', AUTH_SANDBOX, {
      externalId: 'Q-TZ',
      sourceSystem: 'planswift',
      lead: { id: APEX_LEAD_ID },
      quotedAt: '2026-08-23T14:02:00-05:00',
    });
    expect(tzRes.status).toBe(422);
    expect((tzRes.body as { error: { code: string } }).error.code).toBe('invalid_timestamp');

    const fuzzyRes = sb.request('POST', '/v1/quotes', AUTH_SANDBOX, {
      externalId: 'Q-FUZZY',
      sourceSystem: 'planswift',
      lead: { name: 'Apex Residential' },
    });
    expect(fuzzyRes.status).toBe(422);
    expect((fuzzyRes.body as { error: { code: string } }).error.code).toBe('fuzzy_lead_not_allowed');

    const sbxMint = sb.request('POST', '/v1/quotes', AUTH_SANDBOX, {
      externalId: 'Q-MINT',
      sourceSystem: 'planswift',
      lead: { externalId: 'NEW-EXT-1', create: { name: 'Fresh Builder' } },
    });
    expect(sbxMint.status).toBe(422);
    expect((sbxMint.body as { error: { code: string } }).error.code).toBe('sandbox_cannot_create_lead');

    // Live credential CAN mint new CRM-only lead
    const liveMint = sb.request('POST', '/v1/quotes', AUTH_LIVE, {
      externalId: 'Q-MINT',
      sourceSystem: 'planswift',
      lead: { externalId: 'NEW-EXT-1', create: { name: 'Fresh Builder' } },
    });
    expect(liveMint.status).toBe(201);
  });

  it('upserts transactionally by (sourceSystem, externalId), reconciles line UUIDs, supports PATCH status & void', () => {
    const sb = new SalesJackApiSandbox();
    const r1 = sb.request('POST', '/v1/quotes', AUTH_SANDBOX, {
      externalId: 'EST/2026/994',
      sourceSystem: 'planswift',
      lead: { id: APEX_LEAD_ID },
      quoteNumber: 'Q-4412',
      lines: [
        { externalId: 'LN-1', sku: 'SPF2616KD', quantity: '48', unitSellPrice: '14.82' },
      ],
    });
    expect(r1.status).toBe(201);
    const qId = (r1.body as { id: string }).id;

    const get1 = sb.request('GET', `/v1/quotes/${qId}`, AUTH_SANDBOX);
    const firstLineUuid = (get1.body as QuoteRecord).lines[0].id;

    // Re-push edited quote with same (sourceSystem, externalId)
    const r2 = sb.request('POST', '/v1/quotes', AUTH_SANDBOX, {
      externalId: 'EST/2026/994',
      sourceSystem: 'planswift',
      lead: { id: APEX_LEAD_ID },
      quoteNumber: 'Q-4412-R2',
      lines: [
        { externalId: 'LN-1', sku: 'SPF2616KD', quantity: '64', unitSellPrice: '14.82' },
        { externalId: 'LN-2', sku: 'OSB716', quantity: '30', unitSellPrice: '19.75' },
      ],
    });
    expect(r2.status).toBe(200);
    expect((r2.body as { id: string }).id).toBe(qId);

    const get2 = sb.request('GET', `/v1/quotes/${qId}`, AUTH_SANDBOX);
    const q2 = get2.body as QuoteRecord;
    expect(q2.lines).toHaveLength(2);
    expect(q2.lines[0].id).toBe(firstLineUuid); // preserved by line.externalId!

    // Query-string lookup handles slash in externalId (Azure %2F constraint)
    const list = sb.request(
      'GET',
      `/v1/quotes?sourceSystem=planswift&externalId=${encodeURIComponent('EST/2026/994')}`,
      AUTH_SANDBOX,
    );
    expect(list.status).toBe(200);
    expect((list.body as QuoteRecord[])).toHaveLength(1);

    // Status-only PATCH rejects extra fields
    const badPatch = sb.request('PATCH', `/v1/quotes/${qId}`, AUTH_SANDBOX, {
      status: 'sent',
      totalSellPrice: '999.00',
    });
    expect(badPatch.status).toBe(422);

    const okPatch = sb.request('PATCH', `/v1/quotes/${qId}`, AUTH_SANDBOX, { status: 'sent' });
    expect(okPatch.status).toBe(200);

    const voidRes = sb.request('POST', `/v1/quotes/${qId}/void`, AUTH_SANDBOX, {});
    expect(voidRes.status).toBe(200);
    expect((voidRes.body as { status: string }).status).toBe('void');

    const curl = buildCurlCommand('POST', '/v1/quotes', DEMO_API_KEYS.sandbox.token, { test: true });
    expect(curl).toContain('https://api.salesjack.com/v1/quotes');
    expect(curl).toContain('Authorization: Bearer sjk_sandbox_');
  });
});

describe('BullMQ Durable Quote-Sync Chaos Simulator', () => {
  it('Guarded worker achieves 100% parity across all 5 chaos scenarios while Naive fails every one', () => {
    for (const sc of BULLMQ_SCENARIOS) {
      const naive = runBullMqScenario(sc.id, 'naive');
      const guarded = runBullMqScenario(sc.id, 'guarded');
      expect(naive.parityOk).toBe(false);
      expect(guarded.parityOk).toBe(true);
      expect(guarded.duplicatesCreated).toBe(0);
      expect(guarded.wastedRetries).toBe(0);
    }
  });
});
