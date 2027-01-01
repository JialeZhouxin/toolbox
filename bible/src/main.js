import { cards, categories } from './data/cards.js';
import { filterCards, drawRandomCard, getCardThemeId } from './core/card-service.js';
import { loadHistory, mutateHistory, importMergeHistory, historyContentKey, HISTORY_STORAGE_KEY } from './core/history-store.js';
import { filterHistory, exportToJSON, downloadJSON, getRecordSource } from './core/history-filter.js';
import { parseHistoryJSON } from './core/history-import.js';
import { generateHistoryAlbumImage, downloadAlbumImage } from './core/history-export.js';
import { captureElementCanvas } from './core/html2canvas-loader.js';
import { renderCard, renderHistory, renderHistoryFilters, renderExportControls } from './ui/render.js';
import { renderFullStatsReport } from './ui/stats-render.js';
import { checkInOnSave, getStreakDays } from './core/check-in.js';
import { getTodayVerse, nextTodayVerse } from './core/daily-verse-service.js';
import { getVerseContext } from './core/verse-context-service.js';
import { stripEditorialNotes } from './core/verse-text.js';
import { normalizeReference } from './core/reference-utils.js';
import { getLocalDateString } from './core/date-utils.js';
import { renderTodayVerse } from './ui/daily-verse-render.js';
import { renderVerseContext } from './ui/verse-context-render.js';
import { renderVerseNote } from './ui/verse-note-render.js';
import { migrateLegacyStorage, STORAGE_KEYS } from './core/storage-migration.js';
import {
    createSpeechSynthesizer,
    createSpeechRecognizer,
    isSpeechRecognitionSupported,
    requestMicrophonePermission
} from './core/voice-service.js';
import {
    renderCardVoiceControls,
    renderModalVoiceControls,
    updateVoiceButtonState
} from './ui/voice-render.js';

const state = {
    // 单阅读区当前视图：'daily'（今日经文）或 'draw'（主题抽取）
    currentView: 'daily',
    currentCard: null,
    currentCategory: 'all',
    // 先在 init() 里跑迁移，再从 localStorage 读记录
    history: [],
    historyFilters: {
        date: 'all',
        category: 'all',
        source: 'all'
    },
    editingItem: null,
    pendingSource: null,
    pendingCard: null,
    // 最近一次可撤销操作（删除单条 / 清空），同一时间只保留一个
    pendingUndo: null,
    todayCard: null,
    voice: {
        isReading: false,
        isListening: false,
        synthesizer: null,
        recognizer: null,
        currentUtterance: null
    }
};

const UI_TIMING = {
    toastVisibleMs: 1800,
    toastExitMs: 180,
    undoVisibleMs: 6000,
    clearUndoVisibleMs: 8000
};

const THEME_KEY = STORAGE_KEYS.theme;
/** 全工具共用的主题键。取值只允许 'dark' / 'light'，见 getStoredTheme。 */
const SHARED_THEME_KEY = 'toolbox-theme';
const THEME_CHOICES = ['forest', 'warm', 'dark'];

