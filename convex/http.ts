import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { verify } from "./lib/hmac";

const MAX_BODY = 16 * 1024; // L-4
const TYPES = ["notification_sent", "notification_failed", "reminder_sent", "reminder_failed", "workflow_failed"] as const;

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

/** RM-6, INT-2: verify n8n's signature over the raw body. */
async function verified(req: Request, body: string) {
  return verify(
    process.env.CONVEX_INBOUND_SECRET ?? "",
    body,
    req.headers.get("X-LendLoop-Timestamp"),
    req.headers.get("X-LendLoop-Signature"),
  );
}

const http = httpRouter();

/** RM-2, RM-6: signed with the timestamp and an empty body ("<ts>."). */
http.route({
  path: "/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    if (!(await verified(req, ""))) return json(401, { error: "Invalid signature" });
    return json(200, { loans: await ctx.runQuery(internal.notify.overdue, {}) });
  }),
});

/** RM-5, INT-1: n8n writes back results. Same key twice → 200, one record. */
http.route({
  path: "/automation-events",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const body = await req.text();
    if (body.length > MAX_BODY) return json(413, { error: "Body too large" });
    if (!(await verified(req, body))) return json(401, { error: "Invalid signature" });

    let data: { idempotencyKey?: unknown; type?: unknown; requestId?: unknown; detail?: unknown };
    try {
      data = JSON.parse(body);
    } catch {
      return json(400, { error: "Invalid JSON" });
    }
    const { idempotencyKey, type, requestId, detail } = data;
    if (typeof idempotencyKey !== "string" || !idempotencyKey || idempotencyKey.length > 200)
      return json(400, { error: "idempotencyKey is required" });
    if (!TYPES.includes(type as (typeof TYPES)[number])) return json(400, { error: "Unknown type" });
    if (requestId !== undefined && typeof requestId !== "string") return json(400, { error: "Invalid requestId" });
    if (detail !== undefined && (typeof detail !== "string" || detail.length > 500)) return json(400, { error: "Invalid detail" });

    const created = await ctx.runMutation(internal.notify.recordEvent, {
      idempotencyKey,
      type: type as (typeof TYPES)[number],
      requestId,
      detail,
    });
    return json(200, { ok: true, created });
  }),
});

export default http;
