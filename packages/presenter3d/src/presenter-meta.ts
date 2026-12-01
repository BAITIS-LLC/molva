/**
 * Stan Lauck made animebase_v4_neutral.vrm and owns it (LES-AV-024).
 * The file's VRMC_vrm.meta says the same thing. Loaders also apply this
 * so a stale copy is not treated as non-modifiable.
 */
export const PRESENTER_MODEL_META = {
  authors: ["Stan Lauck"],
  modification: "allowModification",
  commercialUsage: "corporation",
} as const;

export interface PresenterMetaTarget {
  metaVersion?: string;
  authors?: string[];
  modification?: "prohibited" | "allowModification" | "allowModificationRedistribution";
  commercialUsage?: "personalNonProfit" | "personalProfit" | "corporation";
}

export function applyPresenterOwnership(meta: PresenterMetaTarget | null | undefined): void {
  if (!meta || meta.metaVersion === "0") return;
  meta.authors = [...PRESENTER_MODEL_META.authors];
  meta.modification = PRESENTER_MODEL_META.modification;
  meta.commercialUsage = PRESENTER_MODEL_META.commercialUsage;
}
