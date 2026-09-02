/**
 * @raposa/sdk — human approval for AI agents with a signed audit trail.
 *
 *   const gate = new Raposa();                       // RAPOSA_API_KEY from the environment
 *   const d = await gate.guard({ action: "refund", context: "order 42", risk: "high", requestedBy: "agent" });
 *   // resolves only when a human approved; throws Denied / TimedOut otherwise
 *
 * Zero dependencies, Node >= 18 (global fetch). Spec: raposa/docs/specs/R7-sdk.md
 */
export type Risk = "low" | "medium" | "high";
export const RISKS: Risk[] = ["low", "medium", "high"];
export const VERSION = "0.1.0";
const DEFAULT_BASE = "https://dcescrypt.com/api";

export interface Approval {
  id: string; status: "pending" | "approved" | "rejected" | "expired";
  action?: string; context?: string; risk?: Risk; requested_by?: string;
  decided_by?: string | null; decided_at?: string | null; decision_comment?: string | null;
  [k: string]: unknown;
}

export interface CreateOptions {
  action: string; context: string; risk: Risk; requestedBy: string;
  expiresInSec?: number; webhookUrl?: string;
  remindAfterSec?: number; escalateTo?: string; approvers?: string[]; required?: number;
}

export class RaposaError extends Error {}
export class ApiError extends RaposaError {
  constructor(public status: number, public detail: unknown) { super(`Raposa API ${status}: ${JSON.stringify(detail)}`); }
}
export class Denied extends RaposaError {
  status: string; decidedBy: string | null; comment: string | null;
  constructor(public approval: Approval) {
    const who = approval.decided_by ? ` by ${approval.decided_by}` : "";
    super(`${approval.status}${who}${approval.decision_comment ? `: ${approval.decision_comment}` : ""}`);
    this.status = approval.status; this.decidedBy = approval.decided_by || null; this.comment = approval.decision_comment || null;
  }
}
export class TimedOut extends RaposaError {
  constructor(public approvalId: string, public waitSec: number) {
    super(`no decision on ${approvalId} within ${waitSec}s — not approved`);
  }
}

export interface RaposaOptions {
  apiKey?: string; baseUrl?: string; pollMs?: number; timeoutMs?: number;
  fetch?: typeof fetch;
}

export class Raposa {
  readonly baseUrl: string;
  readonly pollMs: number;
  readonly timeoutMs: number;
  #key: string;
  #fetch: typeof fetch;

  constructor(opts: RaposaOptions = {}) {
    const env = (typeof process !== "undefined" ? process.env : {}) as Record<string, string | undefined>;
    const key = (opts.apiKey ?? env.RAPOSA_API_KEY ?? "").trim();
    if (!key) throw new Error("RAPOSA_API_KEY is not set — get a free sandbox key at https://raposa.group/start/");
    this.#key = key;
    this.baseUrl = (opts.baseUrl ?? env.RAPOSA_API_BASE ?? DEFAULT_BASE).replace(/\/+$/, "");
    this.pollMs = opts.pollMs ?? 5000;
    this.timeoutMs = opts.timeoutMs ?? 20000;
    this.#fetch = opts.fetch ?? globalThis.fetch;
  }

  toString(): string { return `Raposa(${this.baseUrl})`; }
  toJSON(): unknown { return { baseUrl: this.baseUrl }; }

  async #request<T>(method: string, path: string, payload?: unknown): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.#key}`, Accept: "application/json",
                                              "User-Agent": `raposa-js/${VERSION}` };
    const init: RequestInit = { method, headers };
    if (payload !== undefined) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(payload); }
    let res = await this.#fetch(this.baseUrl + path, init);
    if (res.status === 429) {
      const retry = Math.min(Number(res.headers.get("Retry-After") ?? "1") || 1, 10);
      await new Promise((r) => setTimeout(r, retry * 1000 * (this.pollMs === 0 ? 0 : 1)));
      res = await this.#fetch(this.baseUrl + path, init);
    }
    let data: any = null;
    try { data = await res.json(); } catch { data = { detail: await res.text().catch(() => "") }; }
    if (res.status >= 400) throw new ApiError(res.status, data?.detail ?? data);
    return data as T;
  }

  private body(o: CreateOptions): Record<string, unknown> {
    if (!RISKS.includes(o.risk)) throw new Error(`risk must be one of ${RISKS.join("|")}, got ${o.risk}`);
    if (!o.action || !o.context || !o.requestedBy) throw new Error("action, context and requestedBy are required");
    const b: Record<string, unknown> = { action: o.action, context: o.context, risk: o.risk, requested_by: o.requestedBy };
    if (o.expiresInSec != null) b.expires_in_sec = o.expiresInSec;
    if (o.webhookUrl) b.webhook_url = o.webhookUrl;
    if (o.remindAfterSec != null) b.remind_after_sec = o.remindAfterSec;
    if (o.escalateTo) b.escalate_to = o.escalateTo;
    if (o.approvers) b.approvers = o.approvers;
    if (o.required != null) b.required = o.required;
    return b;
  }

  /** Create an approval and return { id, status } without waiting. */
  async create(o: CreateOptions): Promise<{ id: string; status: string }> {
    return this.#request("POST", "/v1/approvals", this.body(o));   // async: validation errors reject, never throw
  }

  get(approvalId: string): Promise<Approval> { return this.#request("GET", `/v1/approvals/${approvalId}`); }
  me(): Promise<Record<string, unknown>> { return this.#request("GET", "/v1/me"); }
  exportAudit(): Promise<Record<string, unknown>> { return this.#request("GET", "/v1/audit/export"); }

  /** Resolve only if approved; throw Denied (rejected/expired) or TimedOut (silence). */
  async wait(approvalId: string, waitSec = 600): Promise<Approval> {
    const deadline = Date.now() + Math.max(0, waitSec) * 1000;
    for (;;) {
      const a = await this.get(approvalId);
      if (a.status === "approved") return a;
      if (a.status === "rejected" || a.status === "expired") throw new Denied(a);
      if (Date.now() >= deadline) throw new TimedOut(approvalId, waitSec);
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
  }

  /** Create and wait. The first line of anything irreversible. */
  async guard(o: CreateOptions & { waitSec?: number }): Promise<Approval> {
    const { waitSec = 600, ...rest } = o;
    const created = await this.create(rest);
    return this.wait(created.id, waitSec);
  }
}
