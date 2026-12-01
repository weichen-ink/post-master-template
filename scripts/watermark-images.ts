/**
 * 图片防抄袭水印合成脚本（构建期像素级烘焙）
 *
 * 读取根目录 site.config.json 的 watermark 配置：
 *   - watermark.enabled: 是否开启水印（默认 false；传入 --force 可强制本地预览）
 *   - watermark.text: 自定义水印文案（留空则默认使用 "@站点标题"）
 *   - watermark.minWidth: 触发加水印的最小图片宽度（默认 1000px，自动跳过小图标）
 *
 * 水印图源优先级：
 *   1. 若存在 src/assets/watermark/wm-light.png 与 wm-dark.png，优先使用自定义签名 PNG；
 *   2. 否则自动基于 watermark.text 动态生成高清深/浅双色矢量 SVG 水印层。
 *
 * 幂等：通过 scripts/.watermark-ledger.json 记录已处理产物 SHA-1，绝不重复叠加。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { globSync } from 'glob';
import sharp, { type FormatEnum } from 'sharp';
import { siteConfig } from '../src/site.config';

const CONTENT_DIR = 'src/content/posts';
const WM_LIGHT = 'src/assets/watermark/wm-light.png';
const WM_DARK = 'src/assets/watermark/wm-dark.png';
const LEDGER = 'scripts/.watermark-ledger.json';

const WM_WIDTH_RATIO = 0.16;
const MARGIN_RATIO = 0.03;
const LUMA_THRESHOLD = 140;

const FORCE = process.argv.includes('--force');
const ON_CI = Boolean(process.env.CI || process.env.GITHUB_ACTIONS || process.env.VERCEL);

function sha1(buf: Buffer): string {
    return crypto.createHash('sha1').update(buf).digest('hex');
}

function escapeXml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function buildSvgWatermark(label: string, mode: 'light' | 'dark'): Buffer {
    const safeText = escapeXml(label);
    const fill = mode === 'light' ? 'rgba(255,255,255,0.78)' : 'rgba(24,24,27,0.72)';
    const shadow = mode === 'light' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.35)';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="84" viewBox="0 0 360 84">
  <text x="348" y="56" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans CJK SC', sans-serif" font-size="32" font-weight="600" fill="${shadow}" dx="1" dy="1">${safeText}</text>
  <text x="348" y="56" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans CJK SC', sans-serif" font-size="32" font-weight="600" fill="${fill}">${safeText}</text>
</svg>`;
    return Buffer.from(svg, 'utf-8');
}

function loadLedger(): Set<string> {
    if (!fs.existsSync(LEDGER)) return new Set();
    try {
        return new Set(JSON.parse(fs.readFileSync(LEDGER, 'utf8')) as string[]);
    } catch {
        return new Set();
    }
}

function saveLedger(set: Set<string>): void {
    fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
    fs.writeFileSync(LEDGER, JSON.stringify([...set]));
}

function formatOptions(format?: string): Record<string, unknown> {
    if (format === 'jpeg' || format === 'jpg') return { quality: 90, mozjpeg: true };
    if (format === 'webp') return { quality: 85 };
    return {};
}

function collectCoverNames(): Set<string> {
    const set = new Set<string>();
    for (const md of globSync('src/content/{posts,pages}/**/*.md')) {
        const content = fs.readFileSync(md, 'utf8');
        const fm = content.split(/^---\s*$/m)[1] ?? '';
        const m = fm.match(/^cover:\s*(.+)$/m);
        if (!m) continue;
        let v = m[1].trim().replace(/^["']|["']$/g, '');
        const wiki = v.match(/\[\[([^\]]+)\]\]/);
        if (wiki) v = wiki[1];
        v = v.split('|')[0].trim();
        const base = v.split('/').pop();
        if (base) set.add(base);
    }
    return set;
}

