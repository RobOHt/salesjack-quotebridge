/**
 * Spec-faithful in-browser SalesJack External API v1.0.0 runtime,
 * derived directly from https://api.salesjack.com/v1/openapi.json.
 *
 * Solves the zero-CORS "Try it out" gap documented in the spec while
 * enforcing every validation rule: Bearer sjk_<env>_<key_id>_<secret>,
 * scope checks, numeric(14,4) DecimalString, strict Z-only ISO-8601,
 * no fuzzy lead matching on write, 422 sandbox_cannot_create_lead,
 * transactional (sourceSystem, externalId) upserts, and line.externalId reconciliation.
 */

import { isValidDecimalString } from './decimal';
import { CRM_LEADS, CrmLead } from './catalog';

export type ApiEnvironment = 'sandbox' | 'live';
export type ApiScope = 'quotes:write' | 'quotes:read' | 'leads:read' | 'leads:write';
export type ExternalQuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired' | 'void';

export interface QuoteLineInput {
  externalId?: string;
  lineNumber?: number;
  sku?: string;
  description?: string;
  quantity?: string;
  unit?: string;
  unitSellPrice?: string;
  totalSellPrice?: string;
  unitCostPrice?: string;
  totalCostPrice?: string;
  category?: string;
}

export interface QuoteLine extends QuoteLineInput {
  id: string;
}

export interface LeadCreateInput {
  name: string;
  address1?: string;
  address2?: string;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
  email?: string;
  phone?: string;
}

export type LeadRef =
  | { id: string }
  | { externalId: string; create?: LeadCreateInput };

export interface QuoteUpsertRequest {
  externalId: string;
  sourceSystem: string;
  lead: LeadRef;
  quoteNumber?: string;
  status?: ExternalQuoteStatus;
  currency?: string;
  quotedAt?: string;
  expiresAt?: string;
  totalSellPrice?: string;
  totalCostPrice?: string;
  assignedRep?: { email: string };
  url?: string;
  lines?: QuoteLineInput[];
}

export interface QuoteRecord {
  id: string;
  leadId: string;
  sourceSystem: string;
  externalId: string;
  quoteNumber: string | null;
  status: ExternalQuoteStatus;
  currency: string;
  quotedAt: string | null;
  expiresAt: string | null;
  totalSellPrice: string | null;
  totalCostPrice: string | null;
  assignedRepEmail: string | null;
  url: string;
  isSandbox: boolean;
  lines: QuoteLine[];
  createdAt: string;
  updatedAt: string;
  voidedAt?: string | null;
}

export interface ApiRequestLogEntry {
  requestId: string;
  method: string;
  path: string;
  statusCode: number;
  errorCode: string | null;
  latencyMs: number;
  createdAt: string;
}

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    field?: string;
    requestId: string;
  };
}

export interface SandboxApiResponse<T = unknown> {
  status: number;
  headers: Record<string, string>;
  body: T | ErrorEnvelope;
}

export interface ApiKeyConfig {
  token: string;
  orgName: string;
  environment: ApiEnvironment;
  scopes: ApiScope[];
}

export const DEMO_API_KEYS: Record<'sandbox' | 'live' | 'readonly', ApiKeyConfig> = {
  sandbox: {
    token: 'sjk_sandbox_k9a2f1_9f4b8c1d7e2a6035',
    orgName: 'Hillcrest Lumber',
    environment: 'sandbox',
    scopes: ['quotes:write', 'quotes:read', 'leads:read', 'leads:write'],
  },
  live: {
    token: 'sjk_live_m4c8d0_7c3e9a5b1f0d8241',
    orgName: 'Hillcrest Lumber',
    environment: 'live',
    scopes: ['quotes:write', 'quotes:read', 'leads:read', 'leads:write'],
  },
  readonly: {
    token: 'sjk_sandbox_r0only_2a1b3c4d5e6f7089',
    orgName: 'Hillcrest Lumber',
    environment: 'sandbox',
    scopes: ['quotes:read', 'leads:read'],
  },
};

