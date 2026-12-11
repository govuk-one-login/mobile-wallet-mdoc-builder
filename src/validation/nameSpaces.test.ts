import { describe, it, expect } from "vitest";
import { nameSpacesSchema } from "./nameSpaces.js";
import { mapZodErrorToValidationErrors } from "./errors.js";
import { VALIDATION_LIMITS } from "./constants.js";
import { DateFormat } from "../types/index.js";
import type { DataElement } from "../types/index.js";

const { maxDataElements, namespaceKey, elementIdentifier } =
  VALIDATION_LIMITS.nameSpaces;

const element = (overrides: Partial<DataElement> = {}): DataElement => ({
  elementIdentifier: "family_name",
  elementValue: "Smith",
  ...overrides,
});

const nameSpaces = (
  entries: [string, DataElement[]][],
): Map<string, DataElement[]> => new Map(entries);

const accepts = (value: unknown) => nameSpacesSchema.safeParse(value).success;

describe("nameSpacesSchema — map structure", () => {
  it("accepts a valid single-namespace map", () => {
    /*
      {
        "org.iso.18013.5.1": [{
          elementIdentifier: "family_name",
          elementValue: "Smith",
        }]
      }
     */
    expect(accepts(nameSpaces([["org.iso.18013.5.1", [element()]]]))).toBe(
      true,
    );
  });

  it("rejects an empty map", () => {
    expect(accepts(new Map())).toBe(false);
  });

  it("rejects a non-map value", () => {
    expect(accepts({ "org.iso.18013.5.1": [element()] })).toBe(false);
  });

  it("rejects an empty namespace key", () => {
    expect(accepts(nameSpaces([["", [element()]]]))).toBe(false);
  });

  it("accepts a namespace key at the maximum length", () => {
    const key = "a".repeat(namespaceKey.maxLength);
    expect(accepts(nameSpaces([[key, [element()]]]))).toBe(true);
  });

  it("rejects a namespace key over the maximum length", () => {
    const key = "a".repeat(namespaceKey.maxLength + 1);
    expect(accepts(nameSpaces([[key, [element()]]]))).toBe(false);
  });

  it("accepts a Latin-1 namespace key", () => {
    expect(accepts(nameSpaces([["café", [element()]]]))).toBe(true);
  });

  it("rejects a namespace key with non-Latin-1 characters", () => {
    const result = nameSpacesSchema.safeParse(
      nameSpaces([["名前", [element()]]]),
    );
    if (result.success) throw new Error("expected failure");

    const messages = result.error.issues.map((issue) => issue.message);
    expect(messages).toContain(
      "must contain only Latin1 (ISO/IEC 8859-1) characters",
    );
  });
});

describe("nameSpacesSchema — data element arrays", () => {
  it("rejects a namespace with no data elements", () => {
    expect(accepts(nameSpaces([["ns", []]]))).toBe(false);
  });

  it("accepts a namespace at the maximum number of data elements", () => {
    const elements = Array.from({ length: maxDataElements }, () => element());
    expect(accepts(nameSpaces([["ns", elements]]))).toBe(true);
  });

  it("rejects a namespace over the maximum number of data elements", () => {
    const elements = Array.from({ length: maxDataElements + 1 }, () =>
      element(),
    );
    expect(accepts(nameSpaces([["ns", elements]]))).toBe(false);
  });

  it("rejects an empty elementIdentifier", () => {
    expect(
      accepts(nameSpaces([["ns", [element({ elementIdentifier: "" })]]])),
    ).toBe(false);
  });

  it("rejects an elementIdentifier over the maximum length", () => {
    const id = "a".repeat(elementIdentifier.maxLength + 1);
    expect(
      accepts(nameSpaces([["ns", [element({ elementIdentifier: id })]]])),
    ).toBe(false);
  });

  it("accepts a Latin-1 elementIdentifier", () => {
    expect(
      accepts(nameSpaces([["ns", [element({ elementIdentifier: "prénom" })]]])),
    ).toBe(true);
  });

  it("rejects an elementIdentifier with non-Latin-1 characters", () => {
    const result = nameSpacesSchema.safeParse(
      nameSpaces([["ns", [element({ elementIdentifier: "名前" })]]]),
    );
    if (result.success) throw new Error("expected failure");

    const errors = mapZodErrorToValidationErrors(result.error);
    expect(errors).toContainEqual({
      field: "ns[0].elementIdentifier",
      message: "must contain only Latin1 (ISO/IEC 8859-1) characters",
    });
  });

  it("rejects an invalid elementValue", () => {
    expect(accepts(nameSpaces([["ns", [element({ elementValue: "" })]]]))).toBe(
      false,
    );
  });
});

