import { getCardThemeId } from '../core/card-service.js';
import { stripEditorialNotes } from '../core/verse-text.js';
import { getRecordSource } from '../core/history-filter.js';

function createElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

export function renderCard({ currentCard, elements }) {
    const {
        cardContainer,
        cardQuestion,
        drawBtn,
        saveBtn,
        contextBtn,
        shareBtn
    } = elements;

    if (!cardContainer || !cardQuestion) return;

    const show = (button, visible) => {
        if (!button) return;
        button.hidden = !visible;
    };

    if (drawBtn) {
        const hasCard = Boolean(currentCard);
        drawBtn.textContent = hasCard ? '再抽一句' : '抽取金句';
        drawBtn.classList.toggle('btn-secondary', hasCard);
    }

    if (!currentCard) {
        cardContainer.hidden = true;
        show(saveBtn, false);
        show(contextBtn, false);
        show(shareBtn, false);
        return;
    }

    cardContainer.hidden = false;

    // 正文显示经文原文；〔…〕编者注只在显示层剥离，数据源不动
    cardQuestion.innerHTML = `
        <div class="verse-text">${escapeHtml(stripEditorialNotes(currentCard.text))}</div>
        <div class="verse-reference">${escapeHtml(currentCard.reference || '')}</div>
    `;

    show(saveBtn, true);
    show(contextBtn, Boolean(currentCard.reference));
    show(shareBtn, true);
}

/**
 * 转义 HTML，防止经文文本破坏标签结构
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
}

export function renderHistory(options) {
    const { history, categoryNames, historyList, onEdit, onDelete, limit = 10 } = options;
    historyList.replaceChildren();

    if (!history.length) {
        const empty = createElement('div', 'empty-state');
        empty.appendChild(createElement('p', '', options.filtered ? '没有符合条件的记录，请调整筛选。' : '写下感受后，记录会保存在此设备上。'));
        historyList.appendChild(empty);
        return;
    }

    const fragment = document.createDocumentFragment();
    history.slice(0, limit).forEach((item) => {
        const wrapper = createElement('div', 'history-item');
        wrapper.dataset.id = item.id;

        // 头部信息：时间戳 + 操作按钮
        const header = createElement('div', 'history-item-header');
        header.appendChild(createElement('span', 'timestamp', item.timestamp));
        
        // 操作按钮组
        const actions = createElement('div', 'history-item-actions');
        
        const editBtn = createElement('button', 'history-action-btn edit-btn', '编辑');
        editBtn.setAttribute('aria-label', '编辑这条记录');
        editBtn.dataset.action = 'edit';
        editBtn.dataset.id = item.id;
        
        const deleteBtn = createElement('button', 'history-action-btn delete-btn', '删除');
        deleteBtn.setAttribute('aria-label', '删除这条记录');
        deleteBtn.dataset.action = 'delete';
        deleteBtn.dataset.id = item.id;
        
        actions.appendChild(editBtn);
        actions.appendChild(deleteBtn);
        header.appendChild(actions);
        wrapper.appendChild(header);

        // 主题标签 + 来源 + 经文出处（容忍旧数据里缺失 card 的记录）
        const card = item.card || {};
        const SOURCE_LABELS = { draw: '抽取金句', daily: '今日经文', note: '手记' };
        const source = getRecordSource(item);
        const tagsRow = createElement('div', 'history-item-tags');
        const sourceTag = createElement('span', 'source-tag', SOURCE_LABELS[source] || source);
        tagsRow.appendChild(sourceTag);
        if (card.category && card.category !== 'note') {
            const themeId = getCardThemeId(card);
            const categoryName = categoryNames[themeId] || card.category;
            const categoryTag = createElement('span', 'category-tag', categoryName);
            tagsRow.appendChild(categoryTag);
        }

        if (tagsRow.childNodes.length) {
            wrapper.appendChild(tagsRow);
        }

        // 经文原文 + 我的感受
        if (card.text) {
            wrapper.appendChild(createElement('div', 'question verse-text', stripEditorialNotes(card.text)));
            wrapper.appendChild(createElement('div', 'verse-reference', card.reference ? `—— ${card.reference}` : ''));
        } else if (card.reference) {
            wrapper.appendChild(createElement('div', 'verse-reference', `—— ${card.reference}`));
        }
        wrapper.appendChild(createElement('div', 'answer', item.answer));
        
        // 绑定事件
        if (onEdit) {
            editBtn.addEventListener('click', () => onEdit(item));
        }
        if (onDelete) {
            deleteBtn.addEventListener('click', () => onDelete(item));
        }

        fragment.appendChild(wrapper);
    });

    if (history.length > limit) {
        const more = createElement('button', 'btn btn-secondary', '查看更多记录');
        more.addEventListener('click', () => {
            renderHistory({ ...options, limit: limit + 10 });
            const firstNew = historyList.children[limit];
            firstNew.tabIndex = -1;
            firstNew.focus({ preventScroll: true });
        });
        fragment.appendChild(more);
    }
    historyList.appendChild(fragment);
}

/**
 * 渲染筛选控件
 * @param {Object} params - 参数对象
 * @param {HTMLElement} params.container - 容器元素
 * @param {Object} params.categoryNames - 主题名称映射
 * @param {Function} params.onFilterChange - 筛选变化回调
 */
