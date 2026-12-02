"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage } from "../../ui";

const iso = (d: Date) => d.toLocaleDateString("en-CA");

export function RequestForm({ toolId, onDone }: { toolId: Id<"tools">; onDone: () => void }) {
  const create = useMutation(api.requests.create);
  const min = iso(new Date());
  const [startDate, setStart] = useState(min);
  const [endDate, setEnd] = useState(min);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await create({ toolId, startDate, endDate });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (sent)
    return (
      <p className="text-sm text-emerald-800">
        Request sent. Track it in My requests.{" "}
        <button className="underline" onClick={onDone}>Close</button>
      </p>
    );

  return (
    <form onSubmit={submit} className="grid gap-2 border-t border-stone-100 pt-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs text-stone-600">
          From
          <input type="date" className="field" min={min} required value={startDate}
            onChange={(e) => { setStart(e.target.value); if (endDate < e.target.value) setEnd(e.target.value); }} />
        </label>
        <label className="grid gap-1 text-xs text-stone-600">
          To
          <input type="date" className="field" min={startDate} required value={endDate} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary">Send request</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
