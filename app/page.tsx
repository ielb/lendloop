"use client";

import { SignInButton } from "@clerk/nextjs";
import { Authenticated, Unauthenticated, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Badge, Empty } from "./ui";

export default function Home() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">LendLoop</h1>
      <p className="mt-2 text-lg text-stone-600">Borrow what you need. Lend what you don&apos;t.</p>

      <div className="mt-6">
        <Unauthenticated>
          <SignInButton mode="redirect" forceRedirectUrl="/tools">
            <button className="btn-primary">Sign in to lend or borrow</button>
          </SignInButton>
        </Unauthenticated>
        <Authenticated>
          <Link href="/tools" className="btn-primary">Open LendLoop</Link>
        </Authenticated>
      </div>

      <h2 className="mt-12 mb-3 text-sm font-medium uppercase tracking-wide text-stone-500">Available now</h2>
      {tools === undefined ? null : tools.length === 0 ? (
        <Empty>No tools listed yet. Sign in to lend the first one.</Empty>
      ) : (
        <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
          {tools.map((t, i) => (
            <li key={i} className="flex items-center justify-between px-4 py-3">
              <span>{t.name}</span>
              <Badge>{t.category}</Badge>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
