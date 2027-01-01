/** Per-form localStorage answers. Migrates legacy single-form key.
 *
 * Pure form-state logic (setAnswer / getAnswer / progress / exportJSON /
 * exportOneForm) lives in ./form-logic.js — testable without storage.
 * This module re-exports them for backward compatibility, but new code
 * should import from form-logic directly.
 */

import {
  applyImport,
  clone,
  describeImport,
  emptyFormState,
  emptyPerson,
  emptyRoot,
  importConflict,
  parseImport,
  personHasAnswers,
  rootNames,
  serializeRoot,
  summarizeImportChanges,
  SLOT_NAMES,
} from "./import-export-core.js";
import {
  exportJSON,
  exportOneForm,
  getAnswer,
  progress,
  serializeOneForm,
  setAnswer,
} from "./form-logic.js";

export const ROOT_KEY = "premarital.forms.v2";
export const LEGACY_KEY = "premarital.assessment.v1";

export {
  applyImport,
  describeImport,
  emptyFormState,
  emptyPerson,
  emptyRoot,
  exportJSON,
  exportOneForm,
  getAnswer,
  importConflict,
  parseImport,
  personHasAnswers,
  progress,
  rootNames,
  serializeOneForm,
  serializeRoot,
  setAnswer,
  summarizeImportChanges,
  SLOT_NAMES,
};

let memoryFallback = null;
let storageWarned = false;

function normalizePersonName(person, name) {
  if (person === "a" && !name) return "丈夫";
  if (person === "b" && !name) return "妻子";
  return name;
}

function readRaw(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key, value) {
  localStorage.setItem(key, value);
}

export function loadRoot() {
  if (memoryFallback) return clone(memoryFallback);
  try {
    const raw = readRaw(ROOT_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data?.version === 2 && data.forms && typeof data.forms === "object") {
        data.names = rootNames(data);
        return data;
      }
    }
    const legacy = readRaw(LEGACY_KEY);
    if (legacy) {
      const old = JSON.parse(legacy);
      if (old?.version === 1 && old.people?.a && old.people?.b) {
        const root = emptyRoot();
        root.forms.assessment = {
          version: 1,
          people: {
            a: {
              displayName: old.people.a.displayName || "丈夫",
              answers: { ...(old.people.a.answers || {}) },
              updatedAt: old.people.a.updatedAt || null,
            },
            b: {
              displayName: old.people.b.displayName || "妻子",
              answers: { ...(old.people.b.answers || {}) },
              updatedAt: old.people.b.updatedAt || null,
            },
          },
        };
        saveRoot(root);
        return root;
      }
    }
    return emptyRoot();
  } catch {
    return emptyRoot();
  }
}

export function saveRoot(root) {
  memoryFallback = clone(root);
  try {
    writeRaw(ROOT_KEY, JSON.stringify(root));
    memoryFallback = null;
    return { ok: true };
  } catch (e) {
    if (!storageWarned) {
      storageWarned = true;
      console.warn("localStorage unavailable", e);
    }
    return {
      ok: false,
      message: "保存失败，请在关闭页面前导出备份。",
    };
  }
}

export function loadState(formId) {
  const root = loadRoot();
  if (!root.forms[formId]) {
    root.forms[formId] = emptyFormState();
  }
  const names = rootNames(root);
  const st = root.forms[formId];
  for (const p of ["a", "b"]) {
    if (!st.people[p]) st.people[p] = emptyPerson(names[p]);
    if (!st.people[p].answers || typeof st.people[p].answers !== "object") {
      st.people[p].answers = {};
    }
    // root.names is authoritative; per-form names are only a legacy mirror
    st.people[p].displayName = normalizePersonName(p, names[p]);
  }
  return clone(st);
}

/**
 * Persist one item's change (including clearing) against the latest stored root,
 * so another open tab's answers on other items / other side / names are never lost.
 */
export function saveAnswer(formId, person, itemId, value, type, options = null) {
  const root = loadRoot();
  if (!root.forms[formId]) root.forms[formId] = emptyFormState();
  const form = root.forms[formId];
  if (!form.people) form.people = {};
  const names = rootNames(root);
  for (const p of ["a", "b"]) {
    if (!form.people[p]) form.people[p] = emptyPerson(names[p]);
    form.people[p].displayName = names[p];
  }
  setAnswer(form, person, itemId, value, type, options);
  const r = saveRoot(root);
  return { ...r, state: loadState(formId) };
}

/** Save a whole form state (kept for API compatibility); per-item edits use saveAnswer. */
export function saveState(formId, state) {
  const root = loadRoot();
  root.forms[formId] = clone(state);
  return saveRoot(root);
}

