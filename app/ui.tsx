import { ConvexError } from "convex/values";

export function errorMessage(err: unknown) {
  return err instanceof ConvexError
    ? (err.data as { message: string }).message
    : "Something went wrong. Try again.";
}

export function Badge({ tone = "stone", children }: { tone?: "stone" | "green" | "amber" | "red" | "blue"; children: React.ReactNode }) {
  const tones = {
    stone: "bg-stone-100 text-stone-700",
    green: "bg-emerald-50 text-emerald-800",
    amber: "bg-amber-50 text-amber-800",
    red: "bg-red-50 text-red-700",
    blue: "bg-sky-50 text-sky-800",
  };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500">{children}</p>;
}

type RequestRow = {
  status: "pending" | "approved" | "declined" | "cancelled" | "returned";
  declineReason?: "lender_declined" | "dates_taken" | "tool_removed";
  overdue: boolean;
};

const REASONS = { lender_declined: "Declined", dates_taken: "Declined: dates taken", tool_removed: "Declined: tool removed" };

export function StatusBadge({ r }: { r: RequestRow }) {
  if (r.overdue) return <Badge tone="red">Overdue</Badge>;
  switch (r.status) {
    case "pending": return <Badge tone="blue">Pending</Badge>;
    case "approved": return <Badge tone="green">On loan</Badge>;
    case "declined": return <Badge>{REASONS[r.declineReason ?? "lender_declined"]}</Badge>;
    case "cancelled": return <Badge>Cancelled</Badge>;
    case "returned": return <Badge>Returned</Badge>;
  }
}

export const formatRange = (s: string, e: string) => {
  const f = (x: string) => new Date(`${x}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return s === e ? f(s) : `${f(s)} – ${f(e)}`;
};

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
/** "2 days ago", "today", "5 minutes ago" */
export function timeAgo(at: number, now = Date.now()) {
  const s = Math.round((at - now) / 1000);
  if (Math.abs(s) < 60) return "just now";
  if (Math.abs(s) < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (Math.abs(s) < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

/** ACT-1: "Reminder sent 2 days ago" */
export function Activity({ items }: { items: { label: string; at: number; failed: boolean }[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-1 flex flex-wrap gap-x-3 text-xs">
      {items.map((a, i) => (
        <li key={i} className={a.failed ? "text-red-700" : "text-stone-500"}>
          {a.label} {timeAgo(a.at)}
        </li>
      ))}
    </ul>
  );
}
