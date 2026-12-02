import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { addDays, today } from "./lib/dates";
import { sign } from "./lib/hmac";
import { requestStatus } from "./schema";

const RETRY_DELAYS_MS = [10_000, 60_000, 300_000]; // NT-6: 3 retries
type Status = Doc<"requests">["status"];

/** NT-1: call from the same mutation that changed the status. */
export async function scheduleNotification(ctx: MutationCtx, requestId: Id<"requests">, status: Status) {
  await ctx.scheduler.runAfter(0, internal.notify.send, { requestId, status, attempt: 1 });
}

/** NT-2: who hears about which status. */
const RECIPIENT: Record<Status, "lender" | "borrower"> = {
  pending: "lender",
  cancelled: "lender",
  approved: "borrower",
  declined: "borrower",
  returned: "borrower",
};

/** NT-3: exactly these fields, nothing else. */
export const payload = internalQuery({
  args: { requestId: v.id("requests"), status: requestStatus },
  handler: async (ctx, { requestId, status }) => {
    const r = await ctx.db.get(requestId);
    if (!r) return null;
    const tool = await ctx.db.get(r.toolId);
    if (!tool) return null;
    const person = await ctx.db.get(RECIPIENT[status] === "lender" ? tool.ownerId : r.borrowerId);
    if (!person) return null;
    return {
      event: status === "pending" ? "request.created" : "request.status_changed",
      requestId: r._id,
      status,
      ...(status === "declined" && r.declineReason ? { reason: r.declineReason } : {}),
      recipient: { email: person.email, firstName: person.firstName },
      toolName: tool.name,
      startDate: r.startDate,
      endDate: r.endDate,
      idempotencyKey: `notify:${r._id}:${status}`,
    };
  },
});

export const send = internalAction({
  args: { requestId: v.id("requests"), status: requestStatus, attempt: v.number() },
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(internal.notify.payload, { requestId: args.requestId, status: args.status });
    if (!data) return;
    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    let error: string;
    if (!url || !secret) {
      error = "N8N_WEBHOOK_URL or N8N_WEBHOOK_SECRET is not set";
    } else {
      const body = JSON.stringify(data);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await sign(secret, body)) },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) return;
        error = `n8n responded ${res.status}`;
      } catch (e) {
        error = e instanceof Error ? e.message : "network error";
      }
    }
    const delay = RETRY_DELAYS_MS[args.attempt - 1];
    if (delay !== undefined && url && secret) {
      await ctx.scheduler.runAfter(delay, internal.notify.send, { ...args, attempt: args.attempt + 1 });
      return;
    }
    await ctx.runMutation(internal.notify.recordEvent, {
      idempotencyKey: `notify-failed:${args.requestId}:${args.status}`,
      requestId: args.requestId,
      type: "notification_failed",
      detail: `Notification for ${args.status} request failed after ${args.attempt} attempt(s): ${error}`,
    });
  },
});

/** INT-1: one record per idempotency key. Returns whether it was new. */
export const recordEvent = internalMutation({
  args: {
    idempotencyKey: v.string(),
    requestId: v.optional(v.string()),
    type: v.union(
      v.literal("notification_sent"),
      v.literal("notification_failed"),
      v.literal("reminder_sent"),
      v.literal("reminder_failed"),
      v.literal("workflow_failed"),
    ),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, { requestId, ...event }) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", event.idempotencyKey))
      .first();
    if (existing) return false;
    const id = requestId ? ctx.db.normalizeId("requests", requestId) : null;
    await ctx.db.insert("automationEvents", { ...event, ...(id ? { requestId: id } : {}) });
    return true;
  },
});

/** RM-2, RM-3: overdue loans without a reminder today. Keys are computed here, in APP_TIMEZONE. */
export const overdue = internalQuery({
  args: {},
  handler: async (ctx) => {
    const day = today();
    const loans = await ctx.db
      .query("requests")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", day))
      .collect();
    const out = [];
    for (const r of loans) {
      const idempotencyKey = `reminder:${r._id}:${day}`;
      const sent = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
        .first();
      if (sent) continue;
      const borrower = await ctx.db.get(r.borrowerId);
      const tool = await ctx.db.get(r.toolId);
      if (!borrower || !tool) continue;
      let daysOverdue = 0;
      while (addDays(r.endDate, daysOverdue) < day) daysOverdue++;
      out.push({
        loanId: r._id,
        idempotencyKey,
        borrower: { email: borrower.email, firstName: borrower.firstName },
        toolName: tool.name,
        endDate: r.endDate,
        daysOverdue,
      });
    }
    return out;
  },
});
