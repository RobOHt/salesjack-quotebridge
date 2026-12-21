import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Play,
  Terminal,
  Zap,
  ShieldAlert,
  Layers,
} from 'lucide-react';
import {
  buildCurlCommand,
  DEMO_API_KEYS,
  QuoteRecord,
  QuoteUpsertRequest,
  SalesJackApiSandbox,
  SandboxApiResponse,
} from '../lib/openapi-sandbox';
import { formatCurrency, parseDecimal4 } from '../lib/decimal';
import {
  BULLMQ_SCENARIOS,
  ChaosScenarioId,
  runBullMqScenario,
} from '../lib/bullmq-sim';

interface Props {
  sandbox: SalesJackApiSandbox;
  sandboxVersion: number;
  onSandboxMutated: () => void;
  strictLowercase: boolean;
  onToggleStrictLowercase: (enabled: boolean) => void;
  initialPayload: QuoteUpsertRequest | null;
}

const DEFAULT_SANDBOX_BODY: QuoteUpsertRequest = {
  externalId: 'PS-10482',
  sourceSystem: 'planswift',
  lead: { id: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001' },
  quoteNumber: 'Q-4501',
  status: 'draft',
  currency: 'USD',
  quotedAt: '2026-08-23T14:02:00Z',
  expiresAt: '2026-09-06T23:59:59Z',
  totalSellPrice: '1866.49',
  assignedRep: { email: 'dan.miller@hillcrestlumber.com' },
  lines: [
    {
      externalId: 'LN-01',
      lineNumber: 1,
      sku: 'LVL17514',
      description: 'LVL 1.75x14 beam run',
      quantity: '132.375',
      unit: 'LF',
      unitSellPrice: '14.10',
      totalSellPrice: '1866.49',
      category: 'Engineered wood',
    },
  ],
};

export function OpenApiSandboxTab({
  sandbox,
  sandboxVersion,
  onSandboxMutated,
  strictLowercase,
  onToggleStrictLowercase,
  initialPayload,
}: Props) {
  const [keySlot, setKeySlot] = useState<'sandbox' | 'live' | 'readonly'>('sandbox');
  const [method, setMethod] = useState<'GET' | 'POST' | 'PATCH'>('POST');
  const [path, setPath] = useState<string>('/v1/quotes');
  const [bodyText, setBodyText] = useState<string>(() =>
    JSON.stringify(initialPayload ?? DEFAULT_SANDBOX_BODY, null, 2),
  );
  const [lastResponse, setLastResponse] = useState<SandboxApiResponse | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // BullMQ simulator state
  const [chaosId, setChaosId] = useState<ChaosScenarioId>('lost-ack-retry');
  const [chaosKey, setChaosKey] = useState(0);

  const activeKey = DEMO_API_KEYS[keySlot];

  const executeRequest = (
    overrideMethod?: 'GET' | 'POST' | 'PATCH',
    overridePath?: string,
    overrideBody?: unknown,
  ) => {
    const m = overrideMethod ?? method;
    const p = overridePath ?? path;
    let parsed: unknown = overrideBody;
    if (overrideBody === undefined && m !== 'GET') {
      try {
        parsed = JSON.parse(bodyText);
      } catch (err) {
        setLastResponse({
          status: 400,
          headers: { 'content-type': 'application/json', 'x-request-id': 'local-json-parse' },
          body: {
            error: {
              code: 'invalid_json',
              message: `JSON syntax error: ${(err as Error).message}`,
              requestId: 'local-json-parse',
            },
          },
        });
        return;
      }
    }
    const res = sandbox.request(m, p, `Bearer ${activeKey.token}`, parsed);
    setLastResponse(res);
    onSandboxMutated();
  };

  const loadTrap = (trap: 'float' | 'timezone' | 'sandbox_lead' | 'fuzzy_lead' | 'uppercase_ss' | 'ping') => {
    if (trap === 'ping') {
      setMethod('GET');
      setPath('/v1/ping');
      executeRequest('GET', '/v1/ping', undefined);
      return;
    }
    setMethod('POST');
    setPath('/v1/quotes');
    let payload: Record<string, unknown> = JSON.parse(JSON.stringify(DEFAULT_SANDBOX_BODY));
    if (trap === 'float') {
      payload.totalSellPrice = 1866.49;
      (payload.lines as Record<string, unknown>[])[0].unitSellPrice = 14.1;
    } else if (trap === 'timezone') {
      payload.quotedAt = '2026-08-23T14:02:00-05:00';
    } else if (trap === 'sandbox_lead') {
      setKeySlot('sandbox');
      payload.lead = { externalId: 'NEW-BUILDER-99', create: { name: 'Lakeside Custom Builders' } };
    } else if (trap === 'fuzzy_lead') {
      payload.lead = { name: 'Apex Residential', address: '1201 Halstead Ave' };
    } else if (trap === 'uppercase_ss') {
      payload.sourceSystem = 'PlanSwift';
      payload.externalId = 'PS-CASE-DEMO';
    }
    setBodyText(JSON.stringify(payload, null, 2));
    const token = trap === 'sandbox_lead' ? DEMO_API_KEYS.sandbox.token : activeKey.token;
    const res = sandbox.request('POST', '/v1/quotes', `Bearer ${token}`, payload);
    setLastResponse(res);
    onSandboxMutated();
  };

  const storedQuotes: QuoteRecord[] = useMemo(
    () => sandbox.getAllQuotes(activeKey.environment),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sandbox, sandboxVersion, activeKey.environment],
  );

  const requestLog = useMemo(
    () => sandbox.getRequestsLog(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sandbox, sandboxVersion],
  );

  const curlSnippet = useMemo(() => {
    let parsed: unknown = undefined;
    if (method !== 'GET') {
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        parsed = undefined;
      }
    }
    return buildCurlCommand(method, path, activeKey.token, parsed);
  }, [method, path, bodyText, activeKey.token]);

  const handleCopyCurl = () => {
    navigator.clipboard?.writeText(curlSnippet).catch(() => {});
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1800);
  };

  const bullmqComparison = useMemo(() => {
    const naive = runBullMqScenario(chaosId, 'naive');
    const guarded = runBullMqScenario(chaosId, 'guarded');
    return { naive, guarded };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaosId, chaosKey]);

  const activeChaosMeta = BULLMQ_SCENARIOS.find((s) => s.id === chaosId)!;

  return (
    <div>
      {/* Zero-CORS OpenAPI Sandbox */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div>
            <div className="card-title">
              <Terminal size={15} color="#165b43" />
              Zero-CORS SalesJack External API v1.0.0 Sandbox
            </div>
            <div className="card-subtitle">
              Production <span className="mono">api.salesjack.com/v1/*</span> sends zero CORS headers by design (disabling Swagger &quot;Try it out&quot;). Test every validation rule locally, then copy exact <span className="mono">curl</span>.
            </div>
          </div>
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={strictLowercase}
              onChange={(e) => onToggleStrictLowercase(e.target.checked)}
            />
            Enforce strict lowercase <span className="mono">sourceSystem</span>
          </label>
        </div>

        <div className="card-body">
          {/* Quick validation trap presets */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
              ONE-CLICK OPENAPI VALIDATION PROBES
            </div>
            <div className="chip-row">
              <button type="button" className="chip" onClick={() => loadTrap('ping')}>
                GET /v1/ping (verify key)
              </button>
              <button type="button" className="chip" onClick={() => loadTrap('float')}>
                Trap: JSON float price (422)
              </button>
              <button type="button" className="chip" onClick={() => loadTrap('timezone')}>
                Trap: -05:00 offset vs Z (422)
              </button>
              <button type="button" className="chip" onClick={() => loadTrap('sandbox_lead')}>
                Trap: sandbox_cannot_create_lead (422)
              </button>
              <button type="button" className="chip" onClick={() => loadTrap('fuzzy_lead')}>
                Trap: fuzzy lead.name write (422)
              </button>
              <button type="button" className="chip" onClick={() => loadTrap('uppercase_ss')}>
                Trap: &quot;PlanSwift&quot; uppercase regex gap
              </button>
            </div>
          </div>

          <div className="grid-2">
            {/* Request builder */}
            <div>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="sbx-key">Bearer credential</label>
                  <select
                    id="sbx-key"
                    className="select mono"
                    value={keySlot}
                    onChange={(e) => setKeySlot(e.target.value as 'sandbox' | 'live' | 'readonly')}
                  >
                    <option value="sandbox">sandbox · read+write (sjk_sandbox_...)</option>
                    <option value="live">live · read+write (sjk_live_...)</option>
                    <option value="readonly">sandbox · read-only (triggers 403 on write)</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="sbx-endpoint">Method &amp; Path</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      aria-label="HTTP method"
                      className="select mono"
                      style={{ width: 92 }}
                      value={method}
                      onChange={(e) => setMethod(e.target.value as 'GET' | 'POST' | 'PATCH')}
                    >
                      <option value="POST">POST</option>
                      <option value="GET">GET</option>
                      <option value="PATCH">PATCH</option>
                    </select>
                    <input
                      id="sbx-endpoint"
                      className="input mono"
                      value={path}
                      onChange={(e) => setPath(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {method !== 'GET' && (
                <div className="field" style={{ marginBottom: 10 }}>
                  <label htmlFor="sbx-json">Request JSON Body</label>
                  <textarea
                    id="sbx-json"
                    className="textarea"
                    style={{ minHeight: 220 }}
                    value={bodyText}
                    onChange={(e) => setBodyText(e.target.value)}
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <button type="button" className="btn btn-primary" onClick={() => executeRequest()}>
                  <Play size={13} />
                  Send to In-Browser Sandbox
                </button>
                <button type="button" className="btn" onClick={handleCopyCurl}>
                  {copiedCurl ? <Check size={13} /> : <Copy size={13} />}
                  {copiedCurl ? 'Copied curl' : 'Copy Production curl'}
                </button>
              </div>

              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                PRODUCTION CURL TARGETING https://api.salesjack.com
              </div>
              <pre className="code-block" style={{ maxHeight: 170 }}>
                {curlSnippet}
              </pre>
            </div>

            {/* Response & Stored Quotes */}
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                RESPONSE ENVELOPE (NO CORS HEADERS, MATCHING PRODUCTION)
              </div>
              {lastResponse ? (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                    <span
                      className={`badge ${
                        lastResponse.status < 300
                          ? 'badge-green'
                          : lastResponse.status === 422
                            ? 'badge-amber'
                            : 'badge-red'
                      }`}
                    >
                      HTTP {lastResponse.status}
                    </span>
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      x-request-id: {lastResponse.headers['x-request-id']}
                    </span>
                  </div>
                  <pre className="code-block" style={{ maxHeight: 210 }}>
                    {JSON.stringify(lastResponse.body, null, 2)}
                  </pre>
                </div>
              ) : (
                <div className="alert alert-info" style={{ marginBottom: 14 }}>
                  Click &quot;Send to In-Browser Sandbox&quot; or any OpenAPI probe above to inspect exact responses and error envelopes.
                </div>
              )}

              {/* Stored quotes in current env */}
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                STORED QUOTES IN {activeKey.environment.toUpperCase()} ({storedQuotes.length})
              </div>
              <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 7 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Quote / Key</th>
                      <th>Status</th>
                      <th className="text-right">Total</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {storedQuotes.map((q) => (
                      <tr key={q.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{q.quoteNumber ?? q.externalId}</div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            ({q.sourceSystem}, {q.externalId}) · {q.lines.length} lines
                          </div>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              q.status === 'void'
                                ? 'badge-red'
                                : q.status === 'sent' || q.status === 'accepted'
                                  ? 'badge-green'
                                  : 'badge-neutral'
                            }`}
                          >
                            {q.status}
                          </span>
                        </td>
                        <td className="text-right mono" style={{ whiteSpace: 'nowrap' }}>
                          {(() => {
                            if (!q.totalSellPrice) return '$0.00';
                            const p = parseDecimal4(q.totalSellPrice);
                            return p.ok ? formatCurrency(p.scaled) : `$${q.totalSellPrice}`;
                          })()}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={q.status === 'void' || activeKey.scopes.indexOf('quotes:write') < 0}
                              onClick={() =>
                                executeRequest('PATCH', `/v1/quotes/${q.id}`, { status: 'sent' })
                              }
                            >
                              Mark sent
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              disabled={q.status === 'void' || activeKey.scopes.indexOf('quotes:write') < 0}
                              onClick={() => executeRequest('POST', `/v1/quotes/${q.id}/void`, {})}
                            >
                              Void
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {storedQuotes.length === 0 && (
                      <tr>
                        <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 14 }}>
                          No quotes in {activeKey.environment} yet. Push from Tab 1 or click Send above.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* GET /v1/requests audit log */}
              {requestLog.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                    RECENT AUDIT LOG (<span className="mono">GET /v1/requests</span> · latest {Math.min(6, requestLog.length)})
                  </div>
                  <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 7 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Method / Path</th>
                          <th>Status</th>
                          <th>Error Code</th>
                          <th className="text-right">Latency</th>
                        </tr>
                      </thead>
                      <tbody>
                        {requestLog.slice(0, 6).map((entry) => (
                          <tr key={entry.requestId}>
                            <td className="mono">
                              {entry.method} {entry.path}
                            </td>
                            <td className="mono">{entry.statusCode}</td>
                            <td className="mono" style={{ color: entry.errorCode ? 'var(--red)' : 'var(--text-muted)' }}>
                              {entry.errorCode ?? 'ok'}
                            </td>
                            <td className="text-right mono">{entry.latencyMs} ms</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* BullMQ Durable Queue & Chaos Lab */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">
              <Layers size={15} color="#165b43" />
              BullMQ Durable Quote-Sync Chaos Simulator (Naive vs Guarded)
            </div>
            <div className="card-subtitle">
              Reproduces the exact distributed failure modes behind SalesJack&apos;s Node.js + BullMQ + PostgreSQL external ERP sync pipeline.
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setChaosKey((k) => k + 1)}>
            <Zap size={13} />
            Re-run Scenario
          </button>
        </div>

        <div className="card-body">
          <div className="chip-row" style={{ marginBottom: 14 }}>
            {BULLMQ_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`chip ${chaosId === sc.id ? 'active' : ''}`}
                onClick={() => setChaosId(sc.id)}
              >
                {sc.title}
              </button>
            ))}
          </div>

          <div className="alert alert-info" style={{ marginBottom: 14 }}>
            <div>
              <strong>{activeChaosMeta.title}:</strong> {activeChaosMeta.subtitle}
            </div>
          </div>

          <div className="grid-2-equal">
            {/* Naive Worker */}
            <div className="card" style={{ borderColor: 'var(--red-border)' }}>
              <div className="card-header" style={{ background: '#fff8f8' }}>
                <div className="card-title">
                  <ShieldAlert size={15} color="#b91c1c" />
                  Naive Worker (No Idempotency / Blind Retry)
                </div>
                <span className={`badge ${bullmqComparison.naive.parityOk ? 'badge-green' : 'badge-red'}`}>
                  {bullmqComparison.naive.parityOk ? 'PARITY OK' : 'FAILED PARITY'}
                </span>
              </div>
              <div className="card-body">
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
                  {activeChaosMeta.whatBreaksNaive}
                </div>
                <div className="chip-row" style={{ marginBottom: 10 }}>
                  <span className="badge badge-neutral mono">
                    Quotes stored: {bullmqComparison.naive.quotesStored} (expected {bullmqComparison.naive.expectedUniqueQuotes})
                  </span>
                  <span className={`badge ${bullmqComparison.naive.duplicatesCreated > 0 ? 'badge-red' : 'badge-neutral'} mono`}>
                    Duplicates: {bullmqComparison.naive.duplicatesCreated}
                  </span>
                  <span className="badge badge-neutral mono">
                    Wasted retries: {bullmqComparison.naive.wastedRetries}
                  </span>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>t</th>
                        <th>State</th>
                        <th>HTTP</th>
                        <th>Event</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bullmqComparison.naive.events.map((ev) => (
                        <tr key={ev.step}>
                          <td className="mono">{ev.timeMs}ms</td>
                          <td>
                            <span className={`badge ${ev.state === 'dlq' ? 'badge-red' : 'badge-neutral'}`}>
                              {ev.state}
                            </span>
                          </td>
                          <td className="mono">{ev.httpStatus ?? '—'}</td>
                          <td>{ev.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Guarded Worker */}
            <div className="card" style={{ borderColor: 'var(--accent-border)' }}>
              <div className="card-header" style={{ background: '#f5fbf8' }}>
                <div className="card-title">
                  <Check size={15} color="#165b43" />
                  Guarded QuoteBridge Worker (BullMQ + Canonical Key)
                </div>
                <span className="badge badge-green">
                  {bullmqComparison.guarded.parityOk ? '100% PARITY' : 'CHECK'}
                </span>
              </div>
              <div className="card-body">
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
                  {activeChaosMeta.howGuardedHandlesIt}
                </div>
                <div className="chip-row" style={{ marginBottom: 10 }}>
                  <span className="badge badge-green mono">
                    Quotes stored: {bullmqComparison.guarded.quotesStored} / {bullmqComparison.guarded.expectedUniqueQuotes}
                  </span>
                  <span className="badge badge-green mono">
                    Duplicates: {bullmqComparison.guarded.duplicatesCreated}
                  </span>
                  <span className="badge badge-green mono">
                    Wasted retries: {bullmqComparison.guarded.wastedRetries}
                  </span>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>t</th>
                        <th>State</th>
                        <th>HTTP</th>
                        <th>Event</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bullmqComparison.guarded.events.map((ev) => (
                        <tr key={ev.step}>
                          <td className="mono">{ev.timeMs}ms</td>
                          <td>
                            <span
                              className={`badge ${
                                ev.state === 'completed' || ev.state === 'replayed'
                                  ? 'badge-green'
                                  : ev.state === 'dlq'
                                    ? 'badge-amber'
                                    : 'badge-neutral'
                              }`}
                            >
                              {ev.state}
                            </span>
                          </td>
                          <td className="mono">{ev.httpStatus ?? '—'}</td>
                          <td>{ev.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
