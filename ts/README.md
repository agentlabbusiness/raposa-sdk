# @raposa/sdk

```ts
import { Raposa, Denied, TimedOut } from "@raposa/sdk";

const gate = new Raposa();   // reads RAPOSA_API_KEY

export async function issueRefund(orderId: string, amountEur: number, reason: string) {
  let decision;
  try {
    decision = await gate.guard({
      action: "issue_refund",
      context: `Order ${orderId}, EUR ${amountEur.toFixed(2)}. Reason: ${reason}`,
      risk: amountEur >= 100 ? "high" : "medium",
      requestedBy: "support-agent",
    });
  } catch (e) {
    if (e instanceof Denied)   return `Refund not issued — a human declined: ${e.message}`;
    if (e instanceof TimedOut) return `Refund not issued — nobody answered in time`;
    throw e;
  }
  // the real refund goes here, and only here
  return `Refund issued. Approved by ${decision.decided_by} at ${decision.decided_at}.`;
}
```

`guard` resolves only when a named person approved; rejection or expiry throws `Denied`, silence throws
`TimedOut`. Also `create` (returns the id at once), `get`, `wait`, `me`, `exportAudit`. Request options pass
through: `remindAfterSec`, `escalateTo`, `approvers`, `required`, `webhookUrl`.

Zero dependencies, Node ≥ 18. Free sandbox key: https://raposa.group/start/ · Docs: https://raposa.group/docs/
