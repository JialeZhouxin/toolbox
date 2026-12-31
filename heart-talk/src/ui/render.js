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
    const { history, historyList, limit = 10 } = options;
    historyList.replaceChildren();

    if (!history.length) return;

    const fragment = document.createDocumentFragment();
    history.slice(0, limit).forEach((item) => {
        const wrapper = createElement('div', 'history-item');
        wrapper.appendChild(createElement('div', 'timestamp', item.timestamp));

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
