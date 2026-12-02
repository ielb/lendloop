import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { LIMITS } from "./lib/constants";
import { today } from "./lib/dates";
import { can, fail, requirePermission, requireSelf, requireUser } from "./lib/permissions";
import { isOnLoan, moveRequest, requestsFor } from "./lib/requests";
import { category, condition } from "./schema";

const fields = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

function clean(args: { name: string; description: string }) {
  const name = args.name.trim();
  const description = args.description.trim();
  if (name.length < LIMITS.nameMin || name.length > LIMITS.nameMax)
    fail("INVALID", `Name must be ${LIMITS.nameMin} to ${LIMITS.nameMax} characters.`);
  if (description.length > LIMITS.descriptionMax)
    fail("INVALID", `Description must be ${LIMITS.descriptionMax} characters or fewer.`);
  return { name, description };
}

async function liveTool(ctx: MutationCtx, id: Doc<"tools">["_id"]) {
  const tool = await ctx.db.get(id);
  if (!tool || tool.removedAt) fail("NOT_FOUND", "This tool no longer exists.");
  return tool;
}

/** PUB-2, PUB-3: public, no auth. Name and category only. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const day = today();
    const tools = await ctx.db.query("tools").collect();
    const out: { name: string; category: string }[] = [];
    for (const t of tools) {
      if (t.removedAt || (await isOnLoan(ctx, t._id, day))) continue;
      out.push({ name: t.name, category: t.category });
    }
    return out;
  },
});

/** TL-6, TL-7, TL-8: all tools with availability, optional category filter. */
export const list = query({
  args: { category: v.optional(category) },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const day = today();
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();
    const live = tools.filter((t) => !t.removedAt);
    return Promise.all(
      live.map(async (t) => {
        const lender = await ctx.db.get(t.ownerId);
        return {
          _id: t._id,
          name: t.name,
          category: t.category,
          condition: t.condition,
          description: t.description,
          lenderName: lender?.name ?? "Neighbor",
          trustedLender: lender?.trustedLender ?? false,
          isMine: t.ownerId === me._id,
          canRemove: t.ownerId !== me._id && can(me, "tool:remove_any"),
          onLoan: await isOnLoan(ctx, t._id, day),
        };
      }),
    );
  },
});

/** TL-9: My listings, with availability and pending request count. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const day = today();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .collect();
    return Promise.all(
      tools
        .filter((t) => !t.removedAt)
        .map(async (t) => ({
          ...t,
          onLoan: await isOnLoan(ctx, t._id, day),
          pending: (await requestsFor(ctx, t._id, "pending")).length,
        })),
    );
  },
});

/** TL-1, TL-2, L-1, L-2 */
export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    requirePermission(me, "tool:create");
    const owned = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .collect();
    if (owned.filter((t) => !t.removedAt).length >= LIMITS.toolsPerNeighbor)
      fail("LIMIT", `You can list up to ${LIMITS.toolsPerNeighbor} tools.`);
    return ctx.db.insert("tools", { ...args, ...clean(args), ownerId: me._id });
  },
});

/** TL-3 */
export const update = mutation({
  args: { id: v.id("tools"), ...fields },
  handler: async (ctx, { id, ...args }) => {
    const me = await requireUser(ctx);
    requirePermission(me, "tool:update_own");
    const tool = await liveTool(ctx, id);
    requireSelf(me, tool.ownerId);
    await ctx.db.patch(id, { ...args, ...clean(args) });
  },
});

/** TL-4, TL-5, ADM-1, Flow F. Lender deletes own; admin removes any. */
export const remove = mutation({
  args: { id: v.id("tools") },
  handler: async (ctx, { id }) => {
    const me = await requireUser(ctx);
    const tool = await liveTool(ctx, id);
    const isLender = tool.ownerId === me._id;
    const asAdmin = !isLender && can(me, "tool:remove_any");
    if (isLender) requirePermission(me, "tool:delete_own");
    else if (!asAdmin) fail("FORBIDDEN", "You can't do that.");

    const open = await requestsFor(ctx, id, "approved");
    if (open.length && !asAdmin) fail("OPEN_LOAN", "Mark the loan returned first.");

    await ctx.db.patch(id, { removedAt: Date.now() });
    for (const r of await requestsFor(ctx, id, "pending"))
      await moveRequest(ctx, r, "declined", "tool_removed");
  },
});
