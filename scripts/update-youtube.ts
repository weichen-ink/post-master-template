/**
 * 视频封面图预抓取脚本 (KISS 原则)
 *
 * 构建前运行，扫描所有 Markdown 文件中的 ::video 视频引用，
 * 提取 YouTube videoId / Bilibili BV(av) 号并下载封面，
 * 使用 Sharp 压缩后保存到 public/images/youtube/ 与 public/images/bilibili/。
 * 压缩参数：宽度1280px，WebP质量75，显著减小文件大小，提升LCP性能。
 * 没有任何 JSON 缓存账本，纯依赖本地文件系统校验。
 *
 * 用法：npx tsx scripts/update-youtube.ts
 */

import fs from 'fs';
import path from 'path';
import { globSync } from 'glob';
import { compressImage, getImageInfo, formatSize } from '../src/utils/image-compressor';
import { extractYoutubeId, extractBilibiliId } from '../src/utils/youtube';

const IMAGE_DIR = 'public/images/youtube';
const BILIBILI_DIR = 'public/images/bilibili';

/**
 * 下载并压缩封面图
 * 自带降级重试 (maxresdefault -> hqdefault)
 * 使用 Sharp 压缩：1280px宽度，WebP质量75
 */
async function downloadCover(videoId: string): Promise<boolean> {
    const localPath = path.join(IMAGE_DIR, `${videoId}.webp`);

    // KISS: 直接检查文件是否存在，存在则秒跳过
    if (fs.existsSync(localPath)) {
        return true;
    }

    try {
        if (!fs.existsSync(IMAGE_DIR)) {
            fs.mkdirSync(IMAGE_DIR, { recursive: true });
        }

        // 优先下载高清原图 (1920x1080 JPG)
        let url = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
        let response = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(8000),
        });

        // 如果高清图不存在，降级到标清 (1280x720)
        if (!response.ok && response.status === 404) {
            url = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
            response = await fetch(url, {
                headers: { 'User-Agent': 'Mozilla/5.0' },
                signal: AbortSignal.timeout(8000),
            });
        }

        if (!response.ok) {
            console.warn(`   ⚠️ 封面下载失败 (${response.status}): ${videoId}`);
            return false;
        }

        let buffer: Buffer = Buffer.from(await response.arrayBuffer());

        // 有时候 Youtube 会返回一个 120 像素宽的默认空图片(其实是不存在的标志)，需要根据内容大小判断
        // 不落盘：写入会让 existsSync 缓存永久命中、再也不重试，且原始 JPEG 字节配 .webp 扩展名是坏文件
        if (buffer.length < 2000) {
            console.warn(`   ⚠️ 封面可能不存在 (视频失效或私有)，跳过写入，下次运行重试: ${videoId}`);
            return false;
        }

        // 压缩图片：宽度1280px，WebP质量75
        const originalInfo = await getImageInfo(buffer);
        buffer = await compressImage(buffer, { maxWidth: 1280, quality: 75, format: 'webp' });
        const compressedInfo = await getImageInfo(buffer);

        const reduction = ((1 - compressedInfo.size / originalInfo.size) * 100).toFixed(1);
        console.log(`   📊 ${formatSize(originalInfo.size)} → ${formatSize(compressedInfo.size)} (压缩${reduction}%)`);

        fs.writeFileSync(localPath, buffer);
        console.log(`   ✅ 成功保存: ${videoId}.webp`);
        return true;
    } catch (e: any) {
        console.warn(`   ⚠️ 下载发生异常: ${videoId} - ${e.message}`);
        return false;
    }
}

