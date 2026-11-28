// 前端可见文案中文校验 —— 运行：node scripts/check-ui-chinese.js [工具目录...]
//
// 默认检查 heart-talk 与 bible 两个有独立 src/ 模块图的工具；传目录名可只查其一，
// 例如 `node scripts/check-ui-chinese.js bible`。
// 单文件工具（brain-teaser 等）没有 src/，不在本脚本范围内。
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

/** 每个工具要检查的文件，相对工具目录。app.bundle.js 存在时一并检查。 */
const TOOL_FILES = ['index.html', 'src/main.js', 'src/ui/render.js', 'src/app.bundle.js'];

function read(filePath) {
    return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
}

function hasAsciiWord(text) {
    return /[A-Za-z]{2,}/.test(text);
}

function cleanText(text) {
    return text.replace(/\s+/g, ' ').trim();
}

function extractHtmlVisibleTexts(html) {
    const htmlWithoutScript = html
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '');
    const values = [];
    const textMatches = htmlWithoutScript.matchAll(/>([^<]+)</g);
    for (const match of textMatches) {
        const value = cleanText(match[1]);
        if (value) values.push(value);
    }

    const placeholderMatches = html.matchAll(/placeholder="([^"]+)"/g);
    for (const match of placeholderMatches) {
        const value = cleanText(match[1]);
        if (value) values.push(value);
    }

    return values;
}

function extractUiStringsFromJs(js) {
    const values = [];

    const directPatterns = [
        /alert\((['"`])([\s\S]*?)\1\)/g,
        /confirm\((['"`])([\s\S]*?)\1\)/g,
        /textContent\s*=\s*(['"`])([\s\S]*?)\1/g,
        /placeholder\s*=\s*(['"`])([\s\S]*?)\1/g
    ];

    for (const pattern of directPatterns) {
        for (const match of js.matchAll(pattern)) {
            const value = cleanText(match[2]);
            if (value) values.push(value);
        }
    }

    // 关键分享文案
    const shareText = js.match(/const text = `([\s\S]*?)`;/);
    if (shareText && shareText[1]) {
        values.push(cleanText(shareText[1]));
    }

    return values;
}

function validateChineseOnly(strings, fileLabel) {
    const errors = [];

    strings.forEach((value, index) => {
        const normalized = value.replace(/\$\{[\s\S]*?\}/g, '').trim();
        if (!normalized) return;

        // 跳过非展示类字符串的明显模式
        if (/^(\.\/|https?:|file:|zh-CN|all|module)$/.test(normalized)) return;
        if (hasAsciiWord(normalized)) {
            errors.push({
                file: fileLabel,
                index: index + 1,
                value: normalized
            });
        }
    });

    return errors;
}

function checkTool(tool) {
    const dir = path.join(root, tool);
    const errors = [];

    for (const rel of TOOL_FILES) {
        const filePath = path.join(dir, rel);
        if (!fs.existsSync(filePath)) continue;
        const text = read(filePath);
        const strings = rel.endsWith('.html')
            ? extractHtmlVisibleTexts(text)
            : extractUiStringsFromJs(text);
        errors.push(...validateChineseOnly(strings, `${tool}/${rel}`));
    }

    return errors;
}

function main() {
    const tools = process.argv.slice(2).length
        ? process.argv.slice(2)
        : ['heart-talk', 'bible'];

    const errors = tools.flatMap(checkTool);

    if (!errors.length) {
        console.log(`PASS: 前端可见文案中文校验通过（${tools.join(', ')}）。`);
        process.exit(0);
    }

    console.error('FAIL: 检测到可能的英文可见文案。');
    errors.forEach((item) => {
        console.error(`[${item.file}] #${item.index}: ${item.value}`);
    });
    process.exit(1);
}

main();
