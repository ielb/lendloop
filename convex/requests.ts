import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { LIMITS } from "./lib/constants";
import { addDays, isDate, overlaps, today } from "./lib/dates";
import { can, fail, requirePermission, requireSelf, requireUser, type Permission } from "./lib/permissions";
import { moveRequest, requestsFor } from "./lib/requests";
import { scheduleNotification } from "./notify";

const MAX_DAYS = 14; // RQ-3
const MAX_AHEAD = 60;

/** RQ-1–RQ-5, L-3 */
export const create = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    requirePermission(me, "request:create");
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt) fail("NOT_FOUND", "This tool no longer exists.");
    if (tool.ownerId === me._id) fail("FORBIDDEN", "You can't borrow your own tool.");

    const day = today();
    if (!isDate(startDate) || !isDate(endDate)) fail("INVALID", "Pick a start and end date.");
    if (startDate < day) fail("INVALID", "The start date can't be in the past.");
    if (endDate < startDate) fail("INVALID", "The end date must be on or after the start date.");
    if (endDate > addDays(startDate, MAX_DAYS - 1)) fail("INVALID", `A loan can last at most ${MAX_DAYS} days.`);
    if (startDate > addDays(day, MAX_AHEAD)) fail("INVALID", `The start date must be within ${MAX_AHEAD} days.`);

    const range = { startDate, endDate };
    if ((await requestsFor(ctx, toolId, "approved")).some((r) => overlaps(r, range)))
      fail("DATES_TAKEN", "These dates are already taken");

    const mine = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .collect();
    const pending = mine.filter((r) => r.status === "pending");
    if (pending.some((r) => r.toolId === toolId))
      fail("DUPLICATE", "You already have a pending request for this tool.");
    if (pending.length >= LIMITS.pendingPerBorrower)
      fail("LIMIT", `You have ${LIMITS.pendingPerBorrower} pending requests. Wait for answers or cancel one.`);

    const id = await ctx.db.insert("requests", { toolId, borrowerId: me._id, startDate, endDate, status: "pending" });
    await scheduleNotification(ctx, id, "pending"); // NT-1, NT-2: lender hears about it
    return id;
  },
});

/** Load a request and its tool, check the caller's permission and role in it. */
async function load(
  ctx: MutationCtx,
  id: Id<"requests">,
  permission: Permission,
  as: "lender" | "borrower",
) {
  const me = await requireUser(ctx);
  requirePermission(me, permission);
  const request = await ctx.db.get(id);
  if (!request) fail("NOT_FOUND", "This request no longer exists.");
  const tool = (await ctx.db.get(request.toolId))!;
  requireSelf(me, as === "lender" ? tool.ownerId : request.borrowerId);
  return request;
}

async function move(ctx: MutationCtx, request: Doc<"requests">, to: Doc<"requests">["status"], reason?: Doc<"requests">["declineReason"]) {
  if (!(await moveRequest(ctx, request, to, reason)))
    fail("INVALID_STATE", "This request was already handled.");
}

/** RQ-6, RQ-7 */
export const approve = mutation({
  args: { id: v.id("requests") },
  handler: async (ctx, { id }) => {
    const request = await load(ctx, id, "request:decide_own_tool", "lender");
    if (request.status !== "pending") fail("INVALID_STATE", "This request was already handled.");
    const approved = await requestsFor(ctx, request.toolId, "approved");
    if (approved.some((r) => overlaps(r, request))) fail("DATES_TAKEN", "These dates are already taken");
    await move(ctx, request, "approved");
    for (const other of await requestsFor(ctx, request.toolId, "pending"))
      if (other._id !== id && overlaps(other, request)) await moveRequest(ctx, other, "declined", "dates_taken");
  },
});

export const decline = mutation({
  args: { id: v.id("requests") },
  handler: async (ctx, { id }) => {
    const request = await load(ctx, id, "request:decide_own_tool", "lender");
    await move(ctx, request, "declined", "lender_declined");
  },
});

/** RQ-9 */
export const cancel = mutation({
  args: { id: v.id("requests") },
  handler: async (ctx, { id }) => {
    const request = await load(ctx, id, "request:cancel_own", "borrower");
    await move(ctx, request, "cancelled");
  },
});

/** RQ-8 */
export const markReturned = mutation({
  args: { id: v.id("requests") },
  handler: async (ctx, { id }) => {
    const request = await load(ctx, id, "loan:return_own_tool", "lender");
    await move(ctx, request, "returned");
  },
});

/** ACT-1: plain-words label for an automation event. */
function label(e: Doc<"automationEvents">) {
  const status = e.idempotencyKey.split(":")[2];
  const who = status === "pending" || status === "cancelled" ? "Lender" : "Borrower";
  switch (e.type) {
    case "notification_sent": return `${who} notified`;
    case "notification_failed": return `Notification to ${who.toLowerCase()} failed`;
    case "reminder_sent": return "Reminder sent";
    case "reminder_failed": return "Reminder failed";
    case "workflow_failed": return "Workflow failed";
  }
}

/** Shape for the views: names, not IDs, plus derived overdue and recent activity. */
export async function describe(ctx: QueryCtx, r: Doc<"requests">, day = today()) {
  const tool = await ctx.db.get(r.toolId);
  const lender = tool && (await ctx.db.get(tool.ownerId));
  const borrower = await ctx.db.get(r.borrowerId);
  return {
    _id: r._id,
    _creationTime: r._creationTime,
    toolName: tool?.name ?? "Removed tool",
    toolRemoved: !!tool?.removedAt,
    lenderName: lender?.name ?? "Neighbor",
    borrowerName: borrower?.name ?? "Neighbor",
    startDate: r.startDate,
    endDate: r.endDate,
    status: r.status,
    declineReason: r.declineReason,
    overdue: r.status === "approved" && r.endDate < day,
    activity: (
      await ctx.db.query("automationEvents").withIndex("by_request", (q) => q.eq("requestId", r._id)).order("desc").take(3)
    ).map((e) => ({ label: label(e), at: e._creationTime, failed: e.type.endsWith("_failed") })),
  };
}

const ORDER: Record<Doc<"requests">["status"], number> = { pending: 0, approved: 1, declined: 2, cancelled: 2, returned: 2 };
const sort = <T extends { status: Doc<"requests">["status"]; _creationTime: number }>(rows: T[]) =>
  rows.sort((a, b) => ORDER[a.status] - ORDER[b.status] || b._creationTime - a._creationTime);

/** RQ-10: My requests */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .collect();
    return sort(await Promise.all(rows.map((r) => describe(ctx, r))));
  },
});

/** RQ-11: Incoming requests on my tools, pending first */
export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .collect();
    const rows: Doc<"requests">[] = [];
    for (const t of tools)
      rows.push(...(await ctx.db.query("requests").withIndex("by_tool_status", (q) => q.eq("toolId", t._id)).collect()));
    return sort(await Promise.all(rows.map((r) => describe(ctx, r))));
  },
});

/** RQ-13: borrower, lender, or admin only */
export const get = query({
  args: { id: v.id("requests") },
  handler: async (ctx, { id }) => {
    const me = await requireUser(ctx);
    const r = await ctx.db.get(id);
    if (!r) return null;
    const tool = await ctx.db.get(r.toolId);
    const involved = r.borrowerId === me._id || tool?.ownerId === me._id;
    if (!involved && !can(me, "loan:view_all")) fail("FORBIDDEN", "You can't do that.");
    return describe(ctx, r);
  },
});
