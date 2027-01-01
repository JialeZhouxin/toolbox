/**
 * html2canvas 按需加载
 *
 * 这个库 198KB，只有「生成分享图 / 导出纪念册 / 导出统计报告」三处用到。
 * 之前挂在 <head> 里同步加载，等于让每次打开页面都为不常用功能付首屏成本。
 * 改成首次真正要出图时才插入 <script>。
 */

const SRC = './vendor/html2canvas.min.js';

let canvasLoadingPromise = null;

/**
 * 取得 html2canvas 构造函数
 * @returns {Promise<Function>}
 */
export function loadHtml2canvas() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (canvasLoadingPromise) return canvasLoadingPromise;

    canvasLoadingPromise = new Promise((resolve, reject) => {
        // 相对 index.html 解析，src/ 下的模块不能直接拼相对路径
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