const elements = {
    viewModeNav: document.getElementById('viewModeNav'),
    dailyView: document.getElementById('dailyView'),
    drawView: document.getElementById('drawView'),
    cardContainer: document.getElementById('cardContainer'),
    cardQuestion: document.getElementById('cardQuestion'),
    drawBtn: document.getElementById('drawBtn'),
    saveBtn: document.getElementById('saveBtn'),
    contextBtn: document.getElementById('contextBtn'),
    shareBtn: document.getElementById('shareBtn'),
    historyList: document.getElementById('historyList'),
    historyFiltersContainer: document.getElementById('historyFiltersContainer'),
    historyExportContainer: document.getElementById('historyExportContainer'),
    saveModal: document.getElementById('saveModal'),
    shareModal: document.getElementById('shareModal'),
    contextModal: document.getElementById('contextModal'),
    contextModalTitle: document.getElementById('contextModalTitle'),
    contextBody: document.getElementById('contextBody'),
    closeContextBtn: document.getElementById('closeContextBtn'),
    editModal: document.getElementById('editModal'),
    saveModalQuestion: document.getElementById('saveModalQuestion'),
    answerInput: document.getElementById('answerInput'),
    editModalQuestion: document.getElementById('editModalQuestion'),
    editAnswerInput: document.getElementById('editAnswerInput'),
    confirmSaveBtn: document.getElementById('confirmSaveBtn'),
    cancelSaveBtn: document.getElementById('cancelSaveBtn'),
    confirmEditBtn: document.getElementById('confirmEditBtn'),
    cancelEditBtn: document.getElementById('cancelEditBtn'),
    shareQuestion: document.getElementById('shareQuestion'),
    shareAnswer: document.getElementById('shareAnswer'),
    shareIncludeLabel: document.getElementById('shareIncludeLabel'),
    shareIncludeAnswer: document.getElementById('shareIncludeAnswer'),
    shareSharedNote: document.getElementById('shareSharedNote'),
    sharedNoteText: document.getElementById('sharedNoteText'),
    shareManualCopy: document.getElementById('shareManualCopy'),
    shareManualCopyLabel: document.getElementById('shareManualCopyLabel'),
    shareManualCopyText: document.getElementById('shareManualCopyText'),
    sharedNoteBanner: document.getElementById('sharedNoteBanner'),
    copyShareBtn: document.getElementById('copyShareBtn'),
    closeShareBtn: document.getElementById('closeShareBtn'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    categoryFilters: document.getElementById('categoryFilters'),
    toastContainer: document.getElementById('toastContainer'),
    importFileInput: document.getElementById('importFileInput'),
    confirmModal: document.getElementById('confirmModal'),
    confirmMessage: document.getElementById('confirmMessage'),
    confirmOkBtn: document.getElementById('confirmOkBtn'),
    confirmCancelBtn: document.getElementById('confirmCancelBtn'),
    themeSelector: document.getElementById('themeSelector'),
    // 分享增强功能元素
    generateImageBtn: document.getElementById('generateImageBtn'),
    copyLinkBtn: document.getElementById('copyLinkBtn'),
    imagePreviewContainer: document.getElementById('imagePreviewContainer'),
    generatedImagePreview: document.getElementById('generatedImagePreview'),
    downloadImageBtn: document.getElementById('downloadImageBtn'),
    shareCardTemplate: document.getElementById('shareCardTemplate'),
    shareCardCategory: document.getElementById('shareCardCategory'),
    shareCardQuestion: document.getElementById('shareCardQuestion'),
    shareCardAnswer: document.getElementById('shareCardAnswer'),
    shareCardAnswerSection: document.getElementById('shareCardAnswerSection'),
    shareCardRef: document.getElementById('shareCardRef'),
    // 统计功能元素
    statsBtn: document.getElementById('statsBtn'),
    statsModal: document.getElementById('statsModal'),
    statsContainer: document.getElementById('statsContainer'),
    closeStatsBtn: document.getElementById('closeStatsBtn'),
    // 今日经文元素
    dailyCardContainer: document.getElementById('dailyCardContainer'),
    // 记一节经文元素
    verseNoteBtn: document.getElementById('verseNoteBtn'),
    verseNoteModal: document.getElementById('verseNoteModal'),
    verseNoteContainer: document.getElementById('verseNoteContainer'),
    closeVerseNoteBtn: document.getElementById('closeVerseNoteBtn'),
    // 语音功能元素
    cardVoiceControls: document.getElementById('cardVoiceControls'),
    saveVoiceWrapper: document.getElementById('saveVoiceWrapper'),
    editVoiceWrapper: document.getElementById('editVoiceWrapper')
};

// 当前生成的图片数据
let currentGeneratedImage = null;
let shareRequestId = 0;
let saveAnswerInFlight = false;
let editAnswerInFlight = false;
// 本次打开分享弹窗时锁定的分享内容，保证预览、复制、图片、链接一致
let shareSession = null;
// 导出下拉控件句柄，用于随筛选条件刷新「按筛选导出」入口与数量
let exportControlsApi = null;
// 打开分享链接时分享者附带的感受：只读展示在页面上，绝不写入个人记录/统计/打卡
let incomingShareNote = '';
let incomingShareCard = null;

// 主题名称以 cards.js 的 categories 为唯一真源（不再从 HTML 按钮文案反推）
const categoryNames = Object.fromEntries(categories.map((c) => [c.id, c.name]));

const VIEWS = ['daily', 'draw'];

function getViewFromParams(params) {
    const view = params.get('view');
    if (VIEWS.includes(view)) return view;
    const mode = params.get('mode');
    if (VIEWS.includes(mode)) return mode;
    // 旧主题链接（?theme=comfort 或 ?mode=draw）没有 view 参数时默认进入主题抽取
    if (params.has('theme') || params.get('themeFilter')) return 'draw';
    return 'daily';
}

function getSourceForCard(card) {
    if (!card) return 'draw';
    if (card.isDailyVerse || card.isDailyCard || card.sourceHint === 'daily') return 'daily';
    if (card.sourceHint === 'note' || card.category === 'note') return 'note';
    return 'draw';
}

let todayVerseOverride = null;

function getActiveTodayVerse() {
    return todayVerseOverride || getTodayVerse(cards);
}

function getActiveVerseCard() {
    return state.currentView === 'daily' ? getActiveTodayVerse() : state.currentCard;
}

/**
 * 按经文与来源查找已写感受：只取同来源记录，
 * 避免同一出处既有今日感受又有主题感受时互相串用，或今日无感受时借用主题感受。
 */
function findHistoryEntryForCard(card, source) {
    if (!card) return null;
    const sameSource = (entry) => entry && entry.card && getRecordSource(entry) === source;
    // 手记每篇都有独立 card.id（note-…）：同出处可能有多个人/多次手记，优先按 id 精确对应本人那篇
    if (source === 'note' && card.id != null) {
        const byId = state.history.find((entry) => sameSource(entry) && String(entry.card.id) === String(card.id));
        if (byId) return byId;
    }
    const targetRef = card.reference ? normalizeReference(card.reference) : '';
    return state.history.find((entry) => sameSource(entry) && (
        targetRef
            ? normalizeReference(entry.card.reference) === targetRef
            : entry.card.id === card.id
    )) || null;
}

/**
 * 构建分享弹窗、复制文本、分享图片、分享链接共用的同一份数据
 * 默认仅分享经文（answer 为空）；本人的感受不放进 data，避免未勾选时被序列化进链接。
 */
function buildSharePayload(card) {
    const source = getSourceForCard(card);
    return {
        cardId: card.id,
        category: card.category,
        level: card.level,
        question: card.question,
        reference: card.reference,
        text: card.text,
        source,
        view: source === 'daily' ? 'daily' : 'draw',
        answer: '',
        timestamp: Date.now()
    };
}

/**
 * 按当前勾选状态刷新分享会话数据，供预览/文本/图片/链接四处共用
 */
function updateShareSessionAnswer(includeAnswer) {
    if (!shareSession) return null;
    const include = Boolean(includeAnswer) && Boolean(shareSession.ownAnswer);
    shareSession.includeAnswer = include;
    shareSession.data = { ...shareSession.data, answer: include ? shareSession.ownAnswer : '' };
    return shareSession;
}

function getShareSession() {
    if (!shareSession) {
        shareSession = createShareSession(getActiveVerseCard());
    }
    return shareSession;
}

function createShareSession(card) {
    if (!card) return null;
    const saved = findHistoryEntryForCard(card, getSourceForCard(card));
    return {
        card,
        ownAnswer: saved ? saved.answer : '',
        includeAnswer: false,
        data: buildSharePayload(card)
    };
}

/**
 * 生成记录 id
 * Date.now() 在同一毫秒内保存两条会撞车，改为 UUID（不支持时退回随机后缀）
 * @returns {string}
 */
function createRecordId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function refreshCardView() {
    renderCard({
        currentCard: state.currentCard,
        elements
    });
    renderSharedNoteBanner();
}

function getFilteredHistory() {
    return filterHistory(state.history, state.historyFilters);
}

function refreshHistoryView() {
    const filteredHistory = getFilteredHistory();
    const empty = state.history.length === 0;
    elements.historyFiltersContainer.hidden = empty;
    elements.clearHistoryBtn.hidden = empty;
    elements.statsBtn.hidden = empty;
    elements.historyExportContainer.querySelector('.export-controls').hidden = !state.history.length;
    elements.historyExportContainer.querySelector('.import-only').hidden = !!state.history.length;
    exportControlsApi?.update({
        filteredCount: filteredHistory.length,
        hasFilter: Object.values(state.historyFilters).some((value) => value && value !== 'all')
    });
    renderHistory({
        filtered: !empty,
        history: filteredHistory,
        categoryNames,
        historyList: elements.historyList,
        onEdit: openEditModal,
        onDelete: handleDeleteHistoryItem
    });
}

function handleHistoryFilterChange(filters) {
    state.historyFilters = { ...state.historyFilters, ...filters };
    syncFilters();
    refreshHistoryView();
}

function openEditModal(item) {
    state.editingItem = item;
    state.editingFingerprint = historyContentKey(item);
    const card = item.card || {};
    elements.editModalQuestion.textContent = card.reference
        ? `${card.reference}　${stripEditorialNotes(card.text)}`
        : (card.question || '');
    elements.editAnswerInput.value = item.answer;
    showDialog(elements.editModal);
    elements.editAnswerInput.focus();

    // 渲染语音输入按钮
    renderEditModalVoiceControls();
}

function closeEditModal() {
    // 停止语音输入
    stopVoiceInput();
    hideDialog(elements.editModal);
    state.editingItem = null;
    state.editingFingerprint = null;
}

function writeEditIntoCurrent(current, targetId, newAnswer, expectedFp) {
    const index = current.findIndex((entry) => entry.id === targetId);
    if (index === -1) return { skip: true, result: 'missing' };
    if (expectedFp && historyContentKey(current[index]) !== expectedFp) {
        return { skip: true, result: 'changed' };
    }
    const updatedAt = new Date().toISOString();
    const next = current.slice();
    next[index] = { ...next[index], answer: newAnswer, updatedAt };
    return { history: next, result: 'saved' };
}

async function saveEditedAnswer() {
    if (!state.editingItem || editAnswerInFlight) return;

    const targetId = state.editingItem.id;
    const newAnswer = elements.editAnswerInput.value.trim();
    if (!newAnswer) {
        showToast('请填写感受', 'error');
        return;
    }
    const originalFp = state.editingFingerprint || historyContentKey(state.editingItem);

    editAnswerInFlight = true;
    try {
        let res = await mutateHistory((current) => writeEditIntoCurrent(current, targetId, newAnswer, originalFp));

        // 并发保护：打开弹窗后若另一页已改过这条，不静默覆盖对方，先问用户并保留当前输入
        if (res.ok && res.result === 'changed') {
            const liveEntry = res.history.find((entry) => entry.id === targetId);
            const shownFp = liveEntry ? historyContentKey(liveEntry) : null;
            const latestText = liveEntry ? liveEntry.answer : '';
            const overwrite = await showConfirm(
                `这条记录已在其它页面被修改，对方最新内容是：\n「${latestText}」\n\n你的输入已保留在编辑框。是否用你的内容覆盖上方这份最新内容？`,
                '覆盖最新修改'
            );
            if (!overwrite) {
                state.history = res.history;
                refreshHistoryView();
                state.editingFingerprint = shownFp;
                showToast('已保留你的输入，未覆盖对方修改；核对后再次点「保存修改」即可写入', 'info', 4000);
                return;
            }
            // 确认覆盖时再按刚才展示给用户的那份指纹核对：期间若又发生第三次改动则不写入
            res = await mutateHistory((current) => writeEditIntoCurrent(current, targetId, newAnswer, shownFp));
            if (res.ok && res.result === 'changed') {
                const againLive = res.history.find((entry) => entry.id === targetId);
                state.history = res.history;
                refreshHistoryView();
                state.editingFingerprint = againLive ? historyContentKey(againLive) : null;
                showToast('这条记录刚才又被其它页面修改，本次未写入；你的输入已保留，请重新核对后再保存', 'info', 5000);
                return;
            }
        }

        if (!res.ok) {
            if (res.history.length) {
                state.history = res.history;
                refreshHistoryView();
            }
            showToast('保存失败：本地记录写入异常或存储空间不足，请重试', 'error');
            return;
        }
        if (res.result === 'missing') {
            state.history = res.history;
            refreshHistoryView();
            closeEditModal();
            showToast('这条记录已被其它页面删除，未重新写入', 'info');
            return;
        }

        state.history = res.history;
        refreshHistoryView();
        closeEditModal();
        showToast('感受已更新', 'success');
    } finally {
        editAnswerInFlight = false;
    }
}

function idMapKey(id) {
    return `${typeof id}:${String(id)}`;
}

/**
 * 在最新记录数组里按原有相邻顺序尽量插回原记录：优先找原位置下标，
 * 若期间有增删则落在 min(原下标, 当前长度)，保持被恢复记录彼此先后顺序不变。
 */
function insertAtOriginalPosition(list, item, originalIndex) {
    const next = list.slice();
    next.splice(Math.min(Math.max(0, originalIndex), next.length), 0, item);
    return next;
}

async function handleDeleteHistoryItem(item) {
    // 弹窗前冻结目标记录内容与位置，确认后只删锁内仍与冻结内容一致的同 id 记录
    const frozenItem = item;
    const frozenFp = historyContentKey(frozenItem);

    const confirmed = await showConfirm('删除这条灵修记录？', '删除记录');
    if (!confirmed) return;

    const res = await mutateHistory((current) => {
        const foundIndex = current.findIndex((entry) => entry.id === frozenItem.id);
        if (foundIndex === -1) return { skip: true, result: { status: 'missing' } };
        if (historyContentKey(current[foundIndex]) !== frozenFp) {
            return { skip: true, result: { status: 'changed' } };
        }
        return {
            history: current.filter((_, idx) => idx !== foundIndex),
            result: { status: 'deleted', item: current[foundIndex], index: foundIndex }
        };
    });

    if (!res.ok) {
        state.history = loadHistory();
        refreshHistoryView();
        showToast('删除失败：本地存储写入异常，记录未被删除', 'error');
        return;
    }

    const outcome = res.result || { status: 'missing' };
    state.history = res.history;
    refreshHistoryView();

    if (outcome.status === 'changed') {
        showToast('这条记录已在其它页面被修改，未删除；请核对最新内容后再操作', 'info', 4000);
        return;
    }
    if (outcome.status !== 'deleted') {
        showToast('这条记录已不存在', 'info');
        return;
    }

    // 单删撤销使用「锁内实际删掉的那条」，并在锁内合并恢复，不覆盖期间别页新增/修改
    const deletedItem = outcome.item;
    const deletedId = deletedItem.id;
    const deletedIndex = outcome.index ?? 0;
    showUndoToast('记录已删除', async () => {
        const undoRes = await mutateHistory((current) => {
            if (current.some((entry) => entry.id === deletedId)) {
                return { skip: true, result: false };
            }
            return {
                history: insertAtOriginalPosition(current, deletedItem, deletedIndex),
                result: true
            };
        });
        if (!undoRes.ok) {
            showToast('撤销失败：浏览器存储空间不足或写入异常', 'error');
            return;
        }
        state.history = undoRes.history;
        refreshHistoryView();
        showToast(undoRes.result ? '已恢复删除的记录' : '记录已存在，无需重复恢复', 'success');
    });
}

/**
 * 默认导出全部灵修记录（完整备份），不受当前筛选影响，方便之后直接导入还原
 */
function handleExportJSON() {
    state.history = loadHistory();
    refreshHistoryView();
    if (!state.history.length) {
        showToast('没有可导出的记录', 'error');
        return;
    }

    const jsonString = exportToJSON(state.history);
    downloadJSON(jsonString, `圣经金句灵修记录备份-${getLocalDateString(new Date())}.json`);
    showToast(`已导出全部 ${state.history.length} 条记录`, 'success');
}

/**
 * 按当前筛选条件导出记录（带筛选条件时由下拉菜单提供）
 */
function handleExportFilteredJSON() {
    state.history = loadHistory();
    refreshHistoryView();
    const filteredHistory = getFilteredHistory();
    if (!filteredHistory.length) {
        showToast('当前筛选条件下没有可导出的记录', 'error');
        return;
    }

    const jsonString = exportToJSON(filteredHistory);
    downloadJSON(jsonString, `圣经金句筛选记录-${getLocalDateString(new Date())}.json`);
    showToast(`已导出筛选后的 ${filteredHistory.length} 条记录`, 'success');
}

/**
 * 打开文件选择框，选择要导入的 JSON
 */
function handleImportJSON() {
    if (!elements.importFileInput) {
        showToast('当前浏览器不支持文件导入', 'error');
        return;
    }
    // 清空后重新选同一个文件也能触发 change
    elements.importFileInput.value = '';
    elements.importFileInput.click();
}

/**
 * 读取文件文本
 * @param {File} file
 * @returns {Promise<string>}
 */
function readFileAsText(file) {
    if (typeof file.text === 'function') {
        return file.text();
    }
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
        reader.readAsText(file, 'utf-8');
    });
}

