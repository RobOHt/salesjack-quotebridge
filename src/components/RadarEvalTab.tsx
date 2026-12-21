import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  RADAR_PERSONAS,
  RoleId,
  runRadarQuery,
  SUGGESTED_RADAR_QUERIES,
} from '../lib/radar-rbac';
import { EvalSuiteName, runGoldenEvalSuite } from '../lib/eval-harness';

export function RadarEvalTab() {
  const [roleId, setRoleId] = useState<RoleId>('rep_northside');
  const [queryText, setQueryText] = useState<string>(SUGGESTED_RADAR_QUERIES[0]);
  const [submittedQuery, setSubmittedQuery] = useState<string>(SUGGESTED_RADAR_QUERIES[0]);

  const [evalRunCount, setEvalRunCount] = useState<number>(1);
  const [suiteFilter, setSuiteFilter] = useState<'ALL' | EvalSuiteName>('ALL');

  const radarResult = useMemo(
    () => runRadarQuery(submittedQuery, roleId),
    [submittedQuery, roleId],
  );

  const evalReport = useMemo(
    () => runGoldenEvalSuite(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalRunCount],
  );

  const filteredCases = useMemo(
    () =>
      suiteFilter === 'ALL'
        ? evalReport.cases
        : evalReport.cases.filter((c) => c.suite === suiteFilter),
    [evalReport.cases, suiteFilter],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (queryText.trim()) {
      setSubmittedQuery(queryText.trim());
    }
  };

  return (
    <div>
      {/* Permission-Aware Radar Q&A */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div>
            <div className="card-title">
              <Lock size={15} color="#165b43" />
              Permission-Aware Radar Q&amp;A (Multi-Tenant &amp; Rep RBAC Enforced Pre-Retrieval)
            </div>
            <div className="card-subtitle">
              Unlike the 3 scripted prompts in demo.salesjack.com&apos;s Ask modal, type any dealer question or switch roles to verify zero cross-rep or margin leakage.
            </div>
          </div>
          <span className="badge badge-green">
            Scoped: {radarResult.scopedCounts.leadsVisible}/{radarResult.scopedCounts.leadsTotal} accounts
          </span>
        </div>

        <div className="card-body">
          {/* Role Switcher */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
              ACTIVE ROLE / PERMISSION BOUNDARY
            </div>
            <div className="chip-row">
              {RADAR_PERSONAS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`chip ${roleId === p.id ? 'active' : ''}`}
                  onClick={() => setRoleId(p.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <UserCheck size={12} />
                    <strong>{p.name}</strong>
                  </div>
                  <div style={{ fontSize: 11, opacity: 0.8 }}>{p.title}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Search bar */}
          <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <input
              aria-label="Ask SalesJack Radar"
              className="input"
              placeholder="Ask Radar about prior lots, active permits, cross-sell windows, past-due balances, or test an RBAC boundary..."
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" style={{ flexShrink: 0 }}>
              <Search size={14} />
              Ask Radar
            </button>
          </form>

          {/* Suggested queries */}
          <div className="chip-row" style={{ marginBottom: 14 }}>
            {SUGGESTED_RADAR_QUERIES.map((sq) => (
              <button
                key={sq}
                type="button"
                className={`chip ${submittedQuery === sq ? 'active' : ''}`}
                onClick={() => {
                  setQueryText(sq);
                  setSubmittedQuery(sq);
                }}
              >
                {sq}
              </button>
            ))}
          </div>

          {/* Answer + Policy Trace */}
          <div className="grid-2">
            <div
              className={`alert ${
                radarResult.policyDecision === 'blocked'
                  ? 'alert-error'
                  : radarResult.policyDecision === 'redacted'
                    ? 'alert-warning'
                    : 'alert-success'
              }`}
              style={{ flexDirection: 'column', gap: 10 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                  {radarResult.policyDecision === 'blocked' ? (
                    <ShieldAlert size={16} />
                  ) : (
                    <ShieldCheck size={16} />
                  )}
                  Decision: {radarResult.policyDecision.toUpperCase()}
                </div>
                <span className="mono" style={{ fontSize: 11.5 }}>
                  {radarResult.estimatedTokens} tokens · {radarResult.latencyMs} ms
                </span>
              </div>

              <div style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--text)' }}>
                {radarResult.answer}
              </div>

              {radarResult.citations.length > 0 && (
                <div style={{ width: '100%' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                    RECORDS CITED ({radarResult.citations.length})
                  </div>
                  <div className="chip-row">
                    {radarResult.citations.map((c) => (
                      <span key={`${c.recordType}-${c.recordId}`} className="badge badge-neutral mono">
                        {c.recordId} · {c.summary}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="card" style={{ marginTop: 0 }}>
              <div className="card-header">
                <div className="card-title">Server Policy Audit Trace (Admin Telemetry — Not Sent to Rep)</div>
              </div>
              <div className="card-body">
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {radarResult.policyTrace.map((line, idx) => (
                    <li key={idx} style={{ marginBottom: 5 }}>
                      {line}
                    </li>
                  ))}
                </ul>
                {radarResult.blockedEntities.length > 0 && (
                  <div style={{ marginTop: 10 }}>
                    <span className="badge badge-red">
                      Blocked cross-rep entities: {radarResult.blockedEntities.join(', ')}
                    </span>
                  </div>
                )}
                {radarResult.redactedFields.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <span className="badge badge-amber mono">
                      Redacted columns: {radarResult.redactedFields.join(', ')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 24-Case Golden Eval Harness */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">
              <ShieldCheck size={15} color="#165b43" />
              24-Case Golden Eval Harness (Naive Baseline vs Guarded QuoteBridge)
            </div>
            <div className="card-subtitle">
              The exact same deterministic eval suite verified by <span className="mono">npm test</span>, running live in the browser across extraction, OpenAPI numeric(14,4), BullMQ idempotency, and Radar RBAC.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setEvalRunCount((n) => n + 1)}
          >
            <Play size={13} />
            Re-run 24 Evals
          </button>
        </div>

        <div className="card-body">
          {/* Top eval KPIs */}
          <div className="kpi-grid">
            <div className="kpi-card warn">
              <div className="kpi-label">Naive Baseline Pass Rate</div>
              <div className="kpi-value num">
                {evalReport.naivePassed} / {evalReport.totalCases} ({evalReport.naiveRatePct}%)
              </div>
              <div className="kpi-sub">Float prices, non-idempotent POST, no pre-retrieval RBAC</div>
            </div>
            <div className="kpi-card good">
              <div className="kpi-label">Guarded QuoteBridge Pass Rate</div>
              <div className="kpi-value num">
                {evalReport.guardedPassed} / {evalReport.totalCases} ({evalReport.guardedRatePct}%)
              </div>
              <div className="kpi-sub">BigInt Decimal4, canonical keys, DLQ routing, RBAC gate</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Suite Runtime &amp; Latency Budget</div>
              <div className="kpi-value num">{evalReport.totalLatencyMs} ms</div>
              <div className="kpi-sub">
                Max case {evalReport.budgetCheck.maxCaseLatencyMs} ms (budget &lt; {evalReport.budgetCheck.targetBudgetMs} ms)
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Eval Run Cost</div>
              <div className="kpi-value num">$0.00</div>
              <div className="kpi-sub">Deterministic CI gate (0 flaky network calls)</div>
            </div>
          </div>

          {/* Suite breakdown bars */}
          <div className="grid-2-equal" style={{ marginBottom: 16 }}>
            {evalReport.suites.map((s) => (
              <div
                key={s.suite}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: '10px 12px',
                  background: 'var(--bg)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12.5 }}>
                  <strong>{s.suite}</strong>
                  <span className="mono">
                    Naive {s.naivePassed}/{s.total} → Guarded <strong>{s.guardedPassed}/{s.total}</strong>
                  </span>
                </div>
                <div style={{ display: 'grid', gap: 5 }}>
                  <div className="progress-track">
                    <div
                      className="progress-fill warn"
                      style={{ width: `${(s.naivePassed / s.total) * 100}%` }}
                    />
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill good"
                      style={{ width: `${(s.guardedPassed / s.total) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Filter chips */}
          <div className="chip-row" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={`chip ${suiteFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setSuiteFilter('ALL')}
            >
              All 24 cases
            </button>
            {evalReport.suites.map((s) => (
              <button
                key={s.suite}
                type="button"
                className={`chip ${suiteFilter === s.suite ? 'active' : ''}`}
                onClick={() => setSuiteFilter(s.suite)}
              >
                {s.suite} ({s.guardedPassed}/{s.total})
              </button>
            ))}
          </div>

          {/* Case table */}
          <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 8 }}>
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Case</th>
                  <th>Naive Baseline</th>
                  <th>Guarded QuoteBridge</th>
                  <th className="text-right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {filteredCases.map((c) => (
                  <tr key={c.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {c.id}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.suite}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                        {c.naivePass ? (
                          <CheckCircle2 size={14} color="#165b43" />
                        ) : (
                          <XCircle size={14} color="#b91c1c" />
                        )}
                        <span className={`badge ${c.naivePass ? 'badge-green' : 'badge-red'}`}>
                          {c.naivePass ? 'PASS' : 'FAIL'}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{c.naiveDetail}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                        {c.guardedPass ? (
                          <CheckCircle2 size={14} color="#165b43" />
                        ) : (
                          <XCircle size={14} color="#b91c1c" />
                        )}
                        <span className={`badge ${c.guardedPass ? 'badge-green' : 'badge-red'}`}>
                          {c.guardedPass ? 'PASS' : 'FAIL'}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{c.guardedDetail}</div>
                    </td>
                    <td className="text-right mono">{c.latencyMs.toFixed(1)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
