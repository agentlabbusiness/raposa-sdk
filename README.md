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
