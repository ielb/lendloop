"use client";

import { api } from "@/convex/_generated/api";
import { useAppQuery } from "../ready";
import { RequestList } from "../RequestList";

export default function MyRequests() {
  const rows = useAppQuery(api.requests.mine);
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">My requests</h1>
      <RequestList rows={rows} as="borrower" empty="You haven't requested any tools yet." />
    </>
  );
}
