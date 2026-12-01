/**
 * Bookmark 元数据抓取脚本
 *
 * 构建前运行，扫描所有 Markdown 文件中的 ::bookmark{url="..."} 指令，
 * 抓取 Open Graph 元数据并缓存到 src/data/bookmarks.json
 * 同时将 OG 图片和 favicon 下载到本地，使用 Sharp 压缩优化。
 *
 * 用法：npx tsx scripts/update-bookmarks.ts
 */

import fs from 'fs';
import path from 'path';
import { globSync } from 'glob';
import crypto from 'crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { compressImage, getImageInfo, formatSize } from '../src/utils/image-compressor';

interface BookmarkMetadata {
    title: string;
    description: string;
    image: string;      // 原始远程图片 URL
    localImage: string; // 本地缓存图片路径 (相对于 public/)
    favicon: string;    // 原始远程 favicon URL
    localFavicon: string; // 本地缓存 favicon 路径 (相对于 public/)
    siteName: string;
}

interface CacheEntry {
    timestamp: number;
    data: BookmarkMetadata;
}

interface Cache {
    [url: string]: CacheEntry;
}

interface FailedUrl {
    url: string;
    reason: string;
}

const CACHE_FILE = 'src/data/bookmarks.json';
const IMAGE_DIR = 'public/images/bookmarks';
const CACHE_TTL = 30 * 24 * 60 * 60 * 1000; // 30 天

// 追踪抓取失败的 URL
const failedUrls: FailedUrl[] = [];

/** 判断 IP 字面量是否属于私网 / 回环 / 链路本地 / 保留地址（含 IPv4 映射的 IPv6）。 */
function isPrivateIp(ip: string): boolean {
    const lower = ip.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    if (net.isIPv4(lower)) {
        const [a, b] = lower.split('.').map(Number);
        return (
            a === 0 || a === 10 || a === 127 ||
            (a === 100 && b >= 64 && b <= 127) ||
            (a === 169 && b === 254) ||
            (a === 172 && b >= 16 && b <= 31) ||
            (a === 192 && b === 168) ||
            (a === 192 && b === 0) ||
            (a === 198 && (b === 18 || b === 19)) ||
            a >= 224
        );
    }
    if (net.isIPv6(lower)) {
        return (
            lower === '::' || lower === '::1' ||
            /^f[cd][0-9a-f]{2}:/.test(lower) ||
            /^fe[89ab][0-9a-f]:/.test(lower)
        );
    }
    return false;
}

/** 同步的字符串级检查：协议与主机名（DNS 解析后的 IP 校验见 safeFetch）。 */
function isSafePublicHttpUrl(rawUrl: string): boolean {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
        if (parsed.username || parsed.password) return false;
        const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
        if (!host) return false;
        if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
            return false;
        }
        // WHATWG URL 已把十进制/十六进制 IPv4 规范化为点分格式，这里统一按 IP 判断
        if (net.isIP(host) && isPrivateIp(host)) return false;
        return true;
    } catch {
        return false;
    }
}

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 10 * 1024 * 1024;

async function assertPublicHost(url: URL): Promise<void> {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host)) {
        if (isPrivateIp(host)) throw new Error(`blocked private address: ${host}`);
        return;
    }
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0 || records.some((r) => isPrivateIp(r.address))) {
        throw new Error(`blocked host resolving to private address: ${host}`);
    }
}

/**
 * SSRF 安全的 fetch：逐跳校验重定向目标，解析 DNS 后拒绝私网地址，并限制响应体大小。
 * 返回的 Response 已完整读入内存，调用方可照常使用 text()/arrayBuffer()。
 * 注：校验与实际连接之间仍存在极小的 DNS rebinding 窗口；在构建环境中这是可接受的残余风险。
 */
