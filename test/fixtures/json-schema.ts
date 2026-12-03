/**
 * A JSON Schema validator for the tests, small enough to read: it knows the
 * keywords `schema.json` uses and throws on any other, so the schema cannot
 * come to rely on one that is not checked here.
 */

export type Schema = { readonly [key: string]: unknown };

/** Keywords that say something to a reader and nothing to a validator. */
const NOTES = new Set(['$schema', '$id', '$defs', 'title', 'description', 'default']);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function hasType(value: unknown, type: string): boolean {
  if (type === 'object') return isObject(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (type === 'number' || type === 'string' || type === 'boolean') return typeof value === type;
  throw new Error(`type: "${type}" is not known to this validator`);
}

/** Whether `value` is valid against `schema`, a part of the document `root`. */
export function isValid(root: Schema, value: unknown, schema: Schema = root): boolean {
  const check = (part: unknown, item: unknown) => isValid(root, item, part as Schema);
  for (const [keyword, rule] of Object.entries(schema)) {
    if (NOTES.has(keyword)) continue;
    let ok: boolean;
    switch (keyword) {
      case '$ref': {
        const name = /^#\/\$defs\/([A-Za-z]+)$/.exec(rule as string)?.[1];
        const target = name === undefined ? undefined : (root.$defs as Schema)[name];
        if (target === undefined) throw new Error(`$ref: nothing at "${String(rule)}"`);
        ok = check(target, value);
        break;
      }
      case 'type':
        ok = hasType(value, rule as string);
        break;
      case 'const':
        ok = value === rule;
        break;
      case 'enum':
        ok = (rule as unknown[]).includes(value);
        break;
      case 'anyOf':
        ok = (rule as Schema[]).some((part) => check(part, value));
        break;
      case 'properties':
        ok =
          !isObject(value) ||
          Object.entries(rule as Schema).every(
            ([key, part]) => !Object.hasOwn(value, key) || check(part, value[key]),
          );
        break;
      case 'required':
        ok = !isObject(value) || (rule as string[]).every((key) => Object.hasOwn(value, key));
        break;
      case 'additionalProperties': {
        if (rule !== false) throw new Error('additionalProperties: only false is known here');
        const known = Object.keys((schema.properties ?? {}) as Schema);
        ok = !isObject(value) || Object.keys(value).every((key) => known.includes(key));
        break;
      }
      case 'prefixItems':
        ok =
          !Array.isArray(value) ||
          (rule as Schema[]).every((part, i) => i >= value.length || check(part, value[i]));
        break;
      case 'items': {
        const from = ((schema.prefixItems ?? []) as unknown[]).length;
        ok = !Array.isArray(value) || value.slice(from).every((item) => check(rule, item));
        break;
      }
      case 'minItems':
        ok = !Array.isArray(value) || value.length >= (rule as number);
        break;
      case 'maxItems':
        ok = !Array.isArray(value) || value.length <= (rule as number);
        break;
      case 'minimum':
        ok = typeof value !== 'number' || value >= (rule as number);
        break;
      case 'exclusiveMinimum':
        ok = typeof value !== 'number' || value > (rule as number);
        break;
      case 'pattern':
        ok = typeof value !== 'string' || new RegExp(rule as string, 'u').test(value);
        break;
      default:
        throw new Error(`"${keyword}" is not known to this validator`);
    }
    if (!ok) return false;
  }
  return true;
}
