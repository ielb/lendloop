/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { addDays, today } from "./lib/dates";
import { sign, verify } from "./lib/hmac";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const SECRET = "test-inbound-secret";

beforeEach(() => vi.stubEnv("CONVEX_INBOUND_SECRET", SECRET));
afterEach(() => vi.unstubAllEnvs());

describe("hmac", () => {
  test("valid, tampered, stale (INT-2, tests 18, 19)", async () => {
    const h = await sign(SECRET, '{"a":1}');
    const ts = h["X-LendLoop-Timestamp"], sig = h["X-LendLoop-Signature"];
    expect(await verify(SECRET, '{"a":1}', ts, sig)).toBe(true);
    expect(await verify(SECRET, '{"a":2}', ts, sig)).toBe(false);
    expect(await verify("other", '{"a":1}', ts, sig)).toBe(false);
    expect(await verify(SECRET, '{"a":1}', ts, sig, Date.now() + 301_000)).toBe(false);
    expect(await verify(SECRET, '{"a":1}', null, sig)).toBe(false);
  });
});

describe("POST /automation-events", () => {
  const post = async (t: ReturnType<typeof convexTest>, body: string, headers?: Record<string, string>) =>
    t.fetch("/automation-events", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(headers ?? (await sign(SECRET, body))) },
      body,
    });

  test("replay stores one record (INT-1, test 17)", async () => {
    const t = convexTest(schema, modules);
    const body = JSON.stringify({ idempotencyKey: "reminder:x:2026-12-02", type: "reminder_sent" });
    const headers = await sign(SECRET, body);
    expect((await post(t, body, headers)).status).toBe(200);
    const again = await post(t, body, headers);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ ok: true, created: false });
    expect(await t.run((ctx) => ctx.db.query("automationEvents").collect())).toHaveLength(1);
  });

  test("unsigned or tampered body is rejected (RM-6, test 18)", async () => {
    const t = convexTest(schema, modules);
    const body = JSON.stringify({ idempotencyKey: "k", type: "reminder_sent" });
    const headers = await sign(SECRET, body);
    expect((await post(t, body.replace("k", "j"), headers)).status).toBe(401);
    expect((await post(t, body, {})).status).toBe(401);
    expect((await post(t, JSON.stringify({ idempotencyKey: "k", type: "nope" }))).status).toBe(400);
    expect(await t.run((ctx) => ctx.db.query("automationEvents").collect())).toHaveLength(0);
  });
});

test("notification payload has only NT-3 fields and the right recipient (tests 26, NT-4)", async () => {
  const t = convexTest(schema, modules);
  const as = (name: string) => t.withIdentity({ subject: name, name, givenName: name, email: `${name}@x.test` });
  const [A, B] = [as("ann"), as("bob")];
  for (const n of [A, B]) await n.mutation(api.users.store, {});
  const toolId = await A.mutation(api.tools.create, { name: "Drill", category: "Power tools", condition: "Good", description: "secret notes" });
  const d = addDays(today(), 1);
  const id = await B.mutation(api.requests.create, { toolId, startDate: d, endDate: d });

  const created = await t.query(internal.notify.payload, { requestId: id, status: "pending" });
  expect(Object.keys(created!).sort()).toEqual(
    ["endDate", "event", "idempotencyKey", "recipient", "requestId", "startDate", "status", "toolName"],
  );
  expect(created).toMatchObject({ event: "request.created", recipient: { email: "ann@x.test", firstName: "ann" }, idempotencyKey: `notify:${id}:pending` });

  await A.mutation(api.requests.decline, { id });
  const declined = await t.query(internal.notify.payload, { requestId: id, status: "declined" });
  expect(declined).toMatchObject({ reason: "lender_declined", recipient: { email: "bob@x.test" } });
  expect(JSON.stringify(declined)).not.toContain("ann@x.test");
});


test("GET /overdue-loans: signed only, skips loans reminded today (RM-2, RM-3, tests 15, 16, 18)", async () => {
  const t = convexTest(schema, modules);
  const as = (name: string) => t.withIdentity({ subject: name, name, givenName: name, email: `${name}@x.test` });
  const [A, B] = [as("ann"), as("bob")];
  for (const n of [A, B]) await n.mutation(api.users.store, {});
  const toolId = await A.mutation(api.tools.create, { name: "Ladder", category: "Hand tools", condition: "Good", description: "" });
  const bob = (await t.run((ctx) => ctx.db.query("users").collect()))[1]._id;
  const loanId = await t.run((ctx) =>
    ctx.db.insert("requests", { toolId, borrowerId: bob, startDate: addDays(today(), -5), endDate: addDays(today(), -2), status: "approved" }),
  );
  const get = async (headers: Record<string, string>) => t.fetch("/overdue-loans", { method: "GET", headers });

  expect((await get({})).status).toBe(401);
  const res = await get(await sign(SECRET, ""));
  expect(res.status).toBe(200);
  const { loans } = await res.json();
  expect(loans).toEqual([{
    loanId, idempotencyKey: `reminder:${loanId}:${today()}`,
    borrower: { email: "bob@x.test", firstName: "bob" }, toolName: "Ladder", endDate: addDays(today(), -2), daysOverdue: 2,
  }]);

  const body = JSON.stringify({ idempotencyKey: loans[0].idempotencyKey, type: "reminder_sent", requestId: loanId });
  await t.fetch("/automation-events", { method: "POST", headers: await sign(SECRET, body), body });
  expect((await (await get(await sign(SECRET, ""))).json()).loans).toEqual([]);

  // ACT-1, ACT-2: borrower and lender see it on the loan.
  expect((await B.query(api.requests.mine, {}))[0].activity).toMatchObject([{ label: "Reminder sent", failed: false }]);
  expect((await A.query(api.requests.incoming, {}))[0].activity).toMatchObject([{ label: "Reminder sent" }]);
});
