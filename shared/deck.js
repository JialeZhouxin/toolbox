// 普通脚本也可随本地 HTML 直接打开。
function setupDeckTheme(key) {
    const button = document.getElementById("themeToggleBtn");
    function readStorage(k) {
        try {
            const v = localStorage.getItem(k);
            return v === "dark" || v === "light" ? v : null;
        } catch {
            return null;
        }
    }
    function apply(theme, persist) {
        const value = theme === "dark" ? "dark" : "light";
        const dark = value === "dark";
        document.documentElement.dataset.theme = value;
        if (button) button.setAttribute("aria-pressed", String(dark));
        if (!persist) return;
        for (const k of [key, "toolbox-theme"]) {
            if (!k) continue;
            try { localStorage.setItem(k, value); } catch {}
        }
    }
    const initial = readStorage("toolbox-theme") || readStorage(key)
        || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    apply(initial, false);
    // 初始化时若共享键为空（例如从旧版私有键升级），顺手补齐共享键以便跨页一致
    if (!readStorage("toolbox-theme")) {
        try { localStorage.setItem("toolbox-theme", initial); } catch {}
    }
    if (button) {
        button.addEventListener("click", () => {
            apply(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
        });
    }
    // 其它页面或标签页切换主题时跨页同步
    window.addEventListener("storage", (event) => {
        if (event.key === "toolbox-theme") {
            if (event.newValue === "dark" || event.newValue === "light") apply(event.newValue, false);
        } else if (key && event.key === key && !readStorage("toolbox-theme")) {
            if (event.newValue === "dark" || event.newValue === "light") apply(event.newValue, false);
        }
    });
}

function selectDeckFilter(group, field, value) {
    const buttons = [...group.querySelectorAll("button")];
    const selected = buttons.find(button => button.dataset[field] === value) || buttons[0];
    buttons.forEach(button => {
        button.classList.toggle("active", button === selected);
        button.setAttribute("aria-pressed", String(button === selected));
    });
    return selected.dataset[field];
}

function saveDeckFilters(filters) {
    try {
        const url = new URL(location.href);
        for (const [key, value] of Object.entries(filters)) {
            if (value === "all") url.searchParams.delete(key);
            else url.searchParams.set(key, value);
        }
        if (location.protocol !== "file:") history.replaceState(history.state, "", url);
    } catch {}
}
