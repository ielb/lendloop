/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { addDays, today } from "./lib/dates";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const d = (n: number) => addDays(today(), n);

async function setup() {
  const t = convexTest(schema, modules);
  const as = (name: string) => t.withIdentity({ subject: name, name, email: `${name}@x.test` });
  const [A, B, C] = [as("ann"), as("bob"), as("cat")];
  for (const n of [A, B, C]) await n.mutation(api.users.store, {});
  const toolId = await A.mutation(api.tools.create, { name: "Drill", category: "Power tools", condition: "Good", description: "" });
  const req = (who: typeof A, s: number, e: number) => who.mutation(api.requests.create, { toolId, startDate: d(s), endDate: d(e) });
  const status = (id: string) => t.run(async (ctx) => (await ctx.db.get(id as never)) as unknown as { status: string; declineReason?: string });
  return { t, A, B, C, toolId, req, status };
}

describe("request lifecycle", () => {
  test("can't request own tool or bad dates (RQ-2, RQ-3, tests 7, 8)", async () => {
    const { A, B, req } = await setup();
    await expect(req(A, 1, 2)).rejects.toThrow(/own tool/);
    await expect(req(B, -1, 2)).rejects.toThrow(/past/);
    await expect(req(B, 3, 2)).rejects.toThrow(/on or after/);
    await expect(req(B, 1, 20)).rejects.toThrow(/at most 14/);
    await expect(req(B, 70, 71)).rejects.toThrow(/within 60/);
  });

  test("approve declines overlapping pending, blocks later overlap (RQ-4, RQ-7, tests 10, 12)", async () => {
    const { A, B, C, req, status, t } = await setup();
    const b = await req(B, 1, 3);
    const c = await req(C, 2, 4);
    const far = await req(C, 10, 11).catch(() => null); // duplicate pending for same tool → refused
    expect(far).toBeNull();
    await A.mutation(api.requests.approve, { id: b });
    expect(await status(b)).toMatchObject({ status: "approved" });
    expect(await status(c)).toMatchObject({ status: "declined", declineReason: "dates_taken" });
    const D = t.withIdentity({ subject: "dan", name: "dan", email: "dan@x.test" });
    await D.mutation(api.users.store, {});
    await expect(req(D, 2, 2)).rejects.toThrow(/already taken/);
  });

  test("a decided request can't be decided again (RQ-12, test 11)", async () => {
    const { A, B, req } = await setup();
    const b = await req(B, 1, 2);
    await A.mutation(api.requests.approve, { id: b });
    await expect(A.mutation(api.requests.approve, { id: b })).rejects.toThrow(/already handled/);
    await expect(A.mutation(api.requests.decline, { id: b })).rejects.toThrow(/already handled/);
  });

  test("only the right neighbor acts (tests 27, 28, 29, 31)", async () => {
    const { A, B, C, req, status } = await setup();
    const b = await req(B, 1, 2);
    await expect(C.mutation(api.requests.approve, { id: b })).rejects.toThrow(/can't do that/);
    await expect(B.mutation(api.requests.approve, { id: b })).rejects.toThrow(/can't do that/);
    await expect(A.mutation(api.requests.cancel, { id: b })).rejects.toThrow(/can't do that/);
    await A.mutation(api.requests.approve, { id: b });
    await expect(B.mutation(api.requests.cancel, { id: b })).rejects.toThrow(/already handled/);
    await expect(C.mutation(api.requests.markReturned, { id: b })).rejects.toThrow(/can't do that/);
    await A.mutation(api.requests.markReturned, { id: b });
    expect(await status(b)).toMatchObject({ status: "returned" });

    const c = await req(C, 5, 6);
    await C.mutation(api.requests.cancel, { id: c });
    expect(await status(c)).toMatchObject({ status: "cancelled" });
    const c2 = await req(C, 5, 6);
    await A.mutation(api.requests.decline, { id: c2 });
    expect(await status(c2)).toMatchObject({ status: "declined", declineReason: "lender_declined" });
  });

  test("requests are readable only by those involved (RQ-13, test 32)", async () => {
    const { A, B, C, req } = await setup();
    const b = await req(B, 1, 2);
    await expect(C.query(api.requests.get, { id: b })).rejects.toThrow(/can't do that/);
    expect((await A.query(api.requests.get, { id: b }))?.borrowerName).toBe("bob");
    expect(await B.query(api.requests.mine, {})).toHaveLength(1);
    expect(await A.query(api.requests.incoming, {})).toHaveLength(1);
    expect(await C.query(api.requests.incoming, {})).toHaveLength(0);
  });

  test("at most 10 pending requests (L-3, test 35)", async () => {
    const { t, A, B } = await setup();
    for (let i = 0; i < 11; i++) {
      const toolId = await A.mutation(api.tools.create, { name: `Tool ${i}`, category: "Garden", condition: "Good", description: "" });
      const call = B.mutation(api.requests.create, { toolId, startDate: d(1), endDate: d(1) });
      if (i < 10) await call;
      else await expect(call).rejects.toThrow(/10 pending/);
    }
    expect(t).toBeTruthy();
  });
});
