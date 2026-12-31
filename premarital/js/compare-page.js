import { diffLikert, summarize } from "./compare.js";
import {
  applyImport,
  describeImport,
  importConflict,
  loadRoot,
  loadState,
  parseImport,
  saveRoot,
  setPersonName,
} from "./storage.js";
import { exportOneForm } from "./form-logic.js";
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

function tagLabel(kind) {
  return { match: "一致", near: "差1", far: "差≥2", missing: "未齐" }[kind] || kind;
}

function formId() {
  return viewParams().get("form") || "assessment";
}

async function loadCatalogForm(id) {
  return loadForm(id);
}

function labelValue(it, v) {
  if (v == null) return "—";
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

  $("page-title").textContent = `${meta.title}对照`;
  {
    const nm = loadState(fid).people;
    $("link-fill-a").textContent = `填 ${nm.a.displayName || "丈夫"}`;
    $("link-fill-b").textContent = `填 ${nm.b.displayName || "妻子"}`;
  }
  $("link-fill-a").href = offlineHref("fill", { form: fid, person: "a" });
  $("link-fill-b").href = offlineHref("fill", { form: fid, person: "b" });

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
      const warn = importConflict(loadRoot(), parsed, fid);
      if (
        !confirm(
          `该文件包含${describeImport(parsed)}答案，将覆盖本地同一身份，确认导入到「${meta.title}」？` +
            (warn ? `\n\n${warn}` : "")
        )
      )
        return;
      const { root } = applyImport(loadRoot(), parsed, fid);
      const r = saveRoot(root);
      if (!r.ok) showError(r.message);
      else {
        if (parsed.person) {
          const nm2 = parsed.data?.people?.[parsed.person]?.displayName;
          if (nm2) setPersonName(parsed.person, nm2);
        }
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

  const scoreItems = [];
  const openItems = [];
  for (const ch of bank.chapters) {
    for (const it of ch.items) {
      if (it.type === "likert" || it.type === "choice") {
        scoreItems.push({ ...it, chapter: ch.title });
      } else {
        openItems.push({ ...it, chapter: ch.title });
      }
    }
  }

  // 未答题只算双人都没答；单侧未答仍进列表（标未齐），牧师才看得到缺口
  const isMissing = (it) => {
    const a = state.people.a.answers[it.id];
    const b = state.people.b.answers[it.id];
    const sideMissing =
      (it.type === "likert" || it.type === "choice")
        ? (v) => v == null
        : (v) => !(typeof v === "string" && v.trim());
    return sideMissing(a) && sideMissing(b);
  };

  const pairs = scoreItems
    .filter((it) => !isMissing(it))
    .map((it) => ({
      a: state.people.a.answers[it.id],
      b: state.people.b.answers[it.id],
    }));
  const stats = summarize(pairs);

  const renderSummary = () => {
    $("summary").innerHTML = `
      <span class="pill match">一致 ${stats.match}</span>
      <span class="pill near">差1 ${stats.near}</span>
      <span class="pill far">差≥2 ${stats.far}</span>
      <span class="pill missing">单方已答 ${stats.missing}</span>
    `;
    $("summary").hidden = !pairs.length;
    $("filters").hidden = !pairs.length;
  };

  const currentFilter = () =>
    pageRoot().querySelector('input[name="filter"]:checked')?.value || "diff_only";

  const renderList = () => {
    if (!pairs.length) return;
    const filter = currentFilter();
    const list = $("list");
    list.innerHTML = "";
    let shown = 0;
    for (const it of scoreItems) {
      if (isMissing(it)) continue;
      const a = state.people.a.answers[it.id];
      const b = state.people.b.answers[it.id];
      const kind = diffLikert(a, b);
      if (filter === "diff_only" && (kind === "match" || kind === "missing")) continue;
      if (filter === "far_only" && kind !== "far") continue;
      if (filter === "missing_only" && kind !== "missing") continue;
      shown++;
      const row = document.createElement("div");
      row.className = "compare-row";
      row.innerHTML = `
        <div class="prompt">${escapeAnswer(it.prompt)}<div class="muted">${escapeAnswer(it.chapter)}</div></div>
        <div class="value-a">${nameA}：<strong>${escapeAnswer(labelValue(it, a))}</strong></div>
        <div class="value-b">${nameB}：<strong>${escapeAnswer(labelValue(it, b))}</strong></div>
        <div class="tag-cell"><span class="tag ${kind}">${tagLabel(kind)}</span></div>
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
      const hasA = typeof a === "string" && a.trim();
      const hasB = typeof b === "string" && b.trim();
      if (!hasA && !hasB) continue;
      shown++;
      const card = document.createElement("div");
      card.className = "item";
      card.innerHTML = `
        <div class="prompt">${escapeAnswer(it.prompt)}</div>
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

  const missingCount = () => openItems.filter((it) => isMissing(it)).length;
  const renderGaps = () => {
    const box = $("gap-list");
    const gaps = openItems.filter((it) => isMissing(it));
    $("gap-section").hidden = !gaps.length;
    $("print-include-gaps").closest("label").hidden = !gaps.length;
    $("gap-count").textContent = `${gaps.length} 题`;
    box.innerHTML = gaps
      .map(
        (it) =>
          `<div class="item"><div class="prompt">${escapeAnswer(it.prompt)}</div><div class="muted">${escapeAnswer(it.chapter)}</div></div>`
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

  pageRoot().querySelectorAll('input[name="filter"]').forEach((el) => {
    if (el.value === viewParams().get("filter")) el.checked = true;
    el.addEventListener("change", () => {
      setViewParam("filter", currentFilter());
      renderList();
    });
  });

  const filterLabel = () => {
    const v = currentFilter();
    return {
      all_answered: "全部已答",
      diff_only: "有差异",
      far_only: "相差至少 2 分",
      missing_only: "仅一方已答",
    }[v] || v;
  };

  const fillPrintMeta = () => {
    const metaEl = $("print-meta");
    const foot = $("print-footer");
    if (!metaEl) return;
    const when = new Date();
    const stamp = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, "0")}-${String(when.getDate()).padStart(2, "0")}`;
    metaEl.hidden = false;
    metaEl.innerHTML = `
      <h1 class="print-title">婚前辅导对照报告</h1>
      <p><strong>表单：</strong>${escapeAnswer(meta.title)}</p>
      <p><strong>双方：</strong>${nameA} / ${nameB}</p>
      <p><strong>筛选：</strong>${filterLabel()} · 一致 ${stats.match} · 差1 ${stats.near} · 差≥2 ${stats.far} · 未齐 ${stats.missing}</p>
      <p><strong>开放题：</strong>${openItems.length - missingCount()} 题已答 · ${missingCount()} 题双方未答</p>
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
  $("print-hint").hidden = !pairs.length;
  if ($("open-section").hidden && !pairs.length) {
    $("list").textContent = "请先选择上方的填写入口，填写后即可对照。";
  }
}

main();
