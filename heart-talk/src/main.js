import { cards } from './data/cards.js';
import {
    filterCards,
    createDeck,
    pickRepresentatives,
    isSameCard,
    findEditableHistoryForCard,
    findRelatedHistoryEntries
} from './core/card-service.js';
import {
    loadHistory,
    saveHistory,
    clearHistoryStore,
    serializeHistoryBackup,
    parseHistoryBackup,
    mergeHistoryRecords
} from './core/history-store.js';
import { renderCard, renderHistory, renderRelatedHistory } from './ui/render.js';

const state = {
    currentCard: null,
    currentCategory: 'all',
    currentLevel: 'all',
    history: loadHistory(),
    // 记录本轮内已经展示过的卡 id（跨筛选共享，避免切筛选又抽到同一张卡）
    drawnIds: new Set()
};

const deck = createDeck();

const UI_TIMING = {
    toastVisibleMs: 1800,
    toastExitMs: 180
};

const THEME_KEY = 'heartTalkTheme';
/** 全工具共用的主题键，供根聚合首页跟随本工具的主题选择。 */
const SHARED_THEME_KEY = 'toolbox-theme';

const elements = {
    cardContainer: document.getElementById('cardContainer'),
    cardContent: document.getElementById('cardContent'),
    cardCategory: document.getElementById('cardCategory'),
    cardLevel: document.getElementById('cardLevel'),
    cardQuestion: document.getElementById('cardQuestion'),
    cardProgress: document.getElementById('cardProgress'),
    drawBtn: document.getElementById('drawBtn'),
    saveBtn: document.getElementById('saveBtn'),
    shareBtn: document.getElementById('shareBtn'),
    historyList: document.getElementById('historyList'),
    historySection: document.getElementById('historySection'),
    saveModal: document.getElementById('saveModal'),
    shareModal: document.getElementById('shareModal'),
    saveModalQuestion: document.getElementById('saveModalQuestion'),
    saveModalRelated: null,
    answerInput: document.getElementById('answerInput'),
    confirmSaveBtn: document.getElementById('confirmSaveBtn'),
    cancelSaveBtn: document.getElementById('cancelSaveBtn'),
    shareQuestion: document.getElementById('shareQuestion'),
    shareModalRelated: null,
    shareAnswer: document.getElementById('shareAnswer'),
    copyShareBtn: document.getElementById('copyShareBtn'),
    closeShareBtn: document.getElementById('closeShareBtn'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    exportHistoryBtn: document.getElementById('exportHistoryBtn'),
    importHistoryBtn: document.getElementById('importHistoryBtn'),
    importHistoryInput: document.getElementById('importHistoryInput'),
    categoryFilters: document.getElementById('categoryFilters'),
    levelFilters: document.getElementById('levelFilters'),
    toastContainer: document.getElementById('toastContainer'),
    confirmModal: document.getElementById('confirmModal'),
    confirmTitle: document.getElementById('confirmModalTitle'),
    confirmMessage: document.getElementById('confirmMessage'),
    confirmOkBtn: document.getElementById('confirmOkBtn'),
    confirmCancelBtn: document.getElementById('confirmCancelBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn')
};

function buildNamesMap(selector, dataKey) {
    const map = {};
    document.querySelectorAll(selector).forEach((btn) => {
        const key = btn.dataset[dataKey];
        if (key && key !== 'all') {
            map[key] = btn.textContent.trim();
        }
    });
    return map;
}

const categoryNames = buildNamesMap('#categoryFilters .filter-btn', 'category');
const levelNames = buildNamesMap('#levelFilters .filter-btn', 'level');

function currentCardKey() {
    return `${state.currentCategory}|${state.currentLevel}`;
}

/**
 * 分享与复制只取「同 id 同场景」的本人记录，绝不自动借用 78/85 另一张卡或其他场景的回答。
 */
function getOwnAnswerItemForCurrentCard() {
    if (!state.currentCard) return null;
    return state.history.find((entry) => entry && isSameCard(entry.card, state.currentCard)) || null;
}

function getEditableItemForCurrentCard() {
    return findEditableHistoryForCard(state.history, state.currentCard);
}

function refreshCardView() {
    renderCard({
        currentCard: state.currentCard,
        categoryNames,
        levelNames,
        progress: state.progress,
        elements
    });
}

function refreshHistoryView() {
    // 历史区常显：没有记录时只保留「导入备份」入口，空历史也能从备份恢复。
    const hasHistory = state.history.length > 0;
    if (elements.historySection) elements.historySection.hidden = false;
    if (elements.clearHistoryBtn) elements.clearHistoryBtn.hidden = !hasHistory;
    if (elements.exportHistoryBtn) elements.exportHistoryBtn.hidden = !hasHistory;
    renderHistory({
        history: state.history,
        categoryNames,
        historyList: elements.historyList
    });
    if (!hasHistory && elements.historyList) {
        const empty = document.createElement('p');
        empty.className = 'muted empty-history-tip';
        empty.textContent = '暂无历史记录。点击上方「导入备份」可从备份文件恢复。';
        elements.historyList.appendChild(empty);
    }
}

function getStoredTheme() {
    try {
        // 共享键 toolbox-theme 优先；旧私有键 heartTalkTheme 兼容；都没有时跟随系统深浅色
        const shared = localStorage.getItem(SHARED_THEME_KEY);
        if (shared === 'dark' || shared === 'light') return shared;
        const own = localStorage.getItem(THEME_KEY);
        if (own === 'dark' || own === 'light') return own;
    } catch {
        /* 读不到存储时继续尝试系统偏好 */
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function persistTheme(theme) {
    // 隐私模式下 setItem 会抛异常；主题本身仍然生效，只是不记住。
    try {
        localStorage.setItem(THEME_KEY, theme);
        localStorage.setItem(SHARED_THEME_KEY, theme);
    } catch {
        /* 存不下就算了，不影响本次切换 */
    }
}

function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    elements.themeToggleBtn.setAttribute('aria-pressed', String(theme === 'dark'));
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    persistTheme(next);
    applyTheme(next);
}

function showToast(message, type = 'info') {
    elements.toastContainer.replaceChildren();
    const toast = document.createElement('div');
    toast.className = `toast ${type === 'error' ? 'toast-error' : type === 'success' ? 'toast-success' : ''}`.trim();
    toast.textContent = message;
    elements.toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('toast-hide');
        setTimeout(() => {
            toast.remove();
        }, UI_TIMING.toastExitMs);
    }, UI_TIMING.toastVisibleMs);
}

