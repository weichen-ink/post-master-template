import fs from 'fs';
import path from 'path';
import { load as loadYaml } from 'js-yaml';
import { siteConfig } from '../site.config';

/**
 * 字符标准化：统一转为 NFC 格式，并处理全角标点
 */
export function normalizeString(str: string): string {
    return str.normalize('NFC')
        .replace(/（/g, '(')
        .replace(/）/g, ')')
        .replace(/：/g, ':')
        .replace(/？/g, '?')
        .replace(/！/g, '!');
}

function deterministicShortHash(input: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * 将文件名转换为 Slug（NFC 归一化 + 全语种 Unicode 字母数字支持 + 纯符号确定性哈希兜底）
 */
export function filenameToSlug(filename: string): string {
    const base = filename
        .normalize('NFC')
        .replace(/\.(md|mdx|markdown)$/i, '')
        .trim();

    const slug = base
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^\p{L}\p{N}_-]+/gu, '')
        .replace(/^-+|-+$/g, '');

    if (slug) return slug;
    return `note-${deterministicShortHash(base || filename)}`;
}

export type ContentCollectionType = 'posts' | 'pages' | 'books';

export function isHeroPostFilename(filename: string, heroPost = siteConfig.content.heroPost): boolean {
    if (!heroPost) return false;
    const cleanFile = filename.normalize('NFC').replace(/\.(md|mdx|markdown)$/i, '');
    const cleanHero = heroPost.normalize('NFC').replace(/\.(md|mdx|markdown)$/i, '');
    return cleanFile === cleanHero;
}

/**
 * 根据物理文件路径判断所属的内容集合类型
 */
export function getContentCollectionByPath(filePath: string): ContentCollectionType {
    const normalized = filePath.split(path.sep).join('/');
    if (normalized.includes('/src/content/books/') || normalized.startsWith('src/content/books/')) {
        return 'books';
    }
    if (normalized.includes('/src/content/pages/') || normalized.startsWith('src/content/pages/')) {
        return 'pages';
    }
    return 'posts';
}

/**
 * 根据内容集合类型与 Slug 生成规范 URL 路径
 */
export function buildContentUrl(collection: ContentCollectionType, slug: string): string {
    const cleanSlug = slug.endsWith('/') ? slug.slice(0, -1) : slug;
    if (collection === 'books') return `/books/${cleanSlug}`;
    if (collection === 'pages') return `/${cleanSlug}`;
    return `/posts/${cleanSlug}`;
}

/**
 * 根据文件物理路径直接获取最终规范 URL（精确识别首页 heroPost -> '/'）
 */
export function getContentUrlFromPath(absolutePath: string): string {
    const collection = getContentCollectionByPath(absolutePath);
    const basename = path.basename(absolutePath);
    if (collection === 'posts' && isHeroPostFilename(basename)) {
        return '/';
    }
    const slug = getSlugFromPath(absolutePath);
    return buildContentUrl(collection, slug);
}

/**
 * 从文件内容中提取 YAML frontmatter
 */
export function extractFrontmatterFromContent(content: string): Record<string, unknown> {
    const frontmatterMatch = content.match(/^---[ \t]*\r?\n([\s\S]*?)(?:^|\r?\n)---/m);
    if (!frontmatterMatch) {
        return {};
    }

    try {
        const parsed = loadYaml(frontmatterMatch[1]);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
        }
    } catch {
        return {};
    }

    return {};
}

/**
 * 从文件内容中提取 Frontmatter Slug
 */
export function extractSlugFromContent(content: string): string | null {
    const frontmatter = extractFrontmatterFromContent(content);
    const slug = frontmatter.slug;

    if (typeof slug === 'string') {
        const normalized = slug.trim();
        return normalized.length > 0 ? normalized : null;
    }

    if (slug != null) {
        return String(slug);
    }

    return null;
}

/**
 * 从文件路径获取最终 Slug（优先从 Frontmatter 读取）
 */
export function getSlugFromPath(absolutePath: string): string {
    if (absolutePath.endsWith('.md')) {
        try {
            const content = fs.readFileSync(absolutePath, 'utf-8');
            const slug = extractSlugFromContent(content);
            if (slug) return slug;
        } catch {
            // 静默失败，回退到文件名转换
        }
    }
    return filenameToSlug(path.basename(absolutePath));
}

/**
 * 移除 Obsidian 风格的注释内容 %% 注释 %%
 * 忽略 Frontmatter、代码块、行内代码和 LaTeX 公式中的 %%
 */
export function stripComments(content: string): string {
    const regex = /(^---\s*\n[\s\S]*?\n---\s*\n|```[\s\S]*?```|`+[^`\n]*`+|\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\[\[[^\]]*\]\]|\[[^\]]*\]\([^)]*\)|<[^>]+>|%%[\s\S]*?%%)/g;
    return content.replace(regex, (match) => {
        if (match.startsWith('%%') && match.endsWith('%%')) {
            return '';
        }
        return match;
    });
}
