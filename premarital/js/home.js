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
import {
  exportJSON,
  exportOneForm,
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
  if (!msg) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.textContent = msg;
}

function fmtProg(p) {
  const parts = [];
  if (p.likertTotal) parts.push(`量表 ${p.likertDone}/${p.likertTotal}`);
  if (p.choiceTotal) parts.push(`选择 ${p.choiceDone}/${p.choiceTotal}`);
  if (p.openTotal) parts.push(`开放 ${p.openDone}/${p.openTotal}`);
  if (!parts.length) parts.push(`已填 ${p.done}/${p.total}`);
  return parts.join("，");
}

async function loadBank(file) {
  return loadBankByFile(file);
}

async function importInto(formId, file, title) {
  const text = await file.text();
  const parsed = parseImport(text);
  const label = title || formId;
  const side = describeImport(parsed);
  const warn = importConflict(loadRoot(), parsed, formId);
  if (
    !confirm(
      `该文件包含${side}答案，将覆盖本地同一身份，确认导入到「${label}」？` +
        (warn ? `\n\n${warn}` : "")
    )
  )
    return false;
  const { root } = applyImport(loadRoot(), parsed, formId);
  const r = saveRoot(root);
  if (!r.ok) {
    showError(r.message);
    return false;
  }
  if (parsed.person) {
    const nm = parsed.data?.people?.[parsed.person]?.displayName;
    if (nm) setPersonName(parsed.person, nm);
  }
  showError("");
  alert(`已导入「${label}」。`);
  return true;
}

async function main() {
  rewireHomeLinks();
  let catalog;
  try {
    catalog = await loadCatalog();
  } catch {
    $("btn-export").hidden = true;
    pageRoot().querySelector('[data-import="file-import"]').hidden = true;
    showError("无法加载表单，请刷新页面或打开离线版。");
    return;
  }

  const list = $("form-list");
  list.innerHTML = "";

  const nameBox = $("names");
  const saved = loadState(catalog.forms[0].id).people;
  nameBox.innerHTML = `
    <label>丈夫称呼<input id="name-a" type="text" maxlength="20" /></label>
    <label>妻子称呼<input id="name-b" type="text" maxlength="20" /></label>
    <button class="btn btn-secondary" id="btn-save-names" type="button">保存称呼</button>
  `;
  $("name-a").value = saved.a.displayName || "丈夫";
  $("name-b").value = saved.b.displayName || "妻子";
  $("btn-save-names").addEventListener("click", () => {
    const a = $("name-a").value;
    const b = $("name-b").value;
    const ra = setPersonName("a", a);
    const rb = setPersonName("b", b);
    if (!ra.ok) showError(ra.message);
    else if (!rb.ok) showError(rb.message);
    else {
      showError("");
      location.reload();
    }
  });

  for (const form of catalog.forms) {
    let bank;
    try {
      bank = await loadBank(form.file);
    } catch {
      showError(`无法加载「${form.title}」，请刷新重试。`);
      continue;
    }
    const state = loadState(form.id);
    const prog = progress(state, bank);
    const nameA = escapeAnswer(state.people.a.displayName || "丈夫");
    const nameB = escapeAnswer(state.people.b.displayName || "妻子");
    const importId = `import-${form.id}`;

    const card = document.createElement("article");
    card.className = "form-card";
    card.innerHTML = `
      <div class="form-info">
        <h2>${escapeAnswer(form.title)}</h2>
        <p class="muted form-desc">${escapeAnswer(form.desc || "")}</p>
        <div class="form-progress">
          <span>${nameA}：${fmtProg(prog.a)}</span>
          <span>${nameB}：${fmtProg(prog.b)}</span>
        </div>
      </div>
      <div class="form-actions">
        <div class="actions-main">
          <a class="btn" href="${offlineHref("fill", { form: form.id, person: "a" })}">填写 ${nameA}</a>
          <a class="btn btn-secondary" href="${offlineHref("fill", { form: form.id, person: "b" })}">填写 ${nameB}</a>
          ${
            form.compare
              ? `<a class="btn btn-secondary" href="${offlineHref("compare", { form: form.id })}">对照</a>`
              : ""
          }
        </div>
        <div class="actions-tools">
          <button class="text-btn" type="button" data-export="${form.id}">导出本表</button>
          <button class="text-btn" type="button" data-import="${importId}">导入本表</button>
          <input id="${importId}" type="file" accept="application/json,.json" hidden />
        </div>
      </div>
    `;
    list.appendChild(card);

    card.querySelector(`[data-export="${form.id}"]`).addEventListener("click", () => {
      exportOneForm(form.id, loadState(form.id), "both");
    });
    card.querySelector(`#${importId}`).addEventListener("change", async (ev) => {
      const file = ev.target.files?.[0];
      ev.target.value = "";
      if (!file) return;
      try {
        const ok = await importInto(form.id, file, form.title);
        if (ok) location.reload();
      } catch (e) {
        showError(e.message || String(e));
      }
    });
  }

  $("btn-export").addEventListener("click", () => {
    exportJSON(loadRoot(), "premarital-forms-all.json");
  });

  $("file-import").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImport(text);
      const warn = importConflict(loadRoot(), parsed);
      const form = catalog.forms.find(item => item.id === (parsed.formId || "assessment"));
      const label =
        parsed.kind === "root"
          ? "备份中的表单"
          : `${form?.title || "导入的表单"}（${describeImport(parsed)}）`;
      if (!confirm(`将覆盖本地「${label}」答案，确认？` + (warn ? `\n\n${warn}` : ""))) return;
      const { root, forms } = applyImport(loadRoot(), parsed);
      const r = saveRoot(root);
      if (!r.ok) {
        showError(r.message);
        return;
      }
      showError("");
      alert(`已导入 ${forms.length} 张表单。`);
      location.reload();
    } catch (e) {
      showError(e.message || String(e));
    }
  });
}

main();
