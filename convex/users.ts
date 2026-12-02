import { mutation, query } from "./_generated/server";
import { can, currentUser, fail } from "./lib/permissions";

/** ACC-3: create or refresh the caller's neighbor record from the Clerk JWT. */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) fail("UNAUTHORIZED", "Please sign in.");
    const name = identity.name ?? identity.email ?? "Neighbor";
    const fields = {
      name,
      firstName: identity.givenName ?? name.split(" ")[0],
      email: identity.email ?? "",
    };
    const existing = await currentUser(ctx);
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }
    return ctx.db.insert("users", {
      clerkId: identity.subject,
      ...fields,
      role: "user", // ACC-5: never from the client
      trustedLender: false,
    });
  },
});

/** The caller plus what the UI may show. UI hints only; Convex re-checks every call. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      name: user.name,
      trustedLender: user.trustedLender,
      isAdmin: can(user, "loan:view_all"),
    };
  },
});
