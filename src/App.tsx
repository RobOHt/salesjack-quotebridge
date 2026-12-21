import { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Server,
  ShieldCheck,
  ClipboardList,
  RotateCcw,
} from 'lucide-react';
import {
  DEMO_API_KEYS,
  QuoteUpsertRequest,
  SalesJackApiSandbox,
  SandboxApiResponse,
} from './lib/openapi-sandbox';
import { TakeoffPipelineTab } from './components/TakeoffPipelineTab';
import { OpenApiSandboxTab } from './components/OpenApiSandboxTab';
import { RadarEvalTab } from './components/RadarEvalTab';
import { FieldNotesTab } from './components/FieldNotesTab';

type TabId = 'pipeline' | 'sandbox' | 'radar' | 'notes';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('pipeline');
  const [sandboxVersion, setSandboxVersion] = useState(0);
  const [strictLowercase, setStrictLowercase] = useState(false);
  const [lastPushResult, setLastPushResult] = useState<{
    payload: QuoteUpsertRequest;
    response: SandboxApiResponse;
    env: 'sandbox' | 'live';
  } | null>(null);

  const sandbox = useMemo(() => new SalesJackApiSandbox(), []);

  const handleToggleStrictLowercase = (enabled: boolean) => {
    setStrictLowercase(enabled);
    sandbox.setEnforceLowercaseSourceSystem(enabled);
    setSandboxVersion((v) => v + 1);
  };

  const handlePushFromPipeline = (payload: QuoteUpsertRequest, env: 'sandbox' | 'live') => {
    const token = env === 'live' ? DEMO_API_KEYS.live.token : DEMO_API_KEYS.sandbox.token;
    const response = sandbox.request('POST', '/v1/quotes', `Bearer ${token}`, payload);
    setLastPushResult({ payload, response, env });
    setSandboxVersion((v) => v + 1);
    return response;
  };

  const handleResetDemo = () => {
    sandbox.reset();
    sandbox.setEnforceLowercaseSourceSystem(strictLowercase);
    setLastPushResult(null);
    setSandboxVersion((v) => v + 1);
  };

  const storedQuoteCount = useMemo(
    () => sandbox.getAllQuotes().length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sandbox, sandboxVersion],
  );

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              SJ
            </div>
            <div>
              <div className="brand-title">
                SalesJack QuoteBridge
                <span className="badge badge-green">External API v1.0.0</span>
              </div>
              <div className="brand-sub">
                Hillcrest Lumber · Messy Takeoff → <span className="mono">/v1/quotes</span>, BullMQ Idempotency &amp; Radar RBAC Evals
              </div>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Workbench sections">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'pipeline' ? 'active' : ''}`}
              onClick={() => setActiveTab('pipeline')}
            >
              <FileSpreadsheet size={15} />
              Takeoff → /v1/quotes
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'sandbox' ? 'active' : ''}`}
              onClick={() => setActiveTab('sandbox')}
            >
              <Server size={15} />
              OpenAPI Sandbox &amp; BullMQ
              {storedQuoteCount > 0 && (
                <span className="badge badge-green" style={{ padding: '0 6px', fontSize: 11 }}>
                  {storedQuoteCount}
                </span>
              )}
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'radar' ? 'active' : ''}`}
              onClick={() => setActiveTab('radar')}
            >
              <ShieldCheck size={15} />
              Radar RBAC &amp; Evals
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'notes' ? 'active' : ''}`}
              onClick={() => setActiveTab('notes')}
            >
              <ClipboardList size={15} />
              Field Notes
            </button>
          </nav>

          <div className="topbar-meta">
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleResetDemo}
              title="Reset in-memory sandbox quotes and request logs"
            >
              <RotateCcw size={13} />
              Reset
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        {activeTab === 'pipeline' && (
          <TakeoffPipelineTab
            sandbox={sandbox}
            onPushQuote={handlePushFromPipeline}
            onOpenSandbox={() => setActiveTab('sandbox')}
            lastPushResult={lastPushResult}
          />
        )}

        {activeTab === 'sandbox' && (
          <OpenApiSandboxTab
            sandbox={sandbox}
            sandboxVersion={sandboxVersion}
            onSandboxMutated={() => setSandboxVersion((v) => v + 1)}
            strictLowercase={strictLowercase}
            onToggleStrictLowercase={handleToggleStrictLowercase}
            initialPayload={lastPushResult?.payload ?? null}
          />
        )}

        {activeTab === 'radar' && <RadarEvalTab />}

        {activeTab === 'notes' && <FieldNotesTab />}

        <footer className="footer">
          <div>
            Independent engineering prototype built by Robin Zhong against SalesJack&apos;s public{' '}
            <a href="https://demo.salesjack.com/" target="_blank" rel="noreferrer">
              demo.salesjack.com
            </a>{' '}
            and{' '}
            <a href="https://api.salesjack.com/v1/openapi.json" target="_blank" rel="noreferrer">
              api.salesjack.com/v1/openapi.json
            </a>
            . Not affiliated with SalesJack, Inc.
          </div>
          <div>
            <a href="https://github.com/RobOHt/salesjack-quotebridge" target="_blank" rel="noreferrer">
              github.com/RobOHt/salesjack-quotebridge
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
}
