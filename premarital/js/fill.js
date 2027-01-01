import {
  ROOT_KEY,
  commitImport,
  loadRoot,
  loadState,
  parseImport,
  planImportMessage,
  saveAnswer,
  setPersonName,
} from "./storage.js";
import {
  canSelectAnswer,
  cleanChapterTitle,
  exportOneForm,
  findRuleViolations,
  getAnswer,
  isAnswered,
  isChapterOptional,
  isOptionalItem,
  itemNumberMap,
  setAnswer,
} from "./form-logic.js";
import { viewParams, setViewParam, loadForm, offlineHref, rewireHomeLinks, isOfflinePack } from "./data-loader.js";

function pageRoot() {
  if (typeof isOfflinePack === "function" && isOfflinePack()) {
    if (location.hash.startsWith("#/fill")) return document.getElementById("view-fill") || document;
    if (location.hash.startsWith("#/compare")) return document.getElementById("view-compare") || document;
    return document.getElementById("view-home") || document;
  }
  return document;
}
const $ = (id) => {
  const root = pageRoot();
  return (root.querySelector && root.querySelector("#" + id)) || document.getElementById(id);
};

function qs() {
  const u = viewParams();
  const form = u.get("form") || "assessment";
  const person = u.get("person") === "b" ? "b" : "a";
  return { form, person };
}

function showError(msg) {
  const el = $("error");
  if (!msg) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.textContent = msg;
}

async function loadCatalogForm(formId) {
  return loadForm(formId);
}

let docChapterMenuWired = false;
let docStorageWired = false;
let activeFillSync = null;
let fillRunId = 0;

