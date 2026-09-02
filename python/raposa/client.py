"""raposa — the Python client for Raposa Aval human approvals.

    gate = Raposa()                                   # RAPOSA_API_KEY from the environment
    decision = gate.guard(action="refund", context="order 42, EUR 120",
                          risk="high", requested_by="support-agent")
    # returns only when a human approved; Denied / TimedOut otherwise

Zero dependencies. Spec: raposa/docs/specs/R7-sdk.md
"""
import json
import os
import time
import urllib.error
import urllib.request

DEFAULT_BASE = "https://dcescrypt.com/api"
RISKS = ("low", "medium", "high")
__version__ = "0.1.0"


class RaposaError(Exception):
    """Base class for everything this client raises on purpose."""


class ApiError(RaposaError):
    def __init__(self, status, detail):
        super().__init__(f"Raposa API {status}: {detail}")
        self.status, self.detail = status, detail


class Denied(RaposaError):
    """A human rejected the request, or it expired before anyone decided."""

    def __init__(self, approval):
        self.approval = approval
        self.status = approval.get("status")
        self.decided_by = approval.get("decided_by") or None
        self.comment = approval.get("decision_comment")
        who = f" by {self.decided_by}" if self.decided_by else ""
        super().__init__(f"{self.status}{who}" + (f": {self.comment}" if self.comment else ""))


class TimedOut(RaposaError):
    """Nobody answered within wait_sec. The request is still open — silence is not consent."""

    def __init__(self, approval_id, wait_sec):
        super().__init__(f"no decision on {approval_id} within {wait_sec}s — not approved")
        self.approval_id, self.wait_sec = approval_id, wait_sec


def _http(method, url, headers, body, timeout):
    """(status, headers, bytes). Replaced in tests."""
    req = urllib.request.Request(url, method=method, data=body, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


class Raposa:
    def __init__(self, api_key=None, base_url=None, poll_sec=5.0, timeout=20.0):
        key = (api_key or os.environ.get("RAPOSA_API_KEY", "")).strip()
        if not key:
            raise ValueError("RAPOSA_API_KEY is not set — get a free sandbox key at https://raposa.group/start/")
        self._key = key
        self.base_url = (base_url or os.environ.get("RAPOSA_API_BASE") or DEFAULT_BASE).rstrip("/")
        self.poll_sec = poll_sec
        self.timeout = timeout

    def __repr__(self):
        return f"Raposa(base_url={self.base_url!r})"

    __str__ = __repr__

    # ---- transport ------------------------------------------------------------------

    def _request(self, method, path, payload=None):
        headers = {"Authorization": f"Bearer {self._key}", "Accept": "application/json",
                   "User-Agent": f"raposa-python/{__version__}"}
        body = None
        if payload is not None:
            body = json.dumps(payload).encode()
            headers["Content-Type"] = "application/json"
        status, hdrs, raw = _http(method, self.base_url + path, headers, body, self.timeout)
        if status == 429:
            retry = hdrs.get("Retry-After") or hdrs.get("retry-after") or "1"
            try:
                time.sleep(min(float(retry), 10))
            except ValueError:
                time.sleep(1)
            status, hdrs, raw = _http(method, self.base_url + path, headers, body, self.timeout)
        try:
            data = json.loads(raw or b"null")
        except ValueError:
            data = {"detail": raw.decode("utf-8", "replace")[:300]}
        if status >= 400:
            detail = data.get("detail") if isinstance(data, dict) else data
            raise ApiError(status, detail)
        return data

    # ---- API -------------------------------------------------------------------------

    @staticmethod
    def _body(action, context, risk, requested_by, expires_in_sec, webhook_url, extra):
        if risk not in RISKS:
            raise ValueError(f"risk must be one of {RISKS}, got {risk!r}")
        if not action or not context or not requested_by:
            raise ValueError("action, context and requested_by are required")
        body = {"action": action, "context": context, "risk": risk, "requested_by": requested_by}
        if expires_in_sec is not None:
            body["expires_in_sec"] = int(expires_in_sec)
        if webhook_url:
            body["webhook_url"] = webhook_url
        body.update(extra or {})
        return body

    def create(self, action, context, risk, requested_by, expires_in_sec=None, webhook_url=None, **extra):
        """Create an approval and return {"id", "status"} without waiting.
        Extra keyword arguments (remind_after_sec, escalate_to, approvers, required) pass through."""
        return self._request("POST", "/v1/approvals",
                             self._body(action, context, risk, requested_by, expires_in_sec, webhook_url, extra))

    def get(self, approval_id):
        return self._request("GET", f"/v1/approvals/{approval_id}")

    def me(self):
        return self._request("GET", "/v1/me")

    def export_audit(self):
        return self._request("GET", "/v1/audit/export")

    def wait(self, approval_id, wait_sec=600):
        """Block until decided. Returns the approval only if approved; raises Denied / TimedOut."""
        deadline = time.monotonic() + max(0, wait_sec)
        while True:
            a = self.get(approval_id)
            status = a.get("status")
            if status == "approved":
                return a
            if status in ("rejected", "expired"):
                raise Denied(a)
            if time.monotonic() >= deadline:
                raise TimedOut(approval_id, wait_sec)
            time.sleep(self.poll_sec)

    def guard(self, action, context, risk, requested_by, wait_sec=600, expires_in_sec=None, **extra):
        """Create and wait. Put it as the first line of any function that does something irreversible."""
        created = self.create(action, context, risk, requested_by, expires_in_sec=expires_in_sec, **extra)
        return self.wait(created["id"], wait_sec=wait_sec)