async function main(): Promise<void> {
    if (!FORCE && (!ON_CI || !siteConfig.watermark.enabled)) {
        console.log('⏭️  跳过图片水印（未启用或非 CI 环境；可用 npm run watermark 手动预览）');
        return;
    }

    const minWidth = siteConfig.watermark.minWidth || 1000;
    const hasCustomPng = fs.existsSync(WM_LIGHT) && fs.existsSync(WM_DARK);
    const wmLabel = (siteConfig.watermark.text || `@${siteConfig.title}`).trim();

    const lightBuf = hasCustomPng ? fs.readFileSync(WM_LIGHT) : buildSvgWatermark(wmLabel, 'light');
    const darkBuf = hasCustomPng ? fs.readFileSync(WM_DARK) : buildSvgWatermark(wmLabel, 'dark');
    const wmAspect = hasCustomPng ? 82 / 245 : 84 / 360;

    const ledger = loadLedger();
    const coverNames = collectCoverNames();

    const files = globSync(`${CONTENT_DIR}/**/*.{png,jpg,jpeg,webp,PNG,JPG,JPEG,WEBP}`);
    if (files.length === 0) {
        console.log('⏭️  未发现正文图片，跳过水印处理');
        return;
    }
    console.log(`▶️  扫描 ${files.length} 张图（跳过 ${coverNames.size} 张封面），给宽 ≥ ${minWidth}px 的图片合成水印...`);

    let marked = 0;
    let skipped = 0;
    let failed = 0;

    for (const file of files) {
        if (coverNames.has(path.basename(file))) {
            skipped++;
            continue;
        }
        try {
            const orig = fs.readFileSync(file);
            if (ledger.has(sha1(orig))) {
                skipped++;
                continue;
            }

            const meta = await sharp(orig).metadata();
            const W = meta.width ?? 0;
            const H = meta.height ?? 0;
            if (W < minWidth || !H || (meta.pages ?? 1) > 1) {
                skipped++;
                continue;
            }

            const wmW = Math.round(W * WM_WIDTH_RATIO);
            const margin = Math.round(W * MARGIN_RATIO);
            const wmH = Math.max(16, Math.round(wmW * wmAspect));

            const wmLeft = Math.max(0, W - wmW - margin);
            const wmTop = Math.max(0, H - wmH - margin);
            const wmRegionW = Math.min(W - wmLeft, wmW);
            const wmRegionH = Math.min(H - wmTop, wmH);

            const { data: cornerData, info: cornerInfo } = await sharp(orig)
                .flatten({ background: '#ffffff' })
                .extract({ left: wmLeft, top: wmTop, width: wmRegionW, height: wmRegionH })
                .raw()
                .toBuffer({ resolveWithObject: true });

            let sumLuma = 0;
            const channels = cornerInfo.channels;
            const pixelCount = cornerData.length / channels;
            for (let i = 0; i < cornerData.length; i += channels) {
                sumLuma += 0.2126 * cornerData[i] + 0.7152 * cornerData[i + 1] + 0.0722 * cornerData[i + 2];
            }
            const cornerLuma = sumLuma / pixelCount;
            const wmSrc = cornerLuma > LUMA_THRESHOLD ? darkBuf : lightBuf;

            const wmImg = await sharp(wmSrc).resize({ width: wmW }).png().toBuffer();
            const realWmH = (await sharp(wmImg).metadata()).height ?? wmH;

            const out = await sharp(orig)
                .composite([{
                    input: wmImg,
                    top: Math.max(0, H - realWmH - margin),
                    left: wmLeft,
                }])
                .toFormat((meta.format ?? 'png') as keyof FormatEnum, formatOptions(meta.format))
                .toBuffer();

            fs.writeFileSync(file, out);
            ledger.add(sha1(out));
            saveLedger(ledger);
            marked++;
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            console.warn(`   ⚠️ ${path.basename(file)}: ${msg}`);
            failed++;
        }
    }

    saveLedger(ledger);
    console.log(`✅ 水印完成 — 加水印 ${marked} / 跳过 ${skipped}` + (failed ? ` / 失败 ${failed}` : ''));
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
