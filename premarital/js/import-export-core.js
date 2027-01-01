/** Pure import/export helpers (no DOM / localStorage). */

export const SLOT_NAMES = { a: "丈夫", b: "妻子" };

const RESERVED_IDS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainRecord(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function assertValidFormId(id) {
  if (typeof id !== "string" || !id.trim() || RESERVED_IDS.has(id)) {
    throw new Error("备份中的表单标识无效。");
  }
}

function hasAnswerValue(v) {
  return v !== null && v !== undefined && !(typeof v === "string" && v.trim() === "");
}

function assertValidPersonShape(p) {
  if (!isPlainRecord(p)) throw new Error("备份中的答案无效。");
  if (p.displayName !== undefined && p.displayName !== null && typeof p.displayName !== "string") {
    throw new Error("备份中的称呼格式无效。");
  }
  if (p.answers !== undefined && p.answers !== null && !isPlainRecord(p.answers)) {
    throw new Error("备份中的答案格式无效。");
  }
}

function assertValidPeopleMap(people, requireBoth) {
  if (!isPlainRecord(people)) throw new Error("备份中缺少有效的人物答案。");
  for (const k of Object.keys(people)) {
    if (k !== "a" && k !== "b") throw new Error("备份中的身份无效。");
    assertValidPersonShape(people[k]);
  }
  if (requireBoth && (!people.a || !people.b)) {
    throw new Error("备份中缺少一方的答案。");
  }
}

export function emptyPerson(name) {
  return { displayName: name, answers: {}, updatedAt: null };
}

export function emptyFormState() {
  return {
    version: 1,
    people: {
      a: emptyPerson("丈夫"),
      b: emptyPerson("妻子"),
    },
  };
}

export function emptyRoot() {
  return { version: 2, forms: {}, names: { a: "丈夫", b: "妻子" } };
}

/** Root-level display names, so a rename applies to every form at once. */
export function rootNames(root) {
  const n = root?.names;
  if (n?.a || n?.b) return { a: n.a || SLOT_NAMES.a, b: n.b || SLOT_NAMES.b };
  // legacy roots kept the name per form only — infer from whatever is custom
  const out = { a: SLOT_NAMES.a, b: SLOT_NAMES.b };
  for (const st of Object.values(root?.forms || {})) {
    for (const p of ["a", "b"]) {
      const nm = st?.people?.[p]?.displayName;
      const legacy = p === "a" ? "我方" : "对方";
      if (nm && nm !== SLOT_NAMES[p] && nm !== legacy) out[p] = nm;
    }
  }
  return out;
}

export function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function personHasAnswers(person) {
  if (!person?.answers || typeof person.answers !== "object") return false;
  return Object.values(person.answers).some(hasAnswerValue);
}

/** Serialize full multi-form root for "export all". */
export function serializeRoot(root) {
  return JSON.stringify(root, null, 2);
}

/**
 * One-form payload. person = "a"|"b" → 只带该身份一侧，并打上 person 标记；
 * 不带 person（null）→ 双方都带，兼容旧包。
 */
export function oneFormPayload(formId, state, person = null) {
  if (person) {
    return {
      version: 1,
      formId,
      person,
      people: { [person]: state.people[person] },
    };
  }
  return { version: 1, formId, people: state.people };
}

/** Serialize one form for "export one form". */
export function serializeOneForm(formId, state, person = null) {
  return JSON.stringify(oneFormPayload(formId, state, person), null, 2);
}

/** Human label for an import package: which side(s) it covers. */
export function describeImport(parsed) {
  if (parsed?.person) {
    const nm =
      parsed.data?.people?.[parsed.person]?.displayName ||
      SLOT_NAMES[parsed.person];
    return `「${nm}」的答案`;
  }
  return "丈夫和妻子的双方答案";
}

/**
 * Guard against landing someone else's answers on a slot that already has data
 * (e.g. both partners filled the same side). Returns a warning line or null.
 */
export function importConflict(root, parsed, formId = null) {
  if (!parsed?.person) return null;
  const p = parsed.person;
  const incoming = parsed.data?.people?.[p]?.displayName;
  const local = rootNames(root)[p];
  const id = formId || parsed.formId;
  const st = root?.forms?.[id];
  if (!personHasAnswers(st?.people?.[p]) || !incoming || incoming === local) {
    return null;
  }
  return `注意：本机「${local}」侧已有答案，导入包署名是「${incoming}」，很可能是选错了身份，导入后本机这一侧相同题目的答案会被覆盖。`;
}

export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("无法读取文件，请选择从婚前辅导导出的备份。");
  }
  if (!isPlainRecord(data)) {
    throw new Error("请选择从婚前辅导导出的单张表单或完整备份。");
  }
  if (data.version === 2) {
    if (!isPlainRecord(data.forms)) throw new Error("备份中缺少有效的表单数据。");
    for (const id of Object.keys(data.forms)) {
      assertValidFormId(id);
      const form = data.forms[id];
      if (!isPlainRecord(form)) throw new Error("备份中的表单内容无效。");
      if (form.people !== undefined) assertValidPeopleMap(form.people, false);
    }
    if (data.names !== undefined && data.names !== null) {
      if (!isPlainRecord(data.names)) throw new Error("备份中的称呼数据无效。");
      for (const k of Object.keys(data.names)) {
        if (k !== "a" && k !== "b") throw new Error("备份中的身份无效。");
        const v = data.names[k];
        if (v !== undefined && v !== null && typeof v !== "string") {
          throw new Error("备份中的称呼格式无效。");
        }
      }
    }
    return { kind: "root", data };
  }

  if (data.person !== undefined && data.person !== null) {
    if (data.person !== "a" && data.person !== "b") {
      throw new Error("备份中的身份无效。");
    }
    if (data.formId === undefined || data.formId === null || data.formId === "") {
      throw new Error("备份中缺少所属表单信息，请从对应表单重新导出。");
    }
    assertValidFormId(data.formId);
    assertValidPeopleMap(data.people, false);
    if (!data.people[data.person]) {
      throw new Error("备份中缺少对应一方的答案。");
    }
    return { kind: "form", data, formId: data.formId, person: data.person };
  }

  if (data.people !== undefined || data.formId !== undefined) {
    assertValidPeopleMap(data.people, true);
    const hasFid = data.formId !== undefined && data.formId !== null && data.formId !== "";
    if (hasFid) assertValidFormId(data.formId);
    return {
      kind: hasFid ? "form" : "legacy_form",
      data,
      formId: hasFid ? data.formId : "assessment",
    };
  }

  throw new Error("请选择从婚前辅导导出的单张表单或完整备份。");
}