async function main() {
  const myRunId = ++fillRunId;
  activeFillSync = null;
  rewireHomeLinks();
  const { form: formId, person } = qs();
  let meta, bank;
  try {
    ({ meta, bank } = await loadCatalogForm(formId));
  } catch (e) {
    if (myRunId !== fillRunId) return;
    showError("问卷加载失败，请返回全部表单重试。");
    $("items").closest(".card").hidden = true;
    $("person-name").closest(".fill-toolbar").hidden = true;
    $("save-notice").hidden = true;
    $("link-compare").hidden = true;
    return;
  }
  if (myRunId !== fillRunId) return;

  let state = loadState(formId);
  const chapter = Number(viewParams().get("chapter"));
  let chapterIndex = Number.isInteger(chapter) && bank.chapters[chapter - 1] ? chapter - 1 : 0;
  const defaultLikertLabels =
    bank.scale?.labels || ["非常同意", "同意", "中立", "不同意", "非常不同意"];
  const qNumbers = itemNumberMap(bank);

  const fullTitle = () =>
    `${meta.short || meta.title}（${state.people[person].displayName || (person === "a" ? "丈夫" : "妻子")}）`;
  $("title").textContent = fullTitle();
  document.title = `${fullTitle()} · 婚前辅导`;
  $("link-compare").href = offlineHref("compare", { form: formId });
  $("link-compare").hidden = meta.compare === false;

  const nameInput = $("person-name");
  const fallbackName = person === "a" ? "丈夫" : "妻子";
  // 同步标题、非聚焦称呼输入框与导出按钮文字；聚焦输入框时不打断正在编辑的内容
  const syncNameUI = (forceInput = false) => {
    const savedName = state.people[person].displayName || fallbackName;
    if (forceInput || document.activeElement !== nameInput) {
      nameInput.value = state.people[person].displayName || "";
    }
    $("title").textContent = fullTitle();
    document.title = `${fullTitle()} · 婚前辅导`;
    $("btn-export-form").textContent = `导出我的答案（${savedName}）`;
  };
  nameInput.value = state.people[person].displayName || "";
  nameInput.addEventListener("change", () => {
    const r = setPersonName(person, nameInput.value);
    if (!r.ok) {
      showError(r.message);
      return;
    }
    state = loadState(formId);
    state.people[person].displayName = r.name;
    showError("");
    syncNameUI(true);
  });
  syncNameUI(true);
  $("btn-export-form").title = "只导出我本人这一侧的答案，发给对方后可在同一表单中合并导入";

  $("btn-export-form").addEventListener("click", () => {
    exportOneForm(formId, loadState(formId), person);
  });
  $("file-import-form").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImport(text);
      const msg = planImportMessage(loadRoot(), parsed, formId, meta.title);
      if (!confirm(msg)) return;
      const r = commitImport(parsed, formId);
      if (!r.ok) {
        showError(r.message);
      } else {
        showError("");
        location.reload();
      }
    } catch (e) {
      showError(e.message || String(e));
    }
  });

  const persistItem = (it, value) => {
    const r = saveAnswer(formId, person, it.id, value, it.type, it.options);
    state = r.state || setAnswer(state, person, it.id, value, it.type, it.options);
    // 保存成功才清除旧错误；保存失败保留提示，绝不紧随 showError("") 消去
    if (r.ok) {
      showError("");
      return true;
    }
    showError(r.message);
    return false;
  };

  const chapterCounts = (ch) => {
    let done = 0;
    let total = 0;
    for (const it of ch.items) {
      if (isChapterOptional(ch) || isOptionalItem(it)) continue;
      total++;
      if (isAnswered(it, getAnswer(state, person, it.id))) done++;
    }
    if (isChapterOptional(ch) || total === 0) {
      const allDone = ch.items.filter((it) => isAnswered(it, getAnswer(state, person, it.id))).length;
      return { done: allDone, total: ch.items.length, optional: true };
    }
    return { done, total, optional: false };
  };

  const fmtChapterProgress = (ch, counts) =>
    counts.optional ? `本章可选 ${counts.done}/${counts.total}` : `本章 ${counts.done}/${counts.total}`;

  const syncChapterProgressUI = () => {
    const ch = bank.chapters[chapterIndex];
    const cur = chapterCounts(ch);
    $("chapter-progress").textContent = fmtChapterProgress(ch, cur);
    const nav = $("chapters-nav");
    $("chapter-menu-current").textContent =
      `${chapterIndex + 1}/${bank.chapters.length}`;
    const curItem = nav.querySelector(`[data-chapter-index="${chapterIndex}"]`);
    if (curItem) {
      const p = curItem.querySelector(".chapter-item-progress");
      if (p) p.textContent = cur.optional ? `可选 ${cur.done}/${cur.total}` : `${cur.done}/${cur.total}`;
    }
  };

  const goToChapter = (idx, focusMode = "summary") => {
    if (idx < 0 || idx >= bank.chapters.length) return;
    chapterIndex = idx;
    const nav = $("chapters-nav");
    nav.open = false;
    render();
    if (focusMode === "summary") {
      $("chapter-menu-summary").focus({ preventScroll: true });
    } else {
      $("chapter-title").focus({ preventScroll: true });
      $("chapter-title").scrollIntoView({ block: "start" });
    }
  };

  const renderNav = () => {
    const nav = $("chapters-nav");
    const list = $("chapter-menu-list");
    list.innerHTML = "";
    nav.hidden = bank.chapters.length < 2;
    bank.chapters.forEach((ch, idx) => {
      const { done, total, optional: opt } = chapterCounts(ch);
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chapter-item";
      b.dataset.chapterIndex = String(idx);
      b.setAttribute(
        "aria-label",
        `第 ${idx + 1} 章：${cleanChapterTitle(ch.title)}${opt ? "（可选）" : ""}，已答 ${done}/${total}`
      );
      if (idx === chapterIndex) {
        b.classList.add("active");
        b.setAttribute("aria-current", "step");
      }
      const label = document.createElement("span");
      label.className = "chapter-item-title";
      label.textContent = `${idx + 1}. ${cleanChapterTitle(ch.title)}${opt ? "（可选）" : ""}`;
      const prog = document.createElement("span");
      prog.className = "chapter-item-progress";
      prog.textContent = opt ? `可选 ${done}/${total}` : `${done}/${total}`;
      b.append(label, prog);
      b.addEventListener("click", () => goToChapter(idx));
      li.appendChild(b);
      list.appendChild(li);
    });
    syncChapterProgressUI();
  };

  const nav = $("chapters-nav");
  nav.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !nav.open) return;
    ev.preventDefault();
    nav.open = false;
    $("chapter-menu-summary").focus();
  });
  if (!docChapterMenuWired) {
    docChapterMenuWired = true;
    document.addEventListener("click", (ev) => {
      for (const menu of document.querySelectorAll(".chapter-menu[open]")) {
        if (!menu.contains(ev.target)) menu.open = false;
      }
    });
  }

  const rulesMeta = bank.rules
    ? {
        undVal: bank.rules.undecidedValue ?? 3,
        max: bank.rules.maxUndecided ?? 3,
        forbidIds: new Set(bank.rules.forbidUndecidedItemIds || []),
        origNums: bank.rules.originalQuestionNumbers || {},
        scaleItems: bank.chapters.flatMap((ch) => ch.items).filter((it) => it.type === "likert" || it.type === "choice"),
      }
    : null;

  // 单遍扫描量表/选择题计算「不肯定」统计（每次同步只算一次；可排除本题计算其他题已选情况）
  const computeUndecidedSummary = (excludeItemId = null) => {
    if (!rulesMeta) return { count: 0, max: 0, labels: [], otherLabels: [] };
    const ans = state.people[person].answers || {};
    let count = 0;
    const labels = [];
    const otherLabels = [];
    for (const item of rulesMeta.scaleItems) {
      if (typeof ans[item.id] !== "number" || ans[item.id] !== rulesMeta.undVal) continue;
      count++;
      const label = `第 ${qNumbers.get(item.id)} 题`;
      labels.push(label);
      if (item.id !== excludeItemId) otherLabels.push(label);
    }
    return { count, max: rulesMeta.max, labels, otherLabels };
  };

  const quotaRejectText = (s) =>
    `「不肯定」最多选 ${s.max} 题，其他题已选满 ${s.otherLabels.length} 题${s.otherLabels.length ? `（${s.otherLabels.join("、")}）` : ""}，请先将其中一题改为其他选项。`;

  const setItemReject = (it, kind, text) => {
    const div = document.getElementById("prompt-" + it.id)?.parentElement;
    const errEl = document.getElementById("rule-error-" + it.id);
    if (!errEl) return;
    // 先清空再写入，保证同题连续拒选也能触发 role="alert" 播报一次
    errEl.hidden = true;
    errEl.textContent = "";
    errEl.dataset.kind = kind;
    errEl.hidden = false;
    errEl.textContent = text;
    div?.classList.add("has-rule-error");
    // 有红色拒选提示时暂时隐藏本题灰色常驻提示，避免同题两段重复文案
    const grayHint = document.getElementById("rule-hint-" + it.id);
    if (grayHint) grayHint.hidden = true;
  };

  const clearItemReject = (it) => {
    const errEl = document.getElementById("rule-error-" + it.id);
    if (errEl && !errEl.hidden) {
      errEl.hidden = true;
      errEl.textContent = "";
      errEl.dataset.kind = "";
    }
    const div = document.getElementById("prompt-" + it.id)?.parentElement;
    div?.classList.remove("has-rule-error");
    const grayHint = document.getElementById("rule-hint-" + it.id);
    if (grayHint) grayHint.hidden = false;
  };

  // 统一刷新规则相关 UI：全表顶部一处实时已选数、第 1/11 题题旁简短禁选说明、旧违规汇总
  const syncRulesUI = () => {
    if (!rulesMeta) return;
    const s = computeUndecidedSummary();
    const ans = state.people[person].answers || {};
    const bankHint = document.getElementById("bank-rule-hint");
    if (bankHint) {
      const live = `当前已选「不肯定」${s.count}/${s.max} 题${s.count >= s.max && s.labels.length ? `（${s.labels.join("、")}）` : ""}`;
      bankHint.textContent = `${bank.rules.hint || ""} ${live}`.trim();
    }
    for (const id of rulesMeta.forbidIds) {
      const hintEl = document.getElementById("rule-hint-" + id);
      if (!hintEl) continue;
      const orig = rulesMeta.origNums[id] || qNumbers.get(id);
      hintEl.textContent = ans[id] === rulesMeta.undVal
        ? `原卷第 ${orig} 题不可选「不肯定」（当前旧答已保留，可改选其他程度）。`
        : `原卷第 ${orig} 题不可选「不肯定」。`;
    }
    for (const item of rulesMeta.scaleItems) {
      const errEl = document.getElementById("rule-error-" + item.id);
      if (!errEl || errEl.hidden || errEl.dataset.kind !== "quota") continue;
      const sub = computeUndecidedSummary(item.id);
      if (sub.otherLabels.length < sub.max) clearItemReject(item);
      else errEl.textContent = quotaRejectText(sub);
    }
    const banner = document.getElementById("rule-notice");
    if (banner) {
      const violations = findRuleViolations(bank, ans);
      banner.hidden = !violations.length;
      banner.textContent = violations.length
        ? `作答规则提醒（旧答案已保留，不会被自动清除）：${violations.join("；")}`
        : "";
    }
  };

  const renderChoiceOrLikert = (it, div, ch) => {
    const scale = document.createElement("div");
    scale.className = "scale";
    scale.setAttribute("role", "group");
    scale.setAttribute("aria-labelledby", div.firstElementChild.id);
    const cur = getAnswer(state, person, it.id);
    let options;
    if (it.type === "choice" && it.options) {
      options = it.options.map((o) => ({ value: o.value, label: String(o.value), hint: o.label }));
      scale.style.gridTemplateColumns = `repeat(${options.length}, minmax(0,1fr))`;
    } else {
      options = [1, 2, 3, 4, 5].map((n, i) => ({
        value: n,
        label: String(n),
        hint: defaultLikertLabels[i] || "",
      }));
    }
    for (const opt of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scale-btn";
      btn.dataset.value = String(opt.value);
      const meaning = opt.hint || opt.label;
      btn.title = `${opt.value}：${meaning}`;
      btn.setAttribute("aria-label", `${opt.value} ${meaning}`);
      const number = document.createElement("span");
      number.className = "scale-num";
      number.textContent = opt.value;
      const label = document.createElement("span");
      label.className = "scale-mean";
      label.textContent = meaning;
      btn.append(number, label);
      btn.setAttribute("aria-pressed", String(cur === opt.value));
      if (cur === opt.value) btn.classList.add("selected");
      btn.addEventListener("click", () => {
        if (!rulesMeta) {
          persistItem(it, opt.value);
          for (const option of scale.children) {
            option.classList.toggle("selected", option === btn);
            option.setAttribute("aria-pressed", String(option === btn));
          }
          syncChapterProgressUI();
          return;
        }
        // 幂等：重复点击自己已选中的值不触发上限拒选
        if (getAnswer(state, person, it.id) === opt.value) {
          clearItemReject(it);
          syncRulesUI();
          return;
        }
        // 复用 canSelectAnswer 统一规则判定（内部已排除本题自身计数）
        const check = canSelectAnswer(bank, state.people[person].answers, it, opt.value);
        if (!check.ok) {
          if (rulesMeta.forbidIds.has(it.id)) {
            setItemReject(it, "forbid", check.reason);
          } else {
            setItemReject(it, "quota", quotaRejectText(computeUndecidedSummary(it.id)));
          }
          return;
        }
        clearItemReject(it);
        persistItem(it, opt.value);
        syncRulesUI();
        for (const option of scale.children) {
          option.classList.toggle("selected", option === btn);
          option.setAttribute("aria-pressed", String(option === btn));
        }
        syncChapterProgressUI();
      });
      scale.appendChild(btn);
    }
    div.appendChild(scale);
    if (rulesMeta && rulesMeta.forbidIds.has(it.id)) {
      const hintP = document.createElement("p");
      hintP.className = "muted item-rule-hint";
      hintP.id = "rule-hint-" + it.id;
      div.appendChild(hintP);
    }
    if (rulesMeta) {
      const errP = document.createElement("p");
      errP.className = "rule-error";
      errP.id = "rule-error-" + it.id;
      errP.setAttribute("role", "alert");
      errP.hidden = true;
      div.appendChild(errP);
    }
  };

  const renderRuleHint = (ch) => {
    let el = document.getElementById("bank-rule-hint");
    if (!el) {
      el = document.createElement("p");
      el.id = "bank-rule-hint";
      el.className = "muted rule-hint";
      el.setAttribute("role", "status");
    }
    const showHere = Boolean(rulesMeta) && ch.items.some((it) => it.type === "likert" || it.type === "choice");
    el.hidden = !showHere;
    const chMenu = $("chapters-nav");
    if (el.parentElement !== chMenu.parentElement || el.nextElementSibling !== $("items")) {
      chMenu.insertAdjacentElement("afterend", el);
    }
    if (!el.dataset.violationWired) {
      el.dataset.violationWired = "1";
      const v = document.createElement("p");
      v.id = "rule-notice";
      v.className = "error rule-notice";
      v.setAttribute("role", "status");
      v.hidden = true;
      el.insertAdjacentElement("afterend", v);
    }
    syncRulesUI();

    // 表单节选/缺资料说明（如单元三知己知彼 2–16 题原题缺失）
    let noteEl = document.getElementById("bank-note");
    if (!noteEl) {
      noteEl = document.createElement("p");
      noteEl.id = "bank-note";
      noteEl.className = "muted rule-hint";
    }
    noteEl.hidden = !bank.note;
    noteEl.textContent = bank.note || "";
    if (noteEl.nextElementSibling?.id !== "items") {
      $("items").insertAdjacentElement("beforebegin", noteEl);
    }
  };

  const renderItems = () => {
    const ch = bank.chapters[chapterIndex];
    $("chapter-title").textContent = `${chapterIndex + 1}. ${cleanChapterTitle(ch.title)}${chapterCounts(ch).optional ? "（本章可选，不计入必答进度）" : ""}`;
    syncChapterProgressUI();
    renderRuleHint(ch);
    const box = $("items");
    box.innerHTML = "";
    for (const it of ch.items) {
      const div = document.createElement("div");
      div.className = "item";
      const prompt = document.createElement("div");
      prompt.className = "prompt";
      prompt.id = "prompt-" + it.id;
      const qn = document.createElement("span");
      qn.className = "q-num";
      qn.textContent = `第 ${qNumbers.get(it.id)} 题`;
      prompt.append(qn, document.createTextNode(it.prompt));
      if (isOptionalItem(it) && !isChapterOptional(ch)) {
        const tagOpt = document.createElement("span");
        tagOpt.className = "muted item-optional-tag";
        tagOpt.textContent = "（选填，可跳过，不计入必答进度）";
        prompt.appendChild(tagOpt);
      }
      div.appendChild(prompt);
      if (it.type === "likert" || it.type === "choice") {
        renderChoiceOrLikert(it, div, ch);
      } else {
        const ta = document.createElement("textarea");
        ta.setAttribute("aria-labelledby", prompt.id);
        ta.value = getAnswer(state, person, it.id) || "";
        ta.addEventListener("input", () => {
          persistItem(it, ta.value);
          syncChapterProgressUI();
        });
        div.appendChild(ta);
      }
      box.appendChild(div);
    }
    syncRulesUI();
  };

  const render = () => {
    renderNav();
    renderItems();
    if (chapterIndex || viewParams().has("chapter")) setViewParam("chapter", chapterIndex + 1);
    $("prev").disabled = chapterIndex <= 0;
    $("next").textContent =
      chapterIndex >= bank.chapters.length - 1
        ? meta.compare === false
          ? "回首页"
          : "去对照页"
        : "下一章";
  };

  $("prev").addEventListener("click", () => {
    if (chapterIndex > 0) goToChapter(chapterIndex - 1, "title");
  });
  $("next").addEventListener("click", () => {
    if (chapterIndex >= bank.chapters.length - 1) {
      if (meta.compare === false) location.href = offlineHref("home");
      else location.href = offlineHref("compare", { form: formId });
      return;
    }
    goToChapter(chapterIndex + 1, "title");
  });

  render();

  // Sync only unfocused items from other-tab writes; never redraw focused inputs.
  activeFillSync = () => {
    if (myRunId !== fillRunId) return;
    if (isOfflinePack() && !location.hash.startsWith("#/fill")) return;
    state = loadState(formId);
    syncNameUI(false);
    const focused = document.activeElement;
    for (const it of bank.chapters[chapterIndex].items) {
      const v = getAnswer(state, person, it.id);
      if (it.type === "likert" || it.type === "choice") {
        const div = document.getElementById("prompt-" + it.id)?.parentElement;
        if (!div) continue;
        div.querySelectorAll(".scale-btn").forEach((btn) => {
          const num = Number(btn.dataset.value);
          const selected = v === num;
          btn.classList.toggle("selected", selected);
          btn.setAttribute("aria-pressed", String(selected));
        });
      } else {
        const ta = document.querySelector(`textarea[aria-labelledby="prompt-${it.id}"]`);
        if (ta && ta !== focused) {
          const nextVal = typeof v === "string" ? v : "";
          if (ta.value !== nextVal) ta.value = nextVal;
        }
      }
    }
    syncRulesUI();
    syncChapterProgressUI();
  };
  // 在线多页只挂一次全局 storage 监听；离线包不挂（路由内切题已由本页点击逻辑即时更新）
  if (!isOfflinePack() && !docStorageWired) {
    docStorageWired = true;
    window.addEventListener("storage", (ev) => {
      if (ev.key && ev.key !== ROOT_KEY) return;
      activeFillSync?.();
    });
  }
}

main();
