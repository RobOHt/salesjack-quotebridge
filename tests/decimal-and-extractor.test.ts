import { describe, expect, it } from 'vitest';
import {
  addDecimal4,
  compareFloatDrift,
  formatCurrency,
  formatDecimal4,
  isValidDecimalString,
  mulDecimal4,
  normalizeMessyDecimal,
  parseDecimal4,
  roundToCents,
} from '../src/lib/decimal';
import { SAMPLE_TAKEOFF_SCENARIOS } from '../src/lib/catalog';
import { extractTakeoffToQuote } from '../src/lib/extractor';

describe('Decimal4 numeric(14,4) arithmetic', () => {
  it('validates OpenAPI DecimalString strictly as strings, never JSON numbers', () => {
    expect(isValidDecimalString('48250.00')).toBe(true);
    expect(isValidDecimalString('-12.5000')).toBe(true);
    expect(isValidDecimalString('1200')).toBe(true);
    expect(isValidDecimalString(48250)).toBe(false);
    expect(isValidDecimalString('12.34567')).toBe(false); // 5 decimal places exceeds (14,4)
    expect(isValidDecimalString('12345678901.00')).toBe(false); // 11 integer digits exceeds (14,4)
  });

  it('eliminates IEEE-754 float artifacts on LBM fractional LF multiplication', () => {
    const drift = compareFloatDrift('286.625', '5.84');
    expect(drift.exactString).toBe('1673.89');
    expect(drift.hasBinaryFloatArtifact).toBe(true);

    const q = parseDecimal4('132.375');
    const p = parseDecimal4('14.10');
    expect(q.ok && p.ok).toBe(true);
    if (q.ok && p.ok) {
      const exact = mulDecimal4(q.scaled, p.scaled);
      expect(formatDecimal4(exact, 4)).toBe('1866.4875');
      expect(formatDecimal4(roundToCents(exact), 2)).toBe('1866.49');
    }
  });

  it('normalizes messy currency strings and formats USD cleanly', () => {
    const pos = normalizeMessyDecimal('$1,240.50');
    const neg = normalizeMessyDecimal('($52.56)');
    expect(pos.ok && neg.ok).toBe(true);
    if (pos.ok && neg.ok) {
      const total = addDecimal4(pos.scaled, neg.scaled);
      expect(formatCurrency(total)).toBe('$1,187.94');
    }
  });
});

describe('Messy takeoff extractor & catalog resolution', () => {
  it('resolves framing-list.jpg shorthand, Lot 7 prior-lot hangers, and LVL stockout', () => {
    const sc = SAMPLE_TAKEOFF_SCENARIOS[0];
    const res = extractTakeoffToQuote(sc.rawInput, {
      sourceSystem: sc.sourceSystem,
      externalId: sc.externalId,
      quoteNumber: sc.quoteNumber,
      leadId: sc.targetLeadId,
      assignedRepEmail: sc.assignedRepEmail,
    });

    expect(res.format).toBe('field_note');
    expect(res.lines).toHaveLength(9);
    expect(res.priorLotResolutions).toBe(1);
    expect(res.unresolvedCount).toBe(0);

    const hanger = res.lines.find((l) => l.sku === 'LUS28');
    expect(hanger?.resolutionSource).toBe('prior_lot_memory');
    expect(hanger?.citation).toContain('INV-11790');
    expect(hanger?.totalSellPrice).toBe('41.00');

    const lvl = res.lines.find((l) => l.sku === 'LVL17511');
    expect(lvl?.stockStatus).toBe('out_of_stock');
    expect(lvl?.alternateSku).toBe('LVL17514');

    // Verify SKU override swaps out-of-stock LVL cleanly and recalculates exact total
    const swapped = extractTakeoffToQuote(sc.rawInput, {
      sourceSystem: sc.sourceSystem,
      externalId: sc.externalId,
      leadId: sc.targetLeadId,
      skuOverrides: { [lvl!.lineNumber]: 'LVL17514' },
    });
    expect(swapped.stockAlertCount).toBe(0);
    expect(swapped.lines.find((l) => l.sku === 'LVL17514')?.totalSellPrice).toBe('1861.20');
  });

  it('parses PlanSwift CSV with fractional LF quantities and negative credit lines', () => {
    const sc = SAMPLE_TAKEOFF_SCENARIOS[1];
    const res = extractTakeoffToQuote(sc.rawInput, {
      sourceSystem: sc.sourceSystem,
      externalId: sc.externalId,
      leadId: sc.targetLeadId,
    });
    expect(res.format).toBe('csv');
    expect(res.lines).toHaveLength(6);
    expect(res.lines[1].quantity).toBe('132.375');
    expect(res.lines[5].quantity).toBe('-12');
    expect(res.lines[5].totalSellPrice).toBe('-52.56');
    expect(res.floatDriftWarnings).toBeGreaterThanOrEqual(1);
  });

  it('extracts Marvin specialty email quote and flags special-order lead times', () => {
    const sc = SAMPLE_TAKEOFF_SCENARIOS[2];
    const res = extractTakeoffToQuote(sc.rawInput, {
      sourceSystem: sc.sourceSystem,
      externalId: sc.externalId,
      leadId: sc.targetLeadId,
    });
    expect(res.format).toBe('email');
    expect(res.lines).toHaveLength(3);
    expect(res.totalSellPrice).toBe('36290.00');
    expect(res.stockAlertCount).toBe(3);
  });

  it('holds unmapped custom cedar timber for estimator review and surfaces OpenAPI traps', () => {
    const sc = SAMPLE_TAKEOFF_SCENARIOS[4];
    const res = extractTakeoffToQuote(sc.rawInput, {
      sourceSystem: sc.sourceSystem,
      externalId: sc.externalId,
      leadId: sc.targetLeadId,
      normalizeSourceSystemLowercase: true,
    });
    expect(res.unresolvedCount).toBe(1);
    expect(res.payload.sourceSystem).toBe('planswift');
    expect(res.preflightWarnings.some((w) => w.code === 'source_system_uppercase_drift')).toBe(true);
    expect(res.preflightWarnings.some((w) => w.code === 'azure_path_slash_query_only')).toBe(true);
  });
});
