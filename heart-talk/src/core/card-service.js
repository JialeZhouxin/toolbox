export function filterCards(cards, category, level) {
    return cards.filter((card) => {
        const categoryMatched = category === 'all' || card.category === category;
        const levelMatched = level === 'all' || String(card.level) === String(level);
        return categoryMatched && levelMatched;
    });
}

/** Fisher-Yates。random 可注入，便于自检。 */
export function shuffle(items, random = Math.random) {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * 同一轮内不重复出同文本。
 *
 * 卡库里 7 组题干逐字相同（同一句话在情侣/朋友/家庭/自我场景都成立），
 * 抽卡时若不去重，一场对话里可能连抽两条一样的题。先洗牌再去重，
 * 这样每组重复题每轮由哪一张代表是随机的。
 */
export function dedupeByQuestion(cards) {
    const seen = new Set();
    return cards.filter((card) => {
        if (seen.has(card.question)) return false;
        seen.add(card.question);
        return true;
    });
}

/**
 * 同场景（类别）内相同题面归为一组：同组固定取第一张为代表卡来抽，
 * 避免 78/85 这类同场景同题卡重复出现，也避免 65(朋友) 与 78/85(自我)
 * 被混为一谈。代表卡固定不变，保证跨筛选（如 self|2 与 all|all）抽到的
 * 是同一代表卡，历史回读一致。跨场景仍各自保留，保证各筛选题量独立。
 */
export function pickRepresentatives(cards) {
    const seen = new Map();
    for (const card of cards) {
        const key = `${card.category}\u0000${card.question}`;
        if (!seen.has(key)) seen.set(key, card);
    }
    return [...seen.values()];
}

/**
 * 精确匹配同一张卡：id 稳定不变，只看 id 与兼容的场景（category），
 * 不要求题面文字完全相同 —— 第三阶段校订过文案的卡仍能回读旧记录，
 * 更新时也保留该记录原有的 card 与题面文字。
 */
export function isSameCard(a, b) {
    if (!a || !b || a.id === undefined || a.id === null || a.id !== b.id) return false;
    return !a.category || !b.category || a.category === b.category;
}

/**
 * 保存框回读/更新用的记录：
 * 1. 优先精确 id 记录（如 78 自己已有记录）；
 * 2. 精确记录不存在时，回读同场景、同难度、同题面的旧记录（如只有 85 旧答时抽到代表卡 78），
 *    更新时直接改这一条原记录。绝不跨场景或跨难度借用回答。
 */
export function findEditableHistoryForCard(history, card) {
    if (!card || !Array.isArray(history)) return null;
    const exact = history.find((entry) => entry && isSameCard(entry.card, card));
    if (exact) return exact;

    const question = String(card.question || '').trim();
    if (!question) return null;
    return history.find((entry) => {
        const c = entry && entry.card;
        if (!c || String(c.question || '').trim() !== question) return false;
        if (c.category && card.category && c.category !== card.category) return false;
        if (c.level !== undefined && card.level !== undefined && String(c.level) !== String(card.level)) return false;
        return true;
    }) || null;
}

/**
 * 同题但未在编辑框中的其它记录（含同场景另一 id、跨场景同题），仅供只读查阅。
 * excludeEntry 传当前已在编辑框回读的那条记录，避免重复列出。
 */
export function findRelatedHistoryEntries(history, card, excludeEntry = null) {
    if (!card || !Array.isArray(history)) return [];
    const question = String(card.question || '').trim();
    if (!question) return [];
    return history.filter((entry) =>
        entry && entry !== excludeEntry && entry.card &&
        String(entry.card.question || '').trim() === question &&
        !isSameCard(entry.card, card)
    );
}

/**
 * 抽卡队列：一轮内不出重复题，抽空后彻底重建新轮。
 * 同一轮内优先取 excludeIds（其它筛选本轮已抽过）之外的卡；若本轮剩余都抽过，
 * 仍只从本轮剩余队列里取一张移除，绝不把旧元素塞回队列，保证 drawn 不超过 total 且同轮不重题。
 */
export function createDeck(random = Math.random) {
    const queues = new Map();

    function buildEntry(cards, lastQuestion) {
        const unique = dedupeByQuestion(shuffle(cards, random));
        // 换轮时避免第一张与上一轮最后一张同题
        if (unique.length > 1 && lastQuestion && unique[unique.length - 1].question === lastQuestion) {
            for (let i = unique.length - 2; i >= 0; i--) {
                if (unique[i].question !== lastQuestion) {
                    const [replacement] = unique.splice(i, 1);
                    unique.push(replacement);
                    break;
                }
            }
        }
        return {
            queue: unique,
            signature: poolSignature(cards),
            total: unique.length,
            lastQuestion: lastQuestion || null
        };
    }

    function poolSignature(cards) {
        return cards.map((card) => card.id).join(',');
    }

    return {
        draw(cards, key, excludeIds = new Set()) {
            if (!cards.length) return null;
            const excluded = excludeIds instanceof Set ? excludeIds : new Set(excludeIds);
            const signature = poolSignature(cards);

            let entry = queues.get(key);
            let restarted = false;
            if (!entry || entry.signature !== signature || !entry.queue.length) {
                restarted = Boolean(entry && !entry.queue.length);
                entry = buildEntry(cards, entry ? entry.lastQuestion : null);
            }

            let card;
            if (restarted) {
                // 重开新轮：队列尾已避开上一轮末题题面，直接取队尾，不受 excludeIds（其它筛选本轮抽过）干扰
                card = entry.queue.pop();
            } else {
                // 本轮内：优先取未在其它筛选展示过的卡；没有则从本轮剩余直接取
                let index = -1;
                for (let i = entry.queue.length - 1; i >= 0; i--) {
                    if (!excluded.has(entry.queue[i].id)) {
                        index = i;
                        break;
                    }
                }
                if (index === -1) index = entry.queue.length - 1;
                [card] = entry.queue.splice(index, 1);
            }
            entry.lastQuestion = card.question;
            queues.set(key, entry);

            return {
                card,
                restarted,
                drawn: entry.total - entry.queue.length,
                total: entry.total
            };
        }
    };
}