async function safeFetch(rawUrl: string, init: RequestInit = {}): Promise<Response> {
    let current = rawUrl;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        if (!isSafePublicHttpUrl(current)) throw new Error(`blocked unsafe URL: ${current}`);
        await assertPublicHost(new URL(current));

        const response = await fetch(current, { ...init, redirect: 'manual' });

        if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
            current = new URL(response.headers.get('location')!, current).href;
            await response.body?.cancel();
            continue;
        }

        const declared = parseInt(response.headers.get('content-length') || '0', 10);
        if (declared > MAX_BODY_BYTES) {
            await response.body?.cancel();
            throw new Error(`response too large: ${declared} bytes`);
        }

        const chunks: Uint8Array[] = [];
        let total = 0;
        if (response.body) {
            const reader = response.body.getReader();
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                total += value.byteLength;
                if (total > MAX_BODY_BYTES) {
                    await reader.cancel();
                    throw new Error(`response exceeded ${MAX_BODY_BYTES} bytes`);
                }
                chunks.push(value);
            }
        }
        return new Response(Buffer.concat(chunks), {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
        });
    }
    throw new Error(`too many redirects: ${rawUrl}`);
}

function stripFencedCodeBlocks(markdown: string): string {
    return markdown.replace(/^(`{3,}|~{3,})[\s\S]*?^\1[ \t]*$/gm, '');
}

/**
 * 解码 meta content 里常见的 HTML 实体（&amp; 必须最后替换，避免二次解码）
 */
function decodeHtmlEntities(text: string): string {
    return text
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

/**
 * 从 HTML 中提取 Open Graph 元数据
 */
function parseMetadata(html: string, url: string): Omit<BookmarkMetadata, 'localImage'> {
    const getMetaContent = (property: string): string => {
        // 支持有引号和无引号的属性值
        // 有引号: content="value" 或 content='value'
        //   双引号/单引号分开匹配：值里含另一种引号（如 It's）时不会被截断
        // 无引号: content=value (Astro 生产构建输出)
        const patterns = [
            // property 在前，content 在后 (带引号)
            new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content="([^"]+)"`, 'i'),
            new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content='([^']+)'`, 'i'),
            // content 在前，property 在后 (带引号)
            new RegExp(`<meta[^>]+content="([^"]+)"[^>]+property=["']${property}["']`, 'i'),
            new RegExp(`<meta[^>]+content='([^']+)'[^>]+property=["']${property}["']`, 'i'),
            // name 属性 (带引号)
            new RegExp(`<meta[^>]+name=["']${property}["'][^>]+content="([^"]+)"`, 'i'),
            new RegExp(`<meta[^>]+name=["']${property}["'][^>]+content='([^']+)'`, 'i'),
            new RegExp(`<meta[^>]+content="([^"]+)"[^>]+name=["']${property}["']`, 'i'),
            new RegExp(`<meta[^>]+content='([^']+)'[^>]+name=["']${property}["']`, 'i'),
            // 无引号版本: content=value property=og:xxx
            new RegExp(`<meta[^>]+content=([^\\s>"']+)[^>]+property=${property}[\\s>]`, 'i'),
            new RegExp(`<meta[^>]+property=${property}[^>]+content=([^\\s>"']+)`, 'i'),
            // 无引号版本: name 属性
            new RegExp(`<meta[^>]+content=([^\\s>"']+)[^>]+name=${property}[\\s>]`, 'i'),
            new RegExp(`<meta[^>]+name=${property}[^>]+content=([^\\s>"']+)`, 'i'),
        ];
        for (const pattern of patterns) {
            const match = html.match(pattern);
            if (match) return decodeHtmlEntities(match[1]);
        }
        return '';
    };

    const getTitle = (): string => {
        const ogTitle = getMetaContent('og:title');
        if (ogTitle) return ogTitle;

        const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        return titleMatch ? titleMatch[1].trim() : '';
    };

    let hostname = '';
    try {
        hostname = new URL(url).hostname;
    } catch (e) {
        hostname = url;
    }

    // 统一使用 Google Favicon API，更可靠且格式统一
    const getFavicon = (): string => {
        return `https://www.google.com/s2/favicons?domain=${hostname}&sz=64`;
    };

    return {
        title: getTitle() || url,
        description: getMetaContent('og:description') || getMetaContent('description') || '',
        image: getMetaContent('og:image') || getMetaContent('twitter:image') || '',
        favicon: getFavicon(),
        localFavicon: '', // 后续 fetchMetadata 中填充
        siteName: getMetaContent('og:site_name') || hostname,
    };
}

