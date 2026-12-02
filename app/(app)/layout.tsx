"use client";

import { UserButton, useAuth } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { ReadyContext } from "./ready";

const NAV = [
  { href: "/tools", label: "All tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming requests" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const store = useMutation(api.users.store);
  const { userId } = useAuth();
  // Ready only once the *current* Clerk user's neighbor record is stored.
  const [storedFor, setStoredFor] = useState<string | null>(null);
  const ready = isAuthenticated && !!userId && storedFor === userId;
  const me = useQuery(api.users.me, ready ? {} : "skip");
  const path = usePathname();

  // ACC-3: make sure the neighbor record exists before any page queries run.
  useEffect(() => {
    if (isAuthenticated && userId) store().then(() => setStoredFor(userId));
  }, [isAuthenticated, userId, store]);

  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
          <Link href="/" className="font-semibold">LendLoop</Link>
          <nav className="flex flex-1 gap-1 overflow-x-auto text-sm">
            {[...NAV, ...(me?.isAdmin ? [{ href: "/admin", label: "Admin" }] : [])].map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 ${path.startsWith(n.href) ? "bg-stone-100 font-medium" : "text-stone-600 hover:text-stone-900"}`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <UserButton />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <ReadyContext.Provider value={ready}>{children}</ReadyContext.Provider>
      </main>
    </div>
  );
}
