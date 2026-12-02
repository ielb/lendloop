"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { useAppQuery } from "../ready";
import type { Doc } from "@/convex/_generated/dataModel";
import { CATEGORIES, CONDITIONS, LIMITS, type Category, type Condition } from "@/convex/lib/constants";
import { Badge, Empty, errorMessage } from "../../ui";

type Draft = { name: string; category: Category; condition: Condition; description: string };
const blank: Draft = { name: "", category: "Power tools", condition: "Good", description: "" };

export default function MyListings() {
  const tools = useAppQuery(api.tools.mine);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<Doc<"tools">["_id"] | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(blank);
  const [error, setError] = useState("");

  function open(tool?: Draft & { _id: Doc<"tools">["_id"] }) {
    setError("");
    setEditing(tool?._id ?? "new");
    setDraft(tool ? { name: tool.name, category: tool.category, condition: tool.condition, description: tool.description } : blank);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editing === "new") await create(draft);
      else if (editing) await update({ id: editing, ...draft });
      setEditing(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function del(id: Doc<"tools">["_id"]) {
    if (!confirm("Delete this tool?")) return;
    try {
      await remove({ id });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">My listings</h1>
        {!editing && <button className="btn-primary" onClick={() => open()}>List a tool</button>}
      </div>

      {error && !editing && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}

      {editing && (
        <form onSubmit={save} className="card mb-6 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm sm:col-span-2">
            Name
            <input className="field" required minLength={LIMITS.nameMin} maxLength={LIMITS.nameMax}
              value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label className="grid gap-1 text-sm">
            Category
            <select className="field" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as Category })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Condition
            <select className="field" value={draft.condition} onChange={(e) => setDraft({ ...draft, condition: e.target.value as Condition })}>
              {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm sm:col-span-2">
            Short description
            <textarea className="field" rows={3} maxLength={LIMITS.descriptionMax}
              value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </label>
          {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button className="btn-primary">{editing === "new" ? "List tool" : "Save"}</button>
            <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      )}

      {tools === undefined ? null : tools.length === 0 ? (
        <Empty>You haven&apos;t listed any tools yet.</Empty>
      ) : (
        <ul className="grid gap-3">
          {tools.map((t) => (
            <li key={t._id} className="card flex flex-wrap items-center gap-3">
              <div className="flex-1">
                <p className="font-medium">{t.name}</p>
                <p className="text-xs text-stone-500">{t.category} · {t.condition}</p>
              </div>
              {t.pending > 0 && <Badge tone="blue">{t.pending} pending</Badge>}
              {t.onLoan ? <Badge tone="amber">On loan</Badge> : <Badge tone="green">Available</Badge>}
              <button className="btn-ghost" onClick={() => open(t)}>Edit</button>
              <button className="btn-danger" onClick={() => del(t._id)}>Delete</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
