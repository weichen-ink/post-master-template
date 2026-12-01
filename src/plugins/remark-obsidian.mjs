import { visit } from 'unist-util-visit';
import path from 'path';
import fs from 'fs';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import sizeOf from 'image-size';
import { slug as githubSlug } from 'github-slugger';
import { resolveAssetPath } from '../utils/file-resolver';
import { getContentUrlFromPath, stripComments } from '../utils/path-utils';
import { applyUrlReplacements, parseImageAlt } from '../utils/url-replacer';

// 转义拼入 HTML 文本/属性的用户来源字符串
function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// 嵌入内容不递归跑完整 remarkObsidian（防循环嵌入），
// 将其中的 wiki 语法降级为纯文本（alias 或文件名），避免输出字面量 [[ / ![[
function downgradeWikiSyntax(markdown) {
    return markdown.replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target, alias) => {
        if (alias) return alias.trim();
        const base = target.split('#')[0].trim();
        if (!base) return target.replace(/^#/, '').trim();
        return base.split('/').pop();
    });
}

// --------------------------------------------------------------------
// Softbreak AST Helper: 将段落中的 \n 转换为 AST break (<br>) 节点
// --------------------------------------------------------------------
function processParagraphSoftBreaks(tree) {
    visit(tree, 'paragraph', (node) => {
        if (!node.children || node.children.length === 0) return;
        const newChildren = [];
        for (const child of node.children) {
            if (child.type === 'text' && child.value.includes('\n')) {
                const lines = child.value.split('\n');
                for (let i = 0; i < lines.length; i++) {
                    if (i > 0) {
                        newChildren.push({ type: 'break' });
                    }
                    if (lines[i]) {
                        newChildren.push({ type: 'text', value: lines[i] });
                    }
                }
            } else {
                newChildren.push(child);
            }
        }
        node.children = newChildren;
    });
}

// Lazy-init: 将 markdown 转为 HTML 的处理器（复用单例）
let _processor = null;
function mdToHtml(markdown) {
    if (!_processor) {
        _processor = unified()
            .use(remarkParse)
            .use(remarkGfm)
            .use(() => (tree) => processParagraphSoftBreaks(tree))
            .use(remarkRehype, { allowDangerousHtml: true })
            .use(rehypeRaw)
            .use(rehypeStringify, { allowDangerousHtml: true });
    }
    return String(_processor.processSync(downgradeWikiSyntax(stripComments(markdown))));
}

// --------------------------------------------------------------------
// Transclusion Helper: 提取 markdown 中某个 heading 下的内容
// --------------------------------------------------------------------

/**
 * 从 markdown 文本中提取指定 heading 下的内容（到下一个同级/更高级标题为止）
 * @param {string} markdown - 原始 markdown 文本（去除 frontmatter 后）
 * @param {string} headingText - 要查找的标题文本
 * @returns {string|null} - 提取的内容，或 null 表示未找到
 */