/* ---- 弹窗：焦点陷阱 + Escape + 滚动锁 ---- */

/** 打开的弹窗栈，栈顶是最后打开的那个。 */
const modalStack = [];
let lastFocused = null;

function focusableIn(modal) {
    return Array.from(
        modal.querySelectorAll('button, a[href], textarea, input, select, [tabindex]:not([tabindex="-1"])')
    ).filter((el) => !el.disabled && el.offsetParent !== null);
}

function topModal() {
    return modalStack.length ? modalStack[modalStack.length - 1] : null;
}

function onModalKeyDown(event) {
    const top = topModal();
    if (!top) return;

    if (event.key === 'Escape') {
        top.onClose();
        return;
    }
    if (event.key !== 'Tab') return;

    const items = focusableIn(top.modal);
    if (!items.length) return;

    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

/** 打开弹窗；onClose 决定 Escape 与遮罩点击时做什么。 */
function openModal(modal, onClose) {
    if (modalStack.some((entry) => entry.modal === modal)) return;

    if (!modalStack.length) {
        lastFocused = document.activeElement;
        document.body.style.overflow = 'hidden';
        document.addEventListener('keydown', onModalKeyDown);
    }
    modalStack.push({ modal, onClose });
    modal.classList.add('active');
}

function closeModal(modal) {
    const index = modalStack.findIndex((entry) => entry.modal === modal);
    if (index === -1) return;

    modalStack.splice(index, 1);
    modal.classList.remove('active');

    if (!modalStack.length) {
        document.removeEventListener('keydown', onModalKeyDown);
        document.body.style.overflow = '';
        if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
        lastFocused = null;
    }
}

function showConfirm(message, options = {}) {
    const {
        title = '请确认操作',
        okText = '确认',
        tone = 'default',
        focusCancel = false
    } = options;
    return new Promise((resolve) => {
        elements.confirmTitle.textContent = title;
        elements.confirmMessage.textContent = message;
        elements.confirmOkBtn.textContent = okText;
        elements.confirmModal.dataset.tone = tone;
        elements.confirmModal.classList.toggle('is-danger', tone === 'danger');

        const settle = (value) => {
            elements.confirmOkBtn.removeEventListener('click', onConfirm);
            elements.confirmCancelBtn.removeEventListener('click', onCancel);
            elements.confirmModal.removeEventListener('click', onOverlayClick);
            closeModal(elements.confirmModal);
            resolve(value);
        };

        const onConfirm = () => settle(true);
        const onCancel = () => settle(false);
        const onOverlayClick = (event) => {
            if (event.target === elements.confirmModal) settle(false);
        };

        elements.confirmOkBtn.addEventListener('click', onConfirm);
        elements.confirmCancelBtn.addEventListener('click', onCancel);
        elements.confirmModal.addEventListener('click', onOverlayClick);
        openModal(elements.confirmModal, onCancel);
        (focusCancel ? elements.confirmCancelBtn : elements.confirmOkBtn).focus();
    });
}

/* ---- 抽卡 ---- */

function getCurrentPool() {
    // 同场景同题（如 78/85）只取一张代表卡；不同场景各自保留独立题量
    return pickRepresentatives(
        filterCards(cards, state.currentCategory, state.currentLevel)
    );
}

function drawCard() {
    const pool = getCurrentPool();
    if (!pool.length) {
        showToast('当前筛选条件下没有可用卡牌，请调整筛选后重试。', 'error');
        return;
    }

    const result = deck.draw(pool, currentCardKey(), state.drawnIds);
    if (!result) return;
    if (result.restarted) state.drawnIds.clear();
    state.drawnIds.add(result.card.id);
    state.currentCard = result.card;
    state.progress = { drawn: result.drawn, total: result.total };

    refreshCardView();
    if (result.restarted) {
        showToast('本轮已抽完，重新开始一轮。', 'info');
    }
    elements.cardContainer.scrollIntoView({ block: 'nearest' });
}

/* ---- 保存 ---- */

function openSaveModal() {
    if (!state.currentCard) return;
    elements.saveModalQuestion.textContent = state.currentCard.question;

    const saved = getEditableItemForCurrentCard();
    elements.answerInput.value = saved ? saved.answer : '';
    renderRelatedHistory(
        elements.saveModalRelated,
        findRelatedHistoryEntries(state.history, state.currentCard, saved),
        categoryNames
    );

    openModal(elements.saveModal, closeSaveModal);
    elements.answerInput.focus();
}

function closeSaveModal() {
    closeModal(elements.saveModal);
}

function saveAnswer() {
    if (!state.currentCard || !elements.saveModal.classList.contains('active')) return;

    const answer = elements.answerInput.value.trim();
    if (!answer) {
        showToast('请先输入你的回答。', 'error');
        return;
    }

    const existing = getEditableItemForCurrentCard();
    const nextHistory = existing
        ? state.history.map((entry) =>
              entry === existing ? { ...entry, answer, timestamp: new Date().toLocaleString('zh-CN') } : entry
          )
        : [
              {
                  id: Date.now(),
                  timestamp: new Date().toLocaleString('zh-CN'),
                  card: state.currentCard,
                  answer
              },
              ...state.history
          ];

    // 先落盘再改内存：写失败时 state 不被污染，
    // 否则 UI 会假装没保存，下次渲染又冒出来、刷新后又消失。
    if (!saveHistory(nextHistory)) {
        showToast('保存失败，请检查浏览器存储权限。', 'error');
        return;
    }

    state.history = nextHistory;
    refreshHistoryView();
    closeSaveModal();
    showToast(existing ? '回答已更新。' : '回答已保存。', 'success');
}

/* ---- 分享 ---- */

function openShareModal() {
    if (!state.currentCard) return;

    elements.shareQuestion.textContent = state.currentCard.question;
    const saved = getOwnAnswerItemForCurrentCard();
    elements.shareAnswer.textContent = saved?.answer || '';
    elements.shareAnswer.hidden = !saved;
    renderRelatedHistory(
        elements.shareModalRelated,
        findRelatedHistoryEntries(state.history, state.currentCard, saved),
        categoryNames
    );

    openModal(elements.shareModal, closeShareModal);
    elements.copyShareBtn.focus();
}

function closeShareModal() {
    closeModal(elements.shareModal);
}

function fallbackCopy(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();

    let ok = false;
    try {
        ok = document.execCommand('copy');
    } catch {
        ok = false;
    }

    document.body.removeChild(textarea);
    return ok;
}

async function copyShareLink() {
    if (!state.currentCard) return;

    const saved = getOwnAnswerItemForCurrentCard();
    const lines = [
        '心语卡牌',
        '',
        state.currentCard.question
    ];
    if (saved) lines.push('', saved.answer);
    const text = lines.join('\n');

    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            showToast('已复制到剪贴板。', 'success');
            return;
        }

        if (fallbackCopy(text)) {
            showToast('已复制到剪贴板。', 'success');
            return;
        }

        showToast('复制失败，请手动复制。', 'error');
    } catch {
        if (fallbackCopy(text)) {
            showToast('已复制到剪贴板。', 'success');
            return;
        }
        showToast('复制失败，请手动复制。', 'error');
    }
}

