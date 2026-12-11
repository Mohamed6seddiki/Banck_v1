/**
 * Deterministic Canonical JSON & Hashing Rules (ARCHITECTURE.md Section 5.1).
 *
 * Guarantees byte-identical serialization across Node versions and object
 * key insertion orders so that SHA-256 hashes are stable across peers.
 *
 * Rules:
 *  1. Object keys are sorted lexicographically by UTF-16 code units.
 *  2. Keys with `undefined` values are omitted; `null` values are preserved.
 *  3. Arrays preserve element order.
 *  4. Numbers use standard IEEE-754 JSON representation; `-0` is normalized to `0`.
 *  5. Strings use NFC Unicode normalization.
 *
 * This module is pure: it must not import `node:fs`, `node:crypto`, or any
 * Node-only API so that `apps/web` can import it cleanly.
 */

/**
 * Serialize a value to deterministic canonical JSON.
 *
 * @param value - Any JSON-compatible value (objects, arrays, primitives).
 * @returns A canonical JSON string.
 */
export function canonicalJson(value: unknown): string {
  return serialize(value);
}

function serialize(value: unknown): string {
  if (value === null) {
    return 'null';
  }

  if (Array.isArray(value)) {
    const items = value.map((item) => serialize(item));
    return `[${items.join(',')}]`;
  }

  const type = typeof value;

  if (type === 'string') {
    return JSON.stringify(normalizeString(value as string));
  }

  if (type === 'number') {
    // Normalize -0 to 0; JSON.stringify already handles finite numbers
    // without trailing zeros. NaN/Infinity are not valid JSON and are
    // rejected by the canonical form.
    if (Number.isNaN(value) || !Number.isFinite(value)) {
      throw new Error('canonicalJson: non-finite number is not valid JSON');
    }
    const normalized = value === 0 ? 0 : value;
    return JSON.stringify(normalized);
  }

  if (type === 'boolean') {
    return value ? 'true' : 'false';
  }

  if (type === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((key) => obj[key] !== undefined)
      .sort(); // lexicographic by UTF-16 code units (default JS sort)

    const parts = keys.map((key) => `${JSON.stringify(key)}:${serialize(obj[key])}`);
    return `{${parts.join(',')}}`;
  }

  // undefined, function, symbol, bigint are not valid JSON.
  throw new Error(`canonicalJson: unsupported value of type "${type}"`);
}

/**
 * Normalize a string to NFC Unicode form.
 */
function normalizeString(input: string): string {
  return input.normalize('NFC');
}
