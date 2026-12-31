// 普通脚本也可随本地 HTML 直接打开。
function setupDeckTheme(key) {
    const button = document.getElementById("themeToggleBtn");
    function apply(theme) {
        const dark = theme === "dark";
        const value = dark ? "dark" : "light";
        document.documentElement.dataset.theme = value;
        button.setAttribute("aria-pressed", String(dark));
        try {
            localStorage.setItem(key, value);
            localStorage.setItem("toolbox-theme", value);
        } catch {}
    }
    let saved;
    try {
        saved = localStorage.getItem(key) || localStorage.getItem("toolbox-theme");
    } catch {}
    apply(saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
    button.addEventListener("click", () => {
        apply(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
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
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(filters)) {
        if (value === "all") url.searchParams.delete(key);
        else url.searchParams.set(key, value);
    }
    if (location.protocol !== "file:") history.replaceState(history.state, "", url);
}
