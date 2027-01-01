import {
  ROOT_KEY,
  commitImport,
  loadRoot,
  loadState,
  parseImport,
  planImportMessage,
  setPersonName,
} from "./storage.js";
import {
  exportJSON,
  exportOneForm,
  getAnswer,
  isAnswered,
  isChapterOptional,
  isOptionalItem,
  progress,
} from "./form-logic.js";
import { escapeAnswer, loadBankByFile, loadCatalog, offlineHref, rewireHomeLinks, isOfflinePack } from "./data-loader.js";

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
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.textContent = msg;
}

function showNotice(msg) {
  const el = $("notice");
  if (!el) return;
  el.textContent = msg || "";
  el.hidden = !msg;
  if (msg) el.scrollIntoView({ block: "nearest" });
}

function fmtProg(p) {
  const types = [];
  if (p.likertTotal) types.push(["量表", p.likertDone, p.likertTotal]);
  if (p.choiceTotal) types.push(["选择", p.choiceDone, p.choiceTotal]);
  if (p.openTotal) types.push(["开放", p.openDone, p.openTotal]);
  if (types.length <= 1) return `${p.done}/${p.total}`;
  return types.map(([label, done, total]) => `${label} ${done}/${total}`).join(" · ");
}

function fillActionLabel(done, total) {
  if (done <= 0) return "开始填写";
  if (done < total) return "继续填写";
  return "查看回答";
}

function firstUnfinishedChapter(bank, state, person) {
  for (let i = 0; i < bank.chapters.length; i++) {
    const ch = bank.chapters[i];
    if (isChapterOptional(ch)) continue;
    const unfinished = ch.items.some(
      (it) => !isOptionalItem(it) && !isAnswered(it, getAnswer(state, person, it.id))
    );
    if (unfinished) return i + 1;
  }
  return 0;
}

function fillHref(formId, person, state, bank, done, total) {
  const params = { form: formId, person };
  if (done > 0 && done < total) {
    const chapter = firstUnfinishedChapter(bank, state, person);
    if (chapter > 1) params.chapter = chapter;
  }
  return offlineHref("fill", params);
}

async function loadBank(file) {
  return loadBankByFile(file);
}

async function importInto(formId, file, title, titles) {
  const text = await file.text();
  const parsed = parseImport(text);
  const msg = planImportMessage(loadRoot(), parsed, formId, title, titles);
  if (!confirm(msg)) return false;
  const r = commitImport(parsed, formId);
  if (!r.ok) {
    showError(r.message);
    return false;
  }
  showError("");
  return true;
}

let docMenuWired = false;
let homeStorageWired = false;
let activeHomeRefresh = null;

function closeMoreMenus(except = null) {
  for (const d of document.querySelectorAll(".form-more[open]")) {
    if (d !== except) d.open = false;
  }
}

function listCardSummary(root, formId) {
  for (const c of root.querySelectorAll(".form-card")) {
    if (c.dataset.formId === formId) return c.querySelector(".form-more-summary");
  }
  return null;
}

