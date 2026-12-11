/**
 * @hospital/shared — pure TypeScript, Zod schemas, canonical JSON, and
 * inferred types. No Node `fs`, `crypto`, or SQLite imports here so that
 * `apps/web` can import it cleanly.
 */

export { canonicalJson } from './canonical-json.js';

export * from './schemas/log.js';
export * from './schemas/fhir.js';
export * from './schemas/events.js';
export * from './schemas/api.js';
export * from './permissions.js';
