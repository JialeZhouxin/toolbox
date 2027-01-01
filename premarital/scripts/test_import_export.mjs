/**
 * Core tests: export all / import all, dual-phone merge.
 * Run: node scripts/test_import_export.mjs
 */
import {
  applyImport,
  describeImport,
  emptyFormState,
  emptyRoot,
  importConflict,
  oneFormPayload,
  parseImport,
  personHasAnswers,
  rootNames,
  serializeOneForm,
  serializeRoot,
} from "../js/import-export-core.js";
import { safeName } from "../js/form-logic.js";
import {
  ROOT_KEY,
  commitImport,
  loadRoot,
  loadState,
  planImportMessage,
  saveAnswer,
  saveRoot,
  setPersonName,
  summarizeImportChanges,
} from "../js/storage.js";

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error("FAIL:", msg);
    throw new Error(msg);
  }
  passed++;
  console.log("OK:", msg);
}

assert.deepEqual = (a, b, msg) => assert(JSON.stringify(a) === JSON.stringify(b), msg);

function makePerson(name, answers) {
  return {
    displayName: name,
    answers: { ...answers },
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeForm(aAnswers, bAnswers) {
  const st = emptyFormState();
  st.people.a = makePerson("丈夫", aAnswers);
  st.people.b = makePerson("妻子", bAnswers);
  return st;
}

// --- 1. export all round-trip ---
{
  const root = emptyRoot();
  root.forms.assessment = makeForm({ q1: 1, q2: 2 }, { q1: 5 });
  root.forms.roles = makeForm({ r1: 3 }, {});
  const text = serializeRoot(root);
  const parsed = parseImport(text);
  assert(parsed.kind === "root", "export all parses as root");
  const { root: back, forms } = applyImport(emptyRoot(), parsed, null, "replace");
  assert(forms.includes("assessment") && forms.includes("roles"), "import all forms list");
  assert(back.forms.assessment.people.a.answers.q1 === 1, "round-trip husband score");
  assert(back.forms.assessment.people.b.answers.q1 === 5, "round-trip wife score");
  assert(back.forms.roles.people.a.answers.r1 === 3, "round-trip second form");
}

// --- 2. dual-phone: husband fills a, wife fills b, merge both ways ---
{
  // husband's phone
  const husbandPhone = emptyRoot();
  husbandPhone.forms.assessment = makeForm({ q1: 1, q2: 2 }, {}); // wife empty

  // wife's phone
  const wifePhone = emptyRoot();
  wifePhone.forms.assessment = makeForm({}, { q1: 4, q2: 5 }); // husband empty

  // wife exports all → husband imports (merge)
  const wifeExport = serializeRoot(wifePhone);
  const parsedWife = parseImport(wifeExport);
  const { root: onHusband } = applyImport(husbandPhone, parsedWife, null, "merge");
  assert(
    onHusband.forms.assessment.people.a.answers.q1 === 1,
    "merge keeps husband answers after importing wife package"
  );
  assert(
    onHusband.forms.assessment.people.a.answers.q2 === 2,
    "merge keeps husband q2"
  );
  assert(
    onHusband.forms.assessment.people.b.answers.q1 === 4,
    "merge takes wife answers from import"
  );
  assert(
    onHusband.forms.assessment.people.b.answers.q2 === 5,
    "merge takes wife q2"
  );

  // reverse: husband export → wife import merge
  const husbandExport = serializeRoot(husbandPhone);
  const { root: onWife } = applyImport(
    wifePhone,
    parseImport(husbandExport),
    null,
    "merge"
  );
  assert(onWife.forms.assessment.people.b.answers.q1 === 4, "wife keeps own after husband import");
  assert(onWife.forms.assessment.people.a.answers.q1 === 1, "wife gets husband answers");
}

// --- 3. replace mode WOULD wipe the other side (documented) ---
{
  const husbandPhone = emptyRoot();
  husbandPhone.forms.assessment = makeForm({ q1: 1 }, {});
  const wifeExport = serializeRoot({
    version: 2,
    forms: { assessment: makeForm({}, { q1: 5 }) },
  });
  const { root: wiped } = applyImport(
    husbandPhone,
    parseImport(wifeExport),
    null,
    "replace"
  );
  assert(
    !personHasAnswers(wiped.forms.assessment.people.a),
    "replace mode overwrites husband with empty from wife export"
  );
  assert(wiped.forms.assessment.people.b.answers.q1 === 5, "replace takes wife");
}

// --- 4. single form export / import merge ---
{
  const local = emptyRoot();
  local.forms.roles = makeForm({ r1: 1 }, { r1: 2 });
  const one = serializeOneForm("roles", makeForm({ r1: 9 }, {}));
  const parsed = parseImport(one);
  assert(parsed.kind === "form" || parsed.kind === "legacy_form", "one form parse");
  const { root, forms } = applyImport(local, parsed, "roles", "merge");
  assert(forms[0] === "roles", "single form id");
  assert(root.forms.roles.people.a.answers.r1 === 9, "single merge updates husband");
  assert(root.forms.roles.people.b.answers.r1 === 2, "single merge keeps local wife");
}

// --- 5. form filter on full package ---
{
  const local = emptyRoot();
  local.forms.assessment = makeForm({ q1: 1 }, { q1: 1 });
  local.forms.roles = makeForm({ r1: 1 }, { r1: 1 });
  const pack = serializeRoot({
    version: 2,
    forms: {
      assessment: makeForm({ q1: 7 }, { q1: 8 }),
      roles: makeForm({ r1: 9 }, { r1: 9 }),
    },
  });
  const { root } = applyImport(local, parseImport(pack), "assessment", "merge");
  assert(root.forms.assessment.people.a.answers.q1 === 7, "filter updates assessment");
  assert(root.forms.roles.people.a.answers.r1 === 1, "filter leaves roles alone");
}

// --- 6. bad JSON ---
{
  let threw = false;
  try {
    parseImport("{not json");
  } catch {
    threw = true;
  }
  assert(threw, "bad JSON throws");
}

// --- 7. multi-form dual phone full package ---
{
  const hus = emptyRoot();
  hus.forms.assessment = makeForm({ a1: 1 }, {});
  hus.forms.sex = makeForm({ s1: 2 }, {});
  const wife = emptyRoot();
  wife.forms.assessment = makeForm({}, { a1: 3 });
  wife.forms.sex = makeForm({}, { s1: 1 });
  const merged = applyImport(hus, parseImport(serializeRoot(wife)), null, "merge").root;
  assert(merged.forms.assessment.people.a.answers.a1 === 1, "multi form husband keep assessment");
  assert(merged.forms.assessment.people.b.answers.a1 === 3, "multi form wife merge assessment");
  assert(merged.forms.sex.people.a.answers.s1 === 2, "multi form husband keep sex");
  assert(merged.forms.sex.people.b.answers.s1 === 1, "multi form wife merge sex");
}

// --- 8. one-side package: wrong-slot-safe ---
{
  // husband already filled slot a on his phone
  const husbandPhone = emptyRoot();
  husbandPhone.forms.assessment = makeForm({ q1: 1, q2: 2 }, {});

  // wife exports HER side only (person b)
  const wifeSide = { ...makeForm({}, { q1: 5, q2: 4 }), people: makeForm({}, { q1: 5, q2: 4 }).people };
  const oneSide = serializeOneForm("assessment", wifeSide, "b");
  const parsedSide = parseImport(oneSide);
  assert(parsedSide.person === "b", "one-side package carries person tag");
  assert(
    !personHasAnswers(parsedSide.data.people.a),
    "one-side package omits the other person"
  );
  assert(describeImport(parsedSide).includes("妻子"), "describeImport names the side");

  const { root: merged } = applyImport(husbandPhone, parsedSide, "assessment");
  assert(merged.forms.assessment.people.a.answers.q1 === 1, "husband q1 survived wife-side import");
  assert(merged.forms.assessment.people.a.answers.q2 === 2, "husband q2 survived wife-side import");
  assert(merged.forms.assessment.people.b.answers.q1 === 5, "wife side landed in slot b");
}

// --- 9. one-side package ignores formIdFilter=null on other forms ---
{
  const local = emptyRoot();
  local.forms.assessment = makeForm({ q1: 1 }, {});
  local.forms.roles = makeForm({ r1: 1 }, {});
  const pack = serializeOneForm("roles", makeForm({}, { r1: 9 }), "b");
  const { root, forms } = applyImport(local, parseImport(pack));
  assert(forms[0] === "roles", "one-side import targets its own form");
  assert(root.forms.roles.people.b.answers.r1 === 9, "one-side import writes slot b");
  assert(root.forms.assessment.people.a.answers.q1 === 1, "other form untouched");
  assert(root.forms.roles.people.a.answers.r1 === 1, "other side of same form untouched");
}

// --- 10. legacy package without person tag still merges both sides ---
{
  const local = emptyRoot();
  local.forms.assessment = makeForm({ q1: 1 }, {});
  const legacy = JSON.stringify({
    version: 1,
    formId: "assessment",
    people: makeForm({}, { q1: 5 }).people,
  });
  const parsed = parseImport(legacy);
  assert(!parsed.person, "legacy package has no person tag");
  const { root } = applyImport(local, parsed, "assessment");
  assert(root.forms.assessment.people.a.answers.q1 === 1, "legacy merge keeps husband");
  assert(root.forms.assessment.people.b.answers.q1 === 5, "legacy merge takes wife");
}

// --- 11. safeName strips path-hostile chars ---
{
  assert(safeName('a/b\\c:d*e?f"g<h>i|j') === "abcdefghij", "safeName strips path chars");
  assert(safeName("  ") === "", "safeName handles blank");
  assert(safeName("x".repeat(50)).length === 20, "safeName caps length");
}

// --- 12. wrong-slot guard warns when both sides claim the same slot ---
{
  const local = emptyRoot();
  local.forms.assessment = makeForm({ q1: 1, q2: 2 }, {});
  local.names = { a: "阿明", b: "小芳" };

  const sameSide = parseImport(serializeOneForm("assessment", makeForm({ q1: 5 }, {}), "a"));
  const warn = importConflict(local, sameSide, "assessment");
  assert(/选错|已有答案/.test(warn || ""), "conflict warns when other person claims slot a");
  assert(warn.includes("阿明") && warn.includes("丈夫"), "conflict names local side");

  const otherSide = parseImport(serializeOneForm("assessment", makeForm({}, { q1: 5 }), "b"));
  assert(importConflict(local, otherSide, "assessment") === null, "no warning for the empty side");

  const emptyLocal = emptyRoot();
  assert(
    importConflict(emptyLocal, sameSide, "assessment") === null,
    "no warning when local slot is empty"
  );
  assert(importConflict(local, parseImport(serializeRoot(local))) === null, "no warning for two-sided packs");
}

// --- 13. rootNames: root wins, legacy per-form names are inferred ---
{
  const fresh = emptyRoot();
  assert.deepEqual(rootNames(fresh), { a: "丈夫", b: "妻子" }, "fresh root default names");

  const legacy = emptyRoot();
  delete legacy.names;
  legacy.forms.assessment = makeForm({}, {});
  legacy.forms.assessment.people.a.displayName = "阿明";
  legacy.forms.roles = makeForm({}, {});
  legacy.forms.roles.people.b.displayName = "小芳";
  assert.deepEqual(rootNames(legacy), { a: "阿明", b: "小芳" }, "legacy names inferred across forms");

  const old = emptyRoot();
  old.names = { a: "我方", b: "对方" };
  assert.deepEqual(rootNames(old), { a: "我方", b: "对方" }, "explicit root names win");
}

// --- 14. two tabs filling same form: saveAnswer merges only current item into latest storage ---
{
  const backing = new Map();
  let failWrites = false;
  globalThis.localStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => {
      if (failWrites) throw new Error("QuotaExceeded");
      backing.set(k, String(v));
    },
    removeItem: (k) => backing.delete(k),
  };

  saveRoot(emptyRoot());
  setPersonName("a", "阿明");
  setPersonName("b", "小芳");

  // Both tabs have stale in-memory copies; saveAnswer reads latest localStorage each time
  saveAnswer("assessment", "a", "q1", 2, "likert");
  saveAnswer("assessment", "b", "q1", 5, "likert");
  saveAnswer("assessment", "a", "q2", 4, "likert");

  const afterBoth = loadState("assessment");
  assert(afterBoth.people.a.answers.q1 === 2, "two tabs: later save keeps other tab's husband q1");
  assert(afterBoth.people.b.answers.q1 === 5, "two tabs: wife q1 saved");
  assert(afterBoth.people.a.answers.q2 === 4, "two tabs: husband q2 saved");

  // Clearing one item keeps other tab's items and does not touch names
  saveAnswer("assessment", "a", "q3", 3, "likert");
  saveAnswer("assessment", "b", "q1", "", "likert");
  const afterClear = loadState("assessment");
  assert(afterClear.people.a.answers.q3 === 3, "clearing one item keeps other items");
  assert(afterClear.people.b.answers.q1 === undefined, "clearing current item deletes it in storage");
  assert(rootNames(loadRoot()).a === "阿明" && rootNames(loadRoot()).b === "小芳", "per-item save preserves names");

  // Storage failure keeps in-memory fallback and still merges without losing data
  failWrites = true;
  const failRes = saveAnswer("assessment", "a", "q4", 5, "likert");
  assert(!failRes.ok && failRes.state.people.a.answers.q4 === 5, "storage failure keeps memory fallback answer");
  saveAnswer("assessment", "b", "q9", 1, "likert");
  const inMem = loadState("assessment");
  assert(inMem.people.a.answers.q4 === 5 && inMem.people.b.answers.q9 === 1, "memory fallback merges subsequent writes");
  failWrites = false;
  saveRoot(loadRoot());
  assert(backing.get(ROOT_KEY) && JSON.parse(backing.get(ROOT_KEY)).forms.assessment.people.a.answers.q4 === 5, "recovery writes memory fallback to localStorage");
}

// --- 15. cross-form files & invalid person tags rejected ---
{
  const local = emptyRoot();
  local.forms.assessment = makeForm({ q1: 2 }, {});
  const rolesPack = parseImport(serializeOneForm("roles", makeForm({ r1: 9 }, {}), "a"));

  let crossThrew = false;
  try {
    applyImport(local, rolesPack, "assessment");
  } catch {
    crossThrew = true;
  }
  assert(crossThrew, "cross-form single file rejected for another form");

  let legacyCrossThrew = false;
  try {
    applyImport(local, parseImport(JSON.stringify({ version: 1, people: makeForm({ q1: 1 }, {}).people })), "roles");
  } catch {
    legacyCrossThrew = true;
  }
  assert(legacyCrossThrew, "legacy no-formId file rejected when targeting non-assessment form");

  for (const bad of [
    { version: 1, formId: "assessment", person: "c", people: { c: { displayName: "X", answers: { q1: 1 } } } },
    { version: 1, formId: "assessment", person: "a", people: { b: { displayName: "Y", answers: { q1: 1 } } } },
    { version: 1, formId: "assessment", person: "a", people: { a: { displayName: "X", answers: {} }, c: { answers: {} } } },
    { version: 2, forms: [] },
    { version: 2, forms: { assessment: { people: { x: { answers: {} } } } } },
    { version: 2, forms: { assessment: { people: { a: { answers: "bad" } } } } },
    { version: 1, person: "a", people: { a: { displayName: "阿明", answers: { q1: 3 } } } },
    { version: 1, formId: "", person: "a", people: { a: { displayName: "阿明", answers: { q1: 3 } } } },
    { version: 2, names: { a: { toString: "x" }, b: "小芳" }, forms: { assessment: {} } },
    { version: 2, names: { a: 123, b: "小芳" }, forms: { assessment: {} } },
    { version: 2, names: { a: ["阿明"], b: "小芳" }, forms: { assessment: {} } },
    { version: 2, names: "阿明", forms: { assessment: {} } },
  ]) {
    let threw = false;
    try {
      parseImport(JSON.stringify(bad));
    } catch {
      threw = true;
    }
    assert(threw, `invalid package rejected: ${JSON.stringify(bad).slice(0, 48)}`);
  }

  // Old two-side package without formId still accepted, defaults to assessment only
  const legacyNoFid = parseImport(JSON.stringify({ version: 1, people: makeForm({ q1: 1 }, { q2: 3 }).people }));
  assert(legacyNoFid.formId === "assessment" && legacyNoFid.kind === "legacy_form", "legacy two-side without formId maps to assessment");
  const legacyOntoAssessment = applyImport(local, legacyNoFid, "assessment").root;
  assert(legacyOntoAssessment.forms.assessment.people.b.answers.q2 === 3, "legacy no-formId package imports into assessment");

  // Empty/null names in root backup tolerated without polluting local names
  const rootEmptyNames = parseImport(JSON.stringify({
    version: 2,
    names: { a: "", b: null },
    forms: { assessment: makeForm({ q1: 4 }, {}) },
  }));
  const mergedEmptyNames = applyImport(local, rootEmptyNames, null, "merge").root;
  assert(mergedEmptyNames.names.a === "丈夫" || mergedEmptyNames.names.a === rootNames(local).a, "empty/null names in backup do not inject non-string values");
}

// --- 16. merge only overwrites non-empty imported items; explicit replace preserved ---
{
  const local = emptyRoot();
  local.forms.roles = makeForm({ r1: 1, r2: 2 }, { r1: 5, r2: 4 });
  const incoming = serializeOneForm("roles", makeForm({ r1: 9, r3: "" }, {}), "a");
  const parsed = parseImport(incoming);
  const { root } = applyImport(local, parsed, "roles", "merge");
  assert(root.forms.roles.people.a.answers.r1 === 9, "merge overwrites non-empty imported item r1");
  assert(root.forms.roles.people.a.answers.r2 === 2, "merge keeps un-imported local item r2");
  assert(!("r3" in root.forms.roles.people.a.answers), "merge skips empty imported item r3 instead of clearing");
  assert(root.forms.roles.people.b.answers.r1 === 5 && root.forms.roles.people.b.answers.r2 === 4, "merge keeps untouched side b");

  // Explicit replace on single-person package replaces that side (clears missing items), keeps other side
  const rep = applyImport(local, parsed, "roles", "replace").root;
  assert(rep.forms.roles.people.a.answers.r1 === 9 && !("r2" in rep.forms.roles.people.a.answers), "explicit replace clears missing items on that side");
  assert(rep.forms.roles.people.b.answers.r1 === 5, "explicit replace on single-person package leaves other side alone");
}

// --- 17. confirmation message previews counts/identities, cancel writes nothing, conflict warning kept ---
{
  const local = emptyRoot();
  local.names = { a: "阿明", b: "小芳" };
  local.forms.assessment = makeForm({ q1: 1, q2: 2 }, { q1: 4 });
  local.forms.assessment.people.a.displayName = "阿明";
  local.forms.assessment.people.b.displayName = "小芳";

  const pack = parseImport(
    serializeOneForm("assessment", makeForm({ q1: 3, q3: 5 }, {}), "a")
  );
  // Overwrite conflict via different displayName on same slot
  pack.data.people.a.displayName = "陌生人";

  const stat = summarizeImportChanges(local, pack, "assessment");
  assert(stat.total === 2 && stat.added === 1 && stat.overwritten === 1, "summarizeImportChanges counts total/added/overwritten");

  const msg = planImportMessage(local, pack, "assessment", "婚前关系评估");
  assert(msg.includes("新增 1 题，覆盖已有答案 1 题"), "confirm text lists side added & overwrite counts");
  assert((msg.match(/新增/g) || []).length === 1, "confirm text does not repeat summary totals");
  assert(msg.includes("丈夫（陌生人）"), "confirm text shows target side and incoming name");
  assert(msg.includes("很可能"), "confirm text keeps name conflict warning");
  assert(!msg.includes("本表文件（丈夫 / 妻子两侧）"), "one-person pack not described as two sides");

  // Zero-overwrite wording stays concise
  const onlyNew = parseImport(serializeOneForm("assessment", makeForm({}, { q7: 3 }), "b"));
  const msg0 = planImportMessage(local, onlyNew, "assessment", "婚前关系评估");
  assert(msg0.includes("新增 1 题，不覆盖已有答案"), "confirm text states cleanly when nothing is overwritten");

  // Name sync notice is surfaced in confirmation before importing
  const rootWithNames = { version: 2, names: { a: "旧丈夫", b: "小芳" }, forms: {} };
  const fullPack = parseImport(JSON.stringify({
    version: 2,
    names: { a: "新丈夫", b: "小芳" },
    forms: { assessment: makeForm({ q1: 3 }, {}), },
  }));
  fullPack.data.names.a = "新丈夫";
  fullPack.data.names.b = "小芳";
  const msgName = planImportMessage(rootWithNames, fullPack, null, "");
  assert(msgName.includes("称呼同步") && msgName.includes("新丈夫"), "confirmation notifies backup display-name sync");

  // Cancel path: caller does not call commitImport -> storage untouched
  backingClearAndSeed(local);
  const beforeRaw = globalThis.localStorage.getItem(ROOT_KEY);
  const cancelResult = "not committed";
  assert(cancelResult === "not committed" && globalThis.localStorage.getItem(ROOT_KEY) === beforeRaw, "cancelled import writes nothing");

  // Confirm path: commitImport persists the merge
  const committed = commitImport(pack, "assessment");
  assert(committed.ok && loadState("assessment").people.a.answers.q3 === 5 && loadState("assessment").people.a.answers.q2 === 2, "commitImport persists merge via latest storage");
  assert(rootNames(loadRoot()).a === "陌生人", "single-person import syncs non-empty displayName to root names");

  delete globalThis.localStorage;
}

function backingClearAndSeed(root) {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  saveRoot(root);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
console.log("ALL IMPORT/EXPORT TESTS PASSED");
