function createElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

export function renderCard({ currentCard, categoryNames, levelNames, progress, elements }) {
    const {
        cardContainer,
        cardContent,
        cardCategory,
        cardLevel,
        cardQuestion,
        drawBtn,
        saveBtn,
        shareBtn
    } = elements;

    if (!currentCard) {
        cardContainer.hidden = true;
        cardContent.hidden = true;
        saveBtn.hidden = true;
        shareBtn.hidden = true;
        if (drawBtn) {
            drawBtn.textContent = '抽一张心语卡';
            drawBtn.classList.add('draw-card-btn');
        }
        return;
    }

    cardContainer.hidden = false;
    cardContent.hidden = false;
    cardCategory.textContent = categoryNames[currentCard.category] || currentCard.category;
    cardLevel.textContent = levelNames[String(currentCard.level)] || `第${currentCard.level}级`;
    cardQuestion.textContent = currentCard.question;
    saveBtn.hidden = false;
    shareBtn.hidden = false;
    if (drawBtn) {
        drawBtn.textContent = '再抽一张';
        drawBtn.classList.remove('draw-card-btn');
    }

    renderProgress(progress, elements);
}

export function renderProgress(progress, elements) {
    const node = elements.cardProgress;
    if (!node) return;

    if (!progress) {
        node.textContent = '';
        return;
    }

    node.textContent = `本轮第 ${progress.drawn} / ${progress.total} 张`;
}

export function renderHistory(options) {
    const { history, historyList, categoryNames = {}, limit = 10 } = options;
    historyList.replaceChildren();

    if (!history.length) return;

    const fragment = document.createDocumentFragment();
    history.slice(0, limit).forEach((item) => {
        const wrapper = createElement('div', 'history-item');
        const metaLine = createElement('div', 'timestamp');
        metaLine.appendChild(createElement('span', '', item.timestamp));
        if (item.card) {
            const categoryLabel = categoryNames[item.card.category] || item.card.category || '';
        const sceneTag = categoryLabel ? `场景：${categoryLabel}` : '';
            const idLabel = item.card.id !== undefined ? ` #${item.card.id}` : '';
            metaLine.appendChild(createElement('span', 'history-card-tag', `${sceneTag}${idLabel}`));
        }
        wrapper.appendChild(metaLine);

        wrapper.appendChild(createElement('div', 'question', item.card.question));
        wrapper.appendChild(createElement('div', 'answer', item.answer));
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
 * 渲染「同题但属于另一张卡（不同场景或不同 id）」的旧记录，只读折叠展示，绝不并入当前卡或分享。
 */
export function renderRelatedHistory(container, entries, categoryNames = {}) {
    if (!container) return;
    container.replaceChildren();
    if (!entries || !entries.length) {
        container.hidden = true;
        return;
    }
    container.hidden = false;
    const details = createElement('details', 'related-history');
    details.appendChild(createElement(
        'summary',
        '',
        `同题还有 ${entries.length} 条其他场景/卡片的记录（仅查阅，不并入本卡）`
    ));
    for (const item of entries) {
        const card = item.card || {};
        const row = createElement('div', 'related-history-item');
        const catLabel = categoryNames[card.category] || card.category || '';
        row.appendChild(createElement('div', 'timestamp', `场景：${catLabel || '未知'}${card.id !== undefined ? ` #${card.id}` : ''} · ${item.timestamp}`));
        row.appendChild(createElement('p', '', item.answer));
        details.appendChild(row);
    }
    container.appendChild(details);
}
