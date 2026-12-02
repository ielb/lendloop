"use client";

import { api } from "@/convex/_generated/api";
import { useAppQuery } from "../ready";
import { RequestList } from "../RequestList";

export default function IncomingRequests() {
  const rows = useAppQuery(api.requests.incoming);
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Incoming requests</h1>
      <RequestList rows={rows} as="lender" empty="No requests yet." />
    </>
  );
}