/** Merge only non-empty imported items into local answers; untouched items stay. */
function mergeAnswerMap(localAnswers, importedAnswers) {
  const out = { ...(localAnswers || {}) };
  let changed = 0;
  for (const [k, v] of Object.entries(importedAnswers || {})) {
    if (RESERVED_IDS.has(k) || !hasAnswerValue(v)) continue;
    if (out[k] !== v) {
      out[k] = v;
      changed++;
    }
  }
  return { answers: out, changed };
}

function mergePerson(localPerson, importedPerson, fallbackName) {
  const local = localPerson || emptyPerson(fallbackName);
  if (!isPlainRecord(importedPerson)) return { ...local, answers: { ...(local.answers || {}) } };
  const { answers, changed } = mergeAnswerMap(local.answers, importedPerson.answers);
  return {
    displayName: local.displayName || importedPerson.displayName || fallbackName,
    answers,
    updatedAt:
      changed > 0
        ? importedPerson.updatedAt || new Date().toISOString()
        : local.updatedAt || null,
  };
}

function replacePerson(importedPerson, fallbackName) {
  return {
    displayName: importedPerson?.displayName || fallbackName,
    answers: { ...(importedPerson?.answers || {}) },
    updatedAt: importedPerson?.updatedAt || null,
  };
}

function mergeFormState(localForm, importedForm, mode) {
  const base = localForm ? clone(localForm) : emptyFormState();
  if (!importedForm?.people) return base;
  if (mode === "replace") {
    return {
      version: 1,
      people: {
        a: replacePerson(importedForm.people.a, "丈夫"),
        b: replacePerson(importedForm.people.b, "妻子"),
      },
    };
  }
  return {
    version: 1,
    people: {
      a: mergePerson(base.people?.a, importedForm.people.a, "丈夫"),
      b: mergePerson(base.people?.b, importedForm.people.b, "妻子"),
    },
  };
}

function mirrorRootNames(root) {
  const names = rootNames(root);
  root.names = names;
  for (const st of Object.values(root.forms || {})) {
    if (!isPlainRecord(st)) continue;
    if (!st.people) st.people = {};
    for (const p of ["a", "b"]) {
      if (!st.people[p]) st.people[p] = emptyPerson(names[p]);
      st.people[p].displayName = names[p];
    }
  }
}

/**
 * Apply import package onto local root.
 * @param {'merge'|'replace'} mode merge = per-item non-empty merge (default)
 */
