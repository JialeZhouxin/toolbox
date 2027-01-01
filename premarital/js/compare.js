/** Likert compare helpers (pure). */

export function diffLikert(a, b) {
  if (a == null || b == null) return "missing";
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return "missing";
  const d = Math.abs(na - nb);
  if (d === 0) return "match";
  if (d === 1) return "near";
  return "far";
}

export function summarize(pairs) {
  const s = { match: 0, near: 0, far: 0, missing: 0 };
  for (const { a, b } of pairs) {
    s[diffLikert(a, b)]++;
  }
  return s;
}

/**
 * Per-item comparison category:
 * choice -> match（答案一致）/ disagree（意见不同）/ missing（仅一方已答）
 * likert -> match / near（差1）/ far（差≥2）/ missing
 */
export function compareKind(it, a, b) {
  if (it?.type === "choice") {
    if (a == null || b == null) return "missing";
    return a === b ? "match" : "disagree";
  }
  return diffLikert(a, b);
}

export function matchesFilter(kind, filter) {
  if (filter === "all_answered") return kind !== "missing";
  if (filter === "diff_only") return kind === "near" || kind === "far" || kind === "disagree";
  if (filter === "far_only") return kind === "far";
  if (filter === "disagree_only") return kind === "disagree";
  if (filter === "missing_only") return kind === "missing";
  return true;
}

/** Summarize mixed { it, a, b } pairs across likert and choice items. */
export function summarizeMixed(entries) {
  const s = { match: 0, near: 0, far: 0, disagree: 0, missing: 0 };
  for (const { it, a, b } of entries) {
    s[compareKind(it, a, b)]++;
  }
  return s;
}