function extractSection(markdown, headingText) {
    const lines = markdown.split('\n');
    const normalizedTarget = headingText.toLowerCase().trim();
    let capturing = false;
    let captureLevel = 0;
    // 代码围栏内的 "# xxx" 是代码不是标题，需跟踪围栏开闭状态
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;
    const result = [];

    for (const line of lines) {
        const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})/);
        if (fenceMatch) {
            const marker = fenceMatch[1];
            if (!inFence) {
                inFence = true;
                fenceChar = marker[0];
                fenceLen = marker.length;
            } else if (marker[0] === fenceChar && marker.length >= fenceLen && /^ {0,3}(?:`{3,}|~{3,})\s*$/.test(line)) {
                inFence = false;
            }
            if (capturing) result.push(line);
            continue;
        }

        const headingMatch = inFence ? null : line.match(/^(#{1,6})\s+(.+)$/);

        if (headingMatch) {
            const level = headingMatch[1].length;
            const text = headingMatch[2].trim().toLowerCase();

            if (capturing) {
                // 遇到同级或更高级标题，停止
                if (level <= captureLevel) break;
            }

            if (!capturing && text === normalizedTarget) {
                capturing = true;
                captureLevel = level;
                // 不包含标题本身，只取内容
                continue;
            }
        }

        if (capturing) {
            result.push(line);
        }
    }

    if (!capturing) return null;

    // 移除首尾空行
    const content = result.join('\n').trim();
    return content || null;
}

/**
 * 去除 markdown frontmatter
 */
function stripFrontmatter(markdown) {
    const match = markdown.match(/^---\s*\n[\s\S]*?\n---\s*\n/);
    return match ? markdown.slice(match[0].length) : markdown;
}

const transclusionFileCache = new Map();

function getTransclusionCacheEntry(absolutePath) {
    const stat = fs.statSync(absolutePath);
    const cached = transclusionFileCache.get(absolutePath);

    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        return cached;
    }

    const raw = fs.readFileSync(absolutePath, 'utf-8');
    const mdContent = stripFrontmatter(raw);
    const entry = {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        mdContent,
        fullContent: mdContent.trim(),
        sections: new Map()
    };
    transclusionFileCache.set(absolutePath, entry);
    return entry;
}

function getTransclusionMarkdown(absolutePath, headingText) {
    const entry = getTransclusionCacheEntry(absolutePath);

    if (!headingText) {
        return entry.fullContent;
    }

    const sectionKey = headingText.toLowerCase().trim();
    if (!entry.sections.has(sectionKey)) {
        entry.sections.set(sectionKey, extractSection(entry.mdContent, headingText));
    }
    return entry.sections.get(sectionKey);
}

const CALLOUT_ICONS = {
    note: '✏️',
    abstract: '📋',
    summary: '📋',
    tldr: '📋',
    info: 'ℹ️',
    todo: '☑️',
    tip: '💡',
    hint: '💡',
    important: '💡',
    success: '✅',
    check: '✅',
    done: '✅',
    question: '❓',
    help: '❓',
    faq: '❓',
    warning: '⚠️',
    caution: '⚠️',
    attention: '⚠️',
    failure: '❌',
    fail: '❌',
    missing: '❌',
    danger: '⚡',
    error: '⚡',
    bug: '🐞',
    example: '📌',
    quote: '💬',
    cite: '💬',
};

const brokenLinks = new Set();

function logBrokenLinks(source, errors) {
    if (errors.length === 0) return;

    const errorKey = `${source}:${errors.map(e => e.target).join(',')}`;
    if (brokenLinks.has(errorKey)) return;
    brokenLinks.add(errorKey);

    console.warn(`
\x1b[43m\x1b[30m ⚠ 404 \x1b[0m \x1b[33mFound ${errors.length} broken links in:\x1b[0m \x1b[36m${source}\x1b[0m
\x1b[90m┃\x1b[0m`);

    errors.forEach((err, idx) => {
        const isLast = idx === errors.length - 1;
        const icon = err.type === 'image' ? '🖼️' : '🔗';
        const prefix = isLast ? '┗' : '┣';
        console.warn(`\x1b[90m${prefix}\x1b[0m ${icon} \x1b[91m[[${err.target}]]\x1b[0m \x1b[90m(${err.category})\x1b[0m`);
    });
    console.warn('');
}

/**
 * Remark 插件：Obsidian 特性支持 (WikiLinks, Callouts, Highlights)
 */
export default function remarkObsidian() {
    const self = this;
    const originalParser = self.parser;
    if (originalParser) {
        self.parser = function (doc, file) {
            const cleanedDoc = stripComments(doc);
            return originalParser.call(this, cleanedDoc, file);
        };
    }

    return (tree, file) => {
        const currentFilePath = file.history[0];
        const sourceRelPath = path.relative(process.cwd(), currentFilePath);
        const currentFileErrors = [];

        // --------------------------------------------------------------------
        // 1. WikiLinks & Highlights
        // --------------------------------------------------------------------

        visit(tree, 'text', (node, index, parent) => {
            if (!node.value || !parent) return;

            const wikiReg = /(!?)\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
            // 高亮内容要求首尾非空白，避免 `a == b == c` 之类的比较表达式被误判
            const hlReg = /==(\S(?:[^=]*\S)?)==/g;

            let lastIndex = 0;
            const nodes = [];
            const originalText = node.value;

            const getNextMatch = (startPos) => {
                wikiReg.lastIndex = startPos;
                hlReg.lastIndex = startPos;

                const wikiMatch = wikiReg.exec(originalText);
                const hlMatch = hlReg.exec(originalText);

                let best = null;
                if (wikiMatch) best = { type: 'wiki', match: wikiMatch };
                if (hlMatch && (!best || hlMatch.index < best.match.index)) best = { type: 'hl', match: hlMatch };

                return best;
            };

            let currentMatch = getNextMatch(0);

            while (currentMatch) {
                const match = currentMatch.match;

                if (match.index > lastIndex) {
                    nodes.push({ type: 'text', value: originalText.slice(lastIndex, match.index) });
                }

                if (currentMatch.type === 'hl') {
                    nodes.push({ type: 'html', value: '<mark>' });
                    nodes.push({ type: 'text', value: match[1] });
                    nodes.push({ type: 'html', value: '</mark>' });
                }
                else if (currentMatch.type === 'wiki') {
                    const [fullMatch, bang, target, alias] = match;
                    const isEmbed = bang === '!';
                    const rawTarget = target.replace(/\\+$/, '').trim();
                    const display = alias ? alias.trim() : rawTarget;

                    const targetBase = rawTarget.split('#')[0].split('|')[0].trim();
                    const isImageExtension = /\.(png|jpg|jpeg|gif|webp|avif|svg|bmp|ico)$/i.test(targetBase);
                    const isVideoExtension = /\.(webm|mp4|mov|m4v|ogv)$/i.test(targetBase);
                    const isAudioExtension = /\.(mp3|m4a|wav|aac|flac|ogg|opus|oga)$/i.test(targetBase);
                    const isMediaFile = isImageExtension || isVideoExtension || isAudioExtension;
                    // 媒体文件（图片/视频/音频）当作嵌入资源，绝不当成文章转录（transclusion）
                    const isMarkdownEmbed = isEmbed && !isMediaFile;
                    const shouldRenderAsEmebed = isEmbed || isImageExtension;

                    // 使用智能解析器查找物理路径（媒体文件不追加 .md）
                    const absolutePath = resolveAssetPath(targetBase + (isMediaFile ? '' : '.md')) || resolveAssetPath(targetBase);
                    const isBroken = !absolutePath;

                    if (isBroken) {
                        const hasProtocol = /^[a-z][a-z0-9+.-]*:/i.test(rawTarget);
                        if (!hasProtocol && !rawTarget.startsWith('#') && !rawTarget.startsWith('/')) {
                            currentFileErrors.push({
                                type: isMarkdownEmbed ? 'embed' : (shouldRenderAsEmebed ? 'image' : 'link'),
                                target: rawTarget,
                                category: 'WikiLink'
                            });
                        }
                    }

                    // ── Transclusion: ![[article]] 或 ![[article#heading]] ──
                    if (isMarkdownEmbed) {
                        const headingMatch = rawTarget.match(/#(.+)$/);
                        const headingText = headingMatch ? headingMatch[1].trim() : null;

                        if (isBroken) {
                            // 文件不存在 → 错误卡片
                            nodes.push({
                                type: 'html',
                                value: `<div class="transclusion transclusion-error"><div class="transclusion-header"><span class="transclusion-icon">⚠️</span><span class="transclusion-title">引用失败：未找到 [[${escapeHtml(targetBase)}]]</span></div></div>`
                            });
                        } else {
                            try {
                                let sectionContent;

                                if (headingText) {
                                    sectionContent = getTransclusionMarkdown(absolutePath, headingText);
                                    if (!sectionContent) {
                                        // Heading 不存在 → 错误块
                                        currentFileErrors.push({
                                            type: 'embed',
                                            target: rawTarget,
                                            category: 'Heading not found'
                                        });
                                        nodes.push({
                                            type: 'html',
                                            value: `<div class="transclusion transclusion-error"><div class="transclusion-header"><span class="transclusion-icon">⚠️</span><span class="transclusion-title">引用失败：未找到章节 「${escapeHtml(headingText)}」 in ${escapeHtml(path.basename(absolutePath, '.md'))}</span></div></div>`
                                        });
                                        lastIndex = match.index + match[0].length;
                                        currentMatch = getNextMatch(lastIndex);
                                        continue;
                                    }
                                } else {
                                    sectionContent = getTransclusionMarkdown(absolutePath, null);
                                }

                                // 生成来源信息（自动区分 posts / pages / books 路径）
                                const baseUrl = getContentUrlFromPath(absolutePath);
                                const heading = headingText ? `#${githubSlug(headingText)}` : '';
                                const sourceUrl = `${baseUrl}${heading}`;
                                const articleName = path.basename(absolutePath, '.md');
                                const headerTitle = headingText
                                    ? `${articleName} · ${headingText}`
                                    : articleName;

                                // 将 markdown 转为 HTML 并注入为卡片
                                // 安全约束：此处内容仅来自本地 Markdown 文件（可信源）。
                                // 禁止扩展为外部 URL 内容，否则会引入 XSS 风险。
                                const contentHtml = mdToHtml(sectionContent);
                                nodes.push({
                                    type: 'html',
                                    value: [
                                        `<div class="transclusion">`,
                                        `<a class="transclusion-header internal" href="${escapeHtml(sourceUrl)}">`,
                                        `<span class="transclusion-icon">📎</span>`,
                                        `<span class="transclusion-title">${escapeHtml(headerTitle)}</span>`,
                                        `</a>`,
                                        `<div class="transclusion-body prose">${contentHtml}</div>`,
                                        `</div>`
                                    ].join('')
                                });
                            } catch (err) {
                                nodes.push({
                                    type: 'html',
                                    value: `<div class="transclusion transclusion-error"><div class="transclusion-header"><span class="transclusion-icon">⚠️</span><span class="transclusion-title">引用失败：读取错误 [[${escapeHtml(targetBase)}]]</span></div></div>`
                                });
                            }
                        }
                    }
                    else if (isEmbed && (isVideoExtension || isAudioExtension)) {
                        // ── 本地视频/音频嵌入 → 原生 <video>/<audio> ──
                        // Astro 的图片管线不处理视频/音频；文件由 scripts/prepare-media.ts
                        // 复制到 public/media/，通过 /media/<文件名> 静态服务。
                        if (isBroken) {
                            nodes.push({
                                type: 'html',
                                value: `<div class="obsidian-embed broken-asset">未找到媒体：${escapeHtml(targetBase)}</div>`
                            });
                        } else {
                            const base = absolutePath.split(path.sep).pop();
                            const src = '/media/' + encodeURIComponent(base);
                            const html = isVideoExtension
                                ? `<video class="obsidian-embed obsidian-video" controls preload="metadata" playsinline src="${src}"></video>`
                                : `<audio class="obsidian-embed obsidian-audio" controls preload="metadata" src="${src}"></audio>`;
                            nodes.push({ type: 'html', value: html });
                        }
                    }
                    else if (shouldRenderAsEmebed) {
                        // ── 图片嵌入：解耦排版展示宽度与物理转换像素，保障 Retina 高清 ──
                        let displayWidth = null;
                        let displayHeight = null;
                        let altText = display;

                        if (alias) {
                            const parsed = parseImageAlt(alias);
                            if (parsed.width) {
                                displayWidth = parsed.width;
                                displayHeight = parsed.height || null;
                                altText = parsed.alt || rawTarget;
                            }
                        }

                        // 探测原图物理真实尺寸（通过头部 Buffer 读取，兼容 Node 22+ 且高效）
                        let origWidth = null;
                        let origHeight = null;
                        if (absolutePath && fs.existsSync(absolutePath)) {
                            try {
                                const fd = fs.openSync(absolutePath, 'r');
                                const buffer = Buffer.alloc(2048);
                                fs.readSync(fd, buffer, 0, 2048, 0);
                                fs.closeSync(fd);
                                const dimensions = sizeOf(buffer);
                                if (dimensions.width && dimensions.height) {
                                    origWidth = dimensions.width;
                                    origHeight = dimensions.height;
                                }
                            } catch (_) {
                                try {
                                    const dimensions = sizeOf(fs.readFileSync(absolutePath));
                                    if (dimensions.width && dimensions.height) {
                                        origWidth = dimensions.width;
                                        origHeight = dimensions.height;
                                    }
                                } catch (_) {}
                            }
                        }

                        // 计算提供给 Astro 资产管线的物理分辨率（保证至少 2x-3x Retina 冗余，杜绝发糊）
                        let transformWidth = null;
                        let transformHeight = null;
                        if (origWidth && origHeight) {
                            const aspectRatio = origWidth / origHeight;
                            if (displayWidth) {
                                // 用户指定了排版宽度（如 |500）
                                // 1. 原图若在 2000px 内，全量保留原生像素（文字截屏最极致清晰）
                                // 2. 原图若超过 2000px 巨图，限制在 min(原图宽, max(displayWidth * 2, 1600))，兼顾高清与性能
                                const targetW = origWidth <= 2000
                                    ? origWidth
                                    : Math.min(origWidth, Math.max(displayWidth * 2, 1600));
                                transformWidth = targetW;
                                transformHeight = Math.round(targetW / aspectRatio);
                            } else {
                                // 用户未指定宽度，全图展示：超大原图（>2400px）适度等比收敛，普通图片 100% 保留
                                const maxCap = 2400;
                                if (origWidth > maxCap) {
                                    transformWidth = maxCap;
                                    transformHeight = Math.round(maxCap / aspectRatio);
                                } else {
                                    transformWidth = origWidth;
                                    transformHeight = origHeight;
                                }
                            }
                        } else if (displayWidth) {
                            // 未探测到物理文件但有排版宽度（如远程或失效图）：降级提供 2x
                            transformWidth = displayWidth * 2;
                            if (displayHeight) transformHeight = displayHeight * 2;
                        }

                        // 排版样式：响应式自适应，不超过展示宽度，小屏不溢出
                        let style = '';
                        if (displayWidth) {
                            style = `max-width: ${displayWidth}px; width: 100%; height: ${displayHeight ? displayHeight + 'px' : 'auto'};`;
                        }

                        let finalUrl = rawTarget;
                        if (absolutePath) {
                            const relPath = path.relative(path.dirname(currentFilePath), absolutePath).split(path.sep).join('/');
                            finalUrl = relPath.split('/').map(segment => segment === '.' || segment === '..' ? segment : encodeURIComponent(segment)).join('/');
                            finalUrl = finalUrl.startsWith('.') ? finalUrl : './' + finalUrl;
                        }

                        if (isBroken) {
                            nodes.push({
                                type: 'html',
                                value: `<span class="obsidian-embed broken-asset" title="未找到图片：${escapeHtml(rawTarget)}">⚠️ 未找到图片：${escapeHtml(rawTarget)}</span>`
                            });
                        } else {
                            nodes.push({
                                type: 'image',
                                url: finalUrl,
                                alt: altText,
                                data: {
                                    hProperties: {
                                        class: 'obsidian-embed',
                                        ...(transformWidth && { width: String(transformWidth) }),
                                        ...(transformHeight && { height: String(transformHeight) }),
                                        ...(style && { style })
                                    }
                                }
                            });
                        }
                    }
                    else {
                        // 核心：基于找到的物理文件获取规范路由 URL（自动区分 posts / pages / books）
                        const headingMatch = rawTarget.match(/#(.+)$/);
                        const heading = headingMatch ? `#${githubSlug(headingMatch[1].trim())}` : '';

                        // 同页锚点：[[#标题]] 没有目标文件，直接链接到当前页锚点
                        if (!targetBase && heading) {
                            nodes.push({
                                type: 'link',
                                url: heading,
                                children: [{ type: 'text', value: display }],
                                data: {
                                    hProperties: {
                                        class: 'internal'
                                    }
                                }
                            });
                            lastIndex = match.index + match[0].length;
                            currentMatch = getNextMatch(lastIndex);
                            continue;
                        }

                        const url = isBroken ? '#' : `${getContentUrlFromPath(absolutePath)}${heading}`;

                        if (isBroken) {
                            nodes.push({
                                type: 'link',
                                url: '#',
                                children: [{ type: 'text', value: display }],
                                data: {
                                    hProperties: {
                                        class: 'internal broken',
                                    }
                                }
                            });
                        } else {
                            nodes.push({
                                type: 'link',
                                url: url,
                                children: [{ type: 'text', value: display }],
                                data: {
                                    hProperties: {
                                        class: 'internal'
                                    }
                                }
                            });
                        }
                    }
                }

                lastIndex = match.index + match[0].length;
                currentMatch = getNextMatch(lastIndex);
            }

            if (lastIndex < originalText.length) {
                nodes.push({ type: 'text', value: originalText.slice(lastIndex) });
            }

            if (nodes.length > 0) {
                parent.children.splice(index, 1, ...nodes);
                return index + nodes.length;
            }
        });

        // --------------------------------------------------------------------
        // 2. Standard Markdown links/images
        // --------------------------------------------------------------------

        visit(tree, ['link', 'image'], (node) => {
            if (!node.url) return;

            // 自动应用 URL 替换规则（如将图床 raw 链接替换为 pub 链接）
            node.url = applyUrlReplacements(node.url);

            node.data = node.data || {};
            node.data.hProperties = node.data.hProperties || {};

            if (node.type === 'image') {
                const parsed = parseImageAlt(node.alt);
                node.alt = parsed.alt;
                if (parsed.width) {
                    node.data.hProperties.width = String(parsed.width);
                }
                if (parsed.height) {
                    node.data.hProperties.height = String(parsed.height);
                }
                if (parsed.style) {
                    node.data.hProperties.style = (node.data.hProperties.style ? node.data.hProperties.style + '; ' : '') + parsed.style;
                }
            }

            const hasProtocol = /^[a-z][a-z0-9+.-]*:/i.test(node.url);
            if (hasProtocol) {
                if (node.type === 'image') {
                    node.data.hProperties.src = node.url;
                }
                if (node.type === 'link' && /^https?:/i.test(node.url)) {
                    node.data.hProperties.href = node.url;
                    node.data.hProperties.class = (node.data.hProperties.class || '') + ' external';
                    node.data.hProperties.target = '_blank';
                    node.data.hProperties.rel = 'noopener noreferrer';
                }
                return;
            }

            if (node.url.startsWith('#') || node.url.startsWith('/')) {
                if (node.type === 'link') {
                    node.data.hProperties.class = (node.data.hProperties.class || '') + ' internal';
                }
                return;
            }

            let decodedUrl = node.url;
            try {
                decodedUrl = decodeURIComponent(node.url);
            } catch (_) {}
            const targetBase = decodedUrl.split('#')[0].split('?')[0];
            const absolutePath = resolveAssetPath(targetBase);

            if (absolutePath) {
                const relPath = path.relative(path.dirname(currentFilePath), absolutePath).split(path.sep).join('/');
                let safeUrl = relPath.split('/').map(segment => segment === '.' || segment === '..' ? segment : encodeURIComponent(segment)).join('/');
                safeUrl = safeUrl.startsWith('.') ? safeUrl : './' + safeUrl;
                node.url = safeUrl;

                if (node.type === 'image') node.data.hProperties.src = safeUrl;
                if (node.type === 'link') {
                    node.data.hProperties.href = safeUrl;
                    node.data.hProperties.class = (node.data.hProperties.class || '') + ' internal';
                }
            } else {
                node.data.hProperties.class = (node.data.hProperties.class || '') + ' broken';
                if (node.type === 'image') {
                    const fallbackUrl = node.url || '';
                    node.type = 'html';
                    node.value = `<span class="obsidian-embed broken-asset" title="未找到图片：${escapeHtml(fallbackUrl)}">⚠️ 未找到图片：${escapeHtml(fallbackUrl)}</span>`;
                    delete node.url;
                    delete node.alt;
                }
            }
        });

        // --------------------------------------------------------------------
        // 3. Callouts
        // --------------------------------------------------------------------

        visit(tree, 'blockquote', (node) => {
            if (!node.children || node.children.length === 0) return;

            const firstPara = node.children[0];
            if (firstPara.type !== 'paragraph' || !firstPara.children || firstPara.children.length === 0) return;

            const firstTextNode = firstPara.children[0];
            if (firstTextNode.type !== 'text') return;

            // 仅当 blockquote 首个段落的首行以 [!type] 开头才算 callout（与 Obsidian 语义一致）
            const match = firstTextNode.value.match(/^\[!(\w+)\]([+-]?)([^\n]*)/);
            if (!match) return;

            const [fullMatch, type, collapse, titleStr] = match;
            const calloutType = type.toLowerCase();
            const title = titleStr.trim() || calloutType.charAt(0).toUpperCase() + calloutType.slice(1);
            const icon = CALLOUT_ICONS[calloutType] || '✏️';

            firstTextNode.value = firstTextNode.value.replace(fullMatch, '').trim();

            node.data = {
                hName: 'blockquote',
                hProperties: {
                    class: `callout callout-${calloutType}`,
                    'data-callout': calloutType
                }
            };

            node.children.unshift({
                type: 'html',
                value: `<div class="callout-title"><span class="callout-icon">${icon}</span><div class="callout-title-text">${escapeHtml(title)}</div></div>`
            });

            if (firstTextNode.value === '' && firstPara.children.length === 1) {
                node.children.splice(1, 1);
            }
        });

        // --------------------------------------------------------------------
        // 4. Soft line breaks -> AST break (<br>) nodes
        // --------------------------------------------------------------------

        processParagraphSoftBreaks(tree);

        logBrokenLinks(sourceRelPath, currentFileErrors);
    };
}