/**
 * 从 Content-Type 推断文件扩展名
 */
function contentTypeToExt(contentType: string): string {
    const map: Record<string, string> = {
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/gif': '.gif',
        'image/svg+xml': '.svg',
        'image/x-icon': '.ico',
        'image/vnd.microsoft.icon': '.ico',
        'image/webp': '.webp',
    };
    return map[contentType.split(';')[0].trim()] || '.png';
}

/**
 * 下载 favicon 到本地
 * 支持：标准 URL、动态链接（从 Content-Type 推断格式）、data URL
 */
async function downloadFavicon(faviconUrl: string, pageUrl: string): Promise<string | null> {
    if (!faviconUrl) return null;

    try {
        // 确保目录存在
        if (!fs.existsSync(IMAGE_DIR)) {
            fs.mkdirSync(IMAGE_DIR, { recursive: true });
        }

        const hash = crypto.createHash('md5').update(faviconUrl).digest('hex').slice(0, 12);

        // 处理 data URL
        if (faviconUrl.startsWith('data:')) {
            const match = faviconUrl.match(/^data:image\/([^;]+);base64,(.+)$/);
            if (match) {
                let ext = match[1];
                if (ext === 'svg+xml') ext = 'svg';
                const filename = `favicon_${hash}.${ext}`;
                const localPath = path.join(IMAGE_DIR, filename);

                if (fs.existsSync(localPath)) {
                    return `/images/bookmarks/${filename}`;
                }

                const buffer = Buffer.from(match[2], 'base64');
                fs.writeFileSync(localPath, buffer);
                return `/images/bookmarks/${filename}`;
            }
            return null;
        }

        if (!isSafePublicHttpUrl(faviconUrl)) {
            console.warn(`     ⚠️ 已拦截不安全或内网 Favicon URL: ${faviconUrl}`);
            return null;
        }

        // 标准 HTTP 下载
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);

        const response = await safeFetch(faviconUrl, {
            signal: controller.signal,
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; BookmarkBot/1.0)',
            },
        });

        clearTimeout(timeout);

        if (!response.ok) {
            console.warn(`     ⚠️ Favicon 下载失败 (HTTP ${response.status})`);
            return null;
        }

        // 限制大小：跳过超过 500KB 的 favicon
        const contentLength = parseInt(response.headers.get('content-length') || '0');
        if (contentLength > 500 * 1024) {
            console.warn(`     ⚠️ Favicon 过大 (${(contentLength / 1024).toFixed(0)}KB)，跳过下载`);
            return null;
        }

        // 推断扩展名：优先从 URL 路径获取，否则从 Content-Type 推断
        let ext = path.extname(new URL(faviconUrl).pathname);
        if (!ext || ext === '.') {
            const contentType = response.headers.get('content-type') || '';
            ext = contentTypeToExt(contentType);
        }

        const filename = `favicon_${hash}${ext}`;
        const localPath = path.join(IMAGE_DIR, filename);

        // 如果文件已存在，直接返回
        if (fs.existsSync(localPath)) {
            return `/images/bookmarks/${filename}`;
        }

        const buffer = Buffer.from(await response.arrayBuffer());
        fs.writeFileSync(localPath, buffer);

        return `/images/bookmarks/${filename}`;
    } catch (error) {
        console.warn(`     ⚠️ Favicon 下载失败:`, error instanceof Error ? error.message : '');
        return null;
    }
}


/**
 * 下载并压缩图片到本地
 * 使用 Sharp 压缩：宽度1200px，WebP质量80
 */
