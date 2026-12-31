/**
 * 今日经文 UI 渲染
 *
 * 与主题抽取共用同一套单阅读区排版：经文原文 + 出处 + 紧邻的操作按钮。
 * 连续天数与最近 7 天记录作为轻量辅助信息显示在上方。
 *
 * 「今天已写感受」按当天是否有 daily 来源记录判断，不再比对具体出处
 * （今日经文每次打开都会重新随机，出处不固定）。
 */

import { isTodayVerseAnswered } from '../core/daily-verse-service.js';
import { getLocalDateString, parseTimestamp } from '../core/date-utils.js';
import { stripEditorialNotes } from '../core/verse-text.js';
import { createReadAloudButton } from './voice-render.js';

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

function renderMiniCalendar(history, days = 7) {
    const stamps = new Set(
        history.map((item) => {
            const d = parseTimestamp(item.timestamp);
            if (Number.isNaN(d.getTime())) return null;
            return getLocalDateString(d);
        }).filter(Boolean)
    );

    let html = '';
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = getLocalDateString(d);
        const done = stamps.has(key);
        const isToday = i === 0;
        const cls = ['mini-day', done ? 'completed' : '', isToday ? 'today' : ''].filter(Boolean).join(' ');
        html += `
            <div class="${cls}" title="${key} ${done ? '已记录' : '未记录'}">
                <span class="mini-day-label">${WEEKDAY_NAMES[d.getDay()]}</span>
                <span class="mini-day-dot"></span>
            </div>
        `;
    }
    return html;
}

function escapeHtml(text) {
    return String(text == null ? '' : text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * 渲染今日经文阅读区
 * @param {Object} params
 */
export function renderTodayVerse({
    container,
    verse,
    history = [],
    streak = 0,
    isReading = false,
    readAloudDisabled = false,
    onAnswer,
    onNext,
    onContext,
    onShare,
    onReadAloud
}) {
    if (!container) return;

    if (!verse) {
        container.innerHTML = '<p class="empty-state">暂时取不到今日经文</p>';
        return;
    }

    const answered = isTodayVerseAnswered(history);
    const metaParts = [];
    if (streak > 0) metaParts.push(`连续打卡 ${streak} 天`);
    if (answered) metaParts.push('今天已写下感受');
    const metaHtml = metaParts.length
        ? `<div class="verse-meta">${metaParts.map((part) => `<span class="verse-meta-item">${escapeHtml(part)}</span>`).join('')}</div>`
        : '';
    const calendarHtml = history.length
        ? `<div class="mini-calendar" role="group" aria-label="最近 7 天记录">${renderMiniCalendar(history)}</div>`
        : '';
    const metaRowHtml = metaHtml || calendarHtml
        ? `<div class="verse-meta-row">${metaHtml}${calendarHtml}</div>`
        : '';

    container.innerHTML = `
        <div class="verse-reader">
            ${metaRowHtml}
            <div class="verse-body">${escapeHtml(stripEditorialNotes(verse.text))}</div>
            <div class="verse-ref">${escapeHtml(verse.reference || '')}</div>
            <div class="verse-actions">
                <button class="btn" type="button" data-action="answer">写下感受</button>
                <button class="text-btn" type="button" data-action="next">换一句</button>
                <button class="text-btn" type="button" data-action="context">查看上下文</button>
                <button class="text-btn" type="button" data-action="share">分享</button>
            </div>
        </div>
    `;

    const actionsEl = container.querySelector('.verse-actions');
    if (actionsEl && onReadAloud && !readAloudDisabled) {
        actionsEl.appendChild(createReadAloudButton({
            onClick: onReadAloud,
            isActive: isReading,
            disabled: false
        }));
    }

    const handlers = { answer: onAnswer, next: onNext, context: onContext, share: onShare };
    container.querySelectorAll('[data-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const handler = handlers[btn.dataset.action];
            if (handler) handler();
        });
    });
}
