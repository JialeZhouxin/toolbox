import { cards as CARD_BANK } from '../data/cards.js';

const HISTORY_KEY = 'heartTalkHistory';
const BACKUP_APP = 'heart-talk';
const BACKUP_VERSION = 1;
const NO_TIME_LABEL = '早期记录（时间未记录）';

export function loadHistory() {
    try {
        const raw = localStorage.getItem(HISTORY_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

export function saveHistory(history) {
    try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
        return true;
    } catch {
        return false;
    }
}

export function clearHistoryStore() {
    try {
        localStorage.removeItem(HISTORY_KEY);
        return true;
    } catch {
        return false;
    }
}

/** Lightweight full backup JSON text. */
export function serializeHistoryBackup(history) {
    return JSON.stringify(
        {
            app: 'heart-talk',
            version: 1,
            exportedAt: new Date().toISOString(),
            records: history
        },
        null,
        2
    );
}

function isRecordObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

function validateRecord(item, index) {
    if (!isRecordObject(item)) {
        throw new Error(`备份第 ${index + 1} 条记录格式不正确，已取消导入。`);
    }
    const card = item.card;
    if (!isRecordObject(card) || card.reference !== undefined || card.text !== undefined) {
        throw new Error(`备份第 ${index + 1} 条记录不是心语卡牌记录（可能来自圣经或其他工具），已取消导入。`);
    }
    const numId = Number(card.id);
    if (!Number.isInteger(numId) || numId < 1 || String(card.id).trim() === '') {
        throw new Error(`备份第 ${index + 1} 条记录的卡片编号无效，已取消导入。`);
    }
    const realCard = CARD_BANK.find((c) => c.id === numId);
    if (!realCard) {
        throw new Error(`备份第 ${index + 1} 条的卡片编号（${numId}）不在心语卡库中，已取消导入。`);
    }
    // 场景与难度必须与卡库中该编号的真实身份一致（拒绝错配场景或其他工具的 card）
    if (card.category !== realCard.category) {
        throw new Error(`备份第 ${index + 1} 条的卡片场景与编号不符，已取消导入。`);
    }
    if (card.level !== undefined && Number(card.level) !== realCard.level) {
        throw new Error(`备份第 ${index + 1} 条的卡片层次与编号不符，已取消导入。`);
    }
    if (typeof card.question !== 'string' || !card.question.trim()) {
        throw new Error(`备份第 ${index + 1} 条记录缺少题目文字，已取消导入。`);
    }
    if (typeof item.answer !== 'string' || !item.answer.trim()) {
        throw new Error(`备份第 ${index + 1} 条记录的回答为空或格式不正确，已取消导入。`);
    }
    if (item.timestamp !== undefined && item.timestamp !== null && typeof item.timestamp !== 'string') {
        throw new Error(`备份第 ${index + 1} 条记录的时间格式不正确，已取消导入。`);
    }
    // 保留旧题面原文（兼容第三阶段校订前的题面）与原始字段；时间缺失给固定占位以保证幂等
    const cleanCard = { ...card, id: realCard.id };
    delete cleanCard.reference;
    delete cleanCard.text;
    return {
        id: item.id !== undefined && item.id !== null ? item.id : null,
        timestamp: typeof item.timestamp === 'string' && item.timestamp.trim() ? item.timestamp : NO_TIME_LABEL,
        card: cleanCard,
        answer: item.answer
    };
}

/** Strictly parse a JSON history backup; throws on any invalid record. */
export function parseHistoryBackup(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('文件不是有效的 JSON，请选择从心语卡牌导出的备份文件。');
    }
    let list = null;
    if (Array.isArray(data)) {
        // 旧版纯数组备份：逐条严格校验卡片身份
        list = data;
    } else if (isRecordObject(data)) {
        if (data.app === 'bible' || data.source === 'bible' || ('exportDate' in data && 'totalCount' in data && data.app !== BACKUP_APP)) {
            throw new Error('这是其他工具（如圣经金句）的备份，不能导入心语卡牌。');
        }
        if (data.app !== BACKUP_APP) {
            throw new Error('备份不是心语卡牌导出的文件（来源标识不符），已取消导入。');
        }
        if (data.version !== BACKUP_VERSION) {
            throw new Error('备份版本不受支持，请选择本版本导出的备份文件。');
        }
        if (!Array.isArray(data.records)) {
            throw new Error('备份中缺少有效的历史记录列表，已取消导入。');
        }
        list = data.records;
    }
    if (!list) {
        throw new Error('备份格式不正确，未找到历史记录列表，已取消导入。');
    }
    if (list.length > 50000) {
        throw new Error('备份记录数量异常，已取消导入。');
    }
    const out = [];
    for (let i = 0; i < list.length; i++) {
        const rec = validateRecord(list[i], i);
        if (rec.id === null) rec.id = `legacy-import-${i + 1}`;
        out.push(rec);
    }
    return out;
}

function recordFingerprint(item) {
    return JSON.stringify([
        item.card?.id ?? null,
        item.card?.category ?? '',
        item.timestamp || '',
        item.answer || ''
    ]);
}

/**
 * Merge incoming backup records into existing history:
 * - idempotent: importing the same backup again adds 0 records;
 * - never overwrites different existing answers (same id with different content gets a fresh id);
 * - deduplicates identical records inside the backup file itself as well.
 */
export function mergeHistoryRecords(existing, incoming) {
    const base = Array.isArray(existing) ? existing.slice() : [];
    const seenFingerprints = new Set(base.map(recordFingerprint));
    // 兼容此前无时间记录已按导入时刻写入本地的情况：同一卡同一回答的补录不会重复进
    const contentKey = (r) => JSON.stringify([r.card?.id ?? null, r.card?.category ?? '', r.answer || '']);
    const seenContent = new Set(base.map(contentKey));
    const usedIds = new Set(base.map((r) => r?.id).filter((id) => id !== null && id !== undefined));
    const toAdd = [];
    let skipped = 0;
    let salt = 0;

    for (const rec of incoming) {
        const fp = recordFingerprint(rec);
        if (seenFingerprints.has(fp) || (rec.timestamp === NO_TIME_LABEL && seenContent.has(contentKey(rec)))) {
            skipped++;
            continue;
        }
        seenFingerprints.add(fp);
        seenContent.add(contentKey(rec));
        let nextId = rec.id;
        if (usedIds.has(nextId)) {
            salt++;
            nextId = `imp-${Date.now()}-${salt}`;
            while (usedIds.has(nextId)) {
                salt++;
                nextId = `imp-${Date.now()}-${salt}`;
            }
        }
        usedIds.add(nextId);
        // 时间戳沿用 validateRecord 归一化后的值（缺失时为固定 NO_TIME_LABEL），
        // 保证落盘值与下次导入计算指纹的输入完全一致，重复导入幂等。
        toAdd.push({
            id: nextId,
            timestamp: rec.timestamp || NO_TIME_LABEL,
            card: { ...rec.card },
            answer: rec.answer
        });
    }

    return {
        merged: [...base, ...toAdd],
        added: toAdd.length,
        skipped
    };
}
