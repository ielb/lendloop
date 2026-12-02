/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest(schema, modules);
  const as = (name: string) =>
    t.withIdentity({ subject: name, name, givenName: name, email: `${name}@x.test` });
  const A = as("ann"), B = as("bob"), Z = as("zoe");
  for (const n of [A, B, Z]) await n.mutation(api.users.store, {});
  await t.mutation(internal.admin.promote, { email: "zoe@x.test" });
  const drill = { name: "Drill", category: "Power tools", condition: "Good", description: "" } as const;
  const toolId = await A.mutation(api.tools.create, drill);
  return { t, A, B, Z, toolId, drill };
}

describe("tools access control", () => {
  test("public list returns name and category only (PUB-3)", async () => {
    const { t } = await setup();
    expect(await t.query(api.tools.listPublic, {})).toEqual([{ name: "Drill", category: "Power tools" }]);
  });

  test("signed-out callers are rejected (ACC-2)", async () => {
    const { t } = await setup();
    await expect(t.query(api.tools.list, {})).rejects.toThrow(/sign in/);
  });

  test("name length is validated (L-1, test 5)", async () => {
    const { A, drill } = await setup();
    await expect(A.mutation(api.tools.create, { ...drill, name: "Dr" })).rejects.toThrow(/3 to 60/);
  });

  test("another neighbor cannot edit or delete (TL-3, TL-4, test 6)", async () => {
    const { B, toolId, drill } = await setup();
    await expect(B.mutation(api.tools.update, { id: toolId, ...drill, name: "Mine" })).rejects.toThrow(/can't do that/);
    await expect(B.mutation(api.tools.remove, { id: toolId })).rejects.toThrow(/can't do that/);
  });

  test("lender cannot delete with an open loan, admin can (Flow F, test 13/14)", async () => {
    const { t, A, Z, toolId } = await setup();
    const borrowerId = (await t.run((ctx) => ctx.db.query("users").collect()))[1]._id;
    await t.run((ctx) =>
      ctx.db.insert("requests", { toolId, borrowerId, startDate: "2000-01-01", endDate: "2999-01-01", status: "approved" }),
    );
    const pendingId = await t.run((ctx) =>
      ctx.db.insert("requests", { toolId, borrowerId, startDate: "2999-02-01", endDate: "2999-02-02", status: "pending" }),
    );
    await expect(A.mutation(api.tools.remove, { id: toolId })).rejects.toThrow(/returned first/);
    await Z.mutation(api.tools.remove, { id: toolId });
    const pending = await t.run((ctx) => ctx.db.get(pendingId));
    expect(pending).toMatchObject({ status: "declined", declineReason: "tool_removed" });
    expect(await A.query(api.tools.mine, {})).toEqual([]);
  });

  test("role is never taken from the client (ACC-5)", async () => {
    const { t } = await setup();
    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(users.map((u) => u.role)).toEqual(["user", "user", "admin"]);
  });
});