async function downloadImage(imageUrl: string): Promise<string | null> {
    if (!imageUrl || !isSafePublicHttpUrl(imageUrl)) return null;

    try {
        // 确保目录存在
        if (!fs.existsSync(IMAGE_DIR)) {
            fs.mkdirSync(IMAGE_DIR, { recursive: true });
        }

        // 生成WebP文件名
        const hash = crypto.createHash('md5').update(imageUrl).digest('hex').slice(0, 12);
        const filename = `${hash}.webp`;
        const localPath = path.join(IMAGE_DIR, filename);

        // 如果文件已存在，直接返回
        if (fs.existsSync(localPath)) {
            return `/images/bookmarks/${filename}`;
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);

        const response = await safeFetch(imageUrl, {
            signal: controller.signal,
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; BookmarkBot/1.0)',
            },
        });

        clearTimeout(timeout);

        if (!response.ok) {
            console.warn(`     ⚠️ 图片下载失败 (HTTP ${response.status})`);
            return null;
        }

        let buffer: Buffer = Buffer.from(await response.arrayBuffer());

        // 压缩图片：宽度1200px，WebP质量80（Bookmark图片质量要求稍高）
        const originalInfo = await getImageInfo(buffer);
        buffer = await compressImage(buffer, { maxWidth: 1200, quality: 80, format: 'webp' });
        const compressedInfo = await getImageInfo(buffer);

        const reduction = ((1 - compressedInfo.size / originalInfo.size) * 100).toFixed(1);
        console.log(`     📊 ${formatSize(originalInfo.size)} → ${formatSize(compressedInfo.size)} (压缩${reduction}%)`);

        fs.writeFileSync(localPath, buffer);

        return `/images/bookmarks/${filename}`;
    } catch (error) {
        console.warn(`     ⚠️ 图片下载失败:`, error instanceof Error ? error.message : '');
        return null;
    }
}

/**
 * 抓取单个 URL 的元数据
 */
async function fetchMetadata(url: string): Promise<BookmarkMetadata | null> {
    if (!isSafePublicHttpUrl(url)) {
        failedUrls.push({ url, reason: 'Blocked non-public URL' });
        return null;
    }
    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);

        const response = await safeFetch(url, {
            signal: controller.signal,
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; BookmarkBot/1.0)',
                'Accept': 'text/html',
            },
        });

        clearTimeout(timeout);

        if (!response.ok) {
            failedUrls.push({ url, reason: `HTTP ${response.status}` });
            return null;
        }

        const html = await response.text();
        const metadata = parseMetadata(html, url);

        // 下载图片到本地
        let localImage = '';
        if (metadata.image) {
            console.log(`   📷 下载图片...`);
            localImage = await downloadImage(metadata.image) || '';
        }

        // 下载 favicon 到本地
        let localFavicon = '';
        if (metadata.favicon) {
            console.log(`   🔷 下载 favicon...`);
            localFavicon = await downloadFavicon(metadata.favicon, url) || '';
        }

        return {
            ...metadata,
            localImage,
            localFavicon,
        };
    } catch (error) {
        const reason = error instanceof Error ? error.message : 'Unknown error';
        failedUrls.push({ url, reason });
        return null;
    }
}


/**
 * 从 Markdown 文件中提取所有 bookmark URL
 */
function extractBookmarkUrls(contentDir: string): Set<string> {
    const urls = new Set<string>();
    const files = globSync(`${contentDir}/**/*.md`);

    const pattern = /::bookmark\{[^}]*url=["']([^"']+)["'][^}]*\}/g;

    for (const file of files) {
        const content = stripFencedCodeBlocks(fs.readFileSync(file, 'utf-8'));
        let match;
        while ((match = pattern.exec(content)) !== null) {
            if (isSafePublicHttpUrl(match[1])) {
                urls.add(match[1]);
            }
        }
    }

    return urls;
}

/**
 * 主函数
 */
