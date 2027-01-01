/**
 * 经文主题服务
 * 提供主题 id 解析、按主题筛选、按主题无放回随机抽取
 */

import { categories } from '../data/cards.js';
import { stripEditorialNotes } from './verse-text.js';

/**
 * 取一张卡的主题 id（英文，如 'comfort'）
 *
 * 卡的 `category` 字段是中文名（如「安慰」），仅供显示；而所有查找表
 * ——categories[].id、CSS 类名、data-category、筛选下拉、统计配色——
 * 用的都是英文 id。这两套命名混用是本项目出错最多的地方，统一从这里取值。
 *
 * @param {Object} card
 * @returns {string} 主题 id；取不到时返回 ''
 */
export function getCardThemeId(card) {
    if (!card) return '';
    if (card.categoryEn) return card.categoryEn;
    // 手记不属于 7 个主题，用单独的 id，供筛选/统计识别
    if (card.category === 'note') return 'note';
    // 回退：老数据可能只存了中文名，反查 categories 得到 id
    const match = categories.find((c) => c.name === card.category);
    return match ? match.id : '';
}

/**
 * 按主题筛选经文
 * @param {Array} cards - 经文数组
 * @param {string} category - 主题 id（'comfort'），'all' 或空表示全部
 * @returns {Array} 筛选后的经文数组
 */
export function filterCards(cards, category) {
    if (category === 'all' || !category) return cards;
    return cards.filter((card) => getCardThemeId(card) === category);
}

/**
 * 归一化经文文本用于「同文」判重：去掉编者注〔…〕、标点与空白，不改原文。
 * 用于识别同一节经文的不同出处版本（如诗篇 60:12 与 108:13）或标点差异。
 */
export function normalizeVerseText(text) {
    return stripEditorialNotes(text || '').replace(/[\s\p{P}\p{S}]/gu, '');
}

/**
 * 按「去编者注与标点后的同文」去重，保留原始经文对象（原文、出处均不动）。
 * 每组同文随机由其中一条代表本轮出场，让不同出处在多轮中都有机会出现。
 */
function dedupeByVerseText(cards, random) {
    const groups = new Map();
    for (const card of cards) {
        const key = normalizeVerseText(card.text) || `ref:${card.reference || card.id}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(card);
    }
    const representatives = [];
    for (const group of groups.values()) {
        representatives.push(group[Math.floor(random() * group.length)]);
    }
    // Fisher-Yates 洗牌
    for (let i = representatives.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [representatives[i], representatives[j]] = [representatives[j], representatives[i]];
    }
    return representatives;
}

// 每个主题各自一条无放回抽卡队列（会话内存，不写入存储）
const themeQueues = new Map();

function buildThemeQueue(cards, lastTextKey, random) {
    const queue = dedupeByVerseText(cards, random);
    // 换轮相邻不同：若新轮第一张与上一轮最后一张同文，换到后面
    if (queue.length > 1 && lastTextKey && normalizeVerseText(queue[queue.length - 1].text) === lastTextKey) {
        const swapIndex = queue.findIndex((card) => normalizeVerseText(card.text) !== lastTextKey);
        if (swapIndex >= 0) {
            [queue[queue.length - 1], queue[swapIndex]] = [queue[swapIndex], queue[queue.length - 1]];
        }
    }
    return queue;
}

/**
 * 随机抽取一节经文：按主题维护无放回队列，本轮同文只出一次，换轮相邻不同。
 * 只改抽卡顺序，不修改经文原文、出处，也不触碰任何历史数据。
 *
 * @param {Array} cards - 候选经文池（通常已按主题筛选）
 * @param {string} [themeKey] - 队列所属主题 id（默认取 'all'）
 * @returns {Object|null} 随机选中的经文
 */
export function drawRandomCard(cards, themeKey = 'all', random = Math.random) {
    if (!cards || !cards.length) return null;

    const key = themeKey || 'all';
    const signature = cards.map((card) => card.id).join(',');
    let entry = themeQueues.get(key);
    if (!entry || entry.signature !== signature) {
        entry = { queue: buildThemeQueue(cards, null, random), signature, lastTextKey: null };
    }

    if (!entry.queue.length) {
        entry.queue = buildThemeQueue(cards, entry.lastTextKey, random);
    }

    const card = entry.queue.pop();
    entry.lastTextKey = normalizeVerseText(card.text);
    themeQueues.set(key, entry);
    return card;
}

/**
 * 清空抽卡队列（供测试或重置使用）
 */
export function resetDrawQueues() {
    themeQueues.clear();
}
