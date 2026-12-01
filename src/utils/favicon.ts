/**
 * 站点 favicon 解析
 *
 * `branding.favicon` 支持三种写法：
 * 1. 留空：使用 public/favicon.svg（默认 🌿）。
 * 2. Emoji / 短文本（如 `🌿`、`微`）：生成内联 SVG data URI，无需任何图片文件。
 * 3. 图片：`/src/assets/favicon.png`、站内路径或 https 地址。
 */

const IMAGE_EXT = /\.(svg|png|jpe?g|webp|gif|ico|avif)(\?.*)?$/i;

/** 判断配置值是 emoji / 短文本，而不是图片路径。 */
export function isEmojiFavicon(value: string | undefined): boolean {
    const text = (value ?? '').trim();
    if (!text || text.length > 16) return false;
    if (/^(https?:)?\/\//i.test(text) || text.startsWith('/') || text.startsWith('.')) return false;
    if (IMAGE_EXT.test(text) || /[\\/]/.test(text)) return false;
    const graphemes = typeof Intl.Segmenter === 'function'
        ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length
        : [...text].length;
    return graphemes <= 2;
}

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/** 把 emoji / 短文本渲染为 SVG data URI。 */
export function emojiFaviconHref(value: string): string {
    const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
        `<text x="50" y="52" font-size="84" text-anchor="middle" dominant-baseline="central">${escapeXml(value.trim())}</text>` +
        '</svg>';
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** 按扩展名推断 <link rel="icon"> 的 type。 */
export function faviconMimeType(href: string): string | undefined {
    const ext = href.split('?')[0].split('.').pop()?.toLowerCase();
    switch (ext) {
        case 'svg': return 'image/svg+xml';
        case 'png': return 'image/png';
        case 'jpg':
        case 'jpeg': return 'image/jpeg';
        case 'webp': return 'image/webp';
        case 'gif': return 'image/gif';
        case 'ico': return 'image/x-icon';
        case 'avif': return 'image/avif';
        default: return undefined;
    }
}
