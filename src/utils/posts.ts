/**
 * 工具函数：处理文章数据的回退逻辑
 */

import { getCollection, type CollectionEntry, getEntry } from 'astro:content';
import type { ImageMetadata } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import { siteConfig } from '../site.config';
import { getAssetsFromFolder, resolveAsset } from './assets';
import { filenameToSlug, stripComments } from './path-utils';
import { applyUrlReplacements, parseCoverUrl } from './url-replacer';

type PostEntry = CollectionEntry<'posts'>;
export type AnyContentEntry = CollectionEntry<'posts'> | CollectionEntry<'pages'> | CollectionEntry<'books'>;
type ContentEntryLike = { id: string; body?: string; data: { slug?: string; title?: string; description?: string } };
// 不能用 import.meta.url 推导：生产构建后模块位于 dist/chunks，会指向不存在的目录
const CONTENT_ROOT = path.resolve(process.cwd(), 'src/content/posts');
const DEFAULT_CATEGORY = '未分类';

function readStringListField(
    data: Record<string, unknown>,
    fieldName: string,
): string[] {
    const value = data[fieldName];

    if (value == null) return [];
    if (Array.isArray(value)) {
        return value
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean);
    }
    if (typeof value === 'string') {
        return value.split(/[,，]/).map((item) => item.trim()).filter(Boolean);
    }

    return [];
}

function stripExtension(id: string): string {
    // 只去掉内容文件的真实扩展名，避免误删 Vol.7 这类含点文件名中的内容
    return id.replace(/\.(md|mdx|markdown)$/i, '');
}

function resolveContentFilePath(id: string): string | undefined {
    const candidates = [
        id,
        `${id}.md`,
        `${id}.mdx`,
        `${id}.markdown`,
    ].map((candidate) => path.join(CONTENT_ROOT, candidate));

    return candidates.find((candidate) => fs.existsSync(candidate));
}

export function getEntrySlug<T extends ContentEntryLike>(entry: T): string {
    const slugDescriptor = Object.getOwnPropertyDescriptor(entry.data, "slug");
    if (slugDescriptor && "value" in slugDescriptor && slugDescriptor.value) {
        const rawSlug = String(slugDescriptor.value).trim();
        return rawSlug.endsWith('/') ? rawSlug.slice(0, -1) : rawSlug;
    }

    // 无显式 frontmatter slug 时，与 path-utils / content-scanner 统一走 filenameToSlug
    const fallback = filenameToSlug(entry.id);
    return fallback.endsWith('/') ? fallback.slice(0, -1) : fallback;
}

export function getPostTitle<T extends ContentEntryLike>(post: T): string {
    if (post.data.title) {
        return post.data.title;
    }

    const filename = post.id.split('/').pop() || post.id;
    return filename.replace(/\.(md|mdx|markdown)$/i, '');
}

/**
 * 获取文章日期（用于排序和显示）
 * 优先级：created > date > 文件修改时间
 */
export function getPostDate(post: PostEntry): Date {
    const candidates = [post.data.created, post.data.date];

    for (const candidate of candidates) {
        if (candidate) {
            const date = new Date(candidate);
            if (!isNaN(date.getTime())) {
                return date;
            }
        }
    }

    const filePath = resolveContentFilePath(post.id);
    if (!filePath) return new Date(0);

    try {
        const stats = fs.statSync(filePath);
        return stats.mtime;
    } catch {
        // ignore and fall through
    }

    return new Date(0);
}

/**
 * 获取文章更新时间
 * 优先级：updated > date > created
 */
export function getPostUpdated(post: PostEntry): Date | undefined {
    return post.data.updated || post.data.date || post.data.created;
}


/**
 * 获取文章 URL slug
 * 优先级：frontmatter.slug > 文件名（Astro 默认）
 */
export function getPostSlug(post: PostEntry): string {
    let slug = getEntrySlug(post);
    if (slug.endsWith('/')) {
        slug = slug.slice(0, -1);
    }
    return slug;
}

