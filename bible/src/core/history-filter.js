/**
 * 灵修记录的筛选与导出
 */

import { getCardThemeId } from './card-service.js';
import { parseTimestamp, getLocalDateString, parseLocalDateString } from './date-utils.js';

const SOURCE_LABELS = {
    draw: '抽取金句',
    daily: '今日经文',
    note: '手记'
};

/**
 * 取当天零点
 * @returns {Date}
 */
function startOfToday() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * 取最近 N 个自然日的起始零点（含今天，如 7 天 = 今天往前推 6 天）
 * 用本地零点加减日期而不是减毫秒，避免夏令时误差与「7*24小时前」混入一周前当天尾巴。
 * @param {number} days
 * @param {Date} [now]
 * @returns {Date}
 */
export function getNaturalDaysStart(days, now = new Date()) {
    const todayKey = getLocalDateString(now);
    const start = parseLocalDateString(todayKey);
    start.setDate(start.getDate() - (days - 1));
    return start;
}

/**
 * 按日期范围筛选（按自然日计算：最近 7 天 / 最近 30 天均含今天）
 * @param {Array} history
 * @param {string} dateFilter - 'all' | 'today' | 'week' | 'month' | 'year'
 * @param {Date} [now]
 * @returns {Array}
 */
export function filterByDate(history, dateFilter, now = new Date()) {
    if (dateFilter === 'all' || !dateFilter) {
        return history;
    }

    const todayKey = getLocalDateString(now);
    const yearStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    yearStart.setFullYear(yearStart.getFullYear() - 1);
    let start = null;
    switch (dateFilter) {
        case 'today':
            return history.filter(item => getLocalDateString(parseTimestamp(item.timestamp)) === todayKey);
        case 'week':
            start = getNaturalDaysStart(7, now);
            break;
        case 'month':
            start = getNaturalDaysStart(30, now);
            break;
        case 'year':
            start = yearStart;
            break;
        default:
            return history;
    }

    return history.filter(item => {
        const itemDate = parseTimestamp(item.timestamp);
        if (Number.isNaN(itemDate.getTime())) return false;
        return itemDate >= start;
    });
}

/**
 * 手记条目判定：source 为 note，或卡片 category/sourceHint 标记为手记（兼容缺 source 的旧手记记录）
 */
export function isNoteRecord(item) {
    if (!item) return false;
    if (item.source === 'note') return true;
    return !item.source && Boolean(item.card && (item.card.category === 'note' || item.card.sourceHint === 'note'));
}

/**
 * 记录自身来源（旧数据缺 source 时按卡片标记推断，避免手记被当成抽取金句）
 */
export function getRecordSource(item) {
    if (isNoteRecord(item)) return 'note';
    if (item && (item.source === 'daily' || item.source === 'draw')) return item.source;
    return 'draw';
}

/**
 * 按主题筛选。'note' 只命中真正的手记来源记录，避免非手记记录因卡片带 category='note'
 * 或主题下拉/来源下拉两边都叫「手记」而出现重复/误命中；主题本身不再混入 'note' 选项。
 * @param {Array} history
 * @param {string} categoryFilter - 'all' | 主题 id | 'note'
 * @returns {Array}
 */
export function filterByCategory(history, categoryFilter) {
    if (categoryFilter === 'all' || !categoryFilter) {
        return history;
    }
    if (categoryFilter === 'note') {
        return history.filter(isNoteRecord);
    }
    return history.filter(item => !isNoteRecord(item) && getCardThemeId(item.card) === categoryFilter);
}

/**
 * 按来源筛选
 * @param {Array} history
 * @param {string} sourceFilter - 'all' | 'draw' | 'daily' | 'note'
 * @returns {Array}
 */
export function filterBySource(history, sourceFilter) {
    if (sourceFilter === 'all' || !sourceFilter) {
        return history;
    }
    return history.filter(item => getRecordSource(item) === sourceFilter);
}

/**
 * 组合筛选（日期 + 主题 + 来源）
 * @param {Array} history
 * @param {Object} filters - { date, category, source }
 * @returns {Array}
 */
export function filterHistory(history, filters = {}) {
    let result = [...history];

    if (filters.date && filters.date !== 'all') {
        result = filterByDate(result, filters.date);
    }

    if (filters.category && filters.category !== 'all') {
        result = filterByCategory(result, filters.category);
    }

    if (filters.source && filters.source !== 'all') {
        result = filterBySource(result, filters.source);
    }

    return result;
}

/**
 * 将灵修记录导出为 JSON
 * @param {Array} history
 * @returns {string}
 */
export function exportToJSON(history) {
    const exportData = {
        exportDate: new Date().toISOString(),
        totalCount: history.length,
        records: history.map((item) => ({
            ...item,
            sourceLabel: SOURCE_LABELS[getRecordSource(item)] || getRecordSource(item)
        }))
    };
    return JSON.stringify(exportData, null, 2);
}

/**
 * 下载 JSON 文件
 * @param {string} jsonString
 * @param {string} filename
 */
export function downloadJSON(jsonString, filename = '圣经金句灵修记录.json') {
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

/**
 * 生成统计信息
 * @param {Array} history
 * @returns {Object}
 */
export function generateHistoryStats(history) {
    const stats = {
        totalCount: history.length,
        byCategory: {},
        bySource: {},
        byDate: {}
    };

    history.forEach(item => {
        const card = item.card || {};

        const category = getCardThemeId(card) || 'unknown';
        stats.byCategory[category] = (stats.byCategory[category] || 0) + 1;

        const source = getRecordSource(item);
        stats.bySource[source] = (stats.bySource[source] || 0) + 1;

        const date = parseTimestamp(item.timestamp);
        if (!Number.isNaN(date.getTime())) {
            const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            stats.byDate[monthKey] = (stats.byDate[monthKey] || 0) + 1;
        }
    });

    return stats;
}

export { SOURCE_LABELS };
