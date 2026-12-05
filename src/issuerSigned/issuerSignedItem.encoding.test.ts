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
        ["vehicle_category_code", "A1"],
        ["issue_date", issueDate],
        ["expiry_date", expiryDate],
      ]),
    ],
    ...(dateFormat === undefined ? {} : { dateFormat }),
  });

  const hexOfFirstItem = async (element: DataElement) => {
    const result = await buildIssuerSignedItems(
      makeNameSpaces([["org.iso.18013.5.1", [element]]]),
    );
    const items = result.issuerSignedItemBytes.get("org.iso.18013.5.1");
    return Buffer.from(items?.[0] ?? []).toString("hex");
  };

  it("encodes a single map mixing a string and a Date as full-date (Tag 1004)", async () => {
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "licence_category",
    //       "elementValue": {"category_code": "B", "issue_date": 1004("2020-03-15")}}>>)
    const hex = await hexOfFirstItem({
      elementIdentifier: "licence_category",
      elementValue: new Map<string, string | Date>([
        ["category_code", "B"],
        ["issue_date", issueDate],
      ]),
      dateFormat: DateFormat.FullDate,
    });

    expect(hex).toBe(
      "d818587ea4686469676573744944182a6672616e646f6d50aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa71656c656d656e744964656e746966696572706c6963656e63655f63617465676f72796c656c656d656e7456616c7565a26d63617465676f72795f636f646561426a69737375655f64617465d903ec6a323032302d30332d3135",
    );
  });

  it("encodes the qualification example with default date-time dates (Tag 0)", async () => {
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "qualification",
    //       "elementValue": [
    //         {"category_code": "B", "issue_date": 0("2020-03-15T00:00:00Z"), "expiry_date": 0("2030-03-14T00:00:00Z")},
    //         {"vehicle_category_code": "A1", "issue_date": 0("2020-03-15T00:00:00Z"), "expiry_date": 0("2030-03-14T00:00:00Z")}
    //       ]}>>)
    const hex = await hexOfFirstItem(qualification());

    expect(hex).toBe(
      "d818590103a4686469676573744944182a6672616e646f6d50aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa71656c656d656e744964656e7469666965726d7175616c696669636174696f6e6c656c656d656e7456616c756582a36d63617465676f72795f636f646561426a69737375655f64617465c074323032302d30332d31355430303a30303a30305a6b6578706972795f64617465c074323033302d30332d31345430303a30303a30305aa37576656869636c655f63617465676f72795f636f64656241316a69737375655f64617465c074323032302d30332d31355430303a30303a30305a6b6578706972795f64617465c074323033302d30332d31345430303a30303a30305a",
    );
  });

  it("encodes the qualification example with full-date dates (Tag 1004)", async () => {
    // 24(<<{"digestID": 42, "random": h'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    //       "elementIdentifier": "qualification",
    //       "elementValue": [
    //         {"category_code": "B", "issue_date": 1004("2020-03-15"), "expiry_date": 1004("2030-03-14")},
    //         {"vehicle_category_code": "A1", "issue_date": 1004("2020-03-15"), "expiry_date": 1004("2030-03-14")}
    //       ]}>>)
    const hex = await hexOfFirstItem(qualification(DateFormat.FullDate));

    expect(hex).toBe(
      "d81858e3a4686469676573744944182a6672616e646f6d50aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa71656c656d656e744964656e7469666965726d7175616c696669636174696f6e6c656c656d656e7456616c756582a36d63617465676f72795f636f646561426a69737375655f64617465d903ec6a323032302d30332d31356b6578706972795f64617465d903ec6a323033302d30332d3134a37576656869636c655f63617465676f72795f636f64656241316a69737375655f64617465d903ec6a323032302d30332d31356b6578706972795f64617465d903ec6a323033302d30332d3134",
    );
  });
});
