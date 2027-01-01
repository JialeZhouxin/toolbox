import { compareKind, matchesFilter, summarizeMixed } from "./compare.js";
import {
  commitImport,
  loadRoot,
  loadState,
  parseImport,
  planImportMessage,
} from "./storage.js";
import { exportOneForm, isChapterOptional, isOptionalItem, isAnswered, cleanChapterTitle, itemNumberMap } from "./form-logic.js";
import { viewParams, setViewParam, escapeAnswer, loadForm, offlineHref, rewireHomeLinks, isOfflinePack } from "./data-loader.js";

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

function tagLabel(kind, it) {
  if (it?.type === "choice") {
    return { match: "答案一致", disagree: "意见不同", missing: "仅一方已答" }[kind] || kind;
  }
  return { match: "一致", near: "差1", far: "差≥2", missing: "仅一方已答" }[kind] || kind;
}

function formId() {
  return viewParams().get("form") || "assessment";
}

async function loadCatalogForm(id) {
  return loadForm(id);
}

function labelValue(it, v) {
  if (!isAnswered(it, v)) return "—";
  if (it.type === "choice" && it.options) {
    const o = it.options.find((x) => x.value === v);
    return o ? `${v} ${o.label}` : String(v);
  }
  return String(v);
}

async function main() {
  rewireHomeLinks();
  const fid = formId();
  let meta, bank;
  try {
    ({ meta, bank } = await loadCatalogForm(fid));
  } catch (e) {
    showError("问卷加载失败，请返回全部表单重试。");
    $("link-fill-a").hidden = true;
    $("link-fill-b").hidden = true;
    pageRoot().querySelectorAll(".card").forEach(card => { card.hidden = true; });
    return;
  }

  // 表名若已含「比对/对照」，不再叠出「比对对照」
  const compareTitle = `${meta.title}`.replace(/(比对|对照)+$/, "") + "对照";
  $("page-title").textContent = compareTitle;
  document.title = `${compareTitle} · 婚前辅导`;
  {
    const nm = loadState(fid).people;
    $("link-fill-a").textContent = `填 ${nm.a.displayName || "丈夫"}`;
    $("link-fill-b").textContent = `填 ${nm.b.displayName || "妻子"}`;
  }
  $("link-fill-a").href = offlineHref("fill", { form: fid, person: "a" });
  $("link-fill-b").href = offlineHref("fill", { form: fid, person: "b" });

  $("btn-export-form").textContent = "导出双方答案";
  if (bank.note) {
    const noteP = document.createElement("p");
    noteP.className = "muted bank-note-compare";
    noteP.textContent = bank.note;
    const listEl = $("list");
    listEl.parentNode.insertBefore(noteP, $("summary"));
  }
  $("btn-export-form").addEventListener("click", () => {
    exportOneForm(fid, loadState(fid), "both");
  });
  $("file-import-form").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImport(text);
      const msg = planImportMessage(loadRoot(), parsed, fid, meta.title);
      if (!confirm(msg)) return;
      const r = commitImport(parsed, fid);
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

  const state = loadState(fid);
  const nameA = escapeAnswer(state.people.a.displayName || "丈夫");
  const nameB = escapeAnswer(state.people.b.displayName || "妻子");

  const qNumbers = itemNumberMap(bank);
  const scoreItems = [];
  const openItems = [];
  for (const ch of bank.chapters) {
    const chLabel = cleanChapterTitle(ch.title);
    for (const it of ch.items) {
      const optItem = isChapterOptional(ch) || isOptionalItem(it);
      const metaItem = { ...it, chapter: chLabel, qNum: qNumbers.get(it.id), optional: optItem };
      if (it.type === "likert" || it.type === "choice") {
        scoreItems.push(metaItem);
      } else {
        openItems.push(metaItem);
      }
    }
  }

  const hasLikert = scoreItems.some((it) => it.type === "likert");
  const hasChoice = scoreItems.some((it) => it.type === "choice");

  // 双方都未答的题不进对照统计；仅一方已答仍进列表（标「仅一方已答」）
  const isMissing = (it) => {
    const a = state.people.a.answers[it.id];
    const b = state.people.b.answers[it.id];
    return !isAnswered(it, a) && !isAnswered(it, b);
  };

  // 双方都未答（或任一侧答案无效视同未答而另一侧也无有效答案）不计入对照；
  // 非法的那侧映射为 undefined，保证「仅一方已答」不丢题
  const normalizedValue = (it, v) => (isAnswered(it, v) ? v : undefined);
  const answeredPairs = () =>
    scoreItems
      .map((it) => ({
        it,
        a: normalizedValue(it, state.people.a.answers[it.id]),
        b: normalizedValue(it, state.people.b.answers[it.id]),
      }))
      .filter((p) => !(p.a === undefined && p.b === undefined));

  const likertStats = summarizeMixed(answeredPairs().filter((p) => p.it.type === "likert"));
  const choiceStats = summarizeMixed(answeredPairs().filter((p) => p.it.type === "choice"));
  const missingTotal = likertStats.missing + choiceStats.missing;

  const renderSummary = () => {
    const chips = [];
    if (hasLikert) {
      chips.push(`<span class="pill match">一致 ${likertStats.match}</span>`);
      chips.push(`<span class="pill near">差1 ${likertStats.near}</span>`);
      chips.push(`<span class="pill far">差≥2 ${likertStats.far}</span>`);
    }
    if (hasChoice) {
      chips.push(`<span class="pill match">答案一致 ${choiceStats.match}</span>`);
      chips.push(`<span class="pill disagree">意见不同 ${choiceStats.disagree}</span>`);
    }
    chips.push(`<span class="pill missing">仅一方已答 ${missingTotal}</span>`);
    $("summary").innerHTML = chips.join("");
    $("summary").hidden = !(hasLikert || hasChoice) || !answeredPairs().length;
    $("filters").hidden = !(hasLikert || hasChoice) || !answeredPairs().length;
  };

  // Hide filter options that apply only to likert or only to choice when absent
  {
    const farOpt = pageRoot().querySelector('[data-filter-opt="far_only"]');
    const disOpt = pageRoot().querySelector('[data-filter-opt="disagree_only"]');
    if (farOpt) farOpt.hidden = !hasLikert;
    if (disOpt) disOpt.hidden = !hasChoice;
  }

  const currentFilter = () =>
    pageRoot().querySelector('input[name="filter"]:checked')?.value || "diff_only";

  const renderList = () => {
    if (!scoreItems.length) {
      $("list").innerHTML = "";
      return;
    }
    const filter = currentFilter();
    const list = $("list");
    list.innerHTML = "";
    let shown = 0;
    for (const it of scoreItems) {
      if (isMissing(it)) continue;
      const rawA = state.people.a.answers[it.id];
      const rawB = state.people.b.answers[it.id];
      const a = normalizedValue(it, rawA);
      const b = normalizedValue(it, rawB);
      const kind = compareKind(it, a, b);
      if (!matchesFilter(kind, filter)) continue;
      shown++;
      const row = document.createElement("div");
      row.className = "compare-row";
      row.innerHTML = `
        <div class="prompt"><span class="q-num">第 ${it.qNum} 题</span>${escapeAnswer(it.prompt)}<div class="muted">${escapeAnswer(it.chapter)}</div></div>
        <div class="value-a">${nameA}：<strong>${escapeAnswer(labelValue(it, a))}</strong></div>
        <div class="value-b">${nameB}：<strong>${escapeAnswer(labelValue(it, b))}</strong></div>
        <div class="tag-cell"><span class="tag ${kind}">${tagLabel(kind, it)}</span></div>
      `;
      list.appendChild(row);
    }
    if (!shown) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "没有符合条件的题目，请调整筛选。";
      list.appendChild(empty);
    }
  };

  const renderOpen = () => {
    const box = $("open-list");
    box.innerHTML = "";
    let shown = 0;
    for (const it of openItems) {
      const a = state.people.a.answers[it.id];
      const b = state.people.b.answers[it.id];
      const hasA = isAnswered(it, a);
      const hasB = isAnswered(it, b);
      if (!hasA && !hasB) continue;
      shown++;
      const card = document.createElement("div");
      card.className = "item";
      card.innerHTML = `
        <div class="prompt"><span class="q-num">第 ${it.qNum} 题</span>${escapeAnswer(it.prompt)}</div>
        <div class="muted">${escapeAnswer(it.chapter)}</div>
        <div class="open-grid">
          <div><div class="muted">${nameA}</div><div class="open-box">${hasA ? escapeAnswer(a) : "（未填）"}</div></div>
          <div><div class="muted">${nameB}</div><div class="open-box">${hasB ? escapeAnswer(b) : "（未填）"}</div></div>
        </div>
      `;
      box.appendChild(card);
    }
    $("open-section").hidden = !shown;
    $("print-include-open").closest("label").hidden = !shown;
  };

  const requiredOpenItems = openItems.filter((it) => !it.optional);
  const missingCount = () => requiredOpenItems.filter((it) => isMissing(it)).length;
  const answeredOpenCount = () => openItems.filter((it) => !isMissing(it)).length;
  const renderGaps = () => {
    const box = $("gap-list");
    const gaps = requiredOpenItems.filter((it) => isMissing(it));
    $("gap-section").hidden = !gaps.length;
    $("print-include-gaps").closest("label").hidden = !gaps.length;
    $("gap-count").textContent = `${gaps.length} 题（不含可选章）`;
    box.innerHTML = gaps
      .map(
        (it) =>
          `<div class="item"><div class="prompt"><span class="q-num">第 ${it.qNum} 题</span>${escapeAnswer(it.prompt)}</div><div class="muted">${escapeAnswer(it.chapter)}</div></div>`
      )
      .join("");
    const more = $("show-gaps");
    more.hidden = gaps.length <= 3;
    if (more.hidden) return;
    more.textContent = `查看其余 ${gaps.length - 3} 题`;
    more.addEventListener("click", () => {
      box.classList.remove("collapsed");
      more.hidden = true;
      const firstNew = box.children[3];
      firstNew.tabIndex = -1;
      firstNew.focus();
    });
  };

  const filterLabel = () => {
    const v = currentFilter();
    return {
      all_answered: "全部已答",
      diff_only: "有差异",
      far_only: "量表相差至少 2 分",
      disagree_only: "意见不同",
      missing_only: "仅一方已答",
    }[v] || v;
  };

  const syncPrintHint = () => {
    const hint = $("print-hint");
    if (!hint) return;
    hint.hidden = !hasScoreRows;
    hint.textContent = `打印当前筛选（${filterLabel()}）的题目结果`;
  };

  // Only apply URL filter when its option exists for this form's item types
  pageRoot().querySelectorAll('input[name="filter"]').forEach((el) => {
    if (el.value === viewParams().get("filter") && !el.closest("label")?.hidden) el.checked = true;
    el.addEventListener("change", () => {
      setViewParam("filter", currentFilter());
      renderList();
      syncPrintHint();
    });
  });

  const fillPrintMeta = () => {
    const metaEl = $("print-meta");
    const foot = $("print-footer");
    if (!metaEl) return;
    const when = new Date();
    const stamp = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, "0")}-${String(when.getDate()).padStart(2, "0")}`;
    const hasScore = hasLikert || hasChoice;
    const parts = [];
    if (hasLikert) parts.push(`一致 ${likertStats.match}`, `差1 ${likertStats.near}`, `差≥2 ${likertStats.far}`);
    if (hasChoice) parts.push(`答案一致 ${choiceStats.match}`, `意见不同 ${choiceStats.disagree}`);
    if (hasScore) parts.push(`仅一方已答 ${missingTotal}`);
    const filterLine = hasScore ? `<p><strong>筛选：</strong>${filterLabel()} · ${parts.join(" · ")}</p>` : "";
    const openLine = openItems.length
      ? `<p><strong>开放题：</strong>${answeredOpenCount()} 题已有作答${requiredOpenItems.length ? ` · ${missingCount()} 题必答未答` : ""}</p>`
      : "";
    metaEl.hidden = false;
    metaEl.innerHTML = `
      <h1 class="print-title">婚前辅导对照报告</h1>
      <p><strong>表单：</strong>${escapeAnswer(meta.title)}</p>
      <p><strong>双方：</strong>${nameA} / ${nameB}</p>
      ${filterLine}
      ${openLine}
      <p><strong>打印日期：</strong>${stamp}</p>
    `;
    if (foot) foot.hidden = false;
  };

  $("btn-print-report")?.addEventListener("click", () => {
    const includeOpen = $("print-include-open")?.checked !== false;
    const includeGaps = $("print-include-gaps")?.checked !== false;
    $("open-section")?.classList.toggle("print-hide", !includeOpen);
    $("gap-section")?.classList.toggle("print-hide", !includeGaps);
    fillPrintMeta();
    // ensure list matches current filter (default diff_only)
    renderList();
    window.print();
  });

  renderSummary();
  renderList();
  renderOpen();
  renderGaps();
  const hasScoreRows = scoreItems.some((it) => !isMissing(it));
  syncPrintHint();
  if (!hasLikert && !hasChoice) {
    if ($("filters")) $("filters").hidden = true;
    if ($("summary")) $("summary").hidden = true;
    const hint = $("print-hint");
    if (hint) {
      hint.hidden = false;
      hint.textContent = "本表为开放讨论题，无选项打分对照；打印将输出双方开放题回答。";
    }
  }
  if ($("open-section").hidden && !hasScoreRows) {
    $("list").textContent = "请先选择上方的填写入口，填写后即可对照。";
  }
}

main();
