import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  History,
  Send,
  Sparkles,
  Upload,
  RefreshCw,
} from 'lucide-react';
import {
  CRM_LEADS,
  HILLCREST_CATALOG,
  SAMPLE_TAKEOFF_SCENARIOS,
  SampleTakeoffScenario,
} from '../lib/catalog';
import { extractTakeoffToQuote } from '../lib/extractor';
import { formatCurrency, parseDecimal4 } from '../lib/decimal';
import {
  DEMO_API_KEYS,
  QuoteUpsertRequest,
  SalesJackApiSandbox,
  SandboxApiResponse,
} from '../lib/openapi-sandbox';

interface Props {
  sandbox: SalesJackApiSandbox;
  onPushQuote: (payload: QuoteUpsertRequest, env: 'sandbox' | 'live') => SandboxApiResponse;
  onOpenSandbox: () => void;
  lastPushResult: {
    payload: QuoteUpsertRequest;
    response: SandboxApiResponse;
    env: 'sandbox' | 'live';
  } | null;
}

export function TakeoffPipelineTab({
  sandbox,
  onPushQuote,
  onOpenSandbox,
  lastPushResult,
}: Props) {
  const [scenarioId, setScenarioId] = useState<string>(SAMPLE_TAKEOFF_SCENARIOS[0].id);
  const [rawInput, setRawInput] = useState<string>(SAMPLE_TAKEOFF_SCENARIOS[0].rawInput);
  const [sourceSystem, setSourceSystem] = useState<string>(SAMPLE_TAKEOFF_SCENARIOS[0].sourceSystem);
  const [externalId, setExternalId] = useState<string>(SAMPLE_TAKEOFF_SCENARIOS[0].externalId);
  const [quoteNumber, setQuoteNumber] = useState<string>(SAMPLE_TAKEOFF_SCENARIOS[0].quoteNumber);
  const [leadId, setLeadId] = useState<string>(SAMPLE_TAKEOFF_SCENARIOS[0].targetLeadId);
  const [assignedRepEmail, setAssignedRepEmail] = useState<string>(
    SAMPLE_TAKEOFF_SCENARIOS[0].assignedRepEmail,
  );
  const [normalizeLowercase, setNormalizeLowercase] = useState<boolean>(true);
  const [skuOverrides, setSkuOverrides] = useState<Record<number, string>>({});
  const [leadSearchQuery, setLeadSearchQuery] = useState<string>('');
  const [pushEnv, setPushEnv] = useState<'sandbox' | 'live'>('sandbox');

  const applyScenario = (sc: SampleTakeoffScenario) => {
    setScenarioId(sc.id);
    setRawInput(sc.rawInput);
    setSourceSystem(sc.sourceSystem);
    setExternalId(sc.externalId);
    setQuoteNumber(sc.quoteNumber);
    setLeadId(sc.targetLeadId);
    setAssignedRepEmail(sc.assignedRepEmail);
    setSkuOverrides({});
    setLeadSearchQuery('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawInput(reader.result);
        setExternalId(file.name.replace(/\.[^.]+$/, '').slice(0, 48) || 'UPLOAD-001');
        setSkuOverrides({});
      }
    };
    reader.readAsText(file);
  };

  const extraction = useMemo(
    () =>
      extractTakeoffToQuote(rawInput, {
        sourceSystem,
        externalId,
        quoteNumber,
        leadId,
        assignedRepEmail,
        normalizeSourceSystemLowercase: normalizeLowercase,
        skuOverrides,
      }),
    [rawInput, sourceSystem, externalId, quoteNumber, leadId, assignedRepEmail, normalizeLowercase, skuOverrides],
  );

  // Explicit GET /v1/leads search (never fuzzy-match on write)
  const leadSearchResults = useMemo(() => {
    if (!leadSearchQuery.trim()) return CRM_LEADS;
    const res = sandbox.request(
      'GET',
      `/v1/leads?query=${encodeURIComponent(leadSearchQuery.trim())}`,
      `Bearer ${DEMO_API_KEYS.sandbox.token}`,
    );
    if (res.status === 200 && res.body && typeof res.body === 'object' && 'items' in res.body) {
      const items = (res.body as { items: { id: string }[] }).items;
      return CRM_LEADS.filter((l) => items.some((i) => i.id === l.id));
    }
    return CRM_LEADS;
  }, [leadSearchQuery, sandbox]);

  const totalSellParsed = parseDecimal4(extraction.totalSellPrice);
  const selectedLead = CRM_LEADS.find((l) => l.id === leadId) ?? CRM_LEADS[0];

  const formatMoney = (val: string | null) => {
    if (!val) return '—';
    const p = parseDecimal4(val);
    return p.ok ? formatCurrency(p.scaled) : `$${val}`;
  };

  return (
    <div>
      {/* KPI strip */}
      <div className="kpi-grid">
        <div className="kpi-card good">
          <div className="kpi-label">Exact numeric(14,4) Quote Total</div>
          <div className="kpi-value num">
            {totalSellParsed.ok ? formatCurrency(totalSellParsed.scaled) : `$${extraction.totalSellPrice}`}
          </div>
          <div className="kpi-sub">
            {extraction.lines.length} lines · BigInt 4-decimal math · {extraction.floatDriftWarnings} float artifact(s) prevented
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Prior-Lot Memory Resolutions</div>
          <div className="kpi-value num">{extraction.priorLotResolutions}</div>
          <div className="kpi-sub">
            Resolves shorthand (e.g. Lot 7 hangers) via ERP invoice history
          </div>
        </div>
        <div className={`kpi-card ${extraction.stockAlertCount > 0 ? 'warn' : ''}`}>
          <div className="kpi-label">Stock &amp; Lead-Time Alerts</div>
          <div className="kpi-value num">{extraction.stockAlertCount}</div>
          <div className="kpi-sub">
            {extraction.stockAlertCount > 0
              ? 'Out-of-stock or special-order items flagged before quote send'
              : 'All extracted SKUs currently in stock at Northside Yard'}
          </div>
        </div>
        <div className={`kpi-card ${extraction.unresolvedCount > 0 ? 'warn' : 'good'}`}>
          <div className="kpi-label">Human Review Queue</div>
          <div className="kpi-value num">{extraction.unresolvedCount}</div>
          <div className="kpi-sub">
            {extraction.unresolvedCount > 0
              ? 'Unmapped custom item held for estimator pricing'
              : 'Every line resolved cleanly to catalog or explicit quote price'}
          </div>
        </div>
      </div>

      {/* Scenario picker */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div>
            <div className="card-title">
              <Sparkles size={15} color="#165b43" />
              Real LBM Input Scenarios (grounded in demo.salesjack.com + openapi.json)
            </div>
            <div className="card-subtitle">
              Pick a contractor photo list, PlanSwift CSV takeoff, Marvin window email, Rev 2 edit, or OpenAPI edge-case payload — or paste/upload your own.
            </div>
          </div>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={13} />
            Upload CSV / TXT
            <input
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={handleFileUpload}
              style={{ display: 'none' }}
            />
          </label>
        </div>
        <div className="card-body">
          <div className="chip-row">
            {SAMPLE_TAKEOFF_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`chip ${scenarioId === sc.id ? 'active' : ''}`}
                onClick={() => applyScenario(sc)}
              >
                <div>{sc.title}</div>
                <div style={{ fontSize: 11, opacity: 0.8 }}>{sc.badge}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Left: Input + Lead Resolution */}
        <div>
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">1. Unstructured Takeoff / Quote Input</div>
                <div className="card-subtitle">
                  Detected format:{' '}
                  <strong className="mono">{extraction.format}</strong>
                  {extraction.detectedCustomerHint && ` · Customer hint: ${extraction.detectedCustomerHint}`}
                  {extraction.detectedJobHint && ` · Job: ${extraction.detectedJobHint}`}
                </div>
              </div>
            </div>
            <div className="card-body">
              <textarea
                aria-label="Raw takeoff or quote input"
                className="textarea"
                value={rawInput}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setSkuOverrides({});
                }}
              />

              <div className="divider" />

              <div className="field-grid">
                <div className="field">
                  <label htmlFor="qb-source-system">sourceSystem (idempotency key part 1)</label>
                  <input
                    id="qb-source-system"
                    className="input mono"
                    value={sourceSystem}
                    onChange={(e) => setSourceSystem(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="qb-external-id">externalId (idempotency key part 2)</label>
                  <input
                    id="qb-external-id"
                    className="input mono"
                    value={externalId}
                    onChange={(e) => setExternalId(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="qb-quote-number">quoteNumber</label>
                  <input
                    id="qb-quote-number"
                    className="input mono"
                    value={quoteNumber}
                    onChange={(e) => setQuoteNumber(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="qb-rep-email">assignedRep.email</label>
                  <input
                    id="qb-rep-email"
                    className="input mono"
                    value={assignedRepEmail}
                    onChange={(e) => setAssignedRepEmail(e.target.value)}
                  />
                </div>
              </div>

              <label className="toggle-label" style={{ marginBottom: 12 }}>
                <input
                  type="checkbox"
                  checked={normalizeLowercase}
                  onChange={(e) => setNormalizeLowercase(e.target.checked)}
                />
                <span>
                  Canonicalize <span className="mono">sourceSystem</span> to lowercase before write (prevents{' '}
                  <span className="mono">&quot;PlanSwift&quot;</span> vs <span className="mono">&quot;planswift&quot;</span> duplicate split)
                </span>
              </label>

              <div className="divider" />

              {/* Explicit Lead Resolution Ladder (never fuzzy match on write) */}
              <div style={{ marginBottom: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                  2. Explicit Lead Resolution (<span className="mono">GET /v1/leads?query=...</span>)
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
                  SalesJack never fuzzy-matches leads on <span className="mono">POST /v1/quotes</span>. Resolve the exact{' '}
                  <span className="mono">company_crm.id</span> up front.
                </div>
                <div className="field-grid" style={{ marginBottom: 6 }}>
                  <div className="field">
                    <label htmlFor="qb-lead-search">Filter CRM leads</label>
                    <input
                      id="qb-lead-search"
                      className="input"
                      placeholder="Search name, city, or jobsite..."
                      value={leadSearchQuery}
                      onChange={(e) => setLeadSearchQuery(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="qb-lead-select">Resolved company_crm.id</label>
                    <select
                      id="qb-lead-select"
                      className="select"
                      value={leadId}
                      onChange={(e) => setLeadId(e.target.value)}
                    >
                      {leadSearchResults.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.city}, {l.state}) — {l.assignedRepName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Bound lead.id: <strong>{selectedLead.id}</strong> · {selectedLead.yard} Yard · {selectedLead.terms}
                </div>
              </div>
            </div>
          </div>

          {/* Preflight warnings */}
          {extraction.preflightWarnings.length > 0 && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <AlertTriangle size={15} color="#b45309" />
                  Pre-flight OpenAPI &amp; Inventory Checks ({extraction.preflightWarnings.length})
                </div>
              </div>
              <div className="card-body">
                {extraction.preflightWarnings.map((w, idx) => (
                  <div
                    key={`${w.code}-${idx}`}
                    className={`alert ${w.severity === 'info' ? 'alert-info' : 'alert-warning'}`}
                  >
                    <div>
                      <strong className="mono">{w.code}</strong>: {w.message}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Structured Extraction Table + Push to /v1/quotes */}
        <div>
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">3. Catalog-Resolved Quote Lines (Exact numeric(14,4))</div>
                <div className="card-subtitle">
                  Every quantity and price is computed via BigInt scaled arithmetic (x 10,000) and serialized as decimal strings.
                </div>
              </div>
              <span className="badge badge-neutral">
                Est. margin {extraction.grossMarginPct}%
              </span>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>SKU / Item</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Unit Sell</th>
                    <th className="text-right">Line Total</th>
                    <th>Resolution &amp; Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {extraction.lines.map((line) => (
                    <tr key={`${line.lineNumber}-${line.externalId}`}>
                      <td className="mono">{line.lineNumber}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{line.description}</div>
                        <div className="mono" style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                          {line.sku ? line.sku : 'UNMAPPED'} · {line.category}
                        </div>
                        {line.floatDriftAvoided && (
                          <div style={{ fontSize: 11, color: 'var(--blue)', marginTop: 2 }}>
                            Float avoided: JS gave <span className="mono">{line.floatDriftAvoided.naiveFloatString}</span> → exact{' '}
                            <span className="mono">{line.floatDriftAvoided.exactString}</span>
                          </div>
                        )}
                      </td>
                      <td className="text-right mono" style={{ whiteSpace: 'nowrap' }}>
                        {line.quantity} {line.unit}
                      </td>
                      <td className="text-right mono" style={{ whiteSpace: 'nowrap' }}>
                        {formatMoney(line.unitSellPrice)}
                      </td>
                      <td className="text-right mono" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {line.totalSellPrice ? formatMoney(line.totalSellPrice) : 'Review'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                          {line.resolutionSource === 'prior_lot_memory' && (
                            <span className="badge badge-blue">
                              <History size={11} /> Prior-lot memory
                            </span>
                          )}
                          {line.needsHumanReview && (
                            <span className="badge badge-red">Needs estimator pricing</span>
                          )}
                          {line.stockStatus === 'out_of_stock' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <span className="badge badge-amber">Out of stock</span>
                              {line.alternateSku && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    setSkuOverrides((prev) => ({
                                      ...prev,
                                      [line.lineNumber]: line.alternateSku!,
                                    }))
                                  }
                                >
                                  <RefreshCw size={11} />
                                  Swap → {line.alternateSku}
                                </button>
                              )}
                            </div>
                          )}
                          {line.stockStatus === 'special_order' && (
                            <span className="badge badge-amber">Special order</span>
                          )}
                          {line.stockStatus === 'low_stock' && (
                            <span className="badge badge-neutral">Low stock</span>
                          )}
                          {line.stockStatus === 'in_stock' && !line.needsHumanReview && (
                            <span className="badge badge-green">In stock</span>
                          )}
                          {line.citation && (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {line.citation}
                            </span>
                          )}
                          {line.stockNote && (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {line.stockNote}
                            </span>
                          )}
                          {line.needsHumanReview && (
                            <select
                              aria-label={`Assign SKU for line ${line.lineNumber}`}
                              className="select"
                              style={{ fontSize: 11.5, padding: '3px 6px' }}
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  setSkuOverrides((prev) => ({
                                    ...prev,
                                    [line.lineNumber]: e.target.value,
                                  }));
                                }
                              }}
                            >
                              <option value="">Map to catalog SKU…</option>
                              {HILLCREST_CATALOG.map((c) => (
                                <option key={c.sku} value={c.sku}>
                                  {c.sku} — {c.name} (${c.unitSellPrice}/{c.unit})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {extraction.lines.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                        No material lines parsed yet. Start lines with a quantity (e.g. &quot;48 pc 2x6 16ft spf&quot;) or upload a CSV.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Category reconciliation strip */}
            {extraction.categorySubtotals.length > 0 && (
              <div
                style={{
                  padding: '12px 16px',
                  background: 'var(--surface-muted)',
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div className="chip-row">
                  {extraction.categorySubtotals.map((c) => (
                    <span key={c.category} className="badge badge-neutral mono">
                      {c.category}: {formatMoney(c.sellTotal)} ({c.lineCount})
                    </span>
                  ))}
                </div>
                <div style={{ fontWeight: 700, fontSize: 14 }} className="num">
                  Reconciled sum: {formatMoney(extraction.totalSellPrice)}
                </div>
              </div>
            )}
          </div>

          {/* Push to /v1/quotes */}
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">4. Push to SalesJack External API (<span className="mono">POST /v1/quotes</span>)</div>
                <div className="card-subtitle">
                  Validates against the live OpenAPI 3.1.0 schema and writes transactionally to the in-browser sandbox store.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <select
                  aria-label="Target credential environment"
                  className="select"
                  style={{ width: 'auto', padding: '5px 8px', fontSize: 12 }}
                  value={pushEnv}
                  onChange={(e) => setPushEnv(e.target.value as 'sandbox' | 'live')}
                >
                  <option value="sandbox">sandbox key</option>
                  <option value="live">live key</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onPushQuote(extraction.payload, pushEnv)}
                >
                  <Send size={13} />
                  POST /v1/quotes
                </button>
              </div>
            </div>
            <div className="card-body">
              {lastPushResult && (
                <div
                  className={`alert ${lastPushResult.response.status < 300 ? 'alert-success' : 'alert-error'}`}
                  style={{ marginBottom: 12, justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CheckCircle2 size={15} />
                    <span>
                      <strong>HTTP {lastPushResult.response.status}</strong> ({lastPushResult.env} key) ·{' '}
                      <span className="mono">x-request-id: {lastPushResult.response.headers['x-request-id']}</span>
                    </span>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={onOpenSandbox}>
                    Inspect in Sandbox
                    <ArrowRight size={12} />
                  </button>
                </div>
              )}

              <pre className="code-block">{JSON.stringify(extraction.payload, null, 2)}</pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