export function applyImport(root, parsed, formIdFilter = null, mode = "merge") {
  const next = clone(root || emptyRoot());
  if (!isPlainRecord(next.forms)) next.forms = {};

  if (parsed.kind === "root") {
    const ids = Object.keys(parsed.data.forms || {});
    const use = formIdFilter ? ids.filter((id) => id === formIdFilter) : ids;
    if (!use.length) throw new Error("备份中没有当前表单的答案，请检查文件。");
    for (const id of use) {
      next.forms[id] = mergeFormState(
        next.forms[id],
        parsed.data.forms[id],
        mode
      );
    }
    // 称呼随包带走，但空称呼不覆盖本地已有称呼
    const incoming = parsed.data.names;
    if (incoming?.a || incoming?.b) {
      next.names = {
        ...rootNames(next),
        ...(incoming.a ? { a: incoming.a } : {}),
        ...(incoming.b ? { b: incoming.b } : {}),
      };
    }
    mirrorRootNames(next);
    return { root: next, forms: use };
  }

  if (formIdFilter) assertValidFormId(formIdFilter);
  if (parsed.formId && formIdFilter && parsed.formId !== formIdFilter) {
    throw new Error("该文件属于另一张表单，不能导入当前表单，请切换到对应表单导入。");
  }
  if (parsed.kind === "legacy_form" && formIdFilter && formIdFilter !== "assessment") {
    throw new Error("旧版单表备份属于「婚前关系评估」，不能导入当前表单。");
  }

  const fid = formIdFilter || parsed.formId || "assessment";
  assertValidFormId(fid);

  // 单人包：只写标记的那一侧，另一侧原样保留（replace 模式也不动）
  if (parsed.person) {
    const p = parsed.person;
    const base = next.forms[fid] ? clone(next.forms[fid]) : emptyFormState();
    base.people[p] =
      mode === "replace"
        ? replacePerson(parsed.data.people[p], SLOT_NAMES[p])
        : mergePerson(base.people?.[p], parsed.data.people[p], SLOT_NAMES[p]);
    next.forms[fid] = base;
    const nm = parsed.data.people[p].displayName;
    if (nm) next.names = { ...rootNames(next), [p]: nm };
    mirrorRootNames(next);
    return { root: next, forms: [fid] };
  }

  next.forms[fid] = mergeFormState(
    next.forms[fid],
    { people: parsed.data.people },
    mode
  );
  // 本地仍是默认称呼而导入包带有自定义称呼时，采纳导入称呼；本地已自定义则保留本地
  const localNames = rootNames(next);
  for (const p of ["a", "b"]) {
    const impName = parsed.data.people?.[p]?.displayName?.trim();
    if (impName && localNames[p] === SLOT_NAMES[p]) {
      next.names = { ...rootNames(next), [p]: impName.slice(0, 20) };
    }
  }
  mirrorRootNames(next);
  return { root: next, forms: [fid] };
}

/**
 * Summarize non-empty answers a parsed package carries and how many local answers
 * they would add or overwrite (pure, for confirmation dialogs).
 */
export function summarizeImportChanges(root, parsed, formIdFilter = null) {
  const preview = applyImport(root, parsed, formIdFilter, "merge");
  const sides = [];
  let totalIn = 0;
  let totalAdded = 0;
  let totalOverwritten = 0;

  for (const fid of preview.forms) {
    for (const p of ["a", "b"]) {
      const pkgPerson =
        parsed.kind === "root"
          ? parsed.data.forms[fid]?.people?.[p]
          : parsed.person
            ? parsed.person === p
              ? parsed.data.people[p]
              : null
            : parsed.data.people[p];
      if (!pkgPerson) continue;
      const incoming = {};
      for (const [k, v] of Object.entries(pkgPerson.answers || {})) {
        if (!RESERVED_IDS.has(k) && hasAnswerValue(v)) incoming[k] = v;
      }
      const beforeAns = root?.forms?.[fid]?.people?.[p]?.answers || {};
      let added = 0;
      let overwritten = 0;
      for (const [k, v] of Object.entries(incoming)) {
        if (!hasAnswerValue(beforeAns[k])) added++;
        else if (beforeAns[k] !== v) overwritten++;
      }
      const inCount = Object.keys(incoming).length;
      const slot = SLOT_NAMES[p];
      const nm = pkgPerson.displayName || rootNames(root)[p] || slot;
      sides.push({
        formId: fid,
        person: p,
        label: nm !== slot ? `${slot}（${nm}）` : slot,
        total: inCount,
        added,
        overwritten,
      });
      totalIn += inCount;
      totalAdded += added;
      totalOverwritten += overwritten;
    }
  }
  return {
    total: totalIn,
    added: totalAdded,
    overwritten: totalOverwritten,
    changed: totalAdded + totalOverwritten,
    sides,
    forms: preview.forms,
  };
}