function stripFencedCodeBlocks(markdown: string): string {
    return markdown.replace(/^(`{3,}|~{3,})[\s\S]*?^\1[ \t]*$/gm, '');
}

/**
 * 提取所有视频引用：YouTube videoId + Bilibili BV(av) 号
 */
function extractAllVideoIds(contentDir: string): { youtube: Set<string>; bilibili: Set<string> } {
    const youtube = new Set<string>();
    const bilibili = new Set<string>();
    const files = globSync(`${contentDir}/**/*.md`);

    // 匹配 ::video
    const regex = /::video(?:\[([^\]]+)\])?(?:\{([^}]+)\})?/g;

    const grab = (attrStr: string, name: string) => {
        const m = attrStr.match(new RegExp(`${name}=["']([^"']+)["']`));
        return m ? m[1] : '';
    };

    for (const file of files) {
        const content = stripFencedCodeBlocks(fs.readFileSync(file, 'utf-8'));
        let match;
        while ((match = regex.exec(content)) !== null) {
            // match[1] 是 [] 里的 URL（旧写法），match[2] 是 {} 里的属性字符串
            const bracketUrl = match[1] || '';
            const attrStr = match[2] || '';

            // YouTube：[] > youtube= > url=
            const ytUrl = bracketUrl || grab(attrStr, 'youtube') || grab(attrStr, 'url');
            const videoId = extractYoutubeId(ytUrl);
            if (videoId) youtube.add(videoId);

            // Bilibili：bilibili=
            const biliUrl = grab(attrStr, 'bilibili');
            const biliId = extractBilibiliId(biliUrl);
            if (biliId) bilibili.add(biliId);
        }
    }
    return { youtube, bilibili };
}

/**
 * 下载 Bilibili 封面：先查 view API 拿 pic，再带 Referer 下载并压缩
 */
async function downloadBilibiliCover(id: string): Promise<boolean> {
    const localPath = path.join(BILIBILI_DIR, `${id}.webp`);
    if (fs.existsSync(localPath)) return true;

    try {
        if (!fs.existsSync(BILIBILI_DIR)) {
            fs.mkdirSync(BILIBILI_DIR, { recursive: true });
        }

        const param = id.startsWith('BV') ? `bvid=${id}` : `aid=${id.replace(/^av/, '')}`;
        const apiUrl = `https://api.bilibili.com/x/web-interface/view?${param}`;
        const apiRes = await fetch(apiUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.bilibili.com' },
            signal: AbortSignal.timeout(8000),
        });

        if (!apiRes.ok) {
            console.warn(`   ⚠️ B站接口请求失败 (${apiRes.status}): ${id}`);
            return false;
        }

        const json: any = await apiRes.json();
        if (json.code !== 0 || !json?.data?.pic) {
            console.warn(`   ⚠️ B站封面信息缺失 (${json.code}: ${json.message || '无 pic'}): ${id}`);
            return false;
        }

        const picUrl = String(json.data.pic).replace(/^http:\/\//, 'https://');
        const imgRes = await fetch(picUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.bilibili.com' },
            signal: AbortSignal.timeout(8000),
        });

        if (!imgRes.ok) {
            console.warn(`   ⚠️ B站封面下载失败 (${imgRes.status}): ${id}`);
            return false;
        }

        let buffer: Buffer = Buffer.from(await imgRes.arrayBuffer());
        const originalInfo = await getImageInfo(buffer);
        buffer = await compressImage(buffer, { maxWidth: 1280, quality: 75, format: 'webp' });
        const compressedInfo = await getImageInfo(buffer);

        const reduction = ((1 - compressedInfo.size / originalInfo.size) * 100).toFixed(1);
        console.log(`   📊 ${formatSize(originalInfo.size)} → ${formatSize(compressedInfo.size)} (压缩${reduction}%)`);

        fs.writeFileSync(localPath, buffer);
        console.log(`   ✅ 成功保存: ${id}.webp`);
        return true;
    } catch (e: any) {
        console.warn(`   ⚠️ B站封面发生异常: ${id} - ${e.message}`);
        return false;
    }
}

/**
 * 清理某个目录下未被引用的孤立封面图
 */
function cleanOrphanCovers(dir: string, activeIds: Set<string>, label: string) {
    console.log(`\n🧹 清理未引用的 ${label} 封面`);
    if (!fs.existsSync(dir)) return;

    // 安全阀：扫描结果为空时跳过清理。空集更可能是内容迁移中途或扫描异常，
    // 而非「所有视频都被删了」——避免一次性误删全部缓存封面。
    if (activeIds.size === 0) {
        console.log('   ⏭️ 未扫描到任何引用，跳过清理（避免误删）');
        return;
    }

    const files = fs.readdirSync(dir);
    let deleted = 0;

    for (const file of files) {
        if (!file.endsWith('.webp') && !file.endsWith('.jpg')) continue;
        const id = file.replace('.webp', '').replace('.jpg', '');

        if (!activeIds.has(id)) {
            try {
                fs.unlinkSync(path.join(dir, file));
                console.log(`   🗑️ 删除冗余图片: ${file}`);
                deleted++;
            } catch (e) {
                console.warn(`   ⚠️ 删除失败: ${file}`);
            }
        }
    }

    if (deleted === 0) {
        console.log('   ✅ 没有需要清理的冗余封面');
    } else {
        console.log(`   ✅ 已清理 ${deleted} 张冗余封面`);
    }
}

async function fetchCovers(
    ids: Set<string>,
    dir: string,
    label: string,
    downloader: (id: string) => Promise<boolean>,
): Promise<number> {
    let skipped = 0;
    let downloaded = 0;
    let failed = 0;

    for (const id of ids) {
        const localPath = path.join(dir, `${id}.webp`);
        if (fs.existsSync(localPath)) {
            skipped++;
        } else {
            console.log(`🔄 正在拉取 ${label}: ${id} ...`);
            const success = await downloader(id);
            if (success) downloaded++;
            else failed++;
        }
        // 温柔抓取，避免并发墙
        await new Promise(r => setTimeout(r, 50));
    }

    console.log(`✅ ${label} 封面检查完成 — 跳过 ${skipped} / 下载 ${downloaded}` + (failed ? ` / 失败 ${failed}` : ''));
    return failed;
}

async function main() {
    console.log('▶️ 开始抓取视频封面图...');
    const { youtube, bilibili } = extractAllVideoIds('src/content');
    console.log(`📎 共扫描到 ${youtube.size} 个 YouTube、${bilibili.size} 个 Bilibili 视频引用\n`);

    const ytFailed = await fetchCovers(youtube, IMAGE_DIR, 'YouTube', downloadCover);
    const biliFailed = await fetchCovers(bilibili, BILIBILI_DIR, 'Bilibili', downloadBilibiliCover);

    const failed = ytFailed + biliFailed;
    if (failed > 0) {
        // 失败显形：默认告警不挂构建；CI 下设 SYNC_STRICT=1 可让其失败
        console.warn(`\n⚠️ 共 ${failed} 个封面未能下载`);
        if (process.env.SYNC_STRICT === '1') process.exitCode = 1;
    }

    cleanOrphanCovers(IMAGE_DIR, youtube, 'YouTube');
    cleanOrphanCovers(BILIBILI_DIR, bilibili, 'Bilibili');
}

main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