async function main() {
  rewireHomeLinks();
  let catalog;
  try {
    catalog = await loadCatalog();
  } catch {
    const btnExport = $("btn-export");
    if (btnExport) btnExport.hidden = true;
    const importBtn = pageRoot().querySelector('[data-import="file-import"]');
    if (importBtn) importBtn.hidden = true;
    showError("无法加载表单，请刷新页面或打开离线版。");
    return;
  }

  if (!docMenuWired) {
    docMenuWired = true;
    document.addEventListener("click", (ev) => {
      const inside = ev.target.closest && ev.target.closest(".form-more");
      closeMoreMenus(inside);
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      for (const d of document.querySelectorAll(".form-more[open]")) {
        d.open = false;
        d.querySelector("summary")?.focus();
      }
    });
  }

  const banks = new Map();
  const formTitles = Object.fromEntries(catalog.forms.map((f) => [f.id, f.title]));

  const buildCard = (form, bank) => {
    const state = loadState(form.id);
    const prog = progress(state, bank);
    const nameA = state.people.a.displayName || "丈夫";
    const nameB = state.people.b.displayName || "妻子";
    const importId = `import-${form.id}`;

    const card = document.createElement("article");
    card.className = "form-card";
    card.innerHTML = `
      <div class="form-head">
        <h2 class="form-title">${escapeAnswer(form.title)}</h2>
        <div class="form-links">
          ${form.compare === false ? "" : `<a class="compare-link" href="${offlineHref("compare", { form: form.id })}">对照</a>`}
          <details class="form-more">
            <summary class="form-more-summary">更多</summary>
            <div class="form-more-menu">
              <button class="more-action" type="button" data-export="${escapeAnswer(form.id)}">导出双方答案</button>
              <button class="more-action" type="button" data-import="${escapeAnswer(importId)}">导入本表</button>
            </div>
          </details>
          <input id="${escapeAnswer(importId)}" type="file" accept="application/json,.json" hidden />
        </div>
      </div>
      <p class="muted form-desc">${escapeAnswer(form.desc || "")}</p>
      <div class="person-list">
        ${[["a", nameA, prog.a], ["b", nameB, prog.b]].map(([slot, name, p]) => {
          const cta = fillActionLabel(p.done, p.total);
          const progText = fmtProg(p);
          const multiType = (Number(!!p.likertTotal) + Number(!!p.choiceTotal) + Number(!!p.openTotal)) > 1;
          const aria = `${form.title}，${name}：${progText}${multiType ? "" : `（共 ${p.total} 题）`}，${cta}`;
          return `
            <a class="person-progress" href="${fillHref(form.id, slot, state, bank, p.done, p.total)}" aria-label="${escapeAnswer(aria)}">
              <span class="person-meta">
                <span class="person-name">${escapeAnswer(name)}</span>
                <span class="person-prog">${escapeAnswer(progText)}</span>
              </span>
              <span class="person-cta">${cta}</span>
            </a>
          `;
        }).join("")}
      </div>
    `;

    const detailsEl = card.querySelector(".form-more");
    const summaryEl = card.querySelector(".form-more-summary");
    detailsEl.addEventListener("focusout", (ev) => {
      if (ev.relatedTarget && !detailsEl.contains(ev.relatedTarget)) detailsEl.open = false;
    });
    card.querySelector(`[data-export="${form.id}"]`).addEventListener("click", () => {
      exportOneForm(form.id, loadState(form.id), "both");
      detailsEl.open = false;
      summaryEl.focus({ preventScroll: true });
    });
    const fileInput = card.querySelector(`#${importId}`);
    fileInput.addEventListener("change", async (ev) => {
      const file = ev.target.files?.[0];
      ev.target.value = "";
      if (!file) return;
      try {
        const ok = await importInto(form.id, file, form.title, formTitles);
        if (ok) {
          syncNameInputs(true);
          renderList();
          const fresh = listCardSummary(pageRoot(), form.id);
          if (fresh) fresh.focus({ preventScroll: true });
          showNotice(`已导入「${form.title}」。`);
        }
      } catch (e) {
        showError(e.message || String(e));
      }
    });
    card.dataset.formId = form.id;
    return card;
  };

  const renderList = () => {
    const list = $("form-list");
    if (!list) return;
    list.innerHTML = "";
    for (const form of catalog.forms) {
      const bank = banks.get(form.file);
      if (bank) list.appendChild(buildCard(form, bank));
    }
  };

  for (const form of catalog.forms) {
    try {
      banks.set(form.file, await loadBank(form.file));
    } catch {
      showError(`无法加载「${form.title}」，请刷新重试。`);
    }
  }
  renderList();

  const syncNameInputs = (force = false) => {
    const names = loadState(catalog.forms[0].id).people;
    const active = document.activeElement;
    const aInput = $("name-a");
    const bInput = $("name-b");
    if (force || active !== aInput) aInput.value = names.a.displayName || "丈夫";
    if (force || active !== bInput) bInput.value = names.b.displayName || "妻子";
  };
  syncNameInputs(true);

  $("names-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const ra = setPersonName("a", $("name-a").value);
    const rb = setPersonName("b", $("name-b").value);
    if (!ra.ok) { showError(ra.message); showNotice(""); return; }
    if (!rb.ok) { showError(rb.message); showNotice(""); return; }
    showError("");
    syncNameInputs(true);
    renderList();
    showNotice(`已保存称呼：${ra.name}、${rb.name}。`);
  });

  $("btn-export").addEventListener("click", () => {
    // 导出前重读最新存储，避免导出过期快照
    exportJSON(loadRoot(), "premarital-forms-all.json");
  });

  activeHomeRefresh = () => {
    renderList();
    syncNameInputs(false);
  };
  // 模块级只挂一次 window storage 监听，避免离线包 hash 切页重复堆叠
  if (!homeStorageWired) {
    homeStorageWired = true;
    window.addEventListener("storage", (ev) => {
      if (ev.key && ev.key !== ROOT_KEY) return;
      activeHomeRefresh?.();
    });
  }

  $("file-import").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImport(text);
      const msg = planImportMessage(loadRoot(), parsed, null, "", formTitles);
      if (!confirm(msg)) return;
      const r = commitImport(parsed, null);
      if (!r.ok) {
        showError(r.message);
        return;
      }
      showError("");
      syncNameInputs(true);
      renderList();
      showNotice(`已导入 ${r.forms.length} 张表单。`);
      $("btn-export")?.focus({ preventScroll: true });
    } catch (e) {
      showError(e.message || String(e));
    }
  });
}

main();
