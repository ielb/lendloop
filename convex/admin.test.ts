/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest(schema, modules);
  const as = (name: string) => t.withIdentity({ subject: name, name, email: `${name}@x.test` });
  const [A, B, Z] = [as("ann"), as("bob"), as("zoe")];
  for (const n of [A, B, Z]) await n.mutation(api.users.store, {});
  await t.mutation(internal.admin.promote, { email: "zoe@x.test" });
  const toolId = await A.mutation(api.tools.create, { name: "Drill", category: "Power tools", condition: "Good", description: "" });
  const bob = (await t.run((ctx) => ctx.db.query("users").collect()))[1]._id;
  await t.run((ctx) =>
    ctx.db.insert("requests", { toolId, borrowerId: bob, startDate: "2000-01-01", endDate: "2000-01-02", status: "approved" }),
  );
  return { t, A, B, Z };
}

test("non-admins can't use admin functions (tests 24, 33)", async () => {
  const { A } = await setup();
  await expect(A.query(api.admin.listLoans, {})).rejects.toThrow(/can't do that/);
  await expect(A.query(api.admin.listFailures, {})).rejects.toThrow(/can't do that/);
  const ids = await A.query(api.tools.list, {});
  expect(ids[0].canRemove).toBe(false);
  const users = await A.query(api.requests.mine, {});
  expect(users).toEqual([]);
  await expect(A.mutation(api.admin.setTrusted, { userId: (await A.query(api.users.me))!._id, trusted: true })).rejects.toThrow(/can't do that/);
});

test("admin sees all loans, filters overdue, marks trusted (tests 25, 36)", async () => {
  const { Z, B } = await setup();
  expect(await Z.query(api.admin.listLoans, {})).toHaveLength(1);
  expect(await Z.query(api.admin.listLoans, { overdue: true })).toMatchObject([{ overdue: true, borrowerName: "bob" }]);
  expect(await Z.query(api.admin.listLoans, { status: "pending" })).toHaveLength(0);
  const ann = (await Z.query(api.admin.listNeighbors, {})).find((u) => u.name === "ann")!;
  await Z.mutation(api.admin.setTrusted, { userId: ann._id, trusted: true });
  expect((await B.query(api.tools.list, {}))[0].trustedLender).toBe(true);
});
