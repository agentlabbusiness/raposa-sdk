# Raposa SDKs

Thin, zero-dependency clients for [Raposa Aval](https://raposa.group) — human approval for AI agents with a
hash-chained, exportable audit trail. Both follow the same three rules:

| A human approved | proceed, keep the approval id in your logs |
|---|---|
| Rejected or expired | do not proceed — `Denied` |
| Nobody answered in time | do not proceed — `TimedOut`. Silence is not consent |

- [`python/`](python/) — `pip install raposa` · `from raposa import Raposa, Denied, TimedOut`
- [`ts/`](ts/) — `npm i raposa-sdk` · `import { Raposa, Denied, TimedOut } from "raposa-sdk"`

Published registry versions: Python `raposa==0.1.0` and TypeScript `raposa-sdk@0.1.0`.
These are Approval API clients. An approved result is a decision, not an execution receipt. Gate the next step explicitly and verify its external outcome; the SDKs do not perform Stripe execution or enforce actions routed outside Raposa.

Free sandbox key (100 approvals a month): https://raposa.group/start/ · Docs: https://raposa.group/docs/ · MIT · DC ESCRYPT SL

## Where Raposa SDK fits

This client uses the Raposa Aval Approval API. In the protected backend, Agent Core enforces approved actions, Trust Fabric checks required trust evidence, and Interlayer Sync delivers signed receipts. DRIDAM governs structured review, verification, integrity and acceptance; its standalone evidence is separate from Raposa’s production sandbox validation. Financial Execution Safety / Stripe Adapter is a separate backend path with Stripe Sandbox evidence only.

See the [public architecture](https://raposa.group/docs/#workflow-architecture), [client quick start](https://raposa.group/docs/#quick-start) and [verified evidence](https://raposa.group/docs/#verified-results).

## Verification scope

Local regression checks on December 28, 2026 passed for the tested Agent Core adapters, including stale revision rejection and independently verifiable receipts. The n8n node passed 14 local tests. These client integrations expose the Approval API. Protected execution requires a supported backend path, and these checks do not establish guarantees for arbitrary CRM operations. See the [architecture and evidence](https://raposa.group/docs/#verified-results).

See [public scenarios](https://raposa.group/docs/#public-scenarios) and [evidence scope](https://raposa.group/docs/#evidence-matrix) for the supported backend examples.
