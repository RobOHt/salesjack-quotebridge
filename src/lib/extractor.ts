import {
  addDecimal4,
  compareFloatDrift,
  formatDecimal4,
  mulDecimal4,
  normalizeMessyDecimal,
  parseDecimal4,
  roundToCents,
} from './decimal';
import {
  CatalogItem,
  CRM_LEADS,
  HILLCREST_CATALOG,
  PRIOR_LOT_INVOICES,
} from './catalog';
import type { ExternalQuoteStatus, QuoteLineInput, QuoteUpsertRequest } from './openapi-sandbox';

export type ResolutionSource =
  | 'exact_sku'
  | 'catalog_alias'
  | 'prior_lot_memory'
  | 'email_price_extract'
  | 'unmapped';

export interface ExtractedLine {
  lineNumber: number;
  externalId: string;
  rawLine: string;
  sku: string | null;
  description: string;
  quantity: string; // DecimalString numeric(14,4)
  unit: string;
  unitSellPrice: string | null; // DecimalString numeric(14,4)
  totalSellPrice: string | null;
  unitCostPrice: string | null;
  totalCostPrice: string | null;
  category: string;
  resolutionSource: ResolutionSource;
  confidence: number; // 0..1
  citation: string | null;
  stockStatus: CatalogItem['stockStatus'] | 'unknown';
  stockNote: string | null;
  alternateSku: string | null;
  needsHumanReview: boolean;
  reviewReason: string | null;
  floatDriftAvoided: {
    naiveFloatString: string;
    exactString: string;
  } | null;
}

export interface PreflightWarning {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  field?: string;
}

export interface ExtractionResult {
  format: 'csv' | 'email' | 'field_note';
  lines: ExtractedLine[];
  detectedCustomerHint: string | null;
  detectedJobHint: string | null;
  categorySubtotals: { category: string; sellTotal: string; lineCount: number }[];
  totalSellPrice: string;
  totalCostPrice: string;
  grossMarginPct: string;
  unresolvedCount: number;
  stockAlertCount: number;
  priorLotResolutions: number;
  floatDriftWarnings: number;
  preflightWarnings: PreflightWarning[];
  payload: QuoteUpsertRequest;
}

export interface ExtractOptions {
  sourceSystem: string;
  externalId: string;
  quoteNumber?: string;
  leadId: string;
  assignedRepEmail?: string;
  quotedAt?: string;
  expiresAt?: string;
  status?: ExternalQuoteStatus;
  normalizeSourceSystemLowercase?: boolean;
  catalog?: CatalogItem[];
  skuOverrides?: Record<number, string>; // lineNumber -> replacement SKU
}

const UNIT_MAP: Record<string, string> = {
  pc: 'PC',
  pcs: 'PC',
  piece: 'PC',
  pieces: 'PC',
  sheet: 'PC',
  sheets: 'PC',
  sh: 'PC',
  ea: 'EA',
  each: 'EA',
  unit: 'EA',
  units: 'EA',
  lf: 'LF',
  'lin ft': 'LF',
  'linear ft': 'LF',
  ft: 'LF',
  bf: 'BF',
  rl: 'RL',
  roll: 'RL',
  rolls: 'RL',
  bx: 'BX',
  box: 'BX',
  boxes: 'BX',
};

