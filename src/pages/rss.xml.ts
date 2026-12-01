import { siteHref, sitePath } from "../utils/site-path";
import { siteLocale } from '../i18n';
/**
 * RSS Feed 端点
 * 生成符合 RSS 2.0 规范的订阅源（全文输出）
 *
 * 正文含大量 Obsidian 专有语法（![[]] 嵌入、[[]] wikilink、::video 指令、callout 等），
 * 裸 MarkdownIt 无法渲染，需先降级为订阅器可消费的标准 Markdown。
 */
import rss from '@astrojs/rss';
import { siteConfig } from '../site.config';
import { getPostTitle, getPostDate, getPostExcerpt, getAllPosts, getPostSlug, getPostCategories } from '../utils/posts';
import sanitizeHtml from 'sanitize-html';
import MarkdownIt from 'markdown-it';
import { stripComments } from '../utils/path-utils';
import { applyUrlReplacements } from '../utils/url-replacer';

const parser = new MarkdownIt({ breaks: true });

// 视作媒体嵌入的扩展名（RSS 中无法解析 Astro 资产管线产物，移除而非输出裂图）
const MEDIA_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|mp4|webm|mov|m4v|mp3|wav|m4a|ogg|flac|pdf|excalidraw)$/i;

/** 解析指令属性文本：`youtube="https://..." title=xx` -> { youtube: '...', title: 'xx' } */
function parseDirectiveAttrs(attrText: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const re = /([\w-]+)=(?:"([^"]*)"|'([^']*)'|([^\s}]+))/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(attrText))) {
        attrs[match[1]] = match[2] ?? match[3] ?? match[4];
    }
    return attrs;
}

/** 指令行降级：能提取出可访问 URL 的输出链接，其余移除（返回 undefined 表示删除该行） */
function degradeDirectiveLine(name: string, attrs: Record<string, string>, siteUrl: string): string | undefined {
    const urls: string[] = [];

    if (name === 'youtube' && attrs.id) {
        urls.push(`https://www.youtube.com/watch?v=${attrs.id}`);
    }

    // ::video{youtube="..." bilibili="..."}（url 是 youtube 的历史别名）、
    // ::bookmark{url="..."}、::media/::video/::audio{src="..."} 等
    for (const key of ['youtube', 'bilibili', 'url', 'src', 'href', 'link']) {
        const value = attrs[key];
        if (!value) continue;
        if (/^https?:\/\//.test(value)) {
            urls.push(value);
        } else if (value.startsWith('/')) {
            // 站内资源（如 /media/x.mp4）补全为绝对 URL
            urls.push(new URL(sitePath(value), siteUrl).href);
        }
    }

    if (urls.length === 0) return undefined;
    return [...new Set(urls)].map((url) => `<${url}>`).join(' ');
}

/**
 * 纯函数：把 Obsidian 专有语法降级为标准 Markdown（代码围栏内的内容原样保留）。
 *
 * @param resolveNoteUrl 笔记名 -> 站内文章 URL；解析不到时返回 undefined，降级为纯文本
 */
export function degradeObsidianSyntax(
    body: string,
    siteUrl: string,
    resolveNoteUrl: (name: string) => string | undefined = () => undefined,
): string {
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;
    const out: string[] = [];

    for (const line of body.split('\n')) {
        // 围栏开合判定（关闭围栏须同字符且不短于开启围栏）
        const fence = line.match(/^\s*(`{3,}|~{3,})/);
        if (fence) {
            const marker = fence[1];
            if (!inFence) {
                inFence = true;
                fenceChar = marker[0];
                fenceLen = marker.length;
            } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
                inFence = false;
            }
            out.push(line);
            continue;
        }
        if (inFence) {
            out.push(line);
            continue;
        }

        // 指令行：::video{...} 输出链接；未知指令与 :::container 开合标记整行移除
        const directive = line.match(/^\s*:{2,}([\w-]+)\s*(?:\{([^}]*)\})?\s*$/);
        if (directive) {
            const replacement = degradeDirectiveLine(directive[1], parseDirectiveAttrs(directive[2] || ''), siteUrl);
            if (replacement !== undefined) out.push(replacement);
            continue;
        }
        if (/^\s*:{3,}\s*$/.test(line)) continue; // 容器指令闭合行

        let text = line;

        // callout 标记行：`> [!tip] 标题` -> 普通引用
        text = text.replace(/^(\s*(?:>\s*)+)\[!\w+\][-+]?\s*/, '$1');

        // 嵌入 ![[...]]：媒体移除；笔记转录降级为站内链接或纯文本（容忍空目标 ![[]]）
        text = text.replace(/!\[\[([^\]]*)\]\]/g, (_m, inner: string) => {
            const target = inner.split('|')[0].trim();
            const noteName = target.split('#')[0].trim();
            if (!noteName || MEDIA_EXT_RE.test(noteName)) return '';
            const url = resolveNoteUrl(noteName);
            return url ? `[${noteName}](${url})` : noteName;
        });

        // wikilink [[目标|别名]] -> 别名（或目标名）纯文本
        text = text.replace(/\[\[([^\]]*)\]\]/g, (_m, inner: string) => {
            const [target, alias] = inner.split('|');
            return (alias ?? target ?? '').trim();
        });

        // ==高亮== -> 保留文字
        text = text.replace(/==([^=\n]+)==/g, '$1');

        out.push(text);
    }

    return out.join('\n');
}

export async function GET() {
    const sortedPosts = await getAllPosts();
    const siteUrl = import.meta.env.SITE;

    // 笔记名（文件名 / 标题）-> 文章 URL，用于把 ![[笔记名]] 转录降级为站内链接
    const noteUrlByName = new Map<string, string>();
    for (const post of sortedPosts) {
        const url = new URL(siteHref(`/posts/${getPostSlug(post)}`), siteUrl).href;
        const basename = post.id.split('/').pop() || post.id;
        noteUrlByName.set(basename, url);
        if (post.data.title) noteUrlByName.set(post.data.title, url);
    }
    const resolveNoteUrl = (name: string) => noteUrlByName.get(name);

    return rss({
        // RSS 频道信息
        title: siteConfig.title,
        description: siteConfig.description,
        site: siteUrl,

        // 文章列表
        items: sortedPosts.map((post) => ({
            title: getPostTitle(post),
            pubDate: getPostDate(post),
            description: getPostExcerpt(post, 200),
            link: new URL(siteHref(`/posts/${getPostSlug(post)}`), siteUrl).href,
            // 全文输出：先降级 Obsidian 语法再渲染，并应用 URL 映射规则
            content: sanitizeHtml(
                applyUrlReplacements(
                    parser.render(degradeObsidianSyntax(stripComments(post.body || ''), siteUrl, resolveNoteUrl))
                ),
                {
                    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img']),
                    // 相对路径的 img 在订阅器里必然 404，直接移除
                    exclusiveFilter: (frame) =>
                        frame.tag === 'img' && !/^https?:\/\//.test(frame.attribs?.src || ''),
                },
            ),
            // 可选：添加分类
            categories: getPostCategories(post),
        })),

        // 自定义 XML 命名空间
        customData: `<language>${siteLocale}</language>`,
    });
}
