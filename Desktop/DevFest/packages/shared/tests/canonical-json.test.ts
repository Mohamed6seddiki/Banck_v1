import { describe, it, expect } from 'vitest';
import { canonicalJson } from '../src/canonical-json.js';

describe('canonicalJson (Gate 0.B)', () => {
  it('produces identical output regardless of object key insertion order', () => {
    const a = { zeta: 1, alpha: 2, mid: 3 };
    const b = { mid: 3, alpha: 2, zeta: 1 };
    const c = { alpha: 2, zeta: 1, mid: 3 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(canonicalJson(b)).toBe(canonicalJson(c));
    expect(canonicalJson(a)).toBe('{"alpha":2,"mid":3,"zeta":1}');
  });

  it('sorts nested object keys lexicographically', () => {
    const obj = { b: { d: 1, c: 2 }, a: { y: 1, z: 2 } };
    expect(canonicalJson(obj)).toBe('{"a":{"y":1,"z":2},"b":{"c":2,"d":1}}');
  });

  it('omits keys with undefined values but preserves null', () => {
    const obj = { a: undefined, b: null, c: 1 };
    expect(canonicalJson(obj)).toBe('{"b":null,"c":1}');
  });

  it('normalizes -0 to 0', () => {
    expect(canonicalJson({ x: -0 })).toBe('{"x":0}');
    expect(canonicalJson(-0)).toBe('0');
  });

  it('preserves array element order', () => {
    expect(canonicalJson([3, 1, 2])).toBe('[3,1,2]');
  });

  it('applies NFC Unicode normalization to strings', () => {
    // "e" + combining acute (U+0301) vs precomposed "é" (U+00E9)
    const decomposed = { s: 'e\u0301' };
    const composed = { s: '\u00e9' };
    expect(canonicalJson(decomposed)).toBe(canonicalJson(composed));
  });

  it('serializes primitives correctly', () => {
    expect(canonicalJson(null)).toBe('null');
    expect(canonicalJson(true)).toBe('true');
    expect(canonicalJson(false)).toBe('false');
    expect(canonicalJson(42)).toBe('42');
    expect(canonicalJson('hi')).toBe('"hi"');
  });

  it('rejects non-finite numbers', () => {
    expect(() => canonicalJson({ x: NaN })).toThrow();
    expect(() => canonicalJson({ x: Infinity })).toThrow();
  });
});