// Exact patterns taken from https://api.salesjack.com/v1/openapi.json
export const SOURCE_SYSTEM_REGEX = /^[A-Za-z0-9_-]+$/;
export const SOURCE_SYSTEM_STRICT_LOWERCASE_REGEX = /^[a-z0-9_-]+$/;
export const EXTERNAL_ID_REGEX = /^[\x20-\x7E]+$/;
export const UTC_ISO_DATETIME_REGEX =
  /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z))$/;
export const EMAIL_REGEX =
  /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;
export const VALID_STATUSES: ReadonlySet<string> = new Set([
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'void',
]);

const ACTIVE_REPS = new Set([
  'dan.miller@hillcrestlumber.com',
  'priya.natarajan@hillcrestlumber.com',
  'jordan.reyes@hillcrestlumber.com',
]);

export interface SandboxOptions {
  enforceLowercaseSourceSystem?: boolean;
  clockIso?: () => string;
}

export class SalesJackApiSandbox {
  private leads: Map<string, CrmLead> = new Map();
  private leadBindings: Map<string, string> = new Map(); // `${sourceSystem}::${externalId}` -> leadId
  private quotesById: Map<string, QuoteRecord> = new Map();
  private quoteKeyIndex: Map<string, string> = new Map(); // `${env}::${sourceSystem}::${externalId}` -> quoteId
  private requestsLog: ApiRequestLogEntry[] = [];
  private seq = 1000;
  private enforceLowercaseSourceSystem: boolean;
  private clockIso: () => string;

  constructor(options: SandboxOptions = {}) {
    this.enforceLowercaseSourceSystem = options.enforceLowercaseSourceSystem ?? false;
    this.clockIso = options.clockIso ?? (() => new Date().toISOString());
    this.reset();
  }

  setEnforceLowercaseSourceSystem(enabled: boolean): void {
    this.enforceLowercaseSourceSystem = enabled;
  }

  reset(): void {
    this.leads.clear();
    this.leadBindings.clear();
    this.quotesById.clear();
    this.quoteKeyIndex.clear();
    this.requestsLog = [];
    this.seq = 1000;

    for (const lead of CRM_LEADS) {
      const cloned: CrmLead = JSON.parse(JSON.stringify(lead));
      this.leads.set(cloned.id, cloned);
      for (const b of cloned.externalBindings) {
        this.leadBindings.set(`${b.sourceSystem}::${b.externalId}`, cloned.id);
      }
    }
  }

  private nextUuid(prefix: string): string {
    this.seq += 1;
    const hex = this.seq.toString(16).padStart(12, '0');
    return `${prefix}-4000-8000-${hex.slice(0, 4)}-${hex}`;
  }