/**
 * 导入 JSON：解析 → 与现有记录合并去重 → 保存
 * @param {Event} event
 */
async function handleImportFileChange(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
        showToast('文件过大，请确认是否选错了文件', 'error');
        return;
    }

    let text;
    try {
        text = await readFileAsText(file);
    } catch (error) {
        console.error('读取导入文件失败:', error);
        showToast('读取文件失败，请重试', 'error');
        return;
    }

    // 有些编辑器保存的 JSON 带 BOM，JSON.parse 会直接报错
    text = text.replace(/^\uFEFF/, '');

    let parsed;
    try {
        parsed = parseHistoryJSON(text);
    } catch (error) {
        showToast(error?.message || '无法读取记录，请选择从圣经金句导出的文件。', 'error');
        return;
    }

    const result = await importMergeHistory(parsed.records);
    if (!result.ok) {
        if (result.history.length) {
            state.history = result.history;
            refreshHistoryView();
        }
        showToast('导入失败：本地存储异常或空间不足，原有记录未改动', 'error');
        return;
    }
    state.history = result.history;
    refreshHistoryView();
    if (!result.added) {
        showToast(`导入完成：${result.skipped} 条记录已存在，没有新增`, 'info', 4000);
        return;
    }

    const invalidNote = parsed.invalid ? `，忽略 ${parsed.invalid} 条无效记录` : '';
    showToast(
        `导入成功：新增 ${result.added} 条，跳过重复 ${result.skipped} 条${invalidNote}`,
        'success',
        4000
    );
}

async function handleExportImage() {
    state.history = loadHistory();
    refreshHistoryView();
    const filteredHistory = getFilteredHistory();
    if (!filteredHistory.length) {
        showToast('没有可导出的记录', 'error');
        return;
    }
    
    try {
        showToast('正在生成图片...', 'info');
        const imageData = await generateHistoryAlbumImage(filteredHistory, categoryNames);
        downloadAlbumImage(imageData);
        showToast('图片已下载', 'success');
    } catch (error) {
        console.error('导出图片失败:', error);
        showToast(error.message || '生成图片失败，请重试', 'error');
    }
}

function getStoredTheme() {
    // 与其它工具对齐：共享键 toolbox-theme（dark / light）优先；未设置时兼容旧 bibleTheme
    // （forest / warm / dark）与 bibleLightTheme；都没有时跟随系统深浅色，浅色默认浅绿。
    try {
        const shared = localStorage.getItem(SHARED_THEME_KEY);
        if (shared === 'dark') return 'dark';
        if (shared === 'light') {
            const legacy = localStorage.getItem(THEME_KEY);
            const light = legacy === 'warm' || localStorage.getItem('bibleLightTheme') === 'warm' ? 'warm' : 'forest';
            return light;
        }
        const legacy = localStorage.getItem(THEME_KEY);
        if (THEME_CHOICES.includes(legacy)) return legacy;
    } catch {
        /* 隐私模式下读不到，用系统偏好 */
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'forest';
}

function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    if (!elements.themeSelector) return;
    elements.themeSelector.querySelectorAll('[data-theme-choice]').forEach((button) => {
        const active = button.dataset.themeChoice === theme;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    });
}

function setTheme(theme) {
    if (!THEME_CHOICES.includes(theme)) return;
    try {
        localStorage.setItem(THEME_KEY, theme);
        if (theme !== 'dark') localStorage.setItem('bibleLightTheme', theme);
        // 全工具共用的主题键，供根聚合首页跟随本工具的主题选择。
        // 只写 dark / light：别的工具读不出 forest / warm，写了会把它们
        // 悄悄打回浅色（见 toolbox/index.html 的读取逻辑）。
        localStorage.setItem(SHARED_THEME_KEY, theme === 'dark' ? 'dark' : 'light');
    } catch {
        /* 隐私模式下存不下，主题本次仍然生效 */
    }
    applyTheme(theme);
}

function showToast(message, type = 'info', duration = UI_TIMING.toastVisibleMs) {
    // 带「撤销」按钮的提示有自己的生命周期，不能被普通 toast 挤掉
    elements.toastContainer.querySelector('.toast:not(.toast-with-action)')?.remove();
    const toast = document.createElement('div');
    toast.className = `toast ${type === 'error' ? 'toast-error' : type === 'success' ? 'toast-success' : ''}`.trim();
    toast.textContent = message;
    elements.toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('toast-hide');
        setTimeout(() => {
            toast.remove();
        }, UI_TIMING.toastExitMs);
    }, duration);
}

/**
 * 关掉当前还没到期的撤销提示——关掉即表示这次操作生效，不再可撤销
 */
function dismissPendingUndo() {
    if (!state.pendingUndo) return;
    state.pendingUndo.dismiss();
    state.pendingUndo = null;
}

/**
 * 显示带「撤销」按钮的提示
 *
 * 同一时间只保留最近一次可撤销操作，之前的操作到此为止；
 * 超时或用户点了别处后提示消失，删除即不可再恢复。
 *
 * @param {string} message
 * @param {Function} onUndo - 点击撤销时执行
 * @param {number} [duration]
 */
function showUndoToast(message, onUndo, duration = UI_TIMING.undoVisibleMs) {
    dismissPendingUndo();

    const toast = document.createElement('div');
    toast.className = 'toast toast-with-action';

    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = message;

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'toast-undo';
    undoBtn.textContent = '撤销';

    toast.appendChild(text);
    toast.appendChild(undoBtn);
    elements.toastContainer.appendChild(toast);

    let settled = false;
    let timer = null;

    const finish = (shouldUndo) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (state.pendingUndo && state.pendingUndo.toast === toast) {
            state.pendingUndo = null;
        }
        if (shouldUndo) {
            toast.remove();
            onUndo();
            return;
        }
        toast.classList.add('toast-hide');
        setTimeout(() => {
            toast.remove();
        }, UI_TIMING.toastExitMs);
    };

    timer = setTimeout(() => finish(false), duration);
    undoBtn.addEventListener('click', () => finish(true));
    state.pendingUndo = { toast, dismiss: () => finish(false) };
}

