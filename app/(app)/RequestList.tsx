"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Activity, Empty, StatusBadge, errorMessage, formatRange } from "../ui";

type Row = {
  _id: Id<"requests">;
  toolName: string;
  lenderName: string;
  borrowerName: string;
  startDate: string;
  endDate: string;
  status: "pending" | "approved" | "declined" | "cancelled" | "returned";
  declineReason?: "lender_declined" | "dates_taken" | "tool_removed";
  overdue: boolean;
  activity: { label: string; at: number; failed: boolean }[];
};

/** Shared by My requests (borrower) and Incoming requests (lender). */
export function RequestList({ rows, as, empty }: { rows: Row[] | undefined; as: "borrower" | "lender"; empty: string }) {
  const approve = useMutation(api.requests.approve);
  const decline = useMutation(api.requests.decline);
  const cancel = useMutation(api.requests.cancel);
  const markReturned = useMutation(api.requests.markReturned);
  const [error, setError] = useState("");

  const act = (fn: (a: { id: Id<"requests"> }) => Promise<unknown>, id: Id<"requests">) => async () => {
    setError("");
    try {
      await fn({ id });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (rows === undefined) return null;
  if (rows.length === 0) return <Empty>{empty}</Empty>;

  return (
    <>
      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
      <ul className="grid gap-3">
        {rows.map((r) => (
          <li key={r._id} className="card flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{r.toolName}</p>
              <p className="text-xs text-stone-500">
                {formatRange(r.startDate, r.endDate)} ·{" "}
                {as === "borrower" ? `from ${r.lenderName}` : `requested by ${r.borrowerName}`}
              </p>
              <Activity items={r.activity} />
            </div>
            <StatusBadge r={r} />
            {as === "borrower" && r.status === "pending" && (
              <button className="btn-ghost" onClick={act(cancel, r._id)}>Cancel</button>
            )}
            {as === "lender" && r.status === "pending" && (
              <>
                <button className="btn-primary" onClick={act(approve, r._id)}>Approve</button>
                <button className="btn-ghost" onClick={act(decline, r._id)}>Decline</button>
              </>
            )}
            {as === "lender" && r.status === "approved" && (
              <button className="btn-ghost" onClick={act(markReturned, r._id)}>Mark returned</button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
