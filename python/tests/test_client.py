"""R7 — Python SDK contract tests. Spec: raposa/docs/specs/R7-sdk.md. Written before the code."""
import json

import pytest

import raposa
from raposa import ApiError, Denied, Raposa, TimedOut


class Fake:
    """Stands in for urllib: records requests, scripts responses."""

    def __init__(self):
        self.calls = []
        self.status_after = 1          # reads until decided
        self.final = "approved"
        self.fail_with = None          # (status, body) for every call
        self.rate_limit_once = False
        self.reads = 0

    def __call__(self, method, url, headers, body, timeout):
        self.calls.append((method, url, headers, body))
        if self.rate_limit_once:
            self.rate_limit_once = False
            return 429, {"Retry-After": "0"}, b'{"detail":"slow down"}'
        if self.fail_with:
            return self.fail_with[0], {}, json.dumps({"detail": self.fail_with[1]}).encode()
        if method == "POST" and url.endswith("/v1/approvals"):
            return 200, {}, b'{"id":"ap-9","status":"pending"}'
        if method == "GET" and url.endswith("/v1/approvals/ap-9"):
            self.reads += 1
            done = self.reads >= self.status_after
            return 200, {}, json.dumps({"id": "ap-9", "status": self.final if done else "pending",
                                        "decided_by": "approver:anna" if done else "",
                                        "decided_at": "2026-09-03T00:00:00.000000Z" if done else None,
                                        "decision_comment": "fine" if done else None}).encode()
        if url.endswith("/v1/me"):
            return 200, {}, b'{"name":"acme","plan":"sandbox","remaining":99}'
        return 404, {}, b'{"detail":"no"}'


@pytest.fixture
def fake(monkeypatch):
    f = Fake()
    monkeypatch.setattr(raposa.client, "_http", f)
    return f


@pytest.fixture
def gate(fake):
    return Raposa(api_key="k-test", base_url="https://api.test", poll_sec=0)


def test_guard_returns_only_when_approved(gate, fake):
    fake.status_after = 3
    d = gate.guard(action="refund", context="order 42", risk="high", requested_by="agent", wait_sec=30)
    assert d["status"] == "approved" and d["decided_by"] == "approver:anna" and d["id"] == "ap-9"
    assert fake.reads == 3
    assert fake.calls[0][2]["Authorization"] == "Bearer k-test"


@pytest.mark.parametrize("final", ["rejected", "expired"])
def test_guard_raises_denied(gate, fake, final):
    fake.final = final
    with pytest.raises(Denied) as e:
        gate.guard(action="refund", context="x", risk="low", requested_by="a")
    assert e.value.status == final and e.value.decided_by == "approver:anna"


def test_guard_times_out_instead_of_pretending(gate, fake):
    fake.status_after = 10 ** 6
    with pytest.raises(TimedOut) as e:
        gate.guard(action="refund", context="x", risk="low", requested_by="a", wait_sec=0)
    assert e.value.approval_id == "ap-9"


def test_api_error_carries_status_and_detail(gate, fake):
    fake.fail_with = (401, "bad key")
    with pytest.raises(ApiError) as e:
        gate.create(action="x", context="y", risk="low", requested_by="a")
    assert e.value.status == 401 and "bad key" in str(e.value)


def test_429_is_retried_once(gate, fake):
    fake.rate_limit_once = True
    out = gate.create(action="x", context="y", risk="low", requested_by="a")
    assert out["id"] == "ap-9" and len(fake.calls) == 2


def test_bad_risk_never_hits_the_api(gate, fake):
    with pytest.raises(ValueError):
        gate.create(action="x", context="y", risk="critical", requested_by="a")
    assert fake.calls == []


def test_key_from_env_and_never_in_repr(monkeypatch, fake):
    monkeypatch.setenv("RAPOSA_API_KEY", "env-secret")
    g = Raposa(base_url="https://api.test")
    assert "env-secret" not in repr(g) and "env-secret" not in str(g)
    g.me()
    assert fake.calls[-1][2]["Authorization"] == "Bearer env-secret"


def test_missing_key_is_a_clear_error(monkeypatch):
    monkeypatch.delenv("RAPOSA_API_KEY", raising=False)
    with pytest.raises(ValueError) as e:
        Raposa()
    assert "RAPOSA_API_KEY" in str(e.value)
