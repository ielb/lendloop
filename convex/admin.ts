import { v } from "convex/values";
import { internalMutation, query, mutation } from "./_generated/server";
import { today } from "./lib/dates";
import { can, fail, requirePermission, requireUser } from "./lib/permissions";
import { describe } from "./requests";
import { requestStatus } from "./schema";

/** ACC-4: CLI only. `npx convex run admin:promote '{"email":"a@b.c"}'` */
export const promote = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new Error(`No neighbor with email ${email}. Sign in once first.`);
    await ctx.db.patch(user._id, { role: "admin" });
    return `${email} is now an admin`;
  },
});

/** ADM-2: every request and loan, filter by status or overdue. */
export const listLoans = query({
  args: { status: v.optional(requestStatus), overdue: v.optional(v.boolean()) },
  handler: async (ctx, { status, overdue }) => {
    const me = await requireUser(ctx);
    requirePermission(me, "loan:view_all");
    const day = today();
    const rows = overdue
      ? await ctx.db
          .query("requests")
          .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", day))
          .collect()
      : status
        ? (await ctx.db.query("requests").collect()).filter((r) => r.status === status)
        : await ctx.db.query("requests").order("desc").collect();
    return Promise.all(rows.map((r) => describe(ctx, r, day)));
  },
});

/** ADM-3 */
export const listNeighbors = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    requirePermission(me, "user:set_trusted");
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({ _id: u._id, name: u.name, isAdmin: can(u, "loan:view_all"), trustedLender: u.trustedLender }));
  },
});

export const setTrusted = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    const me = await requireUser(ctx);
    requirePermission(me, "user:set_trusted");
    if (!(await ctx.db.get(userId))) fail("NOT_FOUND", "This neighbor no longer exists.");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

/** ADM-4: recent failed automation events. */
export const listFailures = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    requirePermission(me, "automation:view_failures");
    const events = await ctx.db.query("automationEvents").order("desc").take(200);
    return events.filter((e) => e.type.endsWith("_failed")).slice(0, 50);
  },
});
