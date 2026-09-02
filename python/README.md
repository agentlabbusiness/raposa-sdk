# raposa (Python)

```python
from raposa import Raposa, Denied, TimedOut

gate = Raposa()   # reads RAPOSA_API_KEY

def issue_refund(order_id, amount_eur, reason):
    try:
        decision = gate.guard(action="issue_refund",
                              context=f"Order {order_id}, EUR {amount_eur:.2f}. Reason: {reason}",
                              risk="high" if amount_eur >= 100 else "medium",
                              requested_by="support-agent")
    except Denied as exc:
        return f"Refund not issued — a human declined: {exc}"
    except TimedOut as exc:
        return f"Refund not issued — nobody answered in time: {exc}"
    # the real refund goes here, and only here
    return f"Refund issued. Approved by {decision['decided_by']} at {decision['decided_at']}."
```

`guard` returns only when a named person approved. Rejection or expiry raises `Denied`; silence raises
`TimedOut`. Every decision is sealed in a hash-chained audit log you can export (`gate.export_audit()`).

Also: `gate.create(...)` (no waiting, returns the id), `gate.get(id)`, `gate.wait(id)`, `gate.me()`.
Extra request options pass through: `remind_after_sec`, `escalate_to`, `approvers`, `required`, `webhook_url`.

Zero dependencies, Python ≥ 3.9. Free sandbox key: https://raposa.group/start/ · Docs: https://raposa.group/docs/
