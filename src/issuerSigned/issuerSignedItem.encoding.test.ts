import { describe, expect, it, vi } from "vitest";
import type { DataElement, NameSpaces } from "../types";
import { DateFormat } from "../types";
import { hexToBytes } from "../test-helpers/hexToBytes.js";

// Mock node:crypto with seeded randomness — do NOT mock src/cbor (real encoder used)
vi.mock("node:crypto", () => {
  // digestId bytes: readUInt32BE(0) >>> 1 = 42, so readUInt32BE(0) = 84 = 0x54
  const digestIdBytes = Buffer.from([0x00, 0x00, 0x00, 0x54]);
  // salt: 16 bytes of 0xAA
  const saltBytes = Buffer.from(new Array(16).fill(0xaa));

  return {
    randomBytes: (size: number) => {
      if (size === 4) return digestIdBytes;
      if (size === 16) return saltBytes;
      return Buffer.alloc(size);
    },
  };
});

const { buildIssuerSignedItems } = await import("./issuerSignedItem.js");

function makeNameSpaces(entries: [string, DataElement[]][]): NameSpaces {
  return new Map(entries);
}

describe("issuerSignedItem byte-level smoke tests", () => {
  it("produces spec-correct bytes for a string element value", async () => {
    // Input: single element with string value "Smith"
    const nameSpaces = makeNameSpaces([
      [
        "org.iso.18013.5.1",
        [{ elementIdentifier: "family_name", elementValue: "Smith" }],
      ],
    ]);

    const result = await buildIssuerSignedItems(nameSpaces);

    // Expected bytes derived from cbor.me:
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "family_name", "elementValue": "Smith"}>>)
    // = D8 18 58 55 A4 68 "digestID" 18 2A 66 "random" 50 <16×AA>
    //   71 "elementIdentifier" 6B "family_name" 6C "elementValue" 65 "Smith"
    const expectedTag24Bytes = hexToBytes(
      "D8185855" +
        "A4" +
        "686469676573744944" +
        "182A" +
        "6672616E646F6D" +
        "50AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
        "71656C656D656E744964656E746966696572" +
        "6B66616D696C795F6E616D65" +
        "6C656C656D656E7456616C7565" +
        "65536D697468",
    );

    const items = result.issuerSignedItemBytes.get("org.iso.18013.5.1");
    expect(items).toBeDefined();
    expect(items).toHaveLength(1);
    expect(items?.[0]).toEqual(expectedTag24Bytes);

    // Verify the stored digest is SHA-256 of the tag24Bytes
    const expectedDigest = new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        expectedTag24Bytes as Uint8Array<ArrayBuffer>,
      ),
    );
    const digests = result.valueDigests.get("org.iso.18013.5.1");
    expect(digests).toBeDefined();
    const storedDigest = [...(digests?.values() ?? [])][0];
    expect(storedDigest).toEqual(expectedDigest);
  });

  it("produces spec-correct bytes for a full-date element value (Tag 1004)", async () => {
    // Input: single element with Date value and DateFormat.FullDate
    const nameSpaces = makeNameSpaces([
      [
        "org.iso.18013.5.1",
        [
          {
            elementIdentifier: "birth_date",
            elementValue: new Date("1990-01-15T00:00:00Z"),
            dateFormat: DateFormat.FullDate,
          },
        ],
      ],
    ]);

    const result = await buildIssuerSignedItems(nameSpaces);

    // Expected bytes derived from cbor.me:
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "birth_date", "elementValue": 1004("1990-01-15")}>>)
    // Total: 96 bytes (D8 18 58 5C + 92 inner bytes)
    const expectedTag24Bytes = hexToBytes(
      "D818585C" +
        "A4" +
        "686469676573744944" +
        "182A" +
        "6672616E646F6D" +
        "50AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
        "71656C656D656E744964656E746966696572" +
        "6A62697274685F64617465" +
        "6C656C656D656E7456616C7565" +
        "D903EC" +
        "6A313939302D30312D3135",
    );

    const items = result.issuerSignedItemBytes.get("org.iso.18013.5.1");
    expect(items).toBeDefined();
    expect(items).toHaveLength(1);
    expect(items?.[0]).toEqual(expectedTag24Bytes);
  });

  it("produces spec-correct bytes for a tdate element value (Tag 0)", async () => {
    // Input: single element with Date value (default tdate encoding)
    const nameSpaces = makeNameSpaces([
      [
        "org.iso.18013.5.1",
        [
          {
            elementIdentifier: "issue_date",
            elementValue: new Date("2024-03-01T00:00:00Z"),
          },
        ],
      ],
    ]);

    const result = await buildIssuerSignedItems(nameSpaces);

    // Expected bytes derived from cbor.me:
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "issue_date", "elementValue": 0("2024-03-01T00:00:00Z")}>>)
    // Total: 104 bytes (D8 18 58 64 + 100 inner bytes)
    const expectedTag24Bytes = hexToBytes(
      "D8185864" +
        "A4" +
        "686469676573744944" +
        "182A" +
        "6672616E646F6D" +
        "50AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
        "71656C656D656E744964656E746966696572" +
        "6A69737375655F64617465" +
        "6C656C656D656E7456616C7565" +
        "C0" +
        "74323032342D30332D30315430303A30303A30305A",
    );

    const items = result.issuerSignedItemBytes.get("org.iso.18013.5.1");
    expect(items).toBeDefined();
    expect(items).toHaveLength(1);
    expect(items?.[0]).toEqual(expectedTag24Bytes);
  });
});