/* ---- 历史 ---- */

async function clearHistory() {
    const confirmed = await showConfirm('确定要清空所有历史记录吗？此操作不可恢复，建议先点击「导出备份」留存。', {
        title: '确认清空记录',
        okText: '确认清空',
        tone: 'danger',
        focusCancel: true
    });
    if (!confirmed) return;

    if (!clearHistoryStore()) {
        showToast('清空失败，请检查浏览器存储权限。', 'error');
        return;
    }

    state.history = [];
    state.drawnIds.clear();
    refreshHistoryView();
    showToast('历史记录已清空。', 'success');
}

/* ---- 历史备份导入导出 ---- */

function exportHistoryBackup() {
    try {
        // 导出前回读最新存储，避免多标签下把旧快照导出去覆盖新记录
        state.history = loadHistory();
        refreshHistoryView();
        if (typeof Blob !== 'function' || !URL?.createObjectURL) {
            throw new Error('unsupported');
        }
        const stamp = new Date().toISOString().slice(0, 10);
        const blob = new Blob([serializeHistoryBackup(state.history)], {
            type: 'application/json;charset=utf-8'
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `heart-talk-backup-${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('已导出历史备份。', 'success');
    } catch {
        showToast('导出失败，请检查浏览器下载权限或存储设置后重试。', 'error');
    }
}

async function importHistoryBackup(file) {
    if (!file) return;
    let incoming;
    try {
        const text = await file.text();
        incoming = parseHistoryBackup(text);
    } catch (e) {
        showToast(e.message || '备份文件无效，未做任何修改。', 'error');
        return;
    }

    const latest = loadHistory();
    const preview = mergeHistoryRecords(latest, incoming);
    if (!preview.added) {
        showToast('备份中的记录均已存在于本机，没有需要新增的记录。', 'info');
        return;
    }

    const ok = await showConfirm(
        `备份共 ${incoming.length} 条记录：可新增 ${preview.added} 条，跳过重复 ${preview.skipped} 条。` +
        `本机已有的不同回答不会被覆盖，是否导入？`,
        {
            title: '确认导入备份',
            okText: '确认导入',
            tone: 'default'
        }
    );
    if (!ok) return;

    // 确认时再读一次最新存储，防止确认期间另一标签写入被旧快照盖掉
    const fresh = loadHistory();
    const result = mergeHistoryRecords(fresh, incoming);
    if (!result.added) {
        state.history = fresh;
        refreshHistoryView();
        showToast('备份中的记录均已存在于本机，没有需要新增的记录。', 'info');
        return;
    }
    const merged = result.merged;
    if (!saveHistory(merged)) {
        showToast('导入保存失败，请检查浏览器存储权限，原记录未改动。', 'error');
        return;
    }

    state.history = merged;
    refreshHistoryView();
    showToast(
        result.added ? `已导入 ${result.added} 条新记录。` : '备份中的记录均已存在，无需重复导入。',
        'success'
    );
}

/* ---- 筛选 ---- */

function setActiveFilterButton(container, target) {
    if (!target.classList.contains('filter-btn')) return;
    container.querySelectorAll('.filter-btn').forEach((btn) => {
        const active = btn === target;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
    });
}

/** 某个筛选组合下有没有卡。没有就隐藏对应按钮，并在选中项被藏起来时退回「全部难度」。 */
function pruneLevelFilters() {
    elements.levelFilters.querySelectorAll('.filter-btn').forEach((btn) => {
        const level = btn.dataset.level;
        if (!level) return;
        btn.hidden = filterCards(cards, state.currentCategory, level).length === 0;
    });

    // 原来选中的难度在新类别下没有卡 → 退回全部，否则一点就撞「没有可用卡牌」
    const active = elements.levelFilters.querySelector('.filter-btn.active');
    if (active && active.hidden) {
        state.currentLevel = 'all';
        setActiveFilterButton(elements.levelFilters, elements.levelFilters.querySelector('[data-level="all"]'));
    }
}

function updateFilterUrl() {
    const url = new URL(location.href);
    for (const [key, value] of [['category', state.currentCategory], ['level', state.currentLevel]]) {
        if (value === 'all') url.searchParams.delete(key);
        else url.searchParams.set(key, value);
    }
    try {
        window.history.replaceState(window.history.state, '', url);
    } catch {
        /* file: 协议下部分浏览器限制 replaceState，忽略即可不影响筛选 */
    }
}

function setupEventListeners() {
    elements.drawBtn.addEventListener('click', drawCard);
    elements.saveBtn.addEventListener('click', openSaveModal);
    elements.shareBtn.addEventListener('click', openShareModal);
    elements.confirmSaveBtn.addEventListener('click', saveAnswer);
    elements.cancelSaveBtn.addEventListener('click', closeSaveModal);
    elements.closeShareBtn.addEventListener('click', closeShareModal);
    elements.copyShareBtn.addEventListener('click', copyShareLink);
    elements.clearHistoryBtn.addEventListener('click', clearHistory);
    elements.exportHistoryBtn?.addEventListener('click', exportHistoryBackup);
    elements.importHistoryBtn?.addEventListener('click', () => {
        elements.importHistoryInput.value = '';
        elements.importHistoryInput.click();
    });
    elements.importHistoryInput?.addEventListener('change', async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) await importHistoryBackup(file);
    });
    elements.themeToggleBtn.addEventListener('click', toggleTheme);

    elements.categoryFilters.addEventListener('click', (event) => {
        setActiveFilterButton(elements.categoryFilters, event.target);
        if (event.target.dataset.category) {
            state.currentCategory = event.target.dataset.category;
            pruneLevelFilters();
            updateFilterUrl();
        }
    });

    elements.levelFilters.addEventListener('click', (event) => {
        setActiveFilterButton(elements.levelFilters, event.target);
        if (event.target.dataset.level) {
            state.currentLevel = event.target.dataset.level;
            updateFilterUrl();
        }
    });

    elements.saveModal.addEventListener('click', (event) => {
        if (event.target === elements.saveModal) closeSaveModal();
    });

    elements.shareModal.addEventListener('click', (event) => {
        if (event.target === elements.shareModal) closeShareModal();
    });

    elements.answerInput.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') saveAnswer();
    });
}

function init() {
    // 在弹窗内动态挂载「同题其他卡记录」容器（不改 index.html）
    const saveSub = elements.saveModalQuestion;
    if (saveSub) {
        elements.saveModalRelated = document.createElement('div');
        elements.saveModalRelated.id = 'saveModalRelated';
        elements.saveModalRelated.hidden = true;
        saveSub.insertAdjacentElement('afterend', elements.saveModalRelated);
    }
    const sharePreview = elements.shareQuestion?.parentElement;
    if (sharePreview) {
        elements.shareModalRelated = document.createElement('div');
        elements.shareModalRelated.id = 'shareModalRelated';
        elements.shareModalRelated.hidden = true;
        sharePreview.insertAdjacentElement('afterend', elements.shareModalRelated);
    }

    applyTheme(getStoredTheme());
    const params = new URLSearchParams(location.search);
    const category = [...elements.categoryFilters.children].find(btn => btn.dataset.category === params.get('category'));
    const level = [...elements.levelFilters.children].find(btn => btn.dataset.level === params.get('level'));
    if (category) {
        state.currentCategory = category.dataset.category;
        setActiveFilterButton(elements.categoryFilters, category);
    }
    if (level) {
        state.currentLevel = level.dataset.level;
        setActiveFilterButton(elements.levelFilters, level);
    }
    pruneLevelFilters();
    refreshCardView();
    refreshHistoryView();
    setupEventListeners();
    if (window.matchMedia) {
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const onSystemThemeChange = () => applyTheme(getStoredTheme());
        if (media.addEventListener) media.addEventListener('change', onSystemThemeChange);
    }
    window.addEventListener('storage', (event) => {
        if (event.key && event.key !== 'heartTalkHistory' && event.key !== SHARED_THEME_KEY) return;
        if (!event.key || event.key === 'heartTalkHistory') {
            state.history = loadHistory();
            refreshHistoryView();
        }
        if (!event.key || event.key === SHARED_THEME_KEY) applyTheme(getStoredTheme());
    });
}

init();