function showConfirm(message, action) {
    elements.confirmOkBtn.textContent = action;
    return new Promise((resolve) => {
        elements.confirmMessage.textContent = message;
        showDialog(elements.confirmModal);

        const cleanUp = () => {
            hideDialog(elements.confirmModal);
            elements.confirmOkBtn.removeEventListener('click', onConfirm);
            elements.confirmCancelBtn.removeEventListener('click', onCancel);
            elements.confirmModal.removeEventListener('click', onOverlayClick);
            document.removeEventListener('keydown', onKeyDown);
        };

        const onConfirm = () => {
            cleanUp();
            resolve(true);
        };

        const onCancel = () => {
            cleanUp();
            resolve(false);
        };

        const onOverlayClick = (event) => {
            if (event.target === elements.confirmModal) {
                onCancel();
            }
        };

        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                onCancel();
            }
        };

        elements.confirmOkBtn.addEventListener('click', onConfirm);
        elements.confirmCancelBtn.addEventListener('click', onCancel);
        elements.confirmModal.addEventListener('click', onOverlayClick);
        document.addEventListener('keydown', onKeyDown);
    });
}

/**
 * 停止正在进行的朗读（换一张卡或切换视图时不能继续念上一节）
 */
function stopReading() {
    if (state.voice.synthesizer) state.voice.synthesizer.cancel();
    state.voice.isReading = false;
}

function drawCard() {
    if (state.currentView !== 'draw') setView('draw');
    const filtered = filterCards(cards, state.currentCategory);

    if (!filtered.length) {
        showToast('当前筛选条件下没有可用经文，请调整筛选后重试。', 'error');
        return;
    }

    stopReading();
    state.currentCard = drawRandomCard(filtered, state.currentCategory || 'all');
    refreshCardView();
    renderCardVoiceSection();
    elements.cardContainer.scrollIntoView({ block: 'nearest' });
}

