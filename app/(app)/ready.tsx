"use client";

import { useQuery, type OptionalRestArgsOrSkip } from "convex/react";
import type { FunctionReference } from "convex/server";
import { createContext, useContext } from "react";

/** True once the signed-in neighbor's record exists in Convex (users.store ran). */
export const ReadyContext = createContext(false);

/**
 * useQuery that waits for the neighbor record, so pages can always render
 * (Next.js instant-navigation validation needs the page segment rendered).
 */
export function useAppQuery<Q extends FunctionReference<"query">>(query: Q, args: Q["_args"] = {}): Q["_returnType"] | undefined {
  const ready = useContext(ReadyContext);
  return useQuery(query, ...((ready ? [args] : ["skip"]) as OptionalRestArgsOrSkip<Q>));
}