describe("nameSpacesSchema — dateFormat cross-field rule", () => {
  describe("primitives", () => {
    it("accepts a Date value with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: new Date("2020-01-01"),
                  dateFormat: DateFormat.FullDate,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("accepts a Date value without a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            ["ns", [element({ elementValue: new Date("2020-01-01") })]],
          ]),
        ),
      ).toBe(true);
    });

    it("rejects a non-Date value with a dateFormat", () => {
      const result = nameSpacesSchema.safeParse(
        nameSpaces([
          [
            "ns",
            [
              element({
                elementValue: "Smith",
                dateFormat: DateFormat.DateTime,
              }),
            ],
          ],
        ]),
      );
      if (result.success) throw new Error("expected failure");

      const errors = mapZodErrorToValidationErrors(result.error);
      expect(errors).toContainEqual({
        field: "ns[0].dateFormat",
        message:
          "dateFormat must not be provided when elementValue is not date-typed",
      });
    });

    it("accepts a non-Date value without a dateFormat", () => {
      expect(
        accepts(nameSpaces([["ns", [element({ elementValue: "Smith" })]]])),
      ).toBe(true);
    });
  });

  describe("arrays", () => {
    it("accepts an array of Dates with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: [
                    new Date("2020-01-01"),
                    new Date("2021-01-01"),
                  ],
                  dateFormat: DateFormat.FullDate,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("accepts an array of Dates without a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: [
                    new Date("2020-01-01"),
                    new Date("2021-01-01"),
                  ],
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("rejects an array of non-Date values with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: [1, 2, 3],
                  dateFormat: DateFormat.DateTime,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(false);
    });

    it("accepts an array of non-Date values without a dateFormat", () => {
      expect(
        accepts(nameSpaces([["ns", [element({ elementValue: [1, 2, 3] })]]])),
      ).toBe(true);
    });
  });

  describe("maps", () => {
    it("accepts a Map of Dates with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: new Map([
                    ["issued", new Date("2020-01-01")],
                    ["expires", new Date("2021-01-01")],
                  ]),
                  dateFormat: DateFormat.DateTime,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("accepts a Map of Dates without a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: new Map([
                    ["issued", new Date("2020-01-01")],
                    ["expires", new Date("2021-01-01")],
                  ]),
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("rejects a Map of non-Date values with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: new Map([["count", 1]]),
                  dateFormat: DateFormat.DateTime,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(false);
    });

    it("accepts a mixed map holding a Date with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: new Map<string, Date | number>([
                    ["issued", new Date("2020-01-01")],
                    ["count", 1],
                  ]),
                  dateFormat: DateFormat.FullDate,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("rejects a mixed map with no Date and a dateFormat", () => {
      const result = nameSpacesSchema.safeParse(
        nameSpaces([
          [
            "ns",
            [
              element({
                elementValue: new Map<string, string | number>([
                  ["name", "Smith"],
                  ["count", 1],
                ]),
                dateFormat: DateFormat.DateTime,
              }),
            ],
          ],
        ]),
      );
      if (result.success) throw new Error("expected failure");

      const errors = mapZodErrorToValidationErrors(result.error);
      expect(errors).toContainEqual({
        field: "ns[0].dateFormat",
        message:
          "dateFormat must not be provided when elementValue is not date-typed",
      });
    });
  });

  describe("arrays of maps", () => {
    it("accepts an array of Maps of Dates with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: [new Map([["issued", new Date("2020-01-01")]])],
                  dateFormat: DateFormat.FullDate,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("accepts an array of Maps of Dates without a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: [new Map([["issued", new Date("2020-01-01")]])],
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("accepts an array of mixed Maps where any Map holds a Date, with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: [
                    new Map<string, string | Date>([
                      ["category_code", "B"],
                      ["issue_date", new Date("2020-03-15")],
                    ]),
                    new Map<string, string>([["category_code", "A1"]]),
                  ],
                  dateFormat: DateFormat.FullDate,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(true);
    });

    it("rejects an array of Maps of non-Date values with a dateFormat", () => {
      expect(
        accepts(
          nameSpaces([
            [
              "ns",
              [
                element({
                  elementValue: [new Map([["count", 1]])],
                  dateFormat: DateFormat.DateTime,
                }),
              ],
            ],
          ]),
        ),
      ).toBe(false);
    });
  });
});