/** Set a person's display name for the whole app (stored on the root, mirrored per form). */
export function setPersonName(person, name) {
  const root = loadRoot();
  const clean = String(name || "").trim().slice(0, 20) || SLOT_NAMES[person];
  root.names = { ...rootNames(root), [person]: clean };
  for (const st of Object.values(root.forms)) {
    if (!st.people) st.people = {};
    if (!st.people[person]) st.people[person] = emptyPerson(clean);
    st.people[person].displayName = clean;
  }
  const r = saveRoot(root);
  return r.ok ? { ok: true, name: clean } : r;
}

/**
 * Build a confirmation message for an import onto a specific form (formIdFilter)
 * or across forms in a full backup. Pure: never touches storage or shows dialogs.
 * Pass `titles` (formId -> title) for friendlier cross-form rejection messages.
 */
export function planImportMessage(root, parsed, formIdFilter = null, title = "", titles = null) {
  try {
    applyImport(root, parsed, formIdFilter, "merge");
  } catch (e) {
    if (parsed.formId && formIdFilter && parsed.formId !== formIdFilter && titles) {
      const fromName = titles[parsed.formId] || parsed.formId;
      const toName = title || titles[formIdFilter] || formIdFilter;
      throw new Error(`该文件属于「${fromName}」，不能导入当前表单「${toName}」，请切换到对应表单后导入。`);
    }
    if (
      parsed.kind === "legacy_form" &&
      formIdFilter &&
      formIdFilter !== "assessment" &&
      titles
    ) {
      const toName = title || titles[formIdFilter] || formIdFilter;
      throw new Error(`该旧版备份属于「${titles.assessment || "婚前关系评估"}」，不能导入当前表单「${toName}」。`);
    }
    throw e;
  }
  const stat = summarizeImportChanges(root, parsed, formIdFilter);
  const targetLabel = title ? `「${title}」` : "备份中的表单";
  const lines = stat.sides.map(
    (s) =>
      `• ${s.label}：新增 ${s.added} 题${s.overwritten ? `，覆盖已有答案 ${s.overwritten} 题` : "，不覆盖已有答案"}`
  );
  const body = lines.length ? lines.join("\n") : "文件中没有可写入的非空答案。";
  const warn = importConflict(root, parsed, formIdFilter);

  // Check if package will change local display names (root.names)
  const nameNotes = [];
  if (parsed.kind === "root" && parsed.data.names) {
    for (const p of ["a", "b"]) {
      const inc = parsed.data.names[p];
      const local = rootNames(root)[p];
      if (inc && inc !== local) nameNotes.push(`${p === "a" ? "丈夫" : "妻子"}称呼由「${local}」更新为「${inc}」`);
    }
  } else if (parsed.person) {
    const inc = parsed.data.people?.[parsed.person]?.displayName;
    const local = rootNames(root)[parsed.person];
    if (inc && inc !== local) {
      nameNotes.push(`${parsed.person === "a" ? "丈夫" : "妻子"}称呼将由「${local}」同步为「${inc}」`);
    }
  } else if (parsed.people || (parsed.data && parsed.data.people)) {
    const cur = rootNames(root);
    for (const p of ["a", "b"]) {
      const inc = parsed.data.people[p]?.displayName?.trim();
      if (inc && cur[p] === SLOT_NAMES[p] && inc !== cur[p]) {
        nameNotes.push(`${p === "a" ? "丈夫" : "妻子"}称呼将同步为「${inc}」`);
      }
    }
  }
  const nameText = nameNotes.length ? `\n称呼同步：${nameNotes.join("，")}。` : "";

  const scopeText =
    parsed.kind === "root"
      ? `完整备份（涉及 ${stat.forms.length} 张表单）`
      : parsed.person
        ? `本表文件（${describeImport(parsed)}）`
        : "本表文件（丈夫 / 妻子两侧）";
  return (
    `即将把${scopeText}按题合并到${targetLabel}：\n${body}\n` +
    `未包含的题目、未带出的身份答案将保留。确认导入？` +
    nameText +
    (warn ? `\n\n${warn}` : "")
  );
}

/**
 * Apply an already-confirmed import and persist in one read-modify-write.
 * Shared by home, fill and compare pages so wording & merge semantics match.
 */
export function commitImport(parsed, formIdFilter = null) {
  const { root, forms } = applyImport(loadRoot(), parsed, formIdFilter, "merge");
  const r = saveRoot(root);
  if (!r.ok) return r;
  return { ok: true, root, forms };
}