function parseCsvRow(row: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      if (inQuotes && row[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchCatalogBySkuOrText(
  text: string,
  skuHint: string | null,
  catalog: CatalogItem[],
): { item: CatalogItem; source: 'exact_sku' | 'catalog_alias'; confidence: number } | null {
  if (skuHint) {
    const cleanSku = skuHint.trim().toUpperCase();
    const exact = catalog.find((c) => c.sku.toUpperCase() === cleanSku);
    if (exact) {
      return { item: exact, source: 'exact_sku', confidence: 0.99 };
    }
  }
  const norm = normalizeText(text);
  // Check exact SKU substring first
  for (const item of catalog) {
    const skuLower = item.sku.toLowerCase();
    if (skuLower.length >= 3 && new RegExp(`\\b${skuLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(norm)) {
      return { item, source: 'exact_sku', confidence: 0.98 };
    }
  }
  // Score aliases longest-match first
  let best: { item: CatalogItem; score: number } | null = null;
  for (const item of catalog) {
    for (const alias of item.aliases) {
      const a = normalizeText(alias);
      if (norm.includes(a)) {
        const score = a.length + (norm === a ? 20 : 0);
        if (!best || score > best.score) {
          best = { item, score };
        }
      }
    }
    const itemNameNorm = normalizeText(item.name);
    if (norm.includes(itemNameNorm) || itemNameNorm.includes(norm)) {
      const score = Math.min(norm.length, itemNameNorm.length) + 10;
      if (!best || score > best.score) {
        best = { item, score };
      }
    }
  }
  if (best && best.score >= 5) {
    return {
      item: best.item,
      source: 'catalog_alias',
      confidence: Math.min(0.96, 0.78 + best.score * 0.01),
    };
  }
  return null;
}

function matchPriorLotMemory(
  rawLine: string,
  leadId: string,
  catalog: CatalogItem[],
): { item: CatalogItem; citation: string } | null {
  const norm = normalizeText(rawLine);
  const lotMatch = /\blot\s*(\d+)\b/i.exec(norm);
  if (!lotMatch && !/\b(same|last time|used before|previous lot)\b/i.test(norm)) {
    return null;
  }
  const lotTag = lotMatch ? `lot ${lotMatch[1]}` : null;
  const candidateInvoices = PRIOR_LOT_INVOICES.filter((inv) => {
    if (inv.leadId !== leadId) return false;
    if (lotTag && inv.lotTag.toLowerCase() !== lotTag) return false;
    return true;
  });

  const keywords = ['hanger', 'angle', 'tape', 'window', 'door', 'stud', 'lvl', 'osb'];
  const matchedKeywords = keywords.filter((kw) => norm.includes(kw));

  for (const inv of candidateInvoices) {
    const invDesc = inv.description.toLowerCase();
    const hit =
      matchedKeywords.length === 0
        ? true
        : matchedKeywords.some((kw) => invDesc.includes(kw));
    if (hit) {
      const catItem = catalog.find((c) => c.sku === inv.sku);
      if (catItem) {
        return {
          item: catItem,
          citation: `${inv.invoiceId} (${inv.jobName}, ${inv.invoicedDate} · ${inv.quantity} ${inv.unit} @ $${inv.unitSellPrice})`,
        };
      }
    }
  }
  return null;
}

function detectMetadata(raw: string): { customerHint: string | null; jobHint: string | null } {
  const lower = raw.toLowerCase();
  let customerHint: string | null = null;
  let jobHint: string | null = null;
  for (const lead of CRM_LEADS) {
    if (lower.includes(lead.name.toLowerCase())) {
      customerHint = lead.name;
    }
    for (const job of lead.activeJobs) {
      if (lower.includes(job.name.toLowerCase()) || lower.includes(job.address.toLowerCase())) {
        jobHint = `${job.name} (${job.address})`;
        if (!customerHint) customerHint = lead.name;
      }
    }
  }
  return { customerHint, jobHint };
}

function isCsvInput(lines: string[]): boolean {
  if (lines.length < 2) return false;
  const header = lines[0].toLowerCase();
  return (
    header.includes(',') &&
    (header.includes('qty') || header.includes('quantity')) &&
    (header.includes('sku') || header.includes('description') || header.includes('item'))
  );
}

export function extractTakeoffToQuote(rawInput: string, opts: ExtractOptions): ExtractionResult {
  const catalog = opts.catalog ?? HILLCREST_CATALOG;
  const nonEmptyLines = rawInput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const csvMode = isCsvInput(nonEmptyLines);
  const emailMode = !csvMode && (/^from:/im.test(rawInput) || /^subject:/im.test(rawInput));
  const format: ExtractionResult['format'] = csvMode ? 'csv' : emailMode ? 'email' : 'field_note';

  const { customerHint, jobHint } = detectMetadata(rawInput);
  const extracted: ExtractedLine[] = [];
  let lineCounter = 0;

  if (csvMode) {
    const headers = parseCsvRow(nonEmptyLines[0]).map((h) => h.toLowerCase());
    const idxLineId = headers.findIndex((h) => h === 'line_id' || h === 'external_id' || h === 'id');
    const idxSku = headers.findIndex((h) => h === 'sku' || h === 'item_code');
    const idxDesc = headers.findIndex((h) => h === 'description' || h === 'item' || h === 'name');
    const idxQty = headers.findIndex((h) => h === 'qty' || h === 'quantity');
    const idxUnit = headers.findIndex((h) => h === 'unit' || h === 'uom');
    const idxPrice = headers.findIndex((h) => h.includes('price') || h.includes('sell'));
    const idxCat = headers.findIndex((h) => h === 'category' || h === 'cat');

    for (let r = 1; r < nonEmptyLines.length; r++) {
      const cols = parseCsvRow(nonEmptyLines[r]);
      if (cols.length < 3) continue;
      lineCounter++;
      const extLineId = (idxLineId >= 0 && cols[idxLineId]) || `LN-${String(lineCounter).padStart(2, '0')}`;
      const rawSku = idxSku >= 0 ? cols[idxSku] : '';
      const rawDesc = idxDesc >= 0 ? cols[idxDesc] : rawSku;
      const rawQty = idxQty >= 0 ? cols[idxQty] : '1';
      const rawUnit = idxUnit >= 0 ? cols[idxUnit] : 'EA';
      const rawPrice = idxPrice >= 0 ? cols[idxPrice] : '';
      const rawCat = idxCat >= 0 ? cols[idxCat] : '';

      const overrideSku = opts.skuOverrides?.[lineCounter];
      const matched = overrideSku
        ? matchCatalogBySkuOrText(overrideSku, overrideSku, catalog)
        : matchCatalogBySkuOrText(rawDesc, rawSku || null, catalog);

      const qtyParsed = normalizeMessyDecimal(rawQty);
      const qtyStr = qtyParsed.ok ? formatDecimal4(qtyParsed.scaled, 0) : '0';

      const csvPriceParsed = rawPrice ? normalizeMessyDecimal(rawPrice) : { ok: false as const, reason: 'none' };
      const unitSell =
        overrideSku && matched
          ? matched.item.unitSellPrice
          : csvPriceParsed.ok
            ? formatDecimal4(csvPriceParsed.scaled, 2)
            : matched
              ? matched.item.unitSellPrice
              : null;
      const unitCost = matched ? matched.item.unitCostPrice : null;

      extracted.push(
        buildExtractedLine({
          lineNumber: lineCounter,
          externalId: extLineId,
          rawLine: nonEmptyLines[r],
          item: matched?.item ?? null,
          description: overrideSku && matched ? matched.item.name : rawDesc || matched?.item.name || 'Unmapped item',
          quantity: qtyStr,
          unit: matched?.item.unit ?? (UNIT_MAP[rawUnit.toLowerCase()] || rawUnit.toUpperCase() || 'EA'),
          unitSellPrice: unitSell,
          unitCostPrice: unitCost,
          category: rawCat || matched?.item.category || 'Uncategorized',
          resolutionSource: matched ? matched.source : unitSell ? 'email_price_extract' : 'unmapped',
          confidence: matched ? matched.confidence : unitSell ? 0.8 : 0.3,
          citation: overrideSku
            ? `Estimator override -> ${overrideSku}`
            : matched
              ? `Catalog SKU ${matched.item.sku}`
              : null,
        }),
      );
    }
  } else {
    // Parse email bullets or contractor field note lines
    for (const rawLine of nonEmptyLines) {
      // Skip email headers & conversational framing lines
      if (/^(from|to|subject|date|job|need for|hi |hello |total \d+|lead time)/i.test(rawLine)) {
        continue;
      }
      const cleaned = rawLine.replace(/^[-*•]\s*/, '').trim();
      // Must start with a quantity number (int or decimal, optional negative)
      const qtyMatch = /^(-?\d+(?:\.\d{1,4})?)\s+(.*)$/.exec(cleaned);
      if (!qtyMatch) continue;

      lineCounter++;
      const qtyStr = qtyMatch[1];
      let rest = qtyMatch[2].trim();

      // Check inline "@ $1,985.00" price (common in Marvin/specialty quotes)
      let explicitPrice: string | null = null;
      const atPriceMatch = /@\s*(\$?[\d,]+(?:\.\d{1,4})?)\s*$/i.exec(rest);
      if (atPriceMatch) {
        const parsedPrice = normalizeMessyDecimal(atPriceMatch[1]);
        if (parsedPrice.ok) {
          explicitPrice = formatDecimal4(parsedPrice.scaled, 2);
        }
        rest = rest.slice(0, atPriceMatch.index).trim();
      }

      // Extract leading unit if present
      let unitHint: string | null = null;
      const unitMatch = /^(pc|pcs|pieces?|sheets?|sh|ea|each|units?|lf|lin ft|linear ft|ft|bf|rl|rolls?|bx|boxes?)\b\s*(?:of\s+)?(.*)$/i.exec(rest);
      if (unitMatch) {
        unitHint = UNIT_MAP[unitMatch[1].toLowerCase()] ?? unitMatch[1].toUpperCase();
        rest = unitMatch[2].trim();
      } else {
        rest = rest.replace(/^of\s+/i, '').trim();
      }

      const overrideSku = opts.skuOverrides?.[lineCounter];
      const overrideMatch = overrideSku ? matchCatalogBySkuOrText(overrideSku, overrideSku, catalog) : null;
      const priorLot = !overrideMatch ? matchPriorLotMemory(rest, opts.leadId, catalog) : null;
      const catalogMatch = !overrideMatch && !priorLot ? matchCatalogBySkuOrText(rest, null, catalog) : null;

      const resolvedItem = overrideMatch?.item ?? priorLot?.item ?? catalogMatch?.item ?? null;
      const resolutionSource: ResolutionSource = overrideMatch
        ? 'exact_sku'
        : priorLot
          ? 'prior_lot_memory'
          : catalogMatch
            ? catalogMatch.source
            : explicitPrice
              ? 'email_price_extract'
              : 'unmapped';

      const citation = overrideMatch
        ? `Estimator swap -> ${overrideMatch.item.sku}`
        : priorLot
          ? `Prior-lot invoice ${priorLot.citation}`
          : catalogMatch
            ? `Catalog SKU ${catalogMatch.item.sku}`
            : explicitPrice
              ? 'Extracted unit price from email line'
              : null;

      extracted.push(
        buildExtractedLine({
          lineNumber: lineCounter,
          externalId: `LN-${String(lineCounter).padStart(3, '0')}`,
          rawLine,
          item: resolvedItem,
          description: resolvedItem ? resolvedItem.name : rest,
          quantity: qtyStr,
          unit: resolvedItem?.unit ?? unitHint ?? 'EA',
          unitSellPrice: explicitPrice ?? resolvedItem?.unitSellPrice ?? null,
          unitCostPrice: resolvedItem?.unitCostPrice ?? null,
          category: resolvedItem?.category ?? 'Special / Unmapped',
          resolutionSource,
          confidence: overrideMatch
            ? 1.0
            : priorLot
              ? 0.94
              : catalogMatch
                ? catalogMatch.confidence
                : explicitPrice
                  ? 0.85
                  : 0.25,
          citation,
        }),
      );
    }
  }

  // Exact BigInt numeric(14,4) totals & category reconciliation
  let totalSellScaled = 0n;
  let totalCostScaled = 0n;
  const catMap = new Map<string, { scaled: bigint; lineCount: number }>();

  for (const line of extracted) {
    if (line.totalSellPrice) {
      const p = parseDecimal4(line.totalSellPrice);
      if (p.ok) {
        totalSellScaled = addDecimal4(totalSellScaled, p.scaled);
        const cur = catMap.get(line.category) ?? { scaled: 0n, lineCount: 0 };
        cur.scaled = addDecimal4(cur.scaled, p.scaled);
        cur.lineCount += 1;
        catMap.set(line.category, cur);
      }
    }
    if (line.totalCostPrice) {
      const c = parseDecimal4(line.totalCostPrice);
      if (c.ok) {
        totalCostScaled = addDecimal4(totalCostScaled, c.scaled);
      }
    }
  }

  const categorySubtotals = Array.from(catMap.entries()).map(([category, v]) => ({
    category,
    sellTotal: formatDecimal4(roundToCents(v.scaled), 2),
    lineCount: v.lineCount,
  }));

  const totalSellRounded = roundToCents(totalSellScaled);
  const totalCostRounded = roundToCents(totalCostScaled);
  const grossMarginPct =
    totalSellRounded > 0n && totalCostRounded > 0n
      ? (Number((totalSellRounded - totalCostRounded) * 10000n / totalSellRounded) / 100).toFixed(1)
      : '0.0';

  const unresolvedCount = extracted.filter((l) => l.needsHumanReview).length;
  const stockAlertCount = extracted.filter(
    (l) => l.stockStatus === 'out_of_stock' || l.stockStatus === 'special_order',
  ).length;
  const priorLotResolutions = extracted.filter((l) => l.resolutionSource === 'prior_lot_memory').length;
  const floatDriftWarnings = extracted.filter((l) => l.floatDriftAvoided !== null).length;

  // Build spec-compliant OpenAPI QuoteUpsertRequest
  const effectiveSourceSystem = opts.normalizeSourceSystemLowercase
    ? opts.sourceSystem.toLowerCase()
    : opts.sourceSystem;

  const preflightWarnings: PreflightWarning[] = [];

  if (/[A-Z]/.test(opts.sourceSystem)) {
    preflightWarnings.push({
      severity: 'warning',
      code: 'source_system_uppercase_drift',
      field: 'sourceSystem',
      message: `openapi.json description specifies lowercase letters for sourceSystem, while its regex ^[A-Za-z0-9_-]+$ permits uppercase. Sending "${opts.sourceSystem}" vs "${opts.sourceSystem.toLowerCase()}" can split (sourceSystem, externalId) idempotency keys.`,
    });
  }
  if (opts.externalId.includes('/')) {
    preflightWarnings.push({
      severity: 'info',
      code: 'azure_path_slash_query_only',
      field: 'externalId',
      message: `externalId "${opts.externalId}" contains "/". Per SalesJack's OpenAPI spec, it is safe in the POST body and GET query string (?externalId=...), never in a URL path segment because Azure decodes %2F before Node sees it.`,
    });
  }
  if (unresolvedCount > 0) {
    preflightWarnings.push({
      severity: 'warning',
      code: 'human_review_required',
      message: `${unresolvedCount} line item(s) lack a catalog SKU or ERP price and are flagged for estimator review before pushing to live.`,
    });
  }
  const oosLines = extracted.filter((l) => l.stockStatus === 'out_of_stock');
  if (oosLines.length > 0) {
    preflightWarnings.push({
      severity: 'warning',
      code: 'catalog_out_of_stock',
      message: `${oosLines.map((l) => l.sku).join(', ')} is currently out of stock. Swap to the suggested in-stock alternate or confirm mill-run ETA with the contractor.`,
    });
  }

  const apiLines: QuoteLineInput[] = extracted.map((l) => {
    const out: QuoteLineInput = {
      externalId: l.externalId,
      lineNumber: l.lineNumber,
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      category: l.category,
    };
    if (l.sku) out.sku = l.sku;
    if (l.unitSellPrice) out.unitSellPrice = l.unitSellPrice;
    if (l.totalSellPrice) out.totalSellPrice = l.totalSellPrice;
    if (l.unitCostPrice) out.unitCostPrice = l.unitCostPrice;
    if (l.totalCostPrice) out.totalCostPrice = l.totalCostPrice;
    return out;
  });

  const payload: QuoteUpsertRequest = {
    externalId: opts.externalId,
    sourceSystem: effectiveSourceSystem,
    lead: { id: opts.leadId },
    quoteNumber: opts.quoteNumber || undefined,
    status: opts.status ?? 'draft',
    currency: 'USD',
    quotedAt: opts.quotedAt || '2026-08-23T12:00:00Z',
    expiresAt: opts.expiresAt || '2026-09-06T23:59:59Z',
    totalSellPrice: formatDecimal4(totalSellRounded, 2),
    totalCostPrice: totalCostRounded > 0n ? formatDecimal4(totalCostRounded, 2) : undefined,
    assignedRep: opts.assignedRepEmail ? { email: opts.assignedRepEmail } : undefined,
    lines: apiLines,
  };

  return {
    format,
    lines: extracted,
    detectedCustomerHint: customerHint,
    detectedJobHint: jobHint,
    categorySubtotals,
    totalSellPrice: formatDecimal4(totalSellRounded, 2),
    totalCostPrice: formatDecimal4(totalCostRounded, 2),
    grossMarginPct,
    unresolvedCount,
    stockAlertCount,
    priorLotResolutions,
    floatDriftWarnings,
    preflightWarnings,
    payload,
  };
}

function buildExtractedLine(args: {
  lineNumber: number;
  externalId: string;
  rawLine: string;
  item: CatalogItem | null;
  description: string;
  quantity: string;
  unit: string;
  unitSellPrice: string | null;
  unitCostPrice: string | null;
  category: string;
  resolutionSource: ResolutionSource;
  confidence: number;
  citation: string | null;
}): ExtractedLine {
  const q = parseDecimal4(args.quantity);
  const sellP = args.unitSellPrice ? parseDecimal4(args.unitSellPrice) : null;
  const costP = args.unitCostPrice ? parseDecimal4(args.unitCostPrice) : null;

  let totalSellPrice: string | null = null;
  let totalCostPrice: string | null = null;
  let floatDriftAvoided: ExtractedLine['floatDriftAvoided'] = null;

  if (q.ok && sellP?.ok) {
    const exactLineSell = mulDecimal4(q.scaled, sellP.scaled);
    totalSellPrice = formatDecimal4(roundToCents(exactLineSell), 2);
    const drift = compareFloatDrift(args.quantity, args.unitSellPrice!);
    if (drift.hasBinaryFloatArtifact) {
      floatDriftAvoided = {
        naiveFloatString: drift.naiveFloatRawString,
        exactString: drift.exactString,
      };
    }
  }
  if (q.ok && costP?.ok) {
    const exactLineCost = mulDecimal4(q.scaled, costP.scaled);
    totalCostPrice = formatDecimal4(roundToCents(exactLineCost), 2);
  }

  const needsHumanReview = args.resolutionSource === 'unmapped' || !args.unitSellPrice;
  const reviewReason =
    args.resolutionSource === 'unmapped'
      ? 'No Hillcrest catalog SKU match — estimator pricing required'
      : !args.unitSellPrice
        ? 'Missing tier sell price'
        : null;

  return {
    lineNumber: args.lineNumber,
    externalId: args.externalId,
    rawLine: args.rawLine,
    sku: args.item?.sku ?? null,
    description: args.description,
    quantity: q.ok ? formatDecimal4(q.scaled, 0) : args.quantity,
    unit: args.unit,
    unitSellPrice: args.unitSellPrice,
    totalSellPrice,
    unitCostPrice: args.unitCostPrice,
    totalCostPrice,
    category: args.category,
    resolutionSource: args.resolutionSource,
    confidence: args.confidence,
    citation: args.citation,
    stockStatus: args.item?.stockStatus ?? 'unknown',
    stockNote: args.item?.stockNote ?? null,
    alternateSku: args.item?.alternateSku ?? null,
    needsHumanReview,
    reviewReason,
    floatDriftAvoided,
  };
}
