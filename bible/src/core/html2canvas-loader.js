/**
 * html2canvas 按需加载 + 同源 CSS 内联克隆 + 空图防误报
 *
 * 背景：html2canvas 克隆文档时只内联 <style>，对 <link rel="stylesheet"> 只是复制标签，
 * 让隐藏 iframe 再次发 CSS 请求。断网且禁用 HTTP 缓存时这两个请求失败，出图近乎全透明。
 * 解决：出图前读取本页已加载的同源 CSS 规则文本，用 ignoreElements 在克隆阶段直接跳过
 * 外部样式表链接（不发任何 CSS 请求），再在 onclone 里往克隆文档插入内联 <style>。
 * 全程只改克隆文档，不改原页面 DOM。
 */

const SRC = './vendor/html2canvas.min.js';

let canvasLoadingPromise = null;
let cachedInlineCss = null;

function loadHtml2canvas() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (canvasLoadingPromise) return canvasLoadingPromise;

    canvasLoadingPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = new URL(SRC, document.baseURI).href;
        script.async = true;
        script.onload = () => {
            if (window.html2canvas) resolve(window.html2canvas);
            else { canvasLoadingPromise = null; reject(new Error('出图组件未就绪，请重试')); }
        };
        script.onerror = () => {
            canvasLoadingPromise = null;
            reject(new Error('出图组件加载失败，请检查网络后重试'));
        };
        document.head.appendChild(script);
    });

    return canvasLoadingPromise;
}

/**
 * 读取当前页面已加载的同源样式表 cssRules 文本（纯本地读取，不发网络请求）。
 * 若某张表 cssRules 因安全策略读不到，保留该 <link>（不放入要忽略的集合）作回退。
 */
function collectLoadedCss() {
    if (cachedInlineCss !== null) return cachedInlineCss;
    const parts = [];
    const inlineHrefs = new Set();
    for (const sheet of Array.from(document.styleSheets || [])) {
        try {
            const rules = sheet.cssRules;
            if (!rules) continue;
            let text = '';
            for (let i = 0; i < rules.length; i++) text += rules[i].cssText + '\n';
            parts.push(text);
            if (sheet.href) inlineHrefs.add(new URL(sheet.href, document.baseURI).href);
        } catch {
            // 跨域样式表跳过 cssRules 读取，不加入内联链接集合
        }
    }
    cachedInlineCss = { cssText: parts.join('\n'), inlineHrefs };
    return cachedInlineCss;
}

// 页面样式表不会动态新增外链；主题切换改的是 html[data-theme] 属性，规则本身不变。
function isStylesheetLinkToSkip(el) {
    if (!el || el.tagName !== 'LINK' || el.rel !== 'stylesheet') return false;
    const { inlineHrefs } = collectLoadedCss();
    const href = el.href || '';
    return inlineHrefs.size === 0 ? true : inlineHrefs.has(href);
}

function oncloneInlineCss(clonedDoc) {
    if (!clonedDoc) return;
    const { cssText } = collectLoadedCss();
    const style = clonedDoc.createElement('style');
    style.setAttribute('data-h2c-inline-css', '1');
    style.textContent = cssText;
    (clonedDoc.head || clonedDoc.documentElement).appendChild(style);
}

/**
 * 用 32×32 缩小画布一次 getImageData 读取全部采样像素，判断是否为全透明或纯色空图
 */
function isBlankCanvas(canvas) {
    if (!canvas || !canvas.width || !canvas.height) return true;
    try {
        const sampler = document.createElement('canvas');
        sampler.width = 32;
        sampler.height = 32;
        const ctx = sampler.getContext('2d');
        if (!ctx) return true;
        ctx.drawImage(canvas, 0, 0, 32, 32);
        const pixels = ctx.getImageData(0, 0, 32, 32).data;
        const colors = new Set();
        let opaque = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] > 24) {
                opaque++;
                colors.add(`${pixels[i] >> 4},${pixels[i + 1] >> 4},${pixels[i + 2] >> 4}`);
            }
        }
        const total = 32 * 32;
        return opaque < total * 0.02 || colors.size <= 1;
    } catch {
        return false; // 读像素受限时不误拦，只拦截能确认的空图
    }
}

/**
 * 统一出图：跳过外部 CSS 链接克隆 + 内联已加载 CSS + 空图校验
 * 覆盖单卡分享图、纪念册图片与统计报告图。
 */
export async function captureElementCanvas(element, options = {}) {
    if (!element) throw new Error('出图目标不存在');
    const html2canvas = await loadHtml2canvas();
    const canvas = await html2canvas(element, {
        scale: 2,
        backgroundColor: null,
        logging: false,
        ...options,
        ignoreElements: isStylesheetLinkToSkip,
        onclone: oncloneInlineCss
    });
    if (isBlankCanvas(canvas)) {
        throw new Error('生成的图片内容为空，请重试或改用复制文本分享');
    }
    return canvas;
}