describe("nameSpacesSchema — collects multiple violations", () => {
  const errorsFor = (value: unknown) => {
    const result = nameSpacesSchema.safeParse(value);
    return result.success ? [] : mapZodErrorToValidationErrors(result.error);
  };

  it("reports violations from several elements in one namespace with their own indexes", () => {
    expect(
      errorsFor(
        nameSpaces([
          [
            "ns",
            [
              element({ elementValue: new Map([["category_code", ""]]) }),
              element({ elementValue: [1, "kia"] }),
              element({ elementValue: "Doe" }),
            ],
          ],
        ]),
      ),
    ).toEqual([
      {
        field: "ns[0].elementValue.category_code",
        message: "Too small: expected string to have >=1 characters",
      },
      {
        field: "ns[1].elementValue",
        message: "all values must be the same primitive type",
      },
    ]);
  });

  it("reports a cross-field dateFormat violation alongside a violation in another namespace", () => {
    expect(
      errorsFor(
        nameSpaces([
          ["ns1", [element({ elementIdentifier: "" })]],
          [
            "ns2",
            [
              element({
                elementValue: "Smith",
                dateFormat: DateFormat.DateTime,
              }),
            ],
          ],
        ]),
      ),
    ).toEqual([
      {
        field: "ns1[0].elementIdentifier",
        message: "Too small: expected string to have >=1 characters",
      },
      {
        field: "ns2[0].dateFormat",
        message:
          "dateFormat must not be provided when elementValue is not date-typed",
      },
    ]);
  });

  it("reports violations from several namespaces under their own namespace keys", () => {
    expect(
      errorsFor(
        nameSpaces([
          [
            "first.namespace",
            [element({ elementValue: new Map([["category_code", ""]]) })],
          ],
          ["second.namespace", [element({ elementValue: [new Map()] })]],
        ]),
      ),
    ).toEqual([
      {
        field: "first.namespace[0].elementValue.category_code",
        message: "Too small: expected string to have >=1 characters",
      },
      {
        field: "second.namespace[0].elementValue",
        message: "each map must not be empty",
      },
    ]);
  });
});

describe("nameSpacesSchema — error reporting for map element values", () => {
  const errorsFor = (elementValue: unknown) => {
    const result = nameSpacesSchema.safeParse(
      new Map([["ns", [{ elementIdentifier: "x", elementValue }]]]),
    );
    return result.success ? [] : mapZodErrorToValidationErrors(result.error);
  };

  it("reports the empty map at the element's elementValue, not at the map's index", () => {
    expect(errorsFor([new Map([["category_code", "B"]]), new Map()])).toEqual([
      { field: "ns[0].elementValue", message: "each map must not be empty" },
    ]);
  });

  it("reports a generic Invalid input at elementValue for an invalid Date inside a map", () => {
    expect(
      errorsFor(
        new Map<string, string | Date>([
          ["category_code", "B"],
          ["issue_date", new Date("not a date")],
        ]),
      ),
    ).toEqual([{ field: "ns[0].elementValue", message: "Invalid input" }]);
  });

  it("reports a generic Invalid input at elementValue for a nested array", () => {
    expect(errorsFor([[1]])).toEqual([
      { field: "ns[0].elementValue", message: "Invalid input" },
    ]);
  });
});
