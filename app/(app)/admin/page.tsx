"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { useAppQuery } from "../ready";
import { Activity, Badge, Empty, StatusBadge, formatRange } from "../../ui";

const TABS = ["Loans", "Neighbors", "Automation"] as const;
type Filter = "all" | "pending" | "approved" | "overdue" | "returned";

export default function Admin() {
  const me = useAppQuery(api.users.me);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Loans");
  if (me === undefined) return null;
  if (!me?.isAdmin) return <Empty>This page is for admins.</Empty>;

  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Admin</h1>
      <div role="tablist" className="mb-6 flex gap-1 border-b border-stone-200">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t ? "border-emerald-700 font-medium" : "border-transparent text-stone-500"}`}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Loans" && <Loans />}
      {tab === "Neighbors" && <Neighbors />}
      {tab === "Automation" && <Automation />}
    </>
  );
}

function Loans() {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = useAppQuery(
    api.admin.listLoans,
    filter === "overdue" ? { overdue: true } : filter === "all" ? {} : { status: filter },
  );
  return (
    <>
      <select aria-label="Filter loans" className="field mb-4 w-auto" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
        <option value="all">All</option>
        <option value="pending">Pending</option>
        <option value="approved">On loan</option>
        <option value="overdue">Overdue</option>
        <option value="returned">Returned</option>
      </select>
      {rows === undefined ? null : rows.length === 0 ? (
        <Empty>Nothing here.</Empty>
      ) : (
        <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
          {rows.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{r.toolName}{r.toolRemoved && <span className="text-stone-400"> (removed)</span>}</p>
                <p className="text-xs text-stone-500">
                  {formatRange(r.startDate, r.endDate)} · {r.borrowerName} borrows from {r.lenderName}
                </p>
                <Activity items={r.activity} />
              </div>
              <StatusBadge r={r} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Neighbors() {
  const users = useAppQuery(api.admin.listNeighbors);
  const setTrusted = useMutation(api.admin.setTrusted);
  if (users === undefined) return null;
  return (
    <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
      {users.map((u) => (
        <li key={u._id} className="flex items-center gap-3 px-4 py-3">
          <span className="flex-1">{u.name}</span>
          {u.isAdmin && <Badge>Admin</Badge>}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={u.trustedLender} className="accent-emerald-700"
              onChange={(e) => setTrusted({ userId: u._id, trusted: e.target.checked })} />
            Trusted lender
          </label>
        </li>
      ))}
    </ul>
  );
}

const EVENT_LABEL: Record<string, string> = {
  notification_failed: "Notification failed",
  reminder_failed: "Reminder failed",
  workflow_failed: "Workflow run failed",
};

function Automation() {
  const events = useAppQuery(api.admin.listFailures);
  if (events === undefined) return null;
  if (events.length === 0) return <Empty>No failed workflow runs.</Empty>;
  return (
    <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
      {events.map((e) => (
        <li key={e._id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <Badge tone="red">{EVENT_LABEL[e.type] ?? e.type}</Badge>
          <span className="min-w-0 flex-1 truncate text-stone-600">{e.detail ?? e.idempotencyKey}</span>
          <time className="text-xs text-stone-500">{new Date(e._creationTime).toLocaleString()}</time>
        </li>
      ))}
    </ul>
  );
}