  private authenticate(authHeader?: string): ApiKeyConfig | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice('Bearer '.length).trim();
    return Object.values(DEMO_API_KEYS).find((k) => k.token === token) ?? null;
  }

  private respond<T>(
    method: string,
    path: string,
    status: number,
    body: T | ErrorEnvelope,
    requestId: string,
    recordLog = true,
  ): SandboxApiResponse<T> {
    const errorCode =
      status >= 400 && typeof body === 'object' && body !== null && 'error' in body
        ? (body as ErrorEnvelope).error.code
        : null;
    if (recordLog) {
      this.requestsLog.unshift({
        requestId,
        method,
        path,
        statusCode: status,
        errorCode,
        latencyMs: 14 + (this.seq % 28),
        createdAt: this.clockIso(),
      });
      if (this.requestsLog.length > 50) this.requestsLog.pop();
    }
    // Deliberately emits NO Access-Control-Allow-Origin header, matching production OpenAPI spec
    return {
      status,
      headers: {
        'content-type': 'application/json',
        'x-request-id': requestId,
      },
      body,
    };
  }

  private err(
    method: string,
    path: string,
    status: number,
    code: string,
    message: string,
    requestId: string,
    field?: string,
    recordLog = true,
  ): SandboxApiResponse {
    return this.respond(
      method,
      path,
      status,
      {
        error: {
          code,
          message,
          ...(field ? { field } : {}),
          requestId,
        },
      },
      requestId,
      recordLog,
    );
  }

  request(
    method: 'GET' | 'POST' | 'PATCH',
    rawPath: string,
    authHeader?: string,
    rawBody?: unknown,
  ): SandboxApiResponse {
    const requestId = this.nextUuid('req10000');
    const [pathOnly, queryString = ''] = rawPath.split('?');
    const query = new URLSearchParams(queryString);

    const key = this.authenticate(authHeader);
    if (!key) {
      return this.err(
        method,
        pathOnly,
        401,
        'invalid_credential',
        'The Authorization bearer token is missing, malformed, or not a valid SalesJack API credential. Send `Authorization: Bearer sjk_<env>_<keyId>_<secret>`.',
        requestId,
        undefined,
        false,
      );
    }

    // GET /v1/ping
    if (method === 'GET' && pathOnly === '/v1/ping') {
      return this.respond(
        method,
        pathOnly,
        200,
        {
          orgName: key.orgName,
          environment: key.environment,
          scopes: key.scopes,
        },
        requestId,
      );
    }

    // GET /v1/requests
    if (method === 'GET' && pathOnly === '/v1/requests') {
      return this.respond(method, pathOnly, 200, [...this.requestsLog], requestId, false);
    }

    // GET /v1/leads
    if (method === 'GET' && pathOnly === '/v1/leads') {
      if (!key.scopes.includes('leads:read')) {
        return this.err(method, pathOnly, 403, 'insufficient_scope', 'Credential lacks required scope: leads:read', requestId);
      }
      const q = (query.get('query') || '').trim();
      if (!q || q.length > 255) {
        return this.err(method, pathOnly, 422, 'invalid_query', 'Query parameter `query` must be 1..255 characters.', requestId, 'query');
      }
      const needle = q.toLowerCase();
      const matches = Array.from(this.leads.values())
        .filter(
          (l) =>
            l.name.toLowerCase().includes(needle) ||
            l.address1.toLowerCase().includes(needle) ||
            l.city.toLowerCase().includes(needle) ||
            l.activeJobs.some(
              (j) => j.name.toLowerCase().includes(needle) || j.address.toLowerCase().includes(needle),
            ),
        )
        .map((l) => ({
          id: l.id,
          name: l.name,
          city: l.city,
          state: l.state,
        }));
      return this.respond(method, pathOnly, 200, { items: matches, nextCursor: null }, requestId);
    }

    // POST /v1/leads
    if (method === 'POST' && pathOnly === '/v1/leads') {
      if (!key.scopes.includes('leads:write')) {
        return this.err(method, pathOnly, 403, 'insufficient_scope', 'Credential lacks required scope: leads:write', requestId);
      }
      const body = rawBody as Record<string, unknown> | null;
      if (!body || typeof body !== 'object') {
        return this.err(method, pathOnly, 422, 'invalid_body', 'Request body must be a JSON object.', requestId);
      }
      const ssErr = this.validateSourceSystem(body.sourceSystem);
      if (ssErr) return this.err(method, pathOnly, 422, ssErr.code, ssErr.message, requestId, 'sourceSystem');
      const extErr = this.validateExternalId(body.externalId);
      if (extErr) return this.err(method, pathOnly, 422, extErr.code, extErr.message, requestId, 'externalId');

      const create = body.create as LeadCreateInput | undefined;
      if (!create || typeof create !== 'object' || typeof create.name !== 'string' || !create.name.trim()) {
        return this.err(method, pathOnly, 422, 'invalid_field', '`create.name` is required (1..255 characters).', requestId, 'create.name');
      }

      const bindingKey = `${body.sourceSystem as string}::${body.externalId as string}`;
      const existingId = this.leadBindings.get(bindingKey);
      if (existingId) {
        const existing = this.leads.get(existingId)!;
        return this.respond(
          method,
          pathOnly,
          200,
          { id: existing.id, externalId: body.externalId, name: existing.name, created: false },
          requestId,
        );
      }
      if (key.environment === 'sandbox') {
        return this.err(
          method,
          pathOnly,
          422,
          'sandbox_cannot_create_lead',
          'Sandbox credentials may only resolve an existing SalesJack lead id or an already-bound externalId; minting new CRM leads requires a live credential.',
          requestId,
          'externalId',
        );
      }
      const newId = this.nextUuid('lead0000');
      const minted: CrmLead = {
        id: newId,
        name: create.name.trim(),
        address1: create.address1 ?? '',
        city: create.city ?? '',
        state: create.state ?? '',
        postcode: create.postcode ?? '',
        yard: 'Northside',
        assignedRepEmail: 'dan.miller@hillcrestlumber.com',
        assignedRepName: 'Dan Miller',
        terms: 'Net 30',
        creditLimit: '100000.00',
        pastDueBalance: '0.00',
        activeJobs: [],
        externalBindings: [{ sourceSystem: body.sourceSystem as string, externalId: body.externalId as string }],
      };
      this.leads.set(newId, minted);
      this.leadBindings.set(bindingKey, newId);
      return this.respond(
        method,
        pathOnly,
        201,
        { id: newId, externalId: body.externalId, name: minted.name, created: true },
        requestId,
      );
    }

    // POST /v1/quotes
    if (method === 'POST' && pathOnly === '/v1/quotes') {
      if (!key.scopes.includes('quotes:write')) {
        return this.err(method, pathOnly, 403, 'insufficient_scope', 'Credential lacks required scope: quotes:write', requestId);
      }
      return this.handleUpsertQuote(key, rawBody, requestId);
    }

    // GET /v1/quotes
    if (method === 'GET' && pathOnly === '/v1/quotes') {
      if (!key.scopes.includes('quotes:read')) {
        return this.err(method, pathOnly, 403, 'insufficient_scope', 'Credential lacks required scope: quotes:read', requestId);
      }
      const leadId = query.get('leadId');
      const sourceSystem = query.get('sourceSystem');
      const externalId = query.get('externalId');
      if (externalId && !sourceSystem) {
        return this.err(
          method,
          pathOnly,
          422,
          'source_system_required',
          'Filtering by `externalId` requires `sourceSystem`.',
          requestId,
          'sourceSystem',
        );
      }
      const isSandbox = key.environment === 'sandbox';
      const list = Array.from(this.quotesById.values()).filter((q) => {
        if (q.isSandbox !== isSandbox) return false;
        if (leadId && q.leadId !== leadId) return false;
        if (sourceSystem && q.sourceSystem !== sourceSystem) return false;
        if (externalId && q.externalId !== externalId) return false;
        return true;
      });
      return this.respond(method, pathOnly, 200, list, requestId);
    }

    // POST /v1/quotes/{id}/void
    const voidMatch = /^\/v1\/quotes\/([^/]+)\/void$/.exec(pathOnly);
    if (method === 'POST' && voidMatch) {
      if (!key.scopes.includes('quotes:write')) {
        return this.err(method, pathOnly, 403, 'insufficient_scope', 'Credential lacks required scope: quotes:write', requestId);
      }
      const quote = this.quotesById.get(voidMatch[1]);
      if (!quote || quote.isSandbox !== (key.environment === 'sandbox')) {
        return this.err(method, pathOnly, 404, 'not_found', 'No such quote in this organization/environment.', requestId);
      }
      quote.status = 'void';
      quote.voidedAt = this.clockIso();
      quote.updatedAt = quote.voidedAt;
      return this.respond(
        method,
        pathOnly,
        200,
        {
          id: quote.id,
          leadId: quote.leadId,
          status: quote.status,
          lineCount: quote.lines.length,
          url: quote.url,
        },
        requestId,
      );
    }

    // GET /v1/quotes/{id} and PATCH /v1/quotes/{id}
    const idMatch = /^\/v1\/quotes\/([^/]+)$/.exec(pathOnly);
    if (idMatch && (method === 'GET' || method === 'PATCH')) {
      const quoteId = idMatch[1];
      if (method === 'GET') {
        if (!key.scopes.includes('quotes:read')) {
          return this.err(method, pathOnly, 403, 'insufficient_scope', 'Credential lacks required scope: quotes:read', requestId);
        }
        const quote = this.quotesById.get(quoteId);
        if (!quote || quote.isSandbox !== (key.environment === 'sandbox')) {
          return this.err(method, pathOnly, 404, 'not_found', 'No such quote in this organization/environment.', requestId);
        }
        return this.respond(method, pathOnly, 200, quote, requestId);
      }
      if (!key.scopes.includes('quotes:write')) {
        return this.err(method, pathOnly, 403, 'insufficient_scope', 'Credential lacks required scope: quotes:write', requestId);
      }
      const quote = this.quotesById.get(quoteId);
      if (!quote || quote.isSandbox !== (key.environment === 'sandbox')) {
        return this.err(method, pathOnly, 404, 'not_found', 'No such quote in this organization/environment.', requestId);
      }
      const patch = rawBody as Record<string, unknown> | null;
      if (!patch || typeof patch !== 'object') {
        return this.err(method, pathOnly, 422, 'invalid_body', 'PATCH body must be a JSON object.', requestId);
      }
      const allowedKeys = new Set(['status', 'expiresAt']);
      for (const k of Object.keys(patch)) {
        if (!allowedKeys.has(k)) {
          return this.err(
            method,
            pathOnly,
            422,
            'additional_property_not_allowed',
            `PATCH /v1/quotes/{id} is status-only ({ status, expiresAt? }); field "${k}" is not allowed. Use POST /v1/quotes for full replacement.`,
            requestId,
            k,
          );
        }
      }
      if (typeof patch.status !== 'string' || !VALID_STATUSES.has(patch.status)) {
        return this.err(method, pathOnly, 422, 'invalid_status', 'Invalid quote status.', requestId, 'status');
      }
      if (patch.expiresAt !== undefined) {
        if (typeof patch.expiresAt !== 'string' || !UTC_ISO_DATETIME_REGEX.test(patch.expiresAt)) {
          return this.err(
            method,
            pathOnly,
            422,
            'invalid_timestamp',
            'expiresAt must be an ISO-8601 UTC timestamp ending in Z (offsets like -05:00 are rejected by openapi.json).',
            requestId,
            'expiresAt',
          );
        }
        quote.expiresAt = patch.expiresAt;
      }
      quote.status = patch.status as ExternalQuoteStatus;
      quote.updatedAt = this.clockIso();
      return this.respond(
        method,
        pathOnly,
        200,
        {
          id: quote.id,
          leadId: quote.leadId,
          status: quote.status,
          lineCount: quote.lines.length,
          url: quote.url,
        },
        requestId,
      );
    }

    return this.err(
      method,
      pathOnly,
      404,
      'not_found',
      'No such endpoint on the SalesJack external API. See GET /v1/openapi.json for the routes this deploy serves.',
      requestId,
    );
  }

  private validateSourceSystem(val: unknown): { code: string; message: string } | null {
    if (typeof val !== 'string' || val.length < 1 || val.length > 64) {
      return { code: 'invalid_source_system', message: '`sourceSystem` must be a string of 1..64 characters.' };
    }
    if (this.enforceLowercaseSourceSystem) {
      if (!SOURCE_SYSTEM_STRICT_LOWERCASE_REGEX.test(val)) {
        return {
          code: 'source_system_uppercase_rejected',
          message: `Strict lowercase guard enabled: "${val}" contains uppercase or invalid characters. Normalize to "${val.toLowerCase()}" to prevent case-split duplicate quotes.`,
        };
      }
    } else if (!SOURCE_SYSTEM_REGEX.test(val)) {
      return {
        code: 'invalid_source_system',
        message: '`sourceSystem` must match ^[A-Za-z0-9_-]+$.',
      };
    }
    return null;
  }

  private validateExternalId(val: unknown): { code: string; message: string } | null {
    if (typeof val !== 'string' || val.length < 1 || val.length > 255 || !EXTERNAL_ID_REGEX.test(val)) {
      return {
        code: 'invalid_external_id',
        message: '`externalId` must be 1..255 printable ASCII characters (^[\\x20-\\x7E]+$).',
      };
    }
    return null;
  }

  private handleUpsertQuote(
    key: ApiKeyConfig,
    rawBody: unknown,
    requestId: string,
  ): SandboxApiResponse {
    const pathOnly = '/v1/quotes';
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return this.err('POST', pathOnly, 422, 'invalid_body', 'Request body must be a JSON object.', requestId);
    }
    const body = rawBody as Record<string, unknown>;

    const allowedRootKeys = new Set([
      'externalId',
      'sourceSystem',
      'lead',
      'quoteNumber',
      'status',
      'currency',
      'quotedAt',
      'expiresAt',
      'totalSellPrice',
      'totalCostPrice',
      'assignedRep',
      'url',
      'lines',
    ]);
    for (const k of Object.keys(body)) {
      if (!allowedRootKeys.has(k)) {
        return this.err('POST', pathOnly, 422, 'additional_property_not_allowed', `Unexpected top-level field "${k}".`, requestId, k);
      }
    }

    const ssErr = this.validateSourceSystem(body.sourceSystem);
    if (ssErr) return this.err('POST', pathOnly, 422, ssErr.code, ssErr.message, requestId, 'sourceSystem');

    const extErr = this.validateExternalId(body.externalId);
    if (extErr) return this.err('POST', pathOnly, 422, extErr.code, extErr.message, requestId, 'externalId');

    const sourceSystem = body.sourceSystem as string;
    const externalId = body.externalId as string;

    // Validate status
    const status = (body.status ?? 'draft') as string;
    if (typeof status !== 'string' || !VALID_STATUSES.has(status)) {
      return this.err('POST', pathOnly, 422, 'invalid_status', `Unsupported quote status "${String(status)}".`, requestId, 'status');
    }

    // Validate currency
    const currency = (body.currency ?? 'USD') as string;
    if (typeof currency !== 'string' || currency.length !== 3) {
      return this.err('POST', pathOnly, 422, 'invalid_currency', '`currency` must be a 3-letter ISO 4217 code.', requestId, 'currency');
    }

    // Strict UTC Z-only timestamps
    for (const tf of ['quotedAt', 'expiresAt'] as const) {
      if (body[tf] !== undefined && body[tf] !== null) {
        if (typeof body[tf] !== 'string' || !UTC_ISO_DATETIME_REGEX.test(body[tf] as string)) {
          return this.err(
            'POST',
            pathOnly,
            422,
            'invalid_timestamp',
            `${tf} must be an ISO-8601 UTC timestamp ending with "Z" (received "${String(body[tf])}").`,
            requestId,
            tf,
          );
        }
      }
    }

    // Validate top-level DecimalStrings (strictly string, NEVER JSON number)
    for (const df of ['totalSellPrice', 'totalCostPrice'] as const) {
      if (body[df] !== undefined && body[df] !== null) {
        if (!isValidDecimalString(body[df])) {
          return this.err(
            'POST',
            pathOnly,
            422,
            'invalid_decimal_string',
            `${df} must be a decimal string matching numeric(14,4) (received ${typeof body[df]} ${JSON.stringify(body[df])}). Never send JSON numbers.`,
            requestId,
            df,
          );
        }
      }
    }

    // Validate assignedRep
    let resolvedRepEmail: string | null = null;
    if (body.assignedRep !== undefined) {
      const repObj = body.assignedRep as Record<string, unknown> | null;
      if (!repObj || typeof repObj !== 'object' || typeof repObj.email !== 'string' || !EMAIL_REGEX.test(repObj.email)) {
        return this.err('POST', pathOnly, 422, 'invalid_email', '`assignedRep.email` must be a valid email address.', requestId, 'assignedRep.email');
      }
      resolvedRepEmail = ACTIVE_REPS.has(repObj.email.toLowerCase()) ? repObj.email.toLowerCase() : null;
    }

    // Validate lines
    const rawLines = body.lines ?? [];
    if (!Array.isArray(rawLines) || rawLines.length > 2000) {
      return this.err('POST', pathOnly, 422, 'invalid_lines', '`lines` must be an array of at most 2,000 items.', requestId, 'lines');
    }
    const lineDecimalFields = ['quantity', 'unitSellPrice', 'totalSellPrice', 'unitCostPrice', 'totalCostPrice'] as const;
    const allowedLineKeys = new Set([
      'externalId',
      'lineNumber',
      'sku',
      'description',
      'quantity',
      'unit',
      'unitSellPrice',
      'totalSellPrice',
      'unitCostPrice',
      'totalCostPrice',
      'category',
    ]);
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i] as Record<string, unknown>;
      if (!line || typeof line !== 'object' || Array.isArray(line)) {
        return this.err('POST', pathOnly, 422, 'invalid_line', `lines[${i}] must be an object.`, requestId, `lines[${i}]`);
      }
      for (const k of Object.keys(line)) {
        if (!allowedLineKeys.has(k)) {
          return this.err('POST', pathOnly, 422, 'additional_property_not_allowed', `Unexpected field "${k}" on lines[${i}].`, requestId, `lines[${i}].${k}`);
        }
      }
      for (const df of lineDecimalFields) {
        if (line[df] !== undefined && line[df] !== null && !isValidDecimalString(line[df])) {
          return this.err(
            'POST',
            pathOnly,
            422,
            'invalid_decimal_string',
            `lines[${i}].${df} must be a numeric(14,4) decimal STRING, never a JSON number (received ${typeof line[df]} ${JSON.stringify(line[df])}).`,
            requestId,
            `lines[${i}].${df}`,
          );
        }
      }
    }

    // Validate LeadRef — NEVER fuzzy-matched on write!
    const leadRef = body.lead as Record<string, unknown> | null;
    if (!leadRef || typeof leadRef !== 'object' || Array.isArray(leadRef)) {
      return this.err('POST', pathOnly, 422, 'invalid_lead_ref', '`lead` must be { id } or { externalId, create? }.', requestId, 'lead');
    }
    if ('name' in leadRef || 'address' in leadRef) {
      return this.err(
        'POST',
        pathOnly,
        422,
        'fuzzy_lead_not_allowed',
        'Lead resolution on a quote is never fuzzy-matched by name or address. Search via GET /v1/leads?query=... and pass { id }, or pass { externalId, create }.',
        requestId,
        'lead',
      );
    }

    let resolvedLeadId: string;
    if (typeof leadRef.id === 'string') {
      if ('externalId' in leadRef || 'create' in leadRef) {
        return this.err('POST', pathOnly, 422, 'invalid_lead_ref', 'Provide either `lead.id` or `lead.externalId`, not both.', requestId, 'lead');
      }
      if (!this.leads.has(leadRef.id)) {
        return this.err('POST', pathOnly, 422, 'lead_not_found', `No SalesJack lead exists with id "${leadRef.id}".`, requestId, 'lead.id');
      }
      resolvedLeadId = leadRef.id;
    } else if (typeof leadRef.externalId === 'string') {
      const bindKey = `${sourceSystem}::${leadRef.externalId}`;
      const existingLeadId = this.leadBindings.get(bindKey);
      if (existingLeadId) {
        resolvedLeadId = existingLeadId;
      } else {
        if (key.environment === 'sandbox') {
          return this.err(
            'POST',
            pathOnly,
            422,
            'sandbox_cannot_create_lead',
            `Sandbox credentials cannot mint a new lead for externalId "${leadRef.externalId}". Bind to an existing lead via GET /v1/leads or use a live key.`,
            requestId,
            'lead.externalId',
          );
        }
        const create = leadRef.create as LeadCreateInput | undefined;
        if (!create || typeof create.name !== 'string' || !create.name.trim()) {
          return this.err(
            'POST',
            pathOnly,
            422,
            'lead_not_found',
            `externalId "${leadRef.externalId}" is not bound and no lead.create.name was supplied.`,
            requestId,
            'lead.create.name',
          );
        }
        const newLeadId = this.nextUuid('lead0000');
        this.leads.set(newLeadId, {
          id: newLeadId,
          name: create.name.trim(),
          address1: create.address1 ?? '',
          city: create.city ?? '',
          state: create.state ?? '',
          postcode: create.postcode ?? '',
          yard: 'Northside',
          assignedRepEmail: resolvedRepEmail ?? 'dan.miller@hillcrestlumber.com',
          assignedRepName: 'Dan Miller',
          terms: 'Net 30',
          creditLimit: '100000.00',
          pastDueBalance: '0.00',
          activeJobs: [],
          externalBindings: [{ sourceSystem, externalId: leadRef.externalId }],
        });
        this.leadBindings.set(bindKey, newLeadId);
        resolvedLeadId = newLeadId;
      }
    } else {
      return this.err('POST', pathOnly, 422, 'invalid_lead_ref', '`lead` requires either `id` or `externalId`.', requestId, 'lead');
    }

    // Transactional upsert on (environment, sourceSystem, externalId)
    const upsertKey = `${key.environment}::${sourceSystem}::${externalId}`;
    const existingQuoteId = this.quoteKeyIndex.get(upsertKey);
    const now = this.clockIso();

    if (existingQuoteId) {
      const existing = this.quotesById.get(existingQuoteId)!;
      const oldLineByExt = new Map<string, string>();
      for (const ol of existing.lines) {
        if (ol.externalId) oldLineByExt.set(ol.externalId, ol.id);
      }
      const nextLines: QuoteLine[] = (rawLines as QuoteLineInput[]).map((l) => ({
        ...l,
        id: (l.externalId && oldLineByExt.get(l.externalId)) || this.nextUuid('qln00000'),
      }));

      existing.leadId = resolvedLeadId;
      existing.quoteNumber = (body.quoteNumber as string | undefined) ?? existing.quoteNumber;
      existing.status = status as ExternalQuoteStatus;
      existing.currency = currency;
      existing.quotedAt = (body.quotedAt as string | undefined) ?? existing.quotedAt;
      existing.expiresAt = (body.expiresAt as string | undefined) ?? existing.expiresAt;
      existing.totalSellPrice = (body.totalSellPrice as string | undefined) ?? existing.totalSellPrice;
      existing.totalCostPrice = (body.totalCostPrice as string | undefined) ?? existing.totalCostPrice;
      existing.assignedRepEmail = resolvedRepEmail ?? existing.assignedRepEmail;
      existing.lines = nextLines;
      existing.updatedAt = now;

      return this.respond(
        'POST',
        pathOnly,
        200,
        {
          id: existing.id,
          leadId: existing.leadId,
          status: existing.status,
          lineCount: existing.lines.length,
          url: existing.url,
        },
        requestId,
      );
    }

    const quoteId = this.nextUuid('qte00000');
    const createdLines: QuoteLine[] = (rawLines as QuoteLineInput[]).map((l) => ({
      ...l,
      id: this.nextUuid('qln00000'),
    }));
    const quote: QuoteRecord = {
      id: quoteId,
      leadId: resolvedLeadId,
      sourceSystem,
      externalId,
      quoteNumber: (body.quoteNumber as string | undefined) ?? null,
      status: status as ExternalQuoteStatus,
      currency,
      quotedAt: (body.quotedAt as string | undefined) ?? null,
      expiresAt: (body.expiresAt as string | undefined) ?? null,
      totalSellPrice: (body.totalSellPrice as string | undefined) ?? null,
      totalCostPrice: (body.totalCostPrice as string | undefined) ?? null,
      assignedRepEmail: resolvedRepEmail,
      url: `https://app.salesjack.com/quotes/${quoteId}`,
      isSandbox: key.environment === 'sandbox',
      lines: createdLines,
      createdAt: now,
      updatedAt: now,
    };

    this.quotesById.set(quoteId, quote);
    this.quoteKeyIndex.set(upsertKey, quoteId);

    return this.respond(
      'POST',
      pathOnly,
      201,
      {
        id: quote.id,
        leadId: quote.leadId,
        status: quote.status,
        lineCount: quote.lines.length,
        url: quote.url,
      },
      requestId,
    );
  }

  getAllQuotes(env?: ApiEnvironment): QuoteRecord[] {
    const all = Array.from(this.quotesById.values());
    if (!env) return all;
    return all.filter((q) => q.isSandbox === (env === 'sandbox'));
  }

  getRequestsLog(): ApiRequestLogEntry[] {
    return [...this.requestsLog];
  }

  getLeads(): CrmLead[] {
    return Array.from(this.leads.values());
  }
}

export function buildCurlCommand(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  token: string,
  body?: unknown,
): string {
  const baseUrl = 'https://api.salesjack.com';
  const lines = [
    `curl -X ${method} "${baseUrl}${path}" \\`,
    `  -H "Authorization: Bearer ${token}" \\`,
    `  -H "Content-Type: application/json"`,
  ];
  if (body !== undefined && method !== 'GET') {
    const json = JSON.stringify(body, null, 2).replace(/'/g, "'\\''");
    lines[lines.length - 1] += ' \\';
    lines.push(`  -d '${json}'`);
  }
  return lines.join('\n');
}
