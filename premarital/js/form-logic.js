/** Pure form-state logic: no DOM, no localStorage. Safe to unit-test. */

import {
  oneFormPayload,
  serializeOneForm,
} from "./import-export-core.js";

/** Is `v` a valid completed answer for item `it`? */
export function isAnswered(it, v) {
  if (it.type === "choice") return isChoiceOptionValid(it.options, v);
  if (it.type === "likert") {
    return Number.isInteger(v) && v >= 1 && v <= 5;
  }
  return typeof v === "string" && v.trim().length > 0;
}

/** True when `v` is a valid likert/choice scale value (1..5). */
export function isScaleValue(v) {
  return Number.isInteger(v) && v >= 1 && v <= 5;
}

/** True when `v` is a valid choice value: one of `options` when given, else 1..5. */
export function isChoiceOptionValid(options, v) {
  if (v === null || v === undefined || typeof v === "boolean") return false;
  const n = Number(v);
  if (!Number.isInteger(n)) return false;
  if (!Array.isArray(options) || !options.length) return isScaleValue(n);
  return options.some((o) => Number(o?.value) === n);
}

/** True when chapter `ch` is optional (not counted in required progress). */
export function isOptionalChapter(ch) {
  return ch?.optional === true || ch?.part === "optional";
}

/** True when item `it` is optional within a required chapter. */
export function isOptionalItem(it) {
  return it?.optional === true;
}

/** A chapter is optional for progress iff marked optional or all its items are optional. */
export function isChapterOptional(ch) {
  return isOptionalChapter(ch) || (ch?.items?.length > 0 && ch.items.every(isOptionalItem));
}

/**
 * Rules for likert/choice item selection (pure check, no DOM / storage):
 * bank.rules = { maxUndecided, undecidedValue, forbidUndecidedItemIds }
 * `answers` = current person's answers for this form. Returns { ok, reason }.
 */
export function canSelectAnswer(bank, answers, it, value) {
  const r = bank?.rules;
  if (!r || (it?.type !== "likert" && it?.type !== "choice")) return { ok: true };
  const undVal = r.undecidedValue ?? 3;
  if (Number(value) !== undVal) return { ok: true };
  if (Array.isArray(r.forbidUndecidedItemIds) && r.forbidUndecidedItemIds.includes(it.id)) {
    return {
      ok: false,
      reason: `本题（原卷第 ${r.originalQuestionNumbers?.[it.id] || "?"} 题）按原卷规则不可选「不肯定」，请选择同意或不同意程度。`,
    };
  }
  // 只统计量表/选择题的数值答案（排除开放题字符串 "3" 及当前题自身）
  let count = 0;
  for (const ch of bank.chapters || []) {
    for (const item of ch.items || []) {
      if (item.id === it.id || (item.type !== "likert" && item.type !== "choice")) continue;
      const v = answers?.[item.id];
      if (typeof v === "number" && v === undVal) count++;
    }
  }
  if (count >= (r.maxUndecided ?? 3)) {
    return {
      ok: false,
      reason: `「不肯定」最多只能选 ${r.maxUndecided ?? 3} 题，目前已选 ${count} 题，请先调整其他题后再选。`,
    };
  }
  return { ok: true };
}

/** List existing rule violations in already-saved answers (never clears them). */
export function findRuleViolations(bank, answers) {
  const out = [];
  const r = bank?.rules;
  if (!r) return out;
  const undVal = r.undecidedValue ?? 3;
  let undecided = 0;
  const forbiddenHits = [];
  for (const ch of bank.chapters || []) {
    for (const it of ch.items || []) {
      if (it.type !== "likert" && it.type !== "choice") continue;
      if (answers?.[it.id] !== undVal) continue;
      undecided++;
      if (Array.isArray(r.forbidUndecidedItemIds) && r.forbidUndecidedItemIds.includes(it.id)) {
        forbiddenHits.push(`第 ${r.originalQuestionNumbers?.[it.id] || "?"} 题`);
      }
    }
  }
  if (undecided > (r.maxUndecided ?? 3)) {
    out.push(`当前已选「不肯定」${undecided} 题，超过原卷上限 ${r.maxUndecided ?? 3} 题。`);
  }
  if (forbiddenHits.length) {
    out.push(`禁选「不肯定」的题目中已选「不肯定」：${forbiddenHits.join("、")}。`);
  }
  return out;
}

