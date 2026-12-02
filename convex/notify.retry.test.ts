/// <reference types="vite/client" />
// Own file: scheduled sends from other tests would otherwise hit this test's fake n8n.
import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { addDays, today } from "./lib/dates";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

test("n8n down → 4 attempts, then notification_failed (NT-6, test 21)", async () => {
  vi.useFakeTimers();
  vi.stubEnv("N8N_WEBHOOK_URL", "http://n8n.test/webhook");
  vi.stubEnv("N8N_WEBHOOK_SECRET", "s");
  const fetchMock = vi.fn(async () => new Response("down", { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  try {
    const t = convexTest(schema, modules);
    const as = (name: string) => t.withIdentity({ subject: name, name, email: `${name}@x.test` });
    const [A, B] = [as("ann"), as("bob")];
    for (const n of [A, B]) await n.mutation(api.users.store, {});
    const toolId = await A.mutation(api.tools.create, { name: "Drill", category: "Power tools", condition: "Good", description: "" });
    const d = addDays(today(), 1);
    await B.mutation(api.requests.create, { toolId, startDate: d, endDate: d });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const events = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(events).toMatchObject([{ type: "notification_failed" }]);
    expect(events[0].detail).toContain("4 attempt");
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
