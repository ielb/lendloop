// CONTEXT.md: fixed lists (Q-12). Shared by Convex and the UI.
export const CATEGORIES = [
  "Power tools",
  "Hand tools",
  "Garden",
  "Kitchen",
  "Camping",
  "Cleaning",
  "Other",
] as const;
export const CONDITIONS = ["Like new", "Good", "Fair", "Worn"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];

// L-1, L-2, L-3
export const LIMITS = {
  nameMin: 3,
  nameMax: 60,
  descriptionMax: 280,
  toolsPerNeighbor: 50,
  pendingPerBorrower: 10,
} as const;