/** Strip built-in numbering (一、 / 错误一:) so UI can prepend a single Arabic index. */
export function cleanChapterTitle(title) {
  return String(title || "")
    .replace(/^错误[一二三四五六七八九十]+\s*[:：]\s*/, "")
    .replace(/^[一二三四五六七八九十]+\s*[、.．]\s*/, "")
    .trim();
}

/** Map item id -> 1-based sequential question number across the whole form bank. */
export function itemNumberMap(bank) {
  const map = new Map();
  let n = 0;
  for (const ch of bank?.chapters || []) {
    for (const it of ch.items || []) map.set(it.id, ++n);
  }
  return map;
}

/** Read one answer from a form state. */
export function getAnswer(state, person, itemId) {
  return state.people[person]?.answers?.[itemId];
}

/** Mutate-and-return `state`: set / clear one answer with validation. */
export function setAnswer(state, person, itemId, value, type, options = null) {
  const p = state.people[person];
  if (!p) return state;
  if (type === "choice" && Array.isArray(options) && options.length) {
    const n = Number(value);
    if (isChoiceOptionValid(options, value)) p.answers[itemId] = n;
    else delete p.answers[itemId];
    p.updatedAt = new Date().toISOString();
    return state;
  }
  if (type === "likert" || type === "choice") {
    const n = Number(value);
    if (isScaleValue(n)) {
      p.answers[itemId] = n;
    } else if (!Number.isInteger(n) || n < 1) {
      delete p.answers[itemId];
    } else {
      p.answers[itemId] = n;
    }
  } else {
    const s = value == null ? "" : String(value).trim();
    if (!s) delete p.answers[itemId];
    else p.answers[itemId] = s;
  }
  p.updatedAt = new Date().toISOString();
  return state;
}

/** Per-person required progress across a form bank (optional chapters/items excluded). */
export function progress(state, bank) {
  let total = 0;
  for (const ch of bank.chapters) {
    if (isChapterOptional(ch)) continue;
    for (const it of ch.items) if (!isOptionalItem(it)) total++;
  }
  const one = (person) => {
    const ans = state.people[person].answers || {};
    let done = 0;
    let likertTotal = 0, likertDone = 0;
    let openTotal = 0, openDone = 0;
    let choiceTotal = 0, choiceDone = 0;
    for (const ch of bank.chapters) {
      if (isChapterOptional(ch)) continue;
      for (const it of ch.items) {
        if (isOptionalItem(it)) continue;
        const v = ans[it.id];
        if (it.type === "likert") {
          likertTotal++;
          if (isAnswered(it, v)) { likertDone++; done++; }
        } else if (it.type === "choice") {
          choiceTotal++;
          if (isAnswered(it, v)) { choiceDone++; done++; }
        } else {
          openTotal++;
          if (isAnswered(it, v)) { openDone++; done++; }
        }
      }
    }
    return {
      done, total,
      likertDone, likertTotal,
      openDone, openTotal,
      choiceDone, choiceTotal,
    };
  };
  return { a: one("a"), b: one("b") };
}

/** Download a JSON blob (DOM side-effect, but pure w.r.t. app state). */
export function exportJSON(rootOrState, filename = "premarital-forms.json") {
  const blob = new Blob([JSON.stringify(rootOrState, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Filesystem-safe filename fragment. */
export function safeName(s) {
  return String(s || "")
    .replace(/[\\/:*?"<>|\r\n\t]+/g, "")
    .trim()
    .slice(0, 20);
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

/** Export one form as a standalone JSON file. person = "a"|"b"|"both". */
export function exportOneForm(formId, state, person = "both") {
  const who = person === "a" || person === "b" ? person : null;
  const name = who ? state.people[who].displayName || SLOT_NAMES[who] : "双方";
  exportJSON(
    oneFormPayload(formId, state, who),
    `premarital-${formId}-${safeName(name)}-${today()}.json`
  );
}

// re-export for callers that used to import this from storage.js
export { serializeOneForm };