async function main() {
    console.log('📚 Bookmark 元数据更新');
    console.log('------------------------');
    console.log(`📅 缓存有效期: 30 天`);
    console.log(`📁 图片存储: ${IMAGE_DIR}\n`);

    const urls = extractBookmarkUrls('src/content');
    console.log(`📎 发现 ${urls.size} 个书签链接\n`);

    if (urls.size === 0) {
        console.log('没有发现书签链接，跳过抓取。');
        return;
    }

    let cache: Cache = {};
    if (fs.existsSync(CACHE_FILE)) {
        try {
            cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
        } catch (e) {
            console.warn('⚠️ 缓存文件损坏，将重新创建');
        }
    }

    const now = Date.now();
    let updated = 0;
    let skipped = 0;

    for (const url of urls) {
        if (cache[url] && (now - cache[url].timestamp) < CACHE_TTL) {
            console.log(`⏩ 跳过 (缓存有效): ${url}`);
            skipped++;
            continue;
        }

        console.log(`🔄 抓取: ${url}`);
        const metadata = await fetchMetadata(url);

        if (metadata) {
            cache[url] = {
                timestamp: now,
                data: metadata,
            };
            console.log(`   ✅ ${metadata.title}`);
            if (metadata.localImage) {
                console.log(`   🖼️ ${metadata.localImage}`);
            }
            if (metadata.localFavicon) {
                console.log(`   🔷 ${metadata.localFavicon}`);
            }
            updated++;
        } else {
            if (cache[url]) {
                console.log(`   ⚠️ 使用旧缓存`);
            }
        }

        await new Promise(resolve => setTimeout(resolve, 500));
    }

    // 扫描全部完成后才执行：剔除已从内容中移除的书签，缓存与内容保持一致
    // （中途抛错不会走到这里，不会误删）
    let pruned = 0;
    for (const cachedUrl of Object.keys(cache)) {
        if (!urls.has(cachedUrl)) {
            delete cache[cachedUrl];
            pruned++;
        }
    }
    if (pruned > 0) {
        console.log(`\n🧽 移除 ${pruned} 个不再被引用的缓存条目`);
    }

    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf-8');

    console.log('\n------------------------');
    console.log(`✅ 完成: ${updated} 更新, ${skipped} 跳过`);

    // 输出失败警告（用于 CI 检测）
    if (failedUrls.length > 0) {
        console.log('\n');
        console.log('⚠️  ========================================');
        console.log('⚠️  以下书签链接抓取失败:');
        console.log('⚠️  ========================================');

        for (const { url, reason } of failedUrls) {
            console.log(`⚠️  - ${url}`);
            console.log(`⚠️    原因: ${reason}`);
        }

        console.log('⚠️  ========================================');
        console.log(`⚠️  共 ${failedUrls.length} 个链接抓取失败`);
        console.log('⚠️  ========================================\n');
        // 默认只告警不挂构建；CI 下设 SYNC_STRICT=1 可让抓取失败导致非零退出
        if (process.env.SYNC_STRICT === '1') process.exitCode = 1;
    }

    // 清理未被引用的图片
    cleanOrphanImages(cache);
}

/**
 * 清理 public/images/bookmarks/ 中未被引用的图片
 */
function cleanOrphanImages(cache: Cache) {
    console.log('\n🧹 清理未引用图片...');

    if (!fs.existsSync(IMAGE_DIR)) {
        console.log('   目录不存在，跳过清理');
        return;
    }

    // 1. 收集所有被引用的图片文件名
    const referencedImages = new Set<string>();
    for (const entry of Object.values(cache)) {
        if (entry.data.localImage) {
            referencedImages.add(path.basename(entry.data.localImage));
        }
        if (entry.data.localFavicon) {
            referencedImages.add(path.basename(entry.data.localFavicon));
        }
    }

    // 2. 扫描目录，找出孤立图片
    const allFiles = fs.readdirSync(IMAGE_DIR);
    const orphans = allFiles.filter(f => !referencedImages.has(f));

    if (orphans.length === 0) {
        console.log('   ✅ 没有需要清理的图片');
        return;
    }

    // 3. 删除孤立图片
    for (const orphan of orphans) {
        const filePath = path.join(IMAGE_DIR, orphan);
        try {
            fs.unlinkSync(filePath);
            console.log(`   🗑️ 删除: ${orphan}`);
        } catch (e) {
            console.warn(`   ⚠️ 删除失败: ${orphan}`);
        }
    }

    console.log(`   ✅ 已清理 ${orphans.length} 个未引用图片`);
}

main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});

