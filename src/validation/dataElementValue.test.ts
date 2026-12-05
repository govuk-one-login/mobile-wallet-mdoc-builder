import { describe, it, expect } from "vitest";
import { dataElementValueSchema } from "./dataElementValue.js";
import { mapZodErrorToValidationErrors } from "./errors.js";
import { VALIDATION_LIMITS } from "./constants.js";

const { maxLength } = VALIDATION_LIMITS.collections;

const accepts = (value: unknown) =>
  dataElementValueSchema.safeParse(value).success;

const errorsFor = (value: unknown) => {
  const result = dataElementValueSchema.safeParse(value);
  return result.success ? [] : mapZodErrorToValidationErrors(result.error);
};

describe("dataElementValueSchema — single primitives", () => {
  it("accepts a string", () => {
    expect(accepts("hello")).toBe(true);
  });

  it("accepts a number", () => {
    expect(accepts(42)).toBe(true);
  });

  it("accepts a boolean", () => {
    expect(accepts(true)).toBe(true);
  });

  it("accepts a valid Date", () => {
    expect(accepts(new Date("2020-01-01"))).toBe(true);
  });

  it("accepts a non-empty Uint8Array", () => {
    expect(accepts(new Uint8Array([1, 2, 3]))).toBe(true);
  });

  it("rejects an invalid primitive (empty string)", () => {
    expect(accepts("")).toBe(false);
  });

  it("rejects an unsupported type (plain object)", () => {
    expect(accepts({})).toBe(false);
  });
});

describe("dataElementValueSchema — primitive arrays", () => {
  it("accepts a homogeneous array of numbers", () => {
    expect(accepts([1, 2, 3])).toBe(true);
  });

  it("accepts a homogeneous array of strings", () => {
    expect(accepts(["a", "b"])).toBe(true);
  });

  it("accepts a homogeneous array of booleans", () => {
    expect(accepts([true, false, true])).toBe(true);
  });

  it("rejects an empty array", () => {
    expect(accepts([])).toBe(false);
  });

  it("rejects a mixed-type array", () => {
    expect(accepts([1, "a"])).toBe(false);
  });

  it("treats Date and string as distinct types", () => {
    expect(accepts([new Date("2020-01-01"), "a"])).toBe(false);
  });

  it("treats Uint8Array and number as distinct types", () => {
    expect(accepts([new Uint8Array([1]), 2])).toBe(false);
  });

  it("accepts a homogeneous array of Dates", () => {
    expect(accepts([new Date("2020-01-01"), new Date("2021-01-01")])).toBe(
      true,
    );
  });

  it("accepts an array at the maximum length", () => {
    expect(accepts(Array.from({ length: maxLength }, (_, i) => i))).toBe(true);
  });

  it("rejects an array over the maximum length", () => {
    expect(accepts(Array.from({ length: maxLength + 1 }, (_, i) => i))).toBe(
      false,
    );
  });
});

describe("dataElementValueSchema — primitive maps", () => {
  it("rejects an empty map", () => {
    expect(accepts(new Map())).toBe(false);
  });

  it("accepts a map mixing primitive types", () => {
    expect(
      accepts(
        new Map<string, unknown>([
          ["category_code", "B"],
          ["count", 1],
          ["issue_date", new Date("2020-03-15")],
        ]),
      ),
    ).toBe(true);
  });

  it("validates each value in a mixed map", () => {
    expect(
      accepts(
        new Map<string, unknown>([
          ["a", 1],
          ["b", ""],
        ]),
      ),
    ).toBe(false);
  });

  it("rejects a map with a non-string (numeric) key", () => {
    expect(accepts(new Map<unknown, unknown>([[1, "x"]]))).toBe(false);
  });

  it("accepts a map with a Latin-1 key", () => {
    expect(accepts(new Map([["nom", "x"]]))).toBe(true);
  });

  it("rejects a map with a non-Latin-1 key", () => {
    expect(accepts(new Map([["名前", "x"]]))).toBe(false);
  });

  it("accepts a map at the maximum size", () => {
    const entries = Array.from(
      { length: maxLength },
      (_, i) => [`k${i.toString()}`, i] as [string, number],
    );
    expect(accepts(new Map(entries))).toBe(true);
  });

  it("rejects a map over the maximum size", () => {
    const entries = Array.from(
      { length: maxLength + 1 },
      (_, i) => [`k${i.toString()}`, i] as [string, number],
    );
    expect(accepts(new Map(entries))).toBe(false);
  });
});

