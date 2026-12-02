import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

// PRD 7.11. Code checks permissions, never role names.
const USER = [
  "tool:create",
  "tool:update_own",
  "tool:delete_own",
  "request:create",
  "request:cancel_own",
  "request:decide_own_tool",
  "loan:return_own_tool",
] as const;
const ADMIN_ONLY = [
  "tool:remove_any",
  "loan:view_all",
  "user:set_trusted",
  "automation:view_failures",
] as const;

export type Permission = (typeof USER)[number] | (typeof ADMIN_ONLY)[number];

const ROLE_PERMISSIONS: Record<Doc<"users">["role"], ReadonlySet<Permission>> = {
  user: new Set(USER),
  admin: new Set([...USER, ...ADMIN_ONLY]),
};

export function fail(code: string, message: string): never {
  throw new ConvexError({ code, message });
}

export function can(user: Doc<"users">, permission: Permission) {
  return ROLE_PERMISSIONS[user.role].has(permission);
}

/** Caller's neighbor record, or null when signed out / not stored yet. */
export async function currentUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();
}

export async function requireUser(ctx: QueryCtx) {
  const user = await currentUser(ctx);
  if (!user) fail("UNAUTHORIZED", "Please sign in.");
  return user;
}

export function requirePermission(user: Doc<"users">, permission: Permission) {
  if (!can(user, permission)) fail("FORBIDDEN", "You can't do that.");
}

/** For `_own` permissions: the caller must be the given neighbor. */
export function requireSelf(user: Doc<"users">, ownerId: Doc<"users">["_id"]) {
  if (user._id !== ownerId) fail("FORBIDDEN", "You can't do that.");
}
