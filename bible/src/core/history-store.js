import { STORAGE_KEYS } from './storage-migration.js';
import { mergeHistory } from './history-import.js';

const HISTORY_KEY = STORAGE_KEYS.history;
export const HISTORY_STORAGE_KEY = HISTORY_KEY;
const WEB_LOCK_NAME = `${HISTORY_KEY}:write`;

/** Map/Set 内部键：区分数字 1 与字符串 '1'，但不改变记录里 id 的原类型 */
function keyOf(id) {
    return `${typeof id}:${String(id)}`;
}

/** 记录内容指纹（含时间、出处、答案、来源），供判断记录是否被其它页面改过 */
export function historyContentKey(item) {
    const card = (item && item.card) || {};
    return [
        item?.timestamp ?? '',
        item?.updatedAt ?? '',
        card.id ?? '',
        card.reference ?? '',
        item?.answer ?? '',
        item?.source ?? ''
    ].join('\u0000');
}

/** 无 id 旧记录的确定性 id（内容哈希 + 同内容序号，不受数组前后位置影响） */
function deriveStableId(item, ordinal) {
    const fp = historyContentKey(item);
    let h1 = 0x811c9dc5;
    for (let i = 0; i < fp.length; i++) {
        h1 = Math.imul(h1 ^ fp.charCodeAt(i), 0x01000193) >>> 0;
    }
    return `legacy-${h1.toString(36)}-${ordinal}`;
}

/**
 * 规整记录数组（纯函数，不写盘）：
 * - 唯一已有 id 原样保留（含数字类型）；
 * - 无 id 旧记录补确定性稳定 id，避开所有已存在的原始 id；
 * - 重号且内容不同的记录第 2 条起分配「原 id-dupN」派生 id（N 从 1 递增，跳过所有原始 id
 *   与已分配 id，如数据里已有真实的 -dup1 也不会撞车），跨任意次读取结果完全一致。
 */
export function normalizeHistoryList(list) {
    if (!Array.isArray(list)) return [];
    const rawKeys = new Set();
    for (const item of list) {
        if (item && typeof item === 'object' && item.id !== undefined && item.id !== null && String(item.id) !== '') {
            rawKeys.add(keyOf(item.id));
        }
    }
    const usedKeys = new Set();
    const idFingerprints = new Map();
    const contentOrdinals = new Map();
    const dupOrdinals = new Map();
    const out = [];

    for (const item of list) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const fp = historyContentKey(item);
        const hasId = item.id !== undefined && item.id !== null && String(item.id) !== '';

        if (!hasId) {
            const ordinal = contentOrdinals.get(fp) || 0;
            contentOrdinals.set(fp, ordinal + 1);
            let id = deriveStableId(item, ordinal);
            while (rawKeys.has(keyOf(id)) || usedKeys.has(keyOf(id))) {
                id += 'x';
            }
            usedKeys.add(keyOf(id));
            out.push({ ...item, id });
            continue;
        }

        const baseKey = keyOf(item.id);
        if (!usedKeys.has(baseKey)) {
            usedKeys.add(baseKey);
            idFingerprints.set(baseKey, new Set([fp]));
            out.push(item);
            continue;
        }
        const seenFps = idFingerprints.get(baseKey) || new Set();
        if (seenFps.has(fp)) continue; // 同 id 同内容的完全重复只留一条
        seenFps.add(fp);
        idFingerprints.set(baseKey, seenFps);

        let n = (dupOrdinals.get(baseKey) || 0) + 1;
        let candidate = `${item.id}-dup${n}`;
        while (rawKeys.has(keyOf(candidate)) || usedKeys.has(keyOf(candidate))) {
            n += 1;
            candidate = `${item.id}-dup${n}`;
        }
        dupOrdinals.set(baseKey, n);
        usedKeys.add(keyOf(candidate));
        out.push({ ...item, id: candidate });
    }
    return out;
}