export function getPostCategories(post: PostEntry): string[] {
    const categories = readStringListField(post.data, 'categories')
        .map((c) => c.replace(/\//g, '-').trim())
        .filter(Boolean);
    return categories.length > 0 ? categories : [DEFAULT_CATEGORY];
}

/**
 * 按日期排序文章（最新在前）
 */
export function sortPostsByDate(posts: PostEntry[]): PostEntry[] {
    return [...posts].sort((a, b) => getPostDate(b).valueOf() - getPostDate(a).valueOf());
}

/**
 * 按发布年份分组（输入需已按日期倒序，输出年份与组内文章均保持倒序）。
 * 归档 / 分类详情 / 全部文章共用，保证"按年份分区"逻辑只有一处。
 */
export function groupPostsByYear(
    posts: PostEntry[],
): { year: number; posts: PostEntry[] }[] {
    const map = new Map<number, PostEntry[]>();
    for (const post of posts) {
        const year = getPostDate(post).getFullYear();
        if (!map.has(year)) map.set(year, []);
        map.get(year)!.push(post);
    }
    return Array.from(map.entries()).map(([year, posts]) => ({ year, posts }));
}

/**
 * 获取内容摘要（支持 posts / pages / books）
 * 优先级：description > 正文前 N 字
 */
export function getPostExcerpt<T extends ContentEntryLike>(post: T, maxLength: number = 100): string {
    let plainText = '';
    
    if (post.data.description) {
        plainText = post.data.description;
    } else {
        // 从正文提取（去除 Markdown 标记）
        const body = stripComments(post.body || '');
        plainText = body
            .replace(/^---[\s\S]*?---\n?/, '') // 移除 frontmatter
            .replace(/!\[[^\]]*\]\([^)]+\)/g, '') // 移除 Markdown 图片 ![alt](url)
            .replace(/!\[\[[^\]]*\]\]/g, '') // 移除 Obsidian 嵌入/图片 ![[image]]（含空目标 ![[]]）
            .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, '$1') // 处理 Wiki-link: [[Page]] 或 [[Page|Text]] -> Page/Text
            .replace(/^:{2,3}\S[^\n]*$/gm, '') // 移除指令行 ::video{...} / :::gallery / :::
            .replace(/\[!\w+\][+-]?\s*/g, '') // 移除 callout 标记 [!tip]
            .replace(/==([^=\n]+)==/g, '$1') // 高亮 ==文字== 保留文字
            .replace(/#{1,6}\s+/g, '') // 移除标题
            .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // 移除普通链接保留文字 [text](url) -> text
            .replace(/<[^>]+>/g, '') // 移除 HTML 标签
            .replace(/[*_`~>]/g, '') // 移除强调、代码、引用标记
            .replace(/\n+/g, ' ') // 换行转空格
            .trim();
    }

    // 按 Unicode 码点截断，避免劈开 emoji 等代理对产出非法字符
    const chars = Array.from(plainText);
    if (chars.length <= maxLength) {
        return plainText;
    }
    return chars.slice(0, maxLength).join('') + '...';
}

/**
 * 从 Markdown 正文中提取第一张有效图片的引用目标（WikiLink、Markdown 或 HTML <img>）
 * 自动跳过 frontmatter、围栏代码块和注释
 */
export function extractFirstImageFromMarkdown(body?: string): string | undefined {
    if (!body) return undefined;

    // 1. 去除 Obsidian 注释 %% ... %%
    let text = stripComments(body);

    // 2. 移除 frontmatter
    text = text.replace(/^---[\s\S]*?---\r?\n/, '');

    // 3. 移除围栏代码块 ```...```，防止匹配到代码教学中的示例图片语法
    text = text.replace(/```[\s\S]*?```/g, '');

    // 4. 匹配图片目标：
    // a) Obsidian 双链图片: ![[filename.ext|...]]
    // b) 标准 Markdown 图片: ![alt](url)
    // c) HTML 图片标签: <img ... src="url" ...>
    const wikiRegex = /!\[\[([^\]|#\r\n]+)(?:\|[^\]\r\n]+)?\]\]/g;
    const mdRegex = /!\[[^\]\r\n]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
    const htmlRegex = /<img\s+[^>]*?src=["']([^"'\s>]+)["']/gi;

    type MatchItem = { index: number; target: string };
    const matches: MatchItem[] = [];

    let m: RegExpExecArray | null;
    while ((m = wikiRegex.exec(text)) !== null) {
        matches.push({ index: m.index, target: m[1].trim() });
    }
    while ((m = mdRegex.exec(text)) !== null) {
        matches.push({ index: m.index, target: m[1].trim() });
    }
    while ((m = htmlRegex.exec(text)) !== null) {
        matches.push({ index: m.index, target: m[1].trim() });
    }

    if (matches.length === 0) return undefined;

    // 按在文章中出现的位置先后排序，取第一张图片
    matches.sort((a, b) => a.index - b.index);

    const validExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg', '.bmp'];

    for (const item of matches) {
        const rawTarget = item.target;
        // 远程图片直接返回
        if (rawTarget.startsWith('http://') || rawTarget.startsWith('https://')) {
            return rawTarget;
        }

        // 本地资源检查扩展名（排除 ![[file.pdf]] 等）
        const ext = path.extname(rawTarget.split('?')[0]).toLowerCase();
        if (validExtensions.includes(ext)) {
            return rawTarget;
        }
    }

    return undefined;
}

/**
 * 解析封面图片路径
 * 支持 Astro ImageMetadata 对象或普通字符串路径
 * 
 * 优先级规则：
 * 1. 显式指定的 cover（frontmatter）
 * 2. 文章正文内的第一张图片（若未指定 cover，且正文存在图片）
 * 3. 根据 slug 哈希从默认封面列表中确定性随机选取
 * 
 * @param cover 原始封面值
 * @param slug 文章的 slug (用于生成确定性哈希)
 * @param body 文章 Markdown 正文内容（用于提取第一张图）
 */
export function resolveExplicitCover(
    cover: ImageMetadata | string | undefined | null,
    body?: string
): ImageMetadata | string | undefined {
    // 1. 如果显式指定了封面，优先使用它
    if (cover) {
        if (typeof cover === 'object' && 'src' in cover) {
            return cover as ImageMetadata;
        }

        if (typeof cover === 'string') {
            const clean = parseCoverUrl(cover);
            if (clean.startsWith('http://') || clean.startsWith('https://')) {
                return applyUrlReplacements(clean);
            }
            const resolved = resolveAsset(clean);
            if (resolved) return resolved;
            return clean;
        }
    }

    // 2. 如果未指定缩略图，自动尝试提取文章正文中的第一张图片
    if (body) {
        const firstImage = extractFirstImageFromMarkdown(body);
        if (firstImage) {
            if (firstImage.startsWith('http://') || firstImage.startsWith('https://')) {
                return applyUrlReplacements(firstImage);
            }
            const resolved = resolveAsset(firstImage);
            if (resolved) {
                return resolved;
            }
        }
    }

    return undefined;
}

export function resolveCover(
    cover: ImageMetadata | string | undefined | null,
    slug: string = '',
    body?: string
): ImageMetadata | string {
    const explicit = resolveExplicitCover(cover, body);
    if (explicit) return explicit;

    // 3. 如果文章内没有图片，回退到系统原有的确定性随机默认图
    if (!slug) {
        const covers = getAssetsFromFolder(siteConfig.branding.defaultCover);
        if (covers.length > 0) return covers[0];
        return resolveAsset(siteConfig.branding.defaultCover) || '';
    }

    // If defaultCover appears to be a folder (based on config convention or just try loading)
    let covers: (ImageMetadata | string)[] = [];

    // Try treating it as a folder first
    covers = getAssetsFromFolder(siteConfig.branding.defaultCover);

    // If no assets found in that folder, maybe it is a single file path
    if (covers.length === 0) {
        return resolveAsset(siteConfig.branding.defaultCover) || '';
    }

    // Deterministic Hash based on slug
    let hash = 0;
    for (let i = 0; i < slug.length; i++) {
        hash = slug.charCodeAt(i) + ((hash << 5) - hash);
    }

    // Select cover
    const index = Math.abs(hash) % covers.length;
    return covers[index];
}

/**
 * 过滤文章列表，排除系统保留的特殊文章（如 Hero 区域内容）
 */
export function filterPosts(posts: PostEntry[]): PostEntry[] {
    const heroContentFile = siteConfig.content.heroPost;
    if (!heroContentFile) return posts;

    const heroId = stripExtension(heroContentFile);

    return posts.filter(post => {
        const filename = post.id.split('/').pop() || post.id;
        return filename !== heroContentFile && stripExtension(filename) !== heroId;
    });
}

/**
 * 获取 Hero 区域内容文章
 */


export async function getHeroPost(): Promise<PostEntry | undefined> {
    const heroContentFile = siteConfig.content.heroPost;
    if (!heroContentFile) return undefined;

    // 尝试获取文章
    // 注意：content collection 的 id 不包含扩展名，但 siteConfig 中为了清晰可能包含了 .md
    // 这里做一下容错处理
    const slug = heroContentFile.replace(/\.(md|mdx|markdown)$/i, "");

    try {
        const post = await getEntry('posts', slug);
        // getEntry 未命中返回 undefined 而非抛错，需显式提示配置错误
        if (!post) {
            console.warn(`[HeroSection] Configured content file '${heroContentFile}' not found.`);
        }
        return post;
    } catch (e) {
        console.warn(`[HeroSection] Configured content file '${heroContentFile}' not found.`);
        return undefined;
    }
}

/**
 * 核心统一入口：获取所有可展示的文章
 * 
 * 功能：
 * 1. 自动过滤 Draft (默认)
 * 2. 自动过滤 Hero 系统文章
 * 3. 自动按日期排序 (最新在前)
 * 
 * 此函数应替代直接调用 getCollection('posts')
 */
export async function getAllPosts(options?: { includeDrafts?: boolean }): Promise<PostEntry[]> {
    const includeDrafts = options?.includeDrafts ?? false;

    // 1. 获取并过滤 Draft / share: false
    const posts = await getCollection('posts', ({ data }) => {
        // share: false 表示不对外发布（undefined/true 照常保留）
        if (data.share === false) return false;
        if (includeDrafts) return true;
        // 默认过滤 Draft (除非显式要求包含)
        return !data.draft;
    });

    // 2. 过滤系统文章 (Hero)
    const filtered = filterPosts(posts);

    // 3. 排序
    return sortPostsByDate(filtered);
}

/**
 * 获取精选文章
 */
export function getFeaturedPosts(posts: PostEntry[], limit?: number): PostEntry[] {
    const featured = posts.filter(post => post.data.featured === true);
    // 已经按日期排序了（因为 getAllPosts 返回有序数组），如果需要特定排序可以在这里加
    return limit ? featured.slice(0, limit) : featured;
}