export function renderHistoryFilters({ container, categoryNames, onFilterChange }) {
    container.replaceChildren();
    
    const wrapper = createElement('div', 'history-filters');
    
    // 日期筛选
    const dateFilterGroup = createElement('div', 'filter-group');
    dateFilterGroup.appendChild(createElement('label', '', '时间')).htmlFor = 'history-date';
    
    const dateSelect = createElement('select', 'filter-select');
    dateSelect.id = 'history-date';
    dateSelect.dataset.filterType = 'date';
    const dateOptions = [
        { value: 'all', label: '全部时间' },
        { value: 'today', label: '今天' },
        { value: 'week', label: '最近7天' },
        { value: 'month', label: '最近30天' },
        { value: 'year', label: '最近一年' }
    ];
    dateOptions.forEach(opt => {
        const option = document.createElement('option');
        option.value = opt.value;
        option.textContent = opt.label;
        dateSelect.appendChild(option);
    });
    dateFilterGroup.appendChild(dateSelect);
    wrapper.appendChild(dateFilterGroup);
    
    // 主题筛选
    const categoryFilterGroup = createElement('div', 'filter-group');
    categoryFilterGroup.appendChild(createElement('label', '', '主题')).htmlFor = 'history-category';
    
    const categorySelect = createElement('select', 'filter-select');
    categorySelect.id = 'history-category';
    categorySelect.dataset.filterType = 'category';
    // 「手记」只在来源下拉提供，主题下拉不再重复出现同一个「手记」入口
    const categoryOptions = [
        { value: 'all', label: '全部主题' },
        ...Object.entries(categoryNames)
            .filter(([key]) => key !== 'note')
            .map(([key, name]) => ({ value: key, label: name }))
    ];
    categoryOptions.forEach(opt => {
        const option = document.createElement('option');
        option.value = opt.value;
        option.textContent = opt.label;
        categorySelect.appendChild(option);
    });
    categoryFilterGroup.appendChild(categorySelect);
    wrapper.appendChild(categoryFilterGroup);

    // 来源筛选
    const sourceFilterGroup = createElement('div', 'filter-group');
    sourceFilterGroup.appendChild(createElement('label', '', '来源')).htmlFor = 'history-source';

    const sourceSelect = createElement('select', 'filter-select');
    sourceSelect.id = 'history-source';
    sourceSelect.dataset.filterType = 'source';
    [
        { value: 'all', label: '全部来源' },
        { value: 'draw', label: '抽取金句' },
        { value: 'daily', label: '今日经文' },
        { value: 'note', label: '手记' }
    ].forEach((opt) => {
        const option = document.createElement('option');
        option.value = opt.value;
        option.textContent = opt.label;
        sourceSelect.appendChild(option);
    });
    sourceFilterGroup.appendChild(sourceSelect);
    wrapper.appendChild(sourceFilterGroup);
    
    // 绑定事件
    if (onFilterChange) {
        const emit = () => onFilterChange({
            date: dateSelect.value,
            category: categorySelect.value,
            source: sourceSelect.value
        });
        dateSelect.addEventListener('change', emit);
        categorySelect.addEventListener('change', emit);
        sourceSelect.addEventListener('change', emit);
    }
    
    container.appendChild(wrapper);
}

export function renderExportControls({ container, onExportJSON, onExportFiltered, onImportJSON, onExportImage, filteredCount = 0, hasFilter = false }) {
    const wrapper = createElement('div', 'export-controls');
    const toggle = createElement('button', 'filter-btn', '导入与导出');
    const dropdown = createElement('div', 'export-dropdown');
    function setOpen(open) {
        toggle.setAttribute('aria-expanded', String(open));
        dropdown.hidden = !open;
    }
    setOpen(false);
    const buttons = {};
    for (const [type, label, action] of [
        ['import', '导入记录', onImportJSON],
        ['json', '导出完整备份', onExportJSON],
        ['json-filtered', `按筛选导出（当前 ${filteredCount} 条）`, onExportFiltered],
        ['image', '导出纪念册图片', onExportImage]
    ]) {
        if (!action) continue;
        const option = createElement('button', 'export-option', label);
        option.dataset.exportType = type;
        option.addEventListener('click', async () => {
            setOpen(false);
            toggle.focus();
            option.disabled = true;
            try {
                await action();
            } finally {
                option.disabled = false;
            }
        });
        dropdown.appendChild(option);
        buttons[type] = option;
    }
    toggle.addEventListener('click', () => setOpen(dropdown.hidden));
    wrapper.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            setOpen(false);
            toggle.focus();
        }
    });
    wrapper.addEventListener('focusout', event => {
        if (event.relatedTarget && !wrapper.contains(event.relatedTarget)) setOpen(false);
    });
    document.addEventListener('click', event => {
        if (!wrapper.contains(event.target)) setOpen(false);
    });
    wrapper.append(toggle, dropdown);
    const directImport = createElement('button', 'filter-btn import-only', '导入记录');
    directImport.addEventListener('click', onImportJSON);
    container.replaceChildren(directImport, wrapper);

    return {
        update({ filteredCount: nextCount = 0, hasFilter: nextHasFilter = false } = {}) {
            const filteredBtn = buttons['json-filtered'];
            if (filteredBtn) {
                filteredBtn.hidden = !nextHasFilter;
                filteredBtn.textContent = `按筛选导出（当前 ${nextCount} 条）`;
            }
        }
    };
}
