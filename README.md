# Raposa SDKs

Thin, zero-dependency clients for [Raposa Aval](https://raposa.group) — human approval for AI agents with a
hash-chained, exportable audit trail. Both follow the same three rules:

| A human approved | proceed, keep the approval id in your logs |
|---|---|
| Rejected or expired | do not proceed — `Denied` |
| Nobody answered in time | do not proceed — `TimedOut`. Silence is not consent |

- [`python/`](python/) — `pip install raposa` · `from raposa import Raposa, Denied, TimedOut`
- [`ts/`](ts/) — `npm i @raposa/sdk` · `import { Raposa, Denied, TimedOut } from "@raposa/sdk"`

Until the registry releases land, install from this repository:
`pip install "git+https://github.com/agentlabbusiness/raposa-sdk#subdirectory=python"` ·
`npm i github:agentlabbusiness/raposa-sdk#main` (workspace `ts`).

Free sandbox key (100 approvals a month): https://raposa.group/start/ · Docs: https://raposa.group/docs/ · MIT · DC ESCRYPT SL
