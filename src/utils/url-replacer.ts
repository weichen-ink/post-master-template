import { siteConfig } from '../site.config';

export interface UrlReplacementRule {
    from: string | RegExp;
    to: string;
}

/**
 * 将 URL 按 siteConfig.urlReplacements 规则进行替换（例如 raw -> pub）
 */
export function applyUrlReplacements(url: string | null | undefined): string {
    if (!url || typeof url !== 'string') return '';
    const rules = (siteConfig as any).urlReplacements as UrlReplacementRule[] | undefined;
    if (!rules || rules.length === 0) return url;

    let result = url;
    for (const rule of rules) {
        if (!rule.from) continue;
        if (typeof rule.from === 'string') {
            if (result.includes(rule.from)) {
                result = result.replaceAll(rule.from, rule.to);
            }
        } else if (rule.from instanceof RegExp) {
            result = result.replace(rule.from, rule.to);
        }
    }
    return result;
}

/**
 * 从 Frontmatter cover 或其他图片字段中提取规范的封面链接/路径，并自动应用 URL 替换规则。
 * 支持以下格式：
 * 1. Markdown 链接/图片: [alt](https://...) 或 ![alt](https://...)
 * 2. WikiLink: [[filename.png]] 或 [[filename.png|alias]]
 * 3. 裸 URL: https://...
 * 4. 普通路径或已清洗的文件名
 */
export function parseCoverUrl(rawCover: unknown): string {
    if (!rawCover || typeof rawCover !== 'string') return '';
    let str = rawCover.trim();
    if (!str) return '';

    // 去除外层多余的引号 (如 cover: "[title](url)")
    str = str.replace(/^["']|["']$/g, '').trim();

    // 1. Markdown 链接/图片: [alt](url) 或 ![alt](url)
    const mdMatch = str.match(/^!?\[.*?\]\((https?:\/\/[^\s)]+|\/[^\s)]+|\.[^\s)]+)\)/);
    if (mdMatch) {
        return applyUrlReplacements(mdMatch[1].trim());
    }

    // 2. WikiLink: [[filename.png]] 或 [[filename.png|alias]]
    const wikiMatch = str.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/);
    if (wikiMatch) {
        return wikiMatch[1].trim();
    }

    // 3. 裸 URL
    if (/^https?:\/\//i.test(str)) {
        return applyUrlReplacements(str);
    }

    return str;
}

export interface ParsedImageAlt {
    alt: string;
    width?: number;
    height?: number;
    style?: string;
}

/**
 * 解析 Markdown 图片或 WikiLink 图片的 alt/alias 中的尺寸规格。
 *
 * 支持格式：
 * 1. |300 或 |300x200（Obsidian 常用宽度语法，包括表格内转义的 \|300）
 * 2. 纯数字：300 或 300x200（裸尺寸标记）
 * 3. 图说|300 或 图说|300x200（图说文本 + 尺寸）
 * 4. 普通 alt 文本（如“六大核心场景标签”、“{span=2}”等），不包含尺寸时原样保留
 */
export function parseImageAlt(rawAlt: string | null | undefined): ParsedImageAlt {
    if (!rawAlt) return { alt: '' };
    // 移除 Obsidian 表格中的转义斜杠，如 \| -> |
    const trimmed = String(rawAlt).trim().replace(/^\\+\|/, '|');
    let alt = trimmed;
    let width: number | undefined;
    let height: number | undefined;

    // 格式 1: |300 或 |300x200
    const pipeMatch = trimmed.match(/^\|\s*(\d{1,4})(?:x(\d{1,4}))?$/);
    if (pipeMatch) {
        width = parseInt(pipeMatch[1], 10);
        height = pipeMatch[2] ? parseInt(pipeMatch[2], 10) : undefined;
        alt = '';
    } else {
        // 格式 2: 纯数字或尺寸，如 300 或 300x200
        const numMatch = trimmed.match(/^(\d{1,4})(?:x(\d{1,4}))?$/);
        if (numMatch) {
            width = parseInt(numMatch[1], 10);
            height = numMatch[2] ? parseInt(numMatch[2], 10) : undefined;
            alt = '';
        } else {
            // 格式 3: 图说|300 或 图说|300x200 (支持转义 \|)
            const textPipeMatch = trimmed.match(/^(.*?)(?:\\+\||\s*\|\s*)(\d{1,4})(?:x(\d{1,4}))?$/);
            if (textPipeMatch) {
                width = parseInt(textPipeMatch[2], 10);
                height = textPipeMatch[3] ? parseInt(textPipeMatch[3], 10) : undefined;
                alt = textPipeMatch[1].trim();
            }
        }
    }

    let style: string | undefined;
    if (width) {
        style = `max-width: ${width}px; width: 100%; height: ${height ? height + 'px' : 'auto'};`;
    }

    return { alt, width, height, style };
}