describe("issuerSignedItem byte-level tests — mixed-type maps", () => {
  const issueDate = new Date("2020-03-15T00:00:00Z");
  const expiryDate = new Date("2030-03-14T00:00:00Z");

  const qualification = (dateFormat?: DateFormat): DataElement => ({
    elementIdentifier: "qualification",
    elementValue: [
      new Map<string, string | Date>([
        ["category_code", "B"],
        ["issue_date", issueDate],
        ["expiry_date", expiryDate],
      ]),
      new Map<string, string | Date>([
        ["category_code", "A1"],
        ["issue_date", issueDate],
        ["expiry_date", expiryDate],
      ]),
    ],
    ...(dateFormat === undefined ? {} : { dateFormat }),
  });

  const firstItemBytes = async (element: DataElement) => {
    const result = await buildIssuerSignedItems(
      makeNameSpaces([["org.iso.18013.5.1", [element]]]),
    );
    const items = result.issuerSignedItemBytes.get("org.iso.18013.5.1");
    expect(items).toHaveLength(1);
    return items?.[0];
  };

  it("encodes a single map mixing a string and a Date as full-date (Tag 1004)", async () => {
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "licence_category",
    //       "elementValue": {"category_code": "B", "issue_date": 1004("2020-03-15")}}>>)
    const bytes = await firstItemBytes({
      elementIdentifier: "licence_category",
      elementValue: new Map<string, string | Date>([
        ["category_code", "B"],
        ["issue_date", issueDate],
      ]),
      dateFormat: DateFormat.FullDate,
    });

    // Total: 130 bytes (D8 18 58 7E + 126 inner bytes)
    expect(bytes).toEqual(
      hexToBytes(
        "D818587E" +
          "A4" +
          "686469676573744944" +
          "182A" +
          "6672616E646F6D" +
          "50AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
          "71656C656D656E744964656E746966696572" +
          "706C6963656E63655F63617465676F7279" +
          "6C656C656D656E7456616C7565" +
          "A2" +
          "6D63617465676F72795F636F6465" +
          "6142" +
          "6A69737375655F64617465" +
          "D903EC" +
          "6A323032302D30332D3135",
      ),
    );
  });

  it("encodes the qualification example with default date-time dates (Tag 0)", async () => {
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "qualification",
    //       "elementValue": [
    //         {"category_code": "B", "issue_date": 0("2020-03-15T00:00:00Z"), "expiry_date": 0("2030-03-14T00:00:00Z")},
    //         {"category_code": "A1", "issue_date": 0("2020-03-15T00:00:00Z"), "expiry_date": 0("2030-03-14T00:00:00Z")}
    //       ]}>>)
    const bytes = await firstItemBytes(qualification());

    // Total: 255 bytes (D8 18 58 FB + 251 inner bytes)
    expect(bytes).toEqual(
      hexToBytes(
        "D81858FB" +
          "A4" +
          "686469676573744944" +
          "182A" +
          "6672616E646F6D" +
          "50AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
          "71656C656D656E744964656E746966696572" +
          "6D7175616C696669636174696F6E" +
          "6C656C656D656E7456616C7565" +
          "82" +
          "A3" +
          "6D63617465676F72795F636F6465" +
          "6142" +
          "6A69737375655F64617465" +
          "C074323032302D30332D31355430303A30303A30305A" +
          "6B6578706972795F64617465" +
          "C074323033302D30332D31345430303A30303A30305A" +
          "A3" +
          "6D63617465676F72795F636F6465" +
          "624131" +
          "6A69737375655F64617465" +
          "C074323032302D30332D31355430303A30303A30305A" +
          "6B6578706972795F64617465" +
          "C074323033302D30332D31345430303A30303A30305A",
      ),
    );
  });

  it("encodes the qualification example with full-date dates (Tag 1004)", async () => {
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "qualification",
    //       "elementValue": [
    //         {"category_code": "B", "issue_date": 1004("2020-03-15"), "expiry_date": 1004("2030-03-14")},
    //         {"category_code": "A1", "issue_date": 1004("2020-03-15"), "expiry_date": 1004("2030-03-14")}
    //       ]}>>)
    const bytes = await firstItemBytes(qualification(DateFormat.FullDate));

    // Total: 223 bytes (D8 18 58 DB + 219 inner bytes)
    expect(bytes).toEqual(
      hexToBytes(
        "D81858DB" +
          "A4" +
          "686469676573744944" +
          "182A" +
          "6672616E646F6D" +
          "50AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
          "71656C656D656E744964656E746966696572" +
          "6D7175616C696669636174696F6E" +
          "6C656C656D656E7456616C7565" +
          "82" +
          "A3" +
          "6D63617465676F72795F636F6465" +
          "6142" +
          "6A69737375655F64617465" +
          "D903EC6A323032302D30332D3135" +
          "6B6578706972795F64617465" +
          "D903EC6A323033302D30332D3134" +
          "A3" +
          "6D63617465676F72795F636F6465" +
          "624131" +
          "6A69737375655F64617465" +
          "D903EC6A323032302D30332D3135" +
          "6B6578706972795F64617465" +
          "D903EC6A323033302D30332D3134",
      ),
    );
  });

  it("leaves non-date values untouched in a map mixing every primitive type", async () => {
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "mixed_primitives",
    //       "elementValue": {"text": "B", "count": 1, "flag": true, "data": h'0102', "issue_date": 1004("2020-03-15")}}>>)
    const bytes = await firstItemBytes({
      elementIdentifier: "mixed_primitives",
      elementValue: new Map<
        string,
        string | number | boolean | Uint8Array | Date
      >([
        ["text", "B"],
        ["count", 1],
        ["flag", true],
        ["data", new Uint8Array([0x01, 0x02])],
        ["issue_date", issueDate],
      ]),
      dateFormat: DateFormat.FullDate,
    });

    // Total: 142 bytes (D8 18 58 8A + 138 inner bytes)
    expect(bytes).toEqual(
      hexToBytes(
        "D818588A" +
          "A4" +
          "686469676573744944" +
          "182A" +
          "6672616E646F6D" +
          "50AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
          "71656C656D656E744964656E746966696572" +
          "706D697865645F7072696D697469766573" +
          "6C656C656D656E7456616C7565" +
          "A5" +
          "6474657874" +
          "6142" +
          "65636F756E74" +
          "01" +
          "64666C6167" +
          "F5" +
          "6464617461" +
          "420102" +
          "6A69737375655F64617465" +
          "D903EC6A323032302D30332D3135",
      ),
    );
  });

  it("formats full-date dates using the UTC calendar day at the midnight boundary", async () => {
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "boundary_dates",
    //       "elementValue": {"last_second": 1004("2020-03-15"), "midnight": 1004("2020-03-16")}}>>)
    const bytes = await firstItemBytes({
      elementIdentifier: "boundary_dates",
      elementValue: new Map<string, Date>([
        ["last_second", new Date("2020-03-15T23:59:59Z")],
        ["midnight", new Date("2020-03-16T00:00:00Z")],
      ]),
      dateFormat: DateFormat.FullDate,
    });

    // Total: 136 bytes (D8 18 58 84 + 132 inner bytes)
    expect(bytes).toEqual(
      hexToBytes(
        "D8185884" +
          "A4" +
          "686469676573744944" +
          "182A" +
          "6672616E646F6D" +
          "50AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
          "71656C656D656E744964656E746966696572" +
          "6E626F756E646172795F6461746573" +
          "6C656C656D656E7456616C7565" +
          "A2" +
          "6B6C6173745F7365636F6E64" +
          "D903EC6A323032302D30332D3135" +
          "686D69646E69676874" +
          "D903EC6A323032302D30332D3136",
      ),
    );
  });
});
