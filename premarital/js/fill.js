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
  cleanChapterTitle,
  exportOneForm,
  getAnswer,
  isAnswered,
  isOptionalChapter,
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

async function main() {
  rewireHomeLinks();
  const { form: formId, person } = qs();
  let meta, bank;
  try {
    ({ meta, bank } = await loadCatalogForm(formId));
  } catch (e) {
    showError("问卷加载失败，请返回全部表单重试。");
    $("items").closest(".card").hidden = true;
    $("person-name").closest(".fill-toolbar").hidden = true;
    $("save-notice").hidden = true;
    $("link-compare").hidden = true;
    return;
  }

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
  const whoLabel = () =>
    loadState(formId).people[person].displayName ||
    (person === "a" ? "丈夫" : "妻子");
  nameInput.value = state.people[person].displayName || "";
  nameInput.addEventListener("change", () => {
    const r = setPersonName(person, nameInput.value);
    if (!r.ok) {
      showError(r.message);
      return;
    }
    nameInput.value = r.name;
    state.people[person].displayName = r.name;
    $("title").textContent = fullTitle();
    document.title = `${fullTitle()} · 婚前辅导`;
    $("btn-export-form").textContent = `导出我的答案（${r.name}）`;
  });
  $("btn-export-form").textContent = `导出我的答案（${whoLabel()}）`;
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
    showError(r.ok ? "" : r.message);
  };

  const chapterCounts = (ch) => {
    let done = 0;
    for (const it of ch.items) {
      if (isAnswered(it, getAnswer(state, person, it.id))) done++;
    }
    return { done, total: ch.items.length };
  };

  const fmtChapterProgress = (ch, counts) =>
    isOptionalChapter(ch) ? `本章可选 ${counts.done}/${counts.total}` : `本章 ${counts.done}/${counts.total}`;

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
      if (p) p.textContent = isOptionalChapter(ch) ? `可选 ${cur.done}/${cur.total}` : `${cur.done}/${cur.total}`;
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
      const { done, total } = chapterCounts(ch);
      const opt = isOptionalChapter(ch);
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
      label.textContent = `${idx + 1}. ${cleanChapterTitle(ch.title)}${isOptionalChapter(ch) ? "（可选）" : ""}`;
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
        persistItem(it, opt.value);
        for (const option of scale.children) {
          option.classList.toggle("selected", option === btn);
          option.setAttribute("aria-pressed", String(option === btn));
        }
        syncChapterProgressUI();
      });
      scale.appendChild(btn);
    }
    div.appendChild(scale);
  };

  const renderItems = () => {
    const ch = bank.chapters[chapterIndex];
    $("chapter-title").textContent = `${chapterIndex + 1}. ${cleanChapterTitle(ch.title)}`;
    syncChapterProgressUI();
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
    state = loadState(formId);
    const itemsBox = $("items");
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
    syncChapterProgressUI();
  };
  // 单页离线包靠 hash 路由重建 DOM、重入 bootFill，监听只在多页在线版挂一次，避免闭包累积
  if (!isOfflinePack() && !docStorageWired) {
    docStorageWired = true;
    window.addEventListener("storage", (ev) => {
      if (ev.key && ev.key !== ROOT_KEY) return;
      activeFillSync?.();
    });
  }
}

main();
