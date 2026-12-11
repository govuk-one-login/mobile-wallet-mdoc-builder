# Mobile Wallet mdoc Builder

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A TypeScript library for building mdoc (ISO/IEC 18013-5) documents for use with GOV.UK Wallet. It
provides a type-safe API for constructing, signing, and encoding mdoc-based credentials, published as a
dual-format (ESM and CJS) npm package.

## What it does

- Validates a structured credential input and reports all problems at once as typed errors.
- Builds the ISO 18013-5 `IssuerSigned` structure: per-namespace `IssuerSignedItem`s with SHA-256
  value digests, the Mobile Security Object (MSO), and the `issuerAuth` COSE_Sign1.
- Embeds the holder's device public key (COSE_Key) in the MSO. The MSO `deviceKeyInfo` contains only
  the `deviceKey`; `keyAuthorizations` is omitted because this library issues no `DeviceSigned` data
  elements.
- Signs the MSO via a callback you provide, so your private key never enters the library.
- Returns the credential as bytes, hex, or base64url.

## What it does not do

- **It does not sign for you.** You pass a [`SigningFunction`](#signing); the library never holds a
  private key.
- **It does not manage keys or certificates.** You supply the SPKI device key and the DER certificate
  chain.
- **It only supports P-256 (ES256).** Other curves and algorithms are rejected.
- **It does not decode or verify mdocs.** This is a builder only.
- **It uses only the first certificate** in `certificateChain` at this time.

## Installation

```bash
npm install @govuk-one-login/mobile-wallet-mdoc-builder
```

Node.js 22 or later is required.

## Quick start

```ts
import {
  buildMdoc,
  DateFormat,
} from "@govuk-one-login/mobile-wallet-mdoc-builder";
import type {
  MdocBuilderInput,
  SigningFunction,
} from "@govuk-one-login/mobile-wallet-mdoc-builder";

const input: MdocBuilderInput = {
  documentType: "org.iso.18013.5.1.mDL",
  nameSpaces: new Map([
    [
      "org.iso.18013.5.1",
      [
        { elementIdentifier: "family_name", elementValue: "Doe" },
        { elementIdentifier: "given_name", elementValue: "Jane" },
        {
          elementIdentifier: "birth_date",
          elementValue: new Date("1990-01-01"),
          dateFormat: DateFormat.FullDate,
        },
      ],
    ],
  ]),
  deviceKey: spkiPublicKeyBytes, // Uint8Array, SPKI-encoded P-256 key
  credentialValidity: {
    validUntil: new Date("2030-01-01T00:00:00Z"),
  },
  statusList: { idx: 0, uri: "https://issuer.example/status/1" },
  certificateChain: [documentSignerCertDer], // Uint8Array[], DER-encoded
};

// You provide the signer; it receives the bytes to sign and returns a 64-byte P-256 signature.
const sign: SigningFunction = async (toBeSigned) => signWithYourKms(toBeSigned);

const mdoc = await buildMdoc(input, sign);

mdoc.asBase64Url(); // for an OID4VCI credential response
mdoc.asHex();
mdoc.asBytes();
```

## Supported element values and nesting

Each `DataElement` has an `elementIdentifier`, an `elementValue`, and an optional `dateFormat`. An
`elementValue` is a `DataElementValue`, which is one of:

- a **primitive**: `string`, `number`, `boolean`, `Date`, or `Uint8Array`;
- an **array of primitives**;
- a **`Map<string, primitive>`**; or
- an **array of such maps**.

Collections are bounded in size. **Primitive arrays** must be homogeneous — every value shares one
primitive type — while the values of a **map**, and the maps of an array of maps, may mix primitive
types (for example a string and `Date`s in the same map). Nesting is one level deep: arrays and maps
hold primitives, not other arrays or maps. All strings must be Latin-1 (ISO/IEC 8859-1). For the
full set of limits and rules see
[`docs/validation-rules.md`](docs/validation-rules.md).

## Tagging of dates

`Date` values are CBOR-tagged according to the element's `dateFormat`:

- `DateFormat.FullDate` → **Tag 1004** (`full-date`, `YYYY-MM-DD`).
- `DateFormat.DateTime` → **Tag 0** (`tdate`, RFC 3339 UTC date-time).

A single `dateFormat` applies to every `Date` in an element, including dates inside arrays and
maps. Values that are not dates are left unchanged.

`dateFormat` defaults to `DateTime` when omitted. It may only be set when the value is date-typed;
setting it on a non-date value is a validation error.

## Device key format

`deviceKey` is the holder's public key as **SPKI-encoded DER bytes** (`Uint8Array`). Only **ECDSA on the
P-256 curve** is supported at this time — any other key type or curve is rejected with an
`MdocBuilderError`. The library imports the key, builds the COSE_Key (EC2 / P-256, with `x` and `y`
zero-padded to 32 bytes).

The MSO `deviceKeyInfo` contains only the `deviceKey`. `keyAuthorizations` is omitted because this
library issues no `DeviceSigned` data elements.

## Validity info behaviour

`credentialValidity` maps to the ISO 18013-5 `ValidityInfo`. `signed` and `validFrom` are derived by the
library at build time; you cannot set them directly:

- **`signed`** — set to the current time when `buildMdoc` runs.
- **`validFrom`** — the later of your optional `earliestValidFrom` and `signed`. If
  `earliestValidFrom` is omitted or not after `signed`, `validFrom` equals `signed`.
- **`validUntil`** — required; passed through unchanged; must be in the future.
- **`expectedUpdate`** — optional; passed through unchanged.

## certificateChain

`certificateChain` is an array of **DER-encoded certificates** (`Uint8Array[]`). Only
`certificateChain[0]` — the document signing certificate — is used at this time, and it is placed in the
COSE unprotected header as `x5chain`.

## Signing

You provide a `SigningFunction`:

```ts
type SigningFunction = (toBeSigned: Uint8Array) => Promise<Uint8Array>;
```

The library calls it with the COSE `Sig_Structure` `toBeSigned` bytes and expects a **raw 64-byte P-256
signature** (`r || s`) in return. Pass those bytes straight to your signer with no extra hashing or
encoding.

## Error handling

All failures are thrown as [`MdocBuilderError`](src/types/mdocBuilderError.ts) — a typed `Error`
subclass. It is thrown when:

- **Input validation fails** — the error carries a `violations` array of `{ field, message }` entries
  describing every problem found (validation collects all issues, it does not stop at the first).
- **The device key cannot be used** — the SPKI bytes fail to import, or the key is not EC / not P-256.
- **Signing fails** — your `SigningFunction` throws (wrapped with `cause`), returns a non-`Uint8Array`,
  or returns a signature that is not 64 bytes.

```ts
import { MdocBuilderError } from "@govuk-one-login/mobile-wallet-mdoc-builder";

try {
  await buildMdoc(input, sign);
} catch (error) {
  if (error instanceof MdocBuilderError) {
    console.error(error.message);
    for (const violation of error.violations ?? []) {
      console.error(`${violation.field}: ${violation.message}`);
    }
  }
}
```

## Documentation

- [Component architecture](docs/component-architecture.md) — how `buildMdoc` composes its internal
  components.
- [Validation rules](docs/validation-rules.md) — the complete input validation reference.
- [Contributing](docs/contributing.md) — how to set up and contribute.
- [CBOR test guide](docs/cbor-test-guide.md) — maintainer reference for byte-exact encoding tests.
- [Release process](docs/release-process.md)

## Contributing

See [`docs/contributing.md`](docs/contributing.md).

## Licence

[MIT License](LICENSE)