function setView(view, options = {}) {
    const { updateUrl = true } = options;
    const nextView = VIEWS.includes(view) ? view : 'daily';
    const changed = state.currentView !== nextView;
    state.currentView = nextView;

    if (elements.dailyView) elements.dailyView.hidden = nextView !== 'daily';
    if (elements.drawView) elements.drawView.hidden = nextView !== 'draw';
    if (elements.viewModeNav) {
        elements.viewModeNav.querySelectorAll('[data-view]').forEach((button) => {
            const active = button.dataset.view === nextView;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }

    if (changed) stopReading();
    if (nextView === 'daily') initTodayVerse();
    else {
        renderCardVoiceSection();
        renderSharedNoteBanner();
    }

    if (updateUrl) syncFilters();
}

function openSaveModal(source = 'draw', card = state.currentCard) {
    state.pendingCard = card;
    if (!card) return;
    state.pendingSource = source;
    elements.saveModalQuestion.textContent = card.reference
        ? `${card.reference}　${stripEditorialNotes(card.text)}`
        : (card.question || '');
    elements.answerInput.value = '';
    showDialog(elements.saveModal);
    elements.answerInput.focus();

    // 渲染语音输入按钮
    renderSaveModalVoiceControls();
}

function closeSaveModal() {
    state.pendingCard = null;
    // 停止语音输入
    stopVoiceInput();
    hideDialog(elements.saveModal);
}

async function saveAnswer() {
    if (!state.pendingCard || !elements.saveModal.classList.contains('active') || saveAnswerInFlight) return;

    const answer = elements.answerInput.value.trim();
    if (!answer) {
        showToast('请先写下你的感受。', 'error');
        return;
    }

    const pendingCard = state.pendingCard;
    const pendingSource = state.pendingSource || 'draw';
    const historyItem = {
        id: createRecordId(),
        timestamp: new Date().toLocaleString('zh-CN'),
        card: pendingCard,
        answer,
        source: pendingSource
    };

    // 锁内重读最新存储再追加，两个标签页同时保存也不会丢掉先写的那条；本页连点只提交一次
    saveAnswerInFlight = true;
    let res;
    try {
        res = await mutateHistory((current) => ({
            history: [historyItem, ...current],
            result: historyItem
        }));
    } finally {
        saveAnswerInFlight = false;
    }
    if (!res.ok) {
        // 保存失败：保留弹窗、卡片与输入框内容，绝不关闭或清空，也不打卡
        if (res.history.length) {
            state.history = res.history;
            refreshHistoryView();
        }
        showToast(
            res.reason === 'unreadable'
                ? '保存失败：本地历史数据读取异常，已停止写入以免覆盖旧记录。请先备份或检查浏览器设置。'
                : '保存失败，请检查浏览器存储权限或空间。你的输入已保留。',
            'error'
        );
        return;
    }

    state.history = res.history;
    state.pendingSource = null;
    refreshHistoryView();
    closeSaveModal();

    // 打卡
    const checkInResult = checkInOnSave();
    if (checkInResult.isNewCheckIn) {
        showToast(`打卡成功！已连续打卡 ${checkInResult.data.streak} 天`, 'success');
    } else {
        showToast('感受已保存。', 'success');
    }

    // 刷新每日卡牌显示
    refreshDailyCardView();
}

function clearGeneratedShareImage() {
    currentGeneratedImage = null;
    shareRequestId++;
    if (elements.generatedImagePreview) elements.generatedImagePreview.removeAttribute('src');
    if (elements.imagePreviewContainer) elements.imagePreviewContainer.style.display = 'none';
}

function resetShareManualCopy() {
    if (elements.shareManualCopy) elements.shareManualCopy.hidden = true;
    if (elements.shareManualCopyText) elements.shareManualCopyText.value = '';
}

function renderSharePreviewAnswer() {
    if (!shareSession) return;
    const answer = shareSession.data.answer;
    elements.shareAnswer.textContent = answer;
    elements.shareAnswer.hidden = !answer;
}

function isSameCardAs(cardA, cardB) {
    if (!cardA || !cardB) return false;
    if (cardA.reference && cardB.reference) {
        return normalizeReference(cardA.reference) === normalizeReference(cardB.reference);
    }
    return Boolean(cardA.id && cardA.id === cardB.id);
}

/**
 * 分享链接带来的附言只作为只读提示展示在当前这节经文旁，不写任何个人存储。
 */
function renderSharedNoteBanner() {
    const banner = elements.sharedNoteBanner;
    if (!banner) return;
    const active = getActiveVerseCard();
    const show = Boolean(incomingShareNote) && isSameCardAs(active, incomingShareCard);
    banner.hidden = !show;
    if (show && elements.sharedNoteText) {
        elements.sharedNoteText.textContent = incomingShareNote;
    }
}

function openShareModal(card = getActiveVerseCard()) {
    if (!card) {
        showToast('请先抽取一节经文', 'error');
        return;
    }

    shareSession = createShareSession(card);
    const { data } = shareSession;
    elements.shareQuestion.textContent = data.reference
        ? `${data.reference}　${stripEditorialNotes(data.text)}`
        : (data.question || '');
    renderSharePreviewAnswer();

    const canAttach = Boolean(shareSession.ownAnswer);
    if (elements.shareIncludeAnswer) {
        elements.shareIncludeAnswer.checked = false;
        elements.shareIncludeAnswer.disabled = !canAttach;
    }
    if (elements.shareIncludeLabel) elements.shareIncludeLabel.hidden = !canAttach;

    // 分享者附言仅在弹窗里明示来源，绝不自动勾选附带到二次分享
    const sharedNote = incomingShareNote && isSameCardAs(card, incomingShareCard) ? incomingShareNote : '';
    if (elements.shareSharedNote) {
        elements.shareSharedNote.hidden = !sharedNote;
        elements.shareSharedNote.textContent = sharedNote
            ? `来自分享者的附言（不会自动附上）：${sharedNote}`
            : '';
    }

    clearGeneratedShareImage();
    resetShareManualCopy();
    showDialog(elements.shareModal);
}

function handleShareIncludeChange() {
    if (!shareSession) return;
    updateShareSessionAnswer(elements.shareIncludeAnswer?.checked);
    renderSharePreviewAnswer();
    clearGeneratedShareImage();
    resetShareManualCopy();
}

function closeShareModal() {
    clearGeneratedShareImage();
    resetShareManualCopy();
    hideDialog(elements.shareModal);
    shareSession = null;
}

// ==================== 经文上下文 ====================

// 防止快速切换时旧的异步结果覆盖新内容
let contextRequestId = 0;

/**
 * 打开「查看上下文」弹层，显示该节所在整章
 * @param {Object} [card] - 默认取当前卡牌
 */
async function openContextModal(card) {
    const target = card || getActiveVerseCard();
    if (!target || !target.reference) {
        showToast('这节经文没有可显示的上下文', 'error');
        return;
    }
    if (!elements.contextModal) return;

    const requestId = ++contextRequestId;
    showDialog(elements.contextModal);
    renderVerseContext({
        container: elements.contextBody,
        titleEl: elements.contextModalTitle,
        reference: target.reference,
        loading: true
    });

    try {
        const context = await getVerseContext(target.reference);
        if (requestId !== contextRequestId) return;
        renderVerseContext({
            container: elements.contextBody,
            titleEl: elements.contextModalTitle,
            reference: target.reference,
            context
        });
    } catch (error) {
        if (requestId !== contextRequestId) return;
        const message = window.location.protocol === 'file:'
            ? '直接双击打开（file://）不支持加载全本上下文，请用 http 网页版查看。'
            : (navigator.onLine === false
                ? '当前处于离线状态且全本经文尚未缓存成功；若已在线打开过一次，请确认已刷新完成后再试。'
                : '暂时加载不了上下文，请检查网络后重试。');
        renderVerseContext({
            container: elements.contextBody,
            titleEl: elements.contextModalTitle,
            reference: target.reference,
            error: message
        });
    }
}

function closeContextModal() {
    contextRequestId++;
    if (elements.contextModal) {
        hideDialog(elements.contextModal);
    }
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

/**
 * 通用复制：先尝试 navigator.clipboard，再退回 execCommand；
 * 两者都失败时返回 false，绝不谎报成功。
 */
async function copyTextWithFallback(text) {
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // 剪贴板权限被拒或不可用时继续尝试兼容方案
        }
    }
    try {
        return Boolean(fallbackCopy(text));
    } catch {
        return false;
    }
}

function showManualCopy(text, label) {
    resetShareManualCopy();
    if (!elements.shareManualCopy || !elements.shareManualCopyText) return;
    elements.shareManualCopyLabel.textContent = label;
    elements.shareManualCopyText.value = text;
    elements.shareManualCopy.hidden = false;
    elements.shareManualCopyText.focus();
    elements.shareManualCopyText.select();
}

async function copyTextOrManual(text, label) {
    if (await copyTextWithFallback(text)) {
        resetShareManualCopy();
        showToast('已复制到剪贴板。', 'success');
        return true;
    }
    showManualCopy(text, label);
    showToast('自动复制失败，请手动复制下方内容', 'error', 4000);
    return false;
}

async function copyShareLink() {
    const session = getShareSession();
    if (!session) return;

    const { data } = session;
    const verse = data.reference
        ? `${stripEditorialNotes(data.text)}\n—— ${data.reference}`
        : (data.question || '');
    const answerText = data.answer ? `\n\n我的感受：${data.answer}` : '';
    const text = `${verse}${answerText}\n\n来自圣经金句`;

    await copyTextOrManual(text, '自动复制失败，请长按或全选下方文本手动复制');
}

// ==================== 分享功能增强 ====================

/**
 * 自适应内容高度渲染 canvas：
 * - 高度按渲染后的 scrollHeight 实测，不再固定 800px 裁掉长经文/长感受；
 * - 超出 canvas 单边尺寸上限时先按上限截断 DOM 高度并给出明确提示，避免静默失败；
 * - 任一步失败都返回 null（调用方已 toast 具体原因），不会误报成功。
 */
async function renderCanvasSafely(element, { width = 600, minHeight = 800, backgroundColor = null } = {}) {
    if (!element) {
        showToast('分享卡片模板未就绪，请重试', 'error');
        return null;
    }
    const prevMinHeight = element.style.minHeight;
    const prevHeight = element.style.height;
    const prevOverflow = element.style.overflow;
    element.style.minHeight = `${minHeight}px`;
    element.style.height = 'auto';
    element.style.overflow = 'visible';
    element.classList.add('share-exporting');

    try {
        await document.fonts?.ready;
        const naturalHeight = Math.max(minHeight, Math.ceil(element.scrollHeight), Math.ceil(element.getBoundingClientRect().height));
        const MAX_SIDE = 12000; // 主流浏览器单边 canvas 安全上限（像素）
        const scale = 2;
        let renderHeight = naturalHeight;
        if (naturalHeight * scale > MAX_SIDE) {
            renderHeight = Math.floor(MAX_SIDE / scale);
            element.style.height = `${renderHeight}px`;
            element.style.overflow = 'hidden';
            showToast('内容较长，图片已按最大尺寸导出，完整内容可复制文本查看', 'info', 4000);
        }

        return await captureElementCanvas(element, {
            scale,
            backgroundColor,
            width,
            height: renderHeight,
            windowWidth: Math.max(document.documentElement.clientWidth || 0, width + 200)
        });
    } catch (error) {
        console.error('生成图片失败:', error);
        showToast(`生成图片失败：${error && error.message ? error.message : '请重试'}`, 'error');
        return null;
    } finally {
        element.style.minHeight = prevMinHeight;
        element.style.height = prevHeight;
        element.style.overflow = prevOverflow;
        element.classList.remove('share-exporting');
    }
}

/**
 * 生成分享图片（使用 html2canvas 将隐藏模板转为图片）
 * 经文与「我的感受」直接取自当前 shareSession.data，与预览、复制文本、链接完全一致
 */
async function generateShareImage() {
    const session = getShareSession();
    if (!session) {
        showToast('请先抽取一节经文', 'error');
        return;
    }
    const { card, data } = session;

    if (elements.generateImageBtn.disabled) return;
    const requestId = ++shareRequestId;
    elements.generateImageBtn.disabled = true;
    try {
        showToast('正在生成分享图片...', 'info');

        // 更新分享卡片模板内容
        const categoryEl = elements.shareCardCategory || document.getElementById('shareCardCategory');
        const themeId = getCardThemeId(card);
        const categoryText = themeId === 'note' ? '手记' : (categoryNames[themeId] || '');
        if (categoryEl) {
            categoryEl.textContent = categoryText;
            categoryEl.style.display = categoryText ? '' : 'none';
        }
        elements.shareCardQuestion.textContent = stripEditorialNotes(data.text) || data.question || '';
        const shareRefEl = elements.shareCardRef || document.getElementById('shareCardRef');
        if (shareRefEl) shareRefEl.textContent = data.reference ? `—— ${data.reference}` : '';

        // 使用与预览/文本/链接完全相同的感受内容
        const answer = data.answer;
        if (answer) {
            elements.shareCardAnswer.textContent = answer;
            elements.shareCardAnswerSection.style.display = 'block';
        } else {
            elements.shareCardAnswer.textContent = '';
            elements.shareCardAnswerSection.style.display = 'none';
        }

        // 等待字体加载完成
        await document.fonts.ready;

        // 检测是否在 file:// 协议下运行
        if (window.location.protocol === 'file:') {
            showToast('请打开网页版生成图片。', 'error');
            return;
        }

        // 使用 html2canvas 生成图片（按需加载，见 core/html2canvas-loader.js）
        const visual = elements.shareCardTemplate.querySelector('.share-card-visual');
        const canvas = await renderCanvasSafely(visual, { width: 600, minHeight: 800 });
        if (!canvas) return;

        // 勾选状态在生成期间若已改变（旧请求作废），不覆盖当前预览
        if (requestId !== shareRequestId || shareSession !== session) return;
        currentGeneratedImage = canvas.toDataURL('image/png');

        // 显示预览
        elements.generatedImagePreview.src = currentGeneratedImage;
        elements.imagePreviewContainer.style.display = 'block';

        showToast('分享图片生成成功！', 'success');
    } catch (error) {
        console.error('生成图片失败:', error);
        showToast('生成图片失败，请重试', 'error');
    } finally {
        elements.generateImageBtn.disabled = false;
    }
}

/**
 * 下载生成的分享图片
 */
function downloadShareImage() {
    if (!currentGeneratedImage) {
        showToast('请先生成分享图片', 'error');
        return;
    }

    const link = document.createElement('a');
    link.download = `圣经金句_${Date.now()}.png`;
    link.href = currentGeneratedImage;
    link.click();

    showToast('图片下载已开始', 'success');
}

/**
 * 生成分享链接（Base64 编码），内容与预览/文本/图片共用 session.data
 */
async function generateShareLink() {
    const session = getShareSession();
    if (!session) {
        showToast('请先抽取一节经文', 'error');
        return;
    }

    try {
        // 分享数据自带经文（及勾选后的感受），不依赖对方本地有没有这条记录
        const shareData = session.data;
        const encoded = btoa(encodeURIComponent(JSON.stringify(shareData)));
        // file:// 下不能把本机文件路径发出去（接收方也打不开），改用线上网页版作为分享基础网址
        const shareUrl = window.location.protocol === 'file:'
            ? `https://jialezhouxin.github.io/toolbox/bible/#share=${encoded}`
            : `${window.location.origin}${window.location.pathname}#share=${encoded}`;
        await copyTextOrManual(shareUrl, '自动复制失败，请长按或全选下方链接手动复制');
    } catch (error) {
        console.error('生成分享链接失败:', error);
        showToast('生成分享链接失败', 'error');
    }
}

/**
 * 处理分享链接：仅展示分享的经文与分享者附言，绝不写入个人记录、统计、已写或打卡。
 * 兼容老链接（含 answer 的链接把 answer 作为只读附言展示；仅有 cardId 的老链接按 id 查卡）。
 */
function handleShareLink() {
    const hash = window.location.hash;
    if (!hash.startsWith('#share=')) return;

    try {
        const encoded = hash.slice(7);
        const shareData = JSON.parse(decodeURIComponent(atob(encoded)));
        if (!shareData || typeof shareData !== 'object') throw new Error('invalid share data');

        // 优先用链接自带的经文（手记不在官方卡池里，按 id 找不到）
        let card = null;
        if (shareData.reference && shareData.text) {
            card = {
                id: shareData.cardId,
                category: shareData.category,
                reference: shareData.reference,
                text: shareData.text,
                question: shareData.question
            };
        } else if (shareData.cardId != null) {
            const found = cards.find(c => String(c.id) === String(shareData.cardId));
            if (found) card = { ...found };
        }
        if (!card) {
            showToast('分享的经文不存在或已被删除', 'error');
            return;
        }

        const source = shareData.source || (shareData.view === 'daily' ? 'daily' : 'draw');
        card.sourceHint = source;
        if (source === 'daily') {
            card.isDailyVerse = true;
            card.isDailyCard = true;
        }

        // 按分享来源显示到对应视图：今日经文分享进今日视图，主题/手记分享进主题视图
        const targetView = source === 'daily' || shareData.view === 'daily' ? 'daily' : 'draw';

        // 分享者附言：只保存在内存里做只读展示，不写 state.history / localStorage / 打卡
        incomingShareNote = typeof shareData.answer === 'string' ? shareData.answer.trim() : '';
        incomingShareCard = card;

        if (targetView === 'daily') {
            // 今日视图展示该分享经文，本次会话内保持，点「换一句」后恢复随机
            todayVerseOverride = { ...card, isDailyVerse: true, isDailyCard: true, sourceHint: 'daily' };
            setView('daily', { updateUrl: false });
        } else {
            setView('draw', { updateUrl: false });
            state.currentCard = card;
            refreshCardView();
            renderCardVoiceSection();
        }

        // 清除 hash，保留 view 等查询参数并记录当前视图
        syncFilters();
        const url = new URL(window.location.href);
        url.hash = '';
        if (location.protocol !== 'file:') window.history.replaceState(null, '', url);

        refreshDailyCardView();
        renderSharedNoteBanner();
        if (targetView === 'draw') elements.cardContainer.scrollIntoView({ block: 'nearest' });
    } catch (error) {
        console.error('解析分享链接失败:', error);
        showToast('分享链接无效或已过期', 'error');
    }
}

function describeActiveFilters() {
    const parts = [];
    const f = state.historyFilters;
    const dateLabels = { today: '今天', week: '最近 7 天', month: '最近 30 天', year: '最近一年' };
    if (f.date && f.date !== 'all') parts.push(`时间「${dateLabels[f.date] || f.date}」`);
    if (f.category && f.category !== 'all') {
        parts.push(`主题「${f.category === 'note' ? '手记' : (categoryNames[f.category] || f.category)}」`);
    }
    if (f.source && f.source !== 'all') {
        const srcLabels = { draw: '抽取金句', daily: '今日经文', note: '手记' };
        parts.push(`来源「${srcLabels[f.source] || f.source}」`);
    }
    return parts;
}

async function clearHistory() {
    // 弹窗前重新读取并冻结要删的具体记录（id + 内容指纹 + 原位置）
    state.history = loadHistory();
    refreshHistoryView();
    if (!state.history.length) {
        showToast('没有可清空的记录', 'info');
        return;
    }

    const filtered = getFilteredHistory();
    const hasFilter = Object.values(state.historyFilters).some((value) => value && value !== 'all');
    if (hasFilter && !filtered.length) {
        showToast('当前筛选条件下没有记录可清空', 'info');
        return;
    }

    const filteredRefSet = new Set(filtered);
    const exactFrozen = [];
    state.history.forEach((item, idx) => {
        if (!hasFilter || filteredRefSet.has(item)) {
            exactFrozen.push({ item, index: idx, fp: historyContentKey(item) });
        }
    });

    const message = hasFilter
        ? `当前筛选（${describeActiveFilters().join('、')}）命中 ${exactFrozen.length} 条。仅清空这 ${exactFrozen.length} 条已筛选记录，其余 ${state.history.length - exactFrozen.length} 条记录保留；清空后可在提示条点击撤销。`
        : `确定清空全部 ${exactFrozen.length} 条灵修记录吗？清空后可在提示条点击撤销。`;
    const actionLabel = hasFilter ? `仅清空这 ${exactFrozen.length} 条` : '清空全部记录';
    const confirmed = await showConfirm(message, actionLabel);
    if (!confirmed) return;

    // 之前那条「删除撤销」到此生效，清空后的撤销以本次实际删掉记录为准
    dismissPendingUndo();

    // 锁内只删「id 与内容指纹都仍与弹窗前冻结快照一致」的记录；确认期间别页新增或改过的记录一律不动
    const targetMap = new Map();
    for (const entry of exactFrozen) targetMap.set(idMapKey(entry.item.id), entry.fp);
    const clearRes = await mutateHistory((current) => {
        const removedWithIndex = [];
        const remaining = [];
        current.forEach((entry, idx) => {
            if (targetMap.get(idMapKey(entry.id)) === historyContentKey(entry)) {
                removedWithIndex.push({ item: entry, index: idx });
            } else {
                remaining.push(entry);
            }
        });
        if (!removedWithIndex.length) return { skip: true, result: [] };
        return { history: remaining, result: removedWithIndex };
    });

    if (!clearRes.ok) {
        state.history = loadHistory();
        refreshHistoryView();
        showToast('清空失败：本地存储写入异常，原有记录未改动', 'error');
        return;
    }

    const removedItems = clearRes.result || [];
    const removed = removedItems.map((entry) => entry.item);
    state.history = clearRes.history;
    refreshHistoryView();
    if (!removed.length) {
        showToast('确认范围内的记录已被其它页面删除或修改，本次未删除记录', 'info', 4000);
        return;
    }

    showUndoToast(
        hasFilter
            ? `已清空筛选出的 ${removed.length} 条记录（其余 ${clearRes.history.length} 条保留）`
            : `已清空全部 ${removed.length} 条记录`,
        async () => {
            const undoRes = await mutateHistory((current) => {
                const currentIds = new Set(current.map((entry) => idMapKey(entry.id)));
                // 只恢复实际删掉、且当前仍不存在的记录；removedItems 天然按原下标升序，
                // 升序依次插回（先插前面的项再插后面的项）才能还原 A,B,C 与交错筛选的原顺序，只复制一次数组
                const toRestore = removedItems
                    .filter((entry) => !currentIds.has(idMapKey(entry.item.id)));
                if (!toRestore.length) return { skip: true, result: 0 };
                const restoredList = current.slice();
                for (const entry of toRestore) {
                    restoredList.splice(Math.min(Math.max(0, entry.index), restoredList.length), 0, entry.item);
                    currentIds.add(idMapKey(entry.item.id));
                }
                return { history: restoredList, result: toRestore.length };
            });
            if (!undoRes.ok) {
                showToast('撤销失败：浏览器存储空间不足或写入异常', 'error');
                return;
            }
            state.history = undoRes.history;
            refreshHistoryView();
            showToast(undoRes.result ? '已恢复被清空的记录' : '被清空的记录已存在，无需重复恢复', 'success');
        },
        UI_TIMING.clearUndoVisibleMs
    );
}

// ==================== 统计功能 ====================

function openStatsModal() {
    if (elements.statsModal && elements.statsContainer) {
        state.history = loadHistory();
        refreshHistoryView();
        renderFullStatsReport({
            container: elements.statsContainer,
            history: state.history,
            onExportImage: exportStatsImage
        });
        showDialog(elements.statsModal);
    }
}

function closeStatsModal() {
    if (elements.statsModal) {
        hideDialog(elements.statsModal);
    }
}

async function exportStatsImage() {
    const statsContent = document.getElementById('statsReportContent');
    if (!statsContent) {
        showToast('报告内容未加载', 'error');
        return;
    }

    try {
        showToast('正在生成报告图片...', 'info');

        // 检测是否在 file:// 协议下运行
        const isFileProtocol = window.location.protocol === 'file:';
        if (isFileProtocol) {
            showToast('请打开网页版生成图片。', 'error');
            return;
        }

        // 等待字体加载完成
        await document.fonts.ready;

        const prevBg = statsContent.style.backgroundColor;
        statsContent.style.backgroundColor = '#ffffff';
        let canvas = null;
        try {
            canvas = await renderCanvasSafely(statsContent, { width: Math.ceil(statsContent.getBoundingClientRect().width) || 640, minHeight: Math.ceil(statsContent.getBoundingClientRect().height) || 400, backgroundColor: '#ffffff' });
        } finally {
            statsContent.style.backgroundColor = prevBg;
        }
        if (!canvas) return;

        // 转换为图片数据并下载
        const imageData = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `圣经金句灵修报告_${Date.now()}.png`;
        link.href = imageData;
        link.click();

        showToast('报告图片已下载', 'success');
    } catch (error) {
        console.error('生成报告图片失败:', error);
        showToast('生成图片失败，请重试', 'error');
    }
}

let opener;
function showDialog(modal) {
    opener = document.activeElement;
    document.querySelector('main').inert = true;
    modal.classList.add('active');
    modal.querySelector('.modal-content').scrollTop = 0;
    const target = modal.querySelector('textarea:not([readonly])') || modal.querySelector('h3') || modal.querySelector('button');
    if (target?.matches('h3')) target.tabIndex = -1;
    target?.focus({ preventScroll: true });
}

function hideDialog(modal) {
    modal.classList.remove('active');
    document.querySelector('main').inert = false;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    else {
        const fallback = state.currentView === 'draw' ? elements.drawBtn : elements.verseNoteBtn;
        if (fallback) fallback.focus({ preventScroll: true });
    }
}

function syncFilters() {
    const url = new URL(location.href);
    url.searchParams.delete('mode');
    url.searchParams.delete('view');
    // 默认今日不写 view；但 URL 带 theme（旧主题链接）时若用户显式切回今日，需写 view=daily 以免刷新又回到抽取
    if (state.currentView !== 'daily' || state.currentCategory !== 'all') {
        url.searchParams.set('view', state.currentView);
    }
    const filters = { theme: state.currentCategory, ...state.historyFilters };
    for (const [key, value] of Object.entries(filters)) {
        if (value === 'all') url.searchParams.delete(key);
        else url.searchParams.set(key, value);
    }
    if (location.protocol !== 'file:') window.history.replaceState(window.history.state, '', url);
}

function setActiveFilterButton(container, target) {
    container.querySelectorAll('.filter-btn').forEach(button => {
        button.classList.toggle('active', button === target);
        button.setAttribute('aria-pressed', String(button === target));
    });
    state.currentCategory = target.dataset.category;
}

function setupEventListeners() {
    document.addEventListener('keydown', event => {
        const dialog = document.querySelector('.modal.active');
        if (!dialog) return;
        if (event.key === 'Escape' && dialog !== elements.confirmModal) dialog.click();
        if (event.key !== 'Tab') return;
        const controls = [...dialog.querySelectorAll('button, textarea, select, input, a[href]')]
            .filter(control => !control.disabled && control.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        if (event.shiftKey ? document.activeElement === first || !controls.includes(document.activeElement) : document.activeElement === last) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        }
    });
    if (elements.viewModeNav) {
        elements.viewModeNav.addEventListener('click', (event) => {
            const button = event.target.closest('[data-view]');
            if (!button) return;
            setView(button.dataset.view);
        });
    }
    elements.drawBtn.addEventListener('click', drawCard);
    elements.saveBtn.addEventListener('click', () => openSaveModal(getSourceForCard(state.currentCard), state.currentCard));
    if (elements.contextBtn) {
        elements.contextBtn.addEventListener('click', () => openContextModal(state.currentCard));
    }
    elements.shareBtn.addEventListener('click', () => openShareModal(state.currentCard));
    elements.confirmSaveBtn.addEventListener('click', saveAnswer);
    elements.cancelSaveBtn.addEventListener('click', closeSaveModal);
    elements.closeShareBtn.addEventListener('click', closeShareModal);
    elements.copyShareBtn.addEventListener('click', copyShareLink);
    elements.clearHistoryBtn.addEventListener('click', clearHistory);
    if (elements.importFileInput) {
        elements.importFileInput.addEventListener('change', handleImportFileChange);
    }
    
    // 编辑模态框事件
    if (elements.confirmEditBtn) {
        elements.confirmEditBtn.addEventListener('click', saveEditedAnswer);
    }
    if (elements.cancelEditBtn) {
        elements.cancelEditBtn.addEventListener('click', closeEditModal);
    }
    if (elements.editModal) {
        elements.editModal.addEventListener('click', (event) => {
            if (event.target === elements.editModal) closeEditModal();
        });
    }

    // 分享增强功能事件监听
    if (elements.generateImageBtn) {
        elements.generateImageBtn.addEventListener('click', generateShareImage);
    }
    if (elements.copyLinkBtn) {
        elements.copyLinkBtn.addEventListener('click', generateShareLink);
    }
    if (elements.downloadImageBtn) {
        elements.downloadImageBtn.addEventListener('click', downloadShareImage);
    }

    // 记一节经文事件
    if (elements.verseNoteBtn) {
        elements.verseNoteBtn.addEventListener('click', openVerseNoteModal);
    }
    if (elements.closeVerseNoteBtn) {
        elements.closeVerseNoteBtn.addEventListener('click', closeVerseNoteModal);
    }
    if (elements.verseNoteModal) {
        elements.verseNoteModal.addEventListener('click', (event) => {
            if (event.target === elements.verseNoteModal) closeVerseNoteModal();
        });
    }

    elements.themeSelector.addEventListener('click', (event) => {
        const button = event.target.closest('[data-theme-choice]');
        if (!button) return;
        setTheme(button.dataset.themeChoice);
    });

    elements.categoryFilters.addEventListener('click', (event) => {
        const button = event.target.closest('[data-category]');
        if (!button) return;
        setActiveFilterButton(elements.categoryFilters, button);
        syncFilters();
    });

    elements.saveModal.addEventListener('click', (event) => {
        if (event.target === elements.saveModal) closeSaveModal();
    });

    elements.shareModal.addEventListener('click', (event) => {
        if (event.target === elements.shareModal) closeShareModal();
    });
    if (elements.shareIncludeAnswer) {
        elements.shareIncludeAnswer.addEventListener('change', handleShareIncludeChange);
    }

    if (elements.closeContextBtn) {
        elements.closeContextBtn.addEventListener('click', closeContextModal);
    }
    if (elements.contextModal) {
        elements.contextModal.addEventListener('click', (event) => {
            if (event.target === elements.contextModal) closeContextModal();
        });
    }

    // 统计功能事件监听
    if (elements.statsBtn) {
        elements.statsBtn.addEventListener('click', openStatsModal);
    }
    if (elements.closeStatsBtn) {
        elements.closeStatsBtn.addEventListener('click', closeStatsModal);
    }
    if (elements.statsModal) {
        elements.statsModal.addEventListener('click', (event) => {
            if (event.target === elements.statsModal) closeStatsModal();
        });
    }

    window.addEventListener('popstate', () => {
        if (location.protocol === 'file:') return;
        const params = new URLSearchParams(location.search);
        const group = elements.categoryFilters;
        const selected = [...group.children].find(button => button.dataset.category === params.get('theme'));
        setActiveFilterButton(group, selected || group.firstElementChild);
        setView(getViewFromParams(params), { updateUrl: false });
        if (params.get('category') === 'note') {
            params.set('source', 'note');
            params.delete('category');
        }
        elements.historyFiltersContainer.querySelectorAll('select').forEach((select) => {
            const key = select.dataset.filterType;
            const value = params.get(key) || 'all';
            if ([...select.options].some((option) => option.value === value)) {
                select.value = value;
                state.historyFilters[key] = value;
            }
        });
        refreshHistoryView();
        if (['browse', 'search'].includes(params.get('lookup'))) {
            if (!elements.verseNoteModal.classList.contains('active')) openVerseNoteModal();
        } else if (elements.verseNoteModal.classList.contains('active')) {
            closeVerseNoteModal();
        }
    });
    window.addEventListener('hashchange', () => {
        if (location.hash.startsWith('#share=')) handleShareLink();
    });

}

// ==================== 今日经文 ====================

// ==================== 记一节经文 ====================

function openVerseNoteModal() {
    if (!elements.verseNoteModal || !elements.verseNoteContainer) return;

    const url = new URL(location.href);
    if (!url.searchParams.has('lookup')) url.searchParams.set('lookup', 'browse');
    if (location.protocol !== 'file:') window.history.replaceState(window.history.state, '', url);
    renderVerseNote({
        container: elements.verseNoteContainer,
        onPick: (verse) => {
            closeVerseNoteModal();
            // 把选中的经文当作当前卡牌，打开「写下感受」
            const selectedVerse = {
                id: `note-${Date.now()}`,
                category: 'note',
                reference: verse.reference,
                text: verse.text,
                book: verse.book,
                chapter: verse.chapter,
                verse: verse.verse,
                sourceHint: 'note'
            };
            openSaveModal('note', selectedVerse);
        }
    });

    showDialog(elements.verseNoteModal);
}

function closeVerseNoteModal() {
    const url = new URL(location.href);
    url.searchParams.delete('lookup');
    if (location.protocol !== 'file:') window.history.replaceState(window.history.state, '', url);
    if (elements.verseNoteModal) {
        hideDialog(elements.verseNoteModal);
    }
}

function initTodayVerse() {
    if (!elements.dailyCardContainer) return;

    const verse = getActiveTodayVerse();
    const hasTTS = state.voice.synthesizer !== null;
    renderTodayVerse({
        container: elements.dailyCardContainer,
        verse,
        history: state.history,
        streak: getStreakDays(),
        isReading: state.voice.isReading,
        readAloudDisabled: !hasTTS,
        onAnswer: () => openTodayVerseSave(verse),
        onNext: () => handleNextVerse(),
        onContext: () => openContextModal(verse),
        onShare: () => openShareModal(verse),
        onReadAloud: hasTTS ? handleReadAloud : null
    });
    renderSharedNoteBanner();
}

/**
 * 打开今日经文的「写下感受」，来源记为 daily
 * @param {Object} [targetVerse] - 默认取当前展示的今日经文
 */
function openTodayVerseSave(targetVerse) {
    const verse = targetVerse || getActiveTodayVerse();
    if (!verse) {
        showToast('暂时取不到今日经文', 'error');
        return;
    }
    openSaveModal('daily', verse);
}

/**
 * 换一句
 */
function handleNextVerse() {
    const active = document.activeElement;
    const restoreNextFocus = Boolean(active && active.closest('#dailyCardContainer [data-action="next"]'));
    stopReading();
    todayVerseOverride = null;
    const verse = nextTodayVerse(cards);
    if (!verse) {
        showToast('暂时取不到今日经文', 'error');
        return;
    }
    initTodayVerse();
    if (restoreNextFocus) {
        elements.dailyCardContainer.querySelector('[data-action="next"]')?.focus({ preventScroll: true });
    }
    showToast('已换一句', 'success');
}

function refreshDailyCardView() {
    initTodayVerse();
}

// ==================== 语音功能 ====================

/**
 * 初始化语音服务
 */
function initVoiceService() {
    state.voice.synthesizer = createSpeechSynthesizer();
}

/**
 * 处理朗读按钮点击（朗读当前阅读区的经文）
 */
function handleReadAloud() {
    if (!state.voice.synthesizer) {
        showToast('您的浏览器不支持语音朗读功能', 'error');
        return;
    }

    const card = getActiveVerseCard();
    if (!card) {
        showToast('请先抽取一节经文', 'error');
        return;
    }

    // 读经文原文；手记卡没有 text 时才退回引导语
    const verseText = stripEditorialNotes(card.text) || card.question || '';
    if (!verseText) {
        showToast('这节经文没有可朗读的内容', 'error');
        return;
    }

    // 如果正在朗读，则停止
    if (state.voice.isReading) {
        stopReading();
        syncReadAloudButtons();
        return;
    }

    // 开始朗读
    state.voice.isReading = true;
    syncReadAloudButtons();

    state.voice.synthesizer.speak(verseText, {
        rate: 0.9,
        pitch: 1.0,
        onEnd: () => {
            state.voice.isReading = false;
            syncReadAloudButtons();
        },
        onError: (error) => {
            console.error('语音朗读错误:', error);
            showToast('朗读失败，请重试', 'error');
            state.voice.isReading = false;
            syncReadAloudButtons();
        }
    });
}

/**
 * 同步朗读按钮状态：只原位更新朗读按钮，不重建阅读区 DOM，保证键盘焦点不丢失
 */
function syncReadAloudButtons() {
    const scope = state.currentView === 'draw'
        ? elements.cardVoiceControls
        : elements.dailyCardContainer;
    const button = scope?.querySelector('.voice-read-btn');
    if (button) {
        updateVoiceButtonState(button, { isActive: state.voice.isReading, type: 'read' });
    }
}

/**
 * 渲染主题抽取卡片的朗读控制
 */
function renderCardVoiceSection() {
    if (!elements.cardVoiceControls) return;

    elements.cardVoiceControls.replaceChildren();
    if (!state.currentCard || !state.voice.synthesizer) return;

    renderCardVoiceControls({
        container: elements.cardVoiceControls,
        onReadAloud: handleReadAloud,
        isReading: state.voice.isReading,
        disabled: false
    });
}

/**
 * 渲染保存模态框的语音输入控制
 */
function renderSaveModalVoiceControls() {
    if (!elements.saveVoiceWrapper) return;

    const hasASR = isSpeechRecognitionSupported();
    renderModalVoiceControls({
        container: elements.saveVoiceWrapper,
        onVoiceInput: hasASR ? () => handleVoiceInput(elements.answerInput, 'save') : null,
        isListening: state.voice.isListening,
        status: state.voice.isListening ? '正在聆听...' : ''
    });
}

/**
 * 渲染编辑模态框的语音输入控制
 */
function renderEditModalVoiceControls() {
    if (!elements.editVoiceWrapper) return;

    const hasASR = isSpeechRecognitionSupported();
    renderModalVoiceControls({
        container: elements.editVoiceWrapper,
        onVoiceInput: hasASR ? () => handleVoiceInput(elements.editAnswerInput, 'edit') : null,
        isListening: state.voice.isListening,
        status: state.voice.isListening ? '正在聆听...' : ''
    });
}

/**
 * 处理语音输入
 * @param {HTMLTextAreaElement} textarea - 目标文本域
 * @param {string} context - 上下文 ('save' | 'edit')
 */
async function handleVoiceInput(textarea, context) {
    // 检查浏览器支持
    if (!isSpeechRecognitionSupported()) {
        showToast('您的浏览器不支持语音输入功能', 'error');
        return;
    }

    // 如果正在录音，则停止
    if (state.voice.isListening) {
        stopVoiceInput();
        return;
    }

    // 请求麦克风权限
    const hasPermission = await requestMicrophonePermission();
    if (!hasPermission) {
        showToast('需要麦克风权限才能使用语音输入', 'error');
        return;
    }

    // 创建识别器
    const recognizer = createSpeechRecognizer();
    if (!recognizer) {
        showToast('语音识别初始化失败', 'error');
        return;
    }

    state.voice.recognizer = recognizer;
    state.voice.isListening = true;

    // 更新UI
    if (context === 'save') {
        renderSaveModalVoiceControls();
    } else {
        renderEditModalVoiceControls();
    }

    // 保存原始值，用于追加
    let currentValue = textarea.value;
    if (currentValue && !currentValue.endsWith(' ')) {
        currentValue += ' ';
    }

    recognizer.start({
        onResult: (finalTranscript, interimTranscript) => {
            // 更新文本域内容
            const newText = currentValue + finalTranscript + interimTranscript;
            textarea.value = newText;

            // 触发 input 事件以更新任何监听器
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
        },
        onError: (error, message) => {
            console.error('语音识别错误:', error, message);
            showToast(message, 'error');
            stopVoiceInput();
        },
        onEnd: () => {
            // 识别结束（可能是自动停止或用户停止）
            if (state.voice.isListening) {
                // 如果还在监听状态，重新启动以持续识别
                try {
                    recognizer.native.start();
                } catch (e) {
                    // 可能已经达到最大识别时间
                    stopVoiceInput();
                }
            }
        }
    });
}

/**
 * 停止语音输入
 */
function stopVoiceInput() {
    if (state.voice.recognizer) {
        state.voice.recognizer.stop();
        state.voice.recognizer = null;
    }
    state.voice.isListening = false;

    // 刷新UI
    if (elements.saveModal.classList.contains('active')) {
        renderSaveModalVoiceControls();
    }
    if (elements.editModal.classList.contains('active')) {
        renderEditModalVoiceControls();
    }
}

function init() {
    // 迁移旧命名空间（heartTalk* → bible*），解除与心语卡牌的 key 冲突。
    // 必须在读 history 之前跑，否则首次启动会看不到迁移过来的记录。
    migrateLegacyStorage();
    state.history = loadHistory();

    applyTheme(getStoredTheme());
    if (window.matchMedia) {
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const onSystemThemeChange = () => applyTheme(getStoredTheme());
        if (media.addEventListener) media.addEventListener('change', onSystemThemeChange);
    }
    // 其它标签页改了共享主题键或旧本机主题键时同步跟随
    window.addEventListener('storage', (event) => {
        if (event.key === SHARED_THEME_KEY || event.key === THEME_KEY) {
            applyTheme(getStoredTheme());
        }
        if (event.key === HISTORY_STORAGE_KEY || event.key === null) {
            // 另一个标签页保存/删除/导入后实时同步历史列表（不触碰正在输入的感受弹窗）
            state.history = loadHistory();
            refreshHistoryView();
            if (elements.statsModal && elements.statsModal.classList.contains('active')) {
                renderFullStatsReport({
                    container: elements.statsContainer,
                    history: state.history,
                    onExportImage: exportStatsImage
                });
            }
        }
    });
    refreshCardView();
    const params = new URLSearchParams(location.search);
    const group = elements.categoryFilters;
    const selected = [...group.children].find(button => button.dataset.category === params.get('theme'));
    setActiveFilterButton(group, selected || group.firstElementChild);
    setView(getViewFromParams(params), { updateUrl: false });
    syncFilters();
    setupEventListeners();

    // 初始化筛选控件
    if (elements.historyFiltersContainer) {
        renderHistoryFilters({
            container: elements.historyFiltersContainer,
            categoryNames,
            onFilterChange: handleHistoryFilterChange
        });
    }

    // 初始化导出控件（先恢复 URL 上的筛选条件，保证「按筛选导出」数量一致）
    const initialParams = new URLSearchParams(params);
    if (initialParams.get('category') === 'note') {
        initialParams.set('source', 'note');
        initialParams.delete('category');
    }
    elements.historyFiltersContainer.querySelectorAll('select').forEach(select => {
        const key = select.dataset.filterType;
        const value = initialParams.get(key);
        if ([...select.options].some(option => option.value === value)) {
            select.value = value;
            state.historyFilters[key] = value;
        }
    });
    if (elements.historyExportContainer) {
        exportControlsApi = renderExportControls({
            container: elements.historyExportContainer,
            onExportJSON: handleExportJSON,
            onExportFiltered: handleExportFilteredJSON,
            onImportJSON: handleImportJSON,
            onExportImage: handleExportImage
        });
    }
    refreshHistoryView();

    // 初始化语音服务（initTodayVerse 在 setView 中已先行渲染，这里补齐朗读按钮）
    initVoiceService();
    initTodayVerse();
    renderCardVoiceSection();

    // 处理分享链接
    handleShareLink();
    if (['browse', 'search'].includes(params.get('lookup'))) openVerseNoteModal();
}

init();



