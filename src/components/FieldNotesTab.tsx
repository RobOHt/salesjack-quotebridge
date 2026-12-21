import { AlertTriangle, CheckCircle2, FileCode2, Info } from 'lucide-react';

export function FieldNotesTab() {
  return (
    <div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-header">
          <div>
            <div className="card-title">
              <FileCode2 size={15} color="#165b43" />
              Concrete Findings from Using SalesJack&apos;s Public Surfaces
            </div>
            <div className="card-subtitle">
              Notes gathered directly while walking through <span className="mono">demo.salesjack.com</span> and inspecting <span className="mono">api.salesjack.com/v1/openapi.json</span> on December 21, 2026.
            </div>
          </div>
        </div>

        <div className="card-body">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Surface</th>
                  <th>What I Observed</th>
                  <th>Why It Matters &amp; How QuoteBridge Addresses It</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    api.salesjack.com<br />/v1/openapi.json
                  </td>
                  <td>
                    <span className="badge badge-amber" style={{ marginBottom: 6 }}>Spec vs Regex Drift</span>
                    <div>
                      <span className="mono">SourceSystemInput</span> description specifies{' '}
                      <em>&quot;Lowercase letters, digits, underscore, and hyphen only&quot;</em>, while the schema regex is{' '}
                      <span className="mono">^[A-Za-z0-9_-]+$</span> (permitting uppercase letters).
                    </div>
                  </td>
                  <td>
                    If an estimator integration sends <span className="mono">&quot;PlanSwift&quot;</span> on Rev 1 and{' '}
                    <span className="mono">&quot;planswift&quot;</span> on Rev 2, case-sensitive{' '}
                    <span className="mono">(sourceSystem, externalId)</span> upserts silently duplicate the quote. QuoteBridge canonicalizes{' '}
                    <span className="mono">sourceSystem</span> to lowercase and includes a strict lowercase toggle in the sandbox.
                  </td>
                </tr>
                <tr>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    api.salesjack.com<br />/v1/* (Zero CORS)
                  </td>
                  <td>
                    <span className="badge badge-blue" style={{ marginBottom: 6 }}>Integrator DX Gap</span>
                    <div>
                      The OpenAPI spec intentionally sends no CORS headers so API keys never land in client JS, which also disables Swagger UI &quot;Try it out&quot;.
                    </div>
                  </td>
                  <td>
                    Integrators still hit real friction on <span className="mono">numeric(14,4)</span> string formatting, Z-only timestamps,{' '}
                    <span className="mono">sandbox_cannot_create_lead</span>, and query-string <span className="mono">externalId</span> transport (for Azure <span className="mono">%2F</span> decoding). Tab 2 lets integrators exercise every rule locally and export production <span className="mono">curl</span>.
                  </td>
                </tr>
                <tr>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    demo.salesjack.com<br />Order → Upload a list
                  </td>
                  <td>
                    <span className="badge badge-green" style={{ marginBottom: 6 }}>Core Workflow Opportunity</span>
                    <div>
                      Clicking <em>&quot;Upload a list instead&quot;</em> stubs <span className="mono">framing-list.jpg</span> with the note{' '}
                      <em>&quot;Dan builds the order from this.&quot;</em> Meanwhile, <span className="mono">Ask ⌘K</span> already demonstrates prior-lot lookup (<span className="mono">INV-11790</span> → <span className="mono">Simpson LUS28</span> for unresolved hanger line on <span className="mono">RQ-0412</span>).
                    </div>
                  </td>
                  <td>
                    Tab 1 turns messy contractor lists, PlanSwift CSVs, and Marvin window quote emails into structured, stock-checked, exact-decimal <span className="mono">/v1/quotes</span> drafts automatically while gating unmapped custom items for estimator sign-off.
                  </td>
                </tr>
                <tr>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    demo.salesjack.com<br />Contractor &amp; Dealer AR
                  </td>
                  <td>
                    <span className="badge badge-neutral" style={{ marginBottom: 6 }}>Minor Demo Rough Edges</span>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                      <li>
                        Console logs unresolved <span className="mono">[dc-runtime] Root: &#123;&#123; st.label / st.when / st.detail &#125;&#125;</span> warnings on load.
                      </li>
                      <li>
                        <strong>Halstead Remodel</strong> shows Next delivery <em>Thu Aug 27</em> on the Jobs table, but <em>Nothing scheduled</em> on the detail screen.
                      </li>
                      <li>
                        <strong>Q-4412</strong> is labeled <em>Trim and door package</em> in the job list, while opening it displays Framing Lumber / LVL / Sheathing whose 5 framing lines sum to $4,620.32 under a $7,412.00 category header.
                      </li>
                      <li>
                        <strong>Birch Lane Remodeling</strong> under Dealer AR displays Apex Residential&apos;s contacts (<span className="mono">maya@apexresidential.com</span>) and aging labels read <em>&quot;1 accounts&quot;</em>.
                      </li>
                    </ul>
                  </td>
                  <td>
                    QuoteBridge verifies exact <span className="mono">BigInt</span> line-sum-to-category-to-quote reconciliation on every edit so line tables and headers can never drift out of sync.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Scope and Limits */}
      <div className="grid-2-equal">
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <CheckCircle2 size={15} color="#165b43" />
              What This Prototype Covers
            </div>
          </div>
          <div className="card-body">
            <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 13 }}>
              <li style={{ marginBottom: 6 }}>
                Deterministic messy takeoff / CSV / Marvin email extraction into Hillcrest Lumber SKUs, prior-lot invoice resolution, and out-of-stock alternate swaps.
              </li>
              <li style={{ marginBottom: 6 }}>
                Pure BigInt <span className="mono">numeric(14,4)</span> fixed-point arithmetic matching SalesJack&apos;s wire contract with zero IEEE-754 float round-tripping.
              </li>
              <li style={{ marginBottom: 6 }}>
                Spec-faithful in-browser External API v1.0.0 runtime, copyable production <span className="mono">curl</span>, and BullMQ failure/idempotency simulator.
              </li>
              <li>
                Role-scoped Radar Q&amp;A and a 24-case golden eval suite runnable both in-browser and in CI via <span className="mono">npm test</span>.
              </li>
            </ul>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Info size={15} color="#1d4ed8" />
              What This Prototype Does Not Replace
            </div>
          </div>
          <div className="card-body">
            <div className="alert alert-warning" style={{ marginBottom: 10 }}>
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                This covers the deterministic extraction, API validation, queue semantics, and eval harness layer — the real hard engineering lives inside SalesJack&apos;s production stack.
              </div>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 13 }}>
              <li style={{ marginBottom: 6 }}>
                Live OCR / vision extraction over handwritten lumberyard yard-tickets and multi-page architectural PDF takeoffs.
              </li>
              <li style={{ marginBottom: 6 }}>
                Production multi-tenant PostgreSQL migrations, Better Auth 2FA / impersonation, and Airbyte / Azure SFTP ERP connectors (Epicor BisTrack, ECI Spruce, DMSi Agility) across 800k+ SKU catalogs.
              </li>
              <li>
                Live LLM tool-calling over real customer ERP books and municipal permit feeds across 50 states.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
