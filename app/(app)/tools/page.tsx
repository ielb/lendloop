"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { useAppQuery } from "../ready";
import { CATEGORIES, type Category } from "@/convex/lib/constants";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge, Empty, errorMessage } from "../../ui";
import { RequestForm } from "./RequestForm";

export default function AllTools() {
  const [category, setCategory] = useState<Category | "">("");
  const tools = useAppQuery(api.tools.list, category ? { category } : {});
  const [requesting, setRequesting] = useState<Id<"tools"> | null>(null);
  const remove = useMutation(api.tools.remove);
  const [error, setError] = useState("");

  async function adminRemove(id: Id<"tools">) {
    if (!confirm("Remove this tool for everyone?")) return;
    setError("");
    try {
      await remove({ id });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">All tools</h1>
        <select
          aria-label="Filter by category"
          className="field w-auto"
          value={category}
          onChange={(e) => setCategory(e.target.value as Category | "")}
        >
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
      {tools === undefined ? null : tools.length === 0 ? (
        <Empty>No tools here yet.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {tools.map((t) => (
            <li key={t._id} className="card flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-medium">{t.name}</h2>
                {t.onLoan ? <Badge tone="amber">On loan</Badge> : <Badge tone="green">Available</Badge>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge>{t.category}</Badge>
                <Badge>{t.condition}</Badge>
              </div>
              {t.description && <p className="text-sm text-stone-600">{t.description}</p>}
              <p className="mt-auto text-xs text-stone-500">
                {t.isMine ? "Your tool" : `Lent by ${t.lenderName}`}
                {t.trustedLender && <> · <Badge tone="blue">Trusted lender</Badge></>}
              </p>
              {!t.isMine &&
                (requesting === t._id ? (
                  <RequestForm toolId={t._id} onDone={() => setRequesting(null)} />
                ) : (
                  <div className="flex gap-2">
                    <button className="btn-ghost" onClick={() => setRequesting(t._id)}>Request to borrow</button>
                    {t.canRemove && <button className="btn-danger" onClick={() => adminRemove(t._id)}>Remove</button>}
                  </div>
                ))}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