describe("dataElementValueSchema — arrays of maps", () => {
  it("accepts an array of maps", () => {
    expect(accepts([new Map([["a", 1]]), new Map([["b", 2]])])).toBe(true);
  });

  it("rejects an array containing an empty map", () => {
    // `[]` is rejected by the array length bounds; this exercises the
    // array-of-maps "each map must not be empty" rule.
    expect(accepts([new Map()])).toBe(false);
  });

  it("accepts a complex shape: maps with different keys, each mixing a string and Dates", () => {
    expect(
      accepts([
        new Map<string, unknown>([
          ["category_code", "B"],
          ["issue_date", new Date("2020-03-15")],
          ["expiry_date", new Date("2030-03-14")],
        ]),
        new Map<string, unknown>([
          ["vehicle_category_code", "A1"],
          ["issue_date", new Date("2020-03-15")],
          ["expiry_date", new Date("2030-03-14")],
        ]),
      ]),
    ).toBe(true);
  });

  it("rejects an array mixing a map and a primitive", () => {
    expect(accepts([new Map([["a", 1]]), "x"])).toBe(false);
  });

  it("rejects a nested array inside an array", () => {
    expect(accepts([[1]])).toBe(false);
  });

  it("rejects a map holding an array value", () => {
    expect(accepts(new Map<string, unknown>([["a", [1]]]))).toBe(false);
  });

  it("rejects an array containing a map with a non-string (numeric) key", () => {
    expect(accepts([new Map<unknown, unknown>([[1, "x"]])])).toBe(false);
  });

  it("rejects an array containing a map with a non-Latin-1 key", () => {
    expect(accepts([new Map([["名前", "x"]])])).toBe(false);
  });

  it("accepts an array where maps have different primitive types", () => {
    expect(accepts([new Map([["a", 1]]), new Map([["b", "two"]])])).toBe(true);
  });

  it("rejects an array of maps over the maximum length", () => {
    const maps = Array.from(
      { length: maxLength + 1 },
      (_, i) => new Map([["k", i]]),
    );
    expect(accepts(maps)).toBe(false);
  });

  it("accepts an array containing a map at the maximum size", () => {
    const entries = Array.from(
      { length: maxLength },
      (_, i) => [`k${i.toString()}`, i] as [string, number],
    );
    expect(accepts([new Map(entries)])).toBe(true);
  });

  it("rejects an array containing a map over the maximum size", () => {
    const entries = Array.from(
      { length: maxLength + 1 },
      (_, i) => [`k${i.toString()}`, i] as [string, number],
    );
    expect(accepts([new Map(entries)])).toBe(false);
  });
});

describe("dataElementValueSchema — error reporting for map values", () => {
  const tooSmallString = "Too small: expected string to have >=1 characters";

  it("reports an invalid value at its own key within a mixed map", () => {
    expect(
      errorsFor(
        new Map<string, string>([
          ["category_code", "B"],
          ["issue_type", ""],
        ]),
      ),
    ).toEqual([{ field: "issue_type", message: tooSmallString }]);
  });

  it("reports an invalid value with the index of its map within an array of maps", () => {
    expect(
      errorsFor([
        new Map<string, string | Date>([
          ["category_code", "B"],
          ["issue_date", new Date("2020-03-15T00:00:00Z")],
        ]),
        new Map<string, string | Date>([
          ["issue_date", new Date("2020-03-15T00:00:00Z")],
          ["category_code", ""],
        ]),
      ]),
    ).toEqual([{ field: "[1].category_code", message: tooSmallString }]);
  });

  it("reports each invalid value in a map separately", () => {
    expect(
      errorsFor(
        new Map<string, string>([
          ["category_code", ""],
          ["issue_type", ""],
        ]),
      ),
    ).toEqual([
      { field: "category_code", message: tooSmallString },
      { field: "issue_type", message: tooSmallString },
    ]);
  });

  it("reports a non-Latin-1 key as a path segment under the index of its map", () => {
    expect(
      errorsFor([new Map([["category_code", "B"]]), new Map([["名前", "x"]])]),
    ).toEqual([
      {
        field: "[1].名前",
        message: "must contain only Latin1 (ISO/IEC 8859-1) characters",
      },
    ]);
  });
});