/**
 * 严格读取存储：'empty'（key 不存在）、'ok'（合法数组）、'error'（读抛错或 JSON 损坏/非数组）。
 * 写路径遇到 'error' 必须中止，绝不能把损坏数据当成空数组覆盖掉。
 */
function readStoreState() {
    let raw;
    try {
        raw = localStorage.getItem(HISTORY_KEY);
    } catch {
        return { status: 'error', list: [] };
    }
    if (raw === null) return { status: 'empty', list: [] };
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return { status: 'error', list: [] };
        return { status: 'ok', list: normalizeHistoryList(parsed) };
    } catch {
        return { status: 'error', list: [] };
    }
}

export function loadHistory() {
    return readStoreState().list;
}

function writeList(list) {
    const json = JSON.stringify(list);
    try {
        localStorage.setItem(HISTORY_KEY, json);
        return localStorage.getItem(HISTORY_KEY) === json;
    } catch {
        return false;
    }
}

export function saveHistory(history) {
    if (readStoreState().status === 'error') return false;
    return writeList(normalizeHistoryList(history));
}

/**
 * 临界区内实际的 read-modify-write（只在锁内或唯一的同步调用栈里执行一次）：
 * 每次重新读取最新存储 → mutator 计算新列表 → 写盘 → 回读确认成功。
 * mutator 返回 { history, result } 表示要写入，或 { skip: true, result } 表示无需写入。
 */
function commitMutation(mutator) {
    const store = readStoreState();
    if (store.status === 'error') {
        return { ok: false, history: [], result: undefined, reason: 'unreadable' };
    }
    const current = store.list;
    let plan;
    try {
        plan = mutator(current);
    } catch {
        return { ok: false, history: current, result: undefined, reason: 'mutator' };
    }
    if (!plan) return { ok: false, history: current, result: undefined, reason: 'mutator' };
    if (plan.skip) return { ok: true, history: current, result: plan.result };
    const next = normalizeHistoryList(plan.history || []);
    if (!writeList(next)) {
        return { ok: false, history: current, result: undefined, reason: 'write-failed' };
    }
    return { ok: true, history: next, result: plan.result };
}

/**
 * 事务式修改灵修历史（返回 Promise，页面 async/await）：
 * - 真实 read-modify-write 全程放在 navigator.locks 排他锁内跨标签页串行执行；
 *   （不能只靠同步 localStorage 写完回读：浏览器各标签页进程有内存缓存，并发写会互相覆盖丢数据）
 * - 写入前重新读取最新存储、写后回读确认；存储读取抛错或 JSON 损坏时返回 ok=false 拒绝覆盖；
 * - 无 navigator.locks（如 file://）时直接执行同一个 commitMutation 逻辑，无异步后台队列。
 */
export function mutateHistory(mutator) {
    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
        return navigator.locks.request(WEB_LOCK_NAME, { mode: 'exclusive' }, () => commitMutation(mutator))
            .catch(() => ({ ok: false, history: loadHistory(), result: undefined, reason: 'lock-error' }));
    }
    return Promise.resolve(commitMutation(mutator));
}

/**
 * 导入合并：复用 history-import.js 的 mergeHistory（remapConflictingIds=true），
 * 在 mutateHistory 锁内重读最新记录合并；相同备份反复导入幂等，同 ID 不同内容不覆盖。
 */
export async function importMergeHistory(importedRecords) {
    const list = Array.isArray(importedRecords) ? importedRecords : [];
    const res = await mutateHistory((current) => {
        const merged = mergeHistory(current, list, { remapConflictingIds: true });
        if (!merged.added) return { skip: true, result: merged };
        return { history: merged.history, result: merged };
    });
    if (!res.ok) {
        return { ok: false, history: res.history, added: 0, skipped: list.length };
    }
    const r = res.result || { added: 0, skipped: 0 };
    return { ok: true, history: res.history, added: r.added, skipped: r.skipped };
}
