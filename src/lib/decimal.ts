/**
 * Pure BigInt fixed-point decimal arithmetic matching PostgreSQL `numeric(14,4)`
 * and SalesJack External API v1.0.0 `DecimalString` (`^-?\d{1,10}(\.\d{1,4})?$`).
 *
 * Every quantity and every price stays in scaled integer representation (x 10,000)
 * so nothing ever round-trips through IEEE-754 floating point.
 */

export const DECIMAL_STRING_PATTERN = /^-?\d{1,10}(\.\d{1,4})?$/;
export const SCALE = 10_000n;
const MAX_ABS_SCALED = 99_999_999_999_999n; // 9999999999.9999

export interface DecimalParseResult {
  ok: true;
  scaled: bigint;
  canonical: string;
}

export interface DecimalParseError {
  ok: false;
  reason: string;
}

/**
 * Strictly validate an OpenAPI `DecimalString` wire value (must be string, not number).
 */
export function isValidDecimalString(value: unknown): value is string {
  return typeof value === 'string' && DECIMAL_STRING_PATTERN.test(value);
}

/**
 * Parse a strict OpenAPI `DecimalString` into scaled BigInt (x 10,000).
 */
export function parseDecimal4(raw: unknown): DecimalParseResult | DecimalParseError {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      reason: `Expected decimal string, received ${typeof raw} (${String(raw)})`,
    };
  }
  const trimmed = raw.trim();
  if (!DECIMAL_STRING_PATTERN.test(trimmed)) {
    return {
      ok: false,
      reason: `"${raw}" does not match numeric(14,4) pattern ^-?\\d{1,10}(\\.\\d{1,4})?$`,
    };
  }
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '0000').slice(0, 4);
  const absScaled = BigInt(intPart) * SCALE + BigInt(paddedFrac);
  if (absScaled > MAX_ABS_SCALED) {
    return {
      ok: false,
      reason: `"${raw}" overflows numeric(14,4) maximum precision`,
    };
  }
  const scaled = negative && absScaled !== 0n ? -absScaled : absScaled;
  return {
    ok: true,
    scaled,
    canonical: formatDecimal4(scaled, 2),
  };
}

/**
 * Clean messy human/CSV currency or quantity strings (e.g. "$1,240.50", "1,200")
 * into a strict `DecimalString` without passing through `Number(...)`.
 */
export function normalizeMessyDecimal(input: string): DecimalParseResult | DecimalParseError {
  const cleaned = input.trim().replace(/[$,\s]/g, '');
  if (!cleaned) {
    return { ok: false, reason: 'Empty numeric value' };
  }
  // Support accounting negatives like (125.50)
  const accountingMatch = /^\((.+)\)$/.exec(cleaned);
  const candidate = accountingMatch ? `-${accountingMatch[1]}` : cleaned;
  // Normalize leading dot like ".50" or "-.50"
  const normalized = candidate.replace(/^(-?)\./, '$10.');
  return parseDecimal4(normalized);
}

/**
 * Format scaled BigInt back to a decimal string with at least `minDecimals` (2 for money, 0 for qty)
 * and at most 4 decimals, preserving exact precision.
 */
export function formatDecimal4(scaled: bigint, minDecimals = 2): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const intPart = abs / SCALE;
  const fracNum = abs % SCALE;
  const rawFrac = fracNum.toString().padStart(4, '0');
  let trimmedFrac = rawFrac.replace(/0+$/, '');
  if (trimmedFrac.length < minDecimals) {
    trimmedFrac = rawFrac.slice(0, minDecimals);
  }
  const prefix = negative ? '-' : '';
  return trimmedFrac.length > 0 ? `${prefix}${intPart.toString()}.${trimmedFrac}` : `${prefix}${intPart.toString()}`;
}

/**
 * Format scaled BigInt as a human display USD string (e.g., "$18,740.60").
 */
export function formatCurrency(scaled: bigint): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const formatted = formatDecimal4(abs, 2);
  const [intPart, fracPart] = formatted.split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}$${withCommas}.${fracPart}`;
}

export function addDecimal4(a: bigint, b: bigint): bigint {
  const sum = a + b;
  if (sum > MAX_ABS_SCALED || sum < -MAX_ABS_SCALED) {
    throw new RangeError('numeric(14,4) overflow on addition');
  }
  return sum;
}

export function subDecimal4(a: bigint, b: bigint): bigint {
  return addDecimal4(a, -b);
}

/**
 * Multiply two scaled-by-10,000 BigInts with exact half-away-from-zero rounding to 4 decimal places.
 */
export function mulDecimal4(a: bigint, b: bigint): bigint {
  const product = a * b; // scaled by 10^8
  const negative = product < 0n;
  const absProd = negative ? -product : product;
  const quotient = absProd / SCALE;
  const remainder = absProd % SCALE;
  const rounded = remainder >= SCALE / 2n ? quotient + 1n : quotient;
  if (rounded > MAX_ABS_SCALED) {
    throw new RangeError('numeric(14,4) overflow on multiplication');
  }
  return negative && rounded !== 0n ? -rounded : rounded;
}

/**
 * Round scaled-by-10,000 BigInt to exact cents (2 decimal places, half-away-from-zero).
 */
export function roundToCents(scaled: bigint): bigint {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const cents = abs / 100n;
  const rem = abs % 100n;
  const roundedCents = rem >= 50n ? cents + 1n : cents;
  const out = roundedCents * 100n;
  return negative && out !== 0n ? -out : out;
}

/**
 * Compare exact BigInt multiplication against naive IEEE-754 float arithmetic
 * to expose real-world rounding drift in LBM fractional quantities (LF, BF, MBF).
 */
export function compareFloatDrift(
  qtyStr: string,
  unitPriceStr: string,
): {
  exactScaled: bigint;
  exactString: string;
  naiveFloatRaw: number;
  naiveFloatRawString: string;
  hasBinaryFloatArtifact: boolean;
} {
  const q = parseDecimal4(qtyStr);
  const p = parseDecimal4(unitPriceStr);
  if (!q.ok || !p.ok) {
    throw new Error('Invalid decimal inputs for float drift comparison');
  }
  const exactScaled = mulDecimal4(q.scaled, p.scaled);
  const exactString = formatDecimal4(exactScaled, 2);
  const naiveFloatRaw = Number(qtyStr) * Number(unitPriceStr);
  const naiveFloatRawString = String(naiveFloatRaw);
  const hasBinaryFloatArtifact =
    naiveFloatRawString !== formatDecimal4(exactScaled, 0) &&
    naiveFloatRawString !== exactString;
  return {
    exactScaled,
    exactString,
    naiveFloatRaw,
    naiveFloatRawString,
    hasBinaryFloatArtifact,
  };
}
