export type Json =
  string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };

export type Document = { readonly [key: string]: Json };

export type Documents = ReadonlyMap<string, Json>;

export class Unreadable extends Error {}

export interface Fields {
  has(key: string): boolean;
  text(key: string): string;
  texts(key: string): string[];
  oneOf<const T extends string>(key: string, options: readonly T[]): T;
  number(key: string): number;
  positive(key: string): number;
  positives(key: string): number[];
  whole(key: string, most: number): number;
  flag(key: string): boolean;
  day(key: string): string;
  moment(key: string): string;
  section(key: string): Fields;
  keys(): string[];
  pathOf(key: string): string;
}

export function isDocument(value: Json | undefined): value is Document {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAlmost(written: string, field: string): boolean {
  const found = written.toLowerCase();
  const key = field.toLowerCase();
  let start = 0;
  while (start < key.length && found[start] === key[start]) start += 1;
  const rest = key.slice(start);
  const other = found.slice(start);
  return (
    other === rest ||
    other.slice(1) === rest ||
    other === rest.slice(1) ||
    other.slice(1) === rest.slice(1) ||
    (other.slice(2) === rest.slice(2) && other[0] === rest[1] && other[1] === rest[0])
  );
}

const momentShape =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{3})?Z$/;

export function fieldsOf(value: Json | undefined, place = "", around: Document = {}): Fields {
  if (!isDocument(value)) {
    throw new Unreadable(
      place ? `${place.slice(0, -1)} does not hold fields` : "it does not hold fields",
    );
  }
  const has = (key: string) => {
    const outside = Object.keys(around).find((found) => isAlmost(found, key));
    if (outside !== undefined) {
      throw new Unreadable(`${outside} is not a field here, it must be ${place}${key}`);
    }
    if (Object.hasOwn(value, key)) return value[key] !== null;
    const typo = Object.keys(value).find((found) => isAlmost(found, key));
    if (typo !== undefined) {
      throw new Unreadable(`${place}${typo} is not a field here, it must be ${key}`);
    }
    return false;
  };
  const need = (key: string) => {
    if (!has(key)) throw new Unreadable(`${place}${key} is missing`);
    return value[key];
  };
  const text = (key: string) => {
    const found = need(key);
    if (typeof found !== "string" || found === "")
      throw new Unreadable(`${place}${key} must be a text`);
    return found;
  };
  const number = (key: string) => {
    const found = need(key);
    if (typeof found !== "number" || !Number.isFinite(found) || found < 0) {
      throw new Unreadable(`${place}${key} must be a number, zero or more`);
    }
    return found;
  };
  return {
    has,
    text,
    texts(key) {
      const found = has(key) ? need(key) : [];
      if (!Array.isArray(found) || found.some((item) => typeof item !== "string")) {
        throw new Unreadable(`${place}${key} must be a list of texts`);
      }
      return [...found];
    },
    oneOf(key, options) {
      const found = text(key);
      const option = options.find((one) => one === found);
      if (!option) throw new Unreadable(`${place}${key} must be one of ${options.join(", ")}`);
      return option;
    },
    number,
    positive(key) {
      const found = number(key);
      if (found === 0) throw new Unreadable(`${place}${key} must be more than zero`);
      return found;
    },
    positives(key) {
      const found = need(key);
      const isPositive = (item: Json) =>
        typeof item === "number" && Number.isFinite(item) && item > 0;
      if (!Array.isArray(found) || found.length === 0 || !found.every(isPositive)) {
        throw new Unreadable(`${place}${key} must be a list of numbers, each more than zero`);
      }
      return [...(found as number[])];
    },
    whole(key, most) {
      const found = need(key);
      if (typeof found !== "number" || !Number.isInteger(found) || found < 1 || found > most) {
        throw new Unreadable(`${place}${key} must be a whole number from 1 to ${most}`);
      }
      return found;
    },
    flag(key) {
      const found = has(key) ? need(key) : false;
      if (typeof found !== "boolean") throw new Unreadable(`${place}${key} must be true or false`);
      return found;
    },
    day(key) {
      const found = text(key);
      if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(found)) {
        throw new Unreadable(`${place}${key} must be a day, such as 2026-12-29`);
      }
      return found;
    },
    moment(key) {
      const found = text(key);
      if (!momentShape.test(found)) {
        throw new Unreadable(`${place}${key} must be a moment, such as 2026-12-29T10:00:00Z`);
      }
      return found.includes(".") ? found : found.replace("Z", ".000Z");
    },
    section: (key) => fieldsOf(has(key) ? value[key] : {}, `${place}${key}.`),
    keys: () => Object.keys(value),
    pathOf: (key) => `${place}${key}`,
  };
}
