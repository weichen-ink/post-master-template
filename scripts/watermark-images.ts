/**
 * 图片防抄袭水印合成脚本（构建期像素级烘焙，参考 File Master 水印规则）
 *
 * 读取根目录 site.config.json 的 watermark 配置：
 *   - watermark.enabled: 是否开启水印（默认 false；传入 --force 可强制本地预览）
 *   - watermark.type: 水印类型 'text'（文字）| 'image'（图片）| 'tile'（斜向平铺）
 *   - watermark.position: 落点 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center'
 *   - watermark.opacity: 透明度 0.05 ~ 1.0（默认 0.65）
 *   - watermark.scale: 水印宽度占原图比例 0.05 ~ 0.5（默认 0.16）
 *   - watermark.margin: 距边缘像素边距（默认 24）
 *   - watermark.minWidth: 触发加水印的最小图片宽度（默认 1000px，自动跳过小图标）
 *   - watermark.text: 文字/平铺水印文案（留空则默认使用 "@站点标题"）
 *   - watermark.image / watermark.imageDark: 图片水印路径（支持仓库内路径或 https:// 远程图片）
 *   - watermark.autoContrast: 是否按落点亮度自动切换深/浅色（默认 true）
 *   - watermark.color / watermark.colorDark: 浅色/深色文字水印颜色
 *
 * 幂等：通过 scripts/.watermark-ledger.json 记录已处理产物 SHA-1，绝不重复叠加。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { globSync } from 'glob';
import sharp, { type FormatEnum } from 'sharp';
import { siteConfig } from '../src/site.config';
import { fetchPublicResource } from './public-fetch';

const CONTENT_DIR = 'src/content/posts';
const DEFAULT_WM_LIGHT = 'src/assets/watermark/wm-light.png';
const DEFAULT_WM_DARK = 'src/assets/watermark/wm-dark.png';
const LEDGER = 'scripts/.watermark-ledger.json';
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

function buildTextSvg(label: string, color: string, opacity: number, isDark: boolean): Buffer {
    const safeText = escapeXml(label);
    const shadow = isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="84" viewBox="0 0 360 84">
  <g opacity="${opacity.toFixed(2)}">
    <text x="348" y="56" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans CJK SC', sans-serif" font-size="32" font-weight="600" fill="${shadow}" dx="1" dy="1">${safeText}</text>
    <text x="348" y="56" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans CJK SC', sans-serif" font-size="32" font-weight="600" fill="${escapeXml(color)}">${safeText}</text>
  </g>
</svg>`;
    return Buffer.from(svg, 'utf-8');
}

function buildTileSvg(label: string, width: number, height: number, color: string, opacity: number): Buffer {
    const safeText = escapeXml(label);
    const stepX = Math.max(220, Math.round(width * 0.28));
    const stepY = Math.max(140, Math.round(stepX * 0.62));
    const fontSize = Math.max(18, Math.round(stepX * 0.095));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs>
    <pattern id="pm-wm-tile" width="${stepX}" height="${stepY}" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
      <text x="${Math.round(stepX / 2)}" y="${Math.round(stepY / 2)}" text-anchor="middle" dominant-baseline="middle"
        font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans CJK SC', sans-serif"
        font-size="${fontSize}" font-weight="600" fill="${escapeXml(color)}" fill-opacity="${(opacity * 0.55).toFixed(2)}">${safeText}</text>
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="url(#pm-wm-tile)" />
</svg>`;
    return Buffer.from(svg, 'utf-8');
}

async function loadImageSource(src: string): Promise<Buffer | null> {
    const trimmed = src.trim();
    if (!trimmed) return null;
    if (/^https?:\/\//i.test(trimmed)) {
        try {
            const res = await fetchPublicResource(trimmed);
            if (!res.ok) return null;
            return Buffer.from(await res.arrayBuffer());
        } catch {
            return null;
        }
    }
    const cleanRel = trimmed.replace(/^\/+/, '');
    const root = fs.realpathSync('.');
    for (const candidate of [cleanRel, path.join('public', cleanRel)]) {
        const resolved = path.resolve(root, candidate);
        if (!resolved.startsWith(root + path.sep) || !fs.existsSync(resolved)) continue;
        const real = fs.realpathSync(resolved);
        if (real.startsWith(root + path.sep) && fs.statSync(real).isFile()) {
            return fs.readFileSync(real);
        }
    }
    return null;
}

async function applyOpacity(buf: Buffer, opacity: number): Promise<Buffer> {
    if (opacity >= 0.99) return buf;
    const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 3; i < data.length; i += 4) {
        data[i] = Math.round(data[i] * opacity);
    }
    return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

function computePosition(
    pos: string,
    imgW: number,
    imgH: number,
    wmW: number,
    wmH: number,
    margin: number
): { left: number; top: number } {
    switch (pos) {
        case 'top-left':
            return { left: margin, top: margin };
        case 'top-right':
            return { left: Math.max(0, imgW - wmW - margin), top: margin };
        case 'bottom-left':
            return { left: margin, top: Math.max(0, imgH - wmH - margin) };
        case 'center':
            return {
                left: Math.max(0, Math.round((imgW - wmW) / 2)),
                top: Math.max(0, Math.round((imgH - wmH) / 2)),
            };
        case 'bottom-right':
        default:
            return {
                left: Math.max(0, imgW - wmW - margin),
                top: Math.max(0, imgH - wmH - margin),
            };
    }
}

async function measureRegionLuma(
    orig: Buffer,
    left: number,
    top: number,
    width: number,
    height: number
): Promise<number> {
    const { data, info } = await sharp(orig)
        .flatten({ background: '#ffffff' })
        .extract({ left, top, width: Math.max(1, width), height: Math.max(1, height) })
        .raw()
        .toBuffer({ resolveWithObject: true });
    let sum = 0;
    const ch = info.channels;
    const pixels = Math.max(1, data.length / ch);
    for (let i = 0; i < data.length; i += ch) {
        sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    return sum / pixels;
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
    const wm = siteConfig.watermark;
    if (!FORCE && (!ON_CI || !wm.enabled)) {
        console.log('⏭️  跳过图片水印（未启用或非 CI 环境；可用 npm run watermark 手动预览）');
        return;
    }

    const wmLabel = (wm.text || `@${siteConfig.title}`).trim();
    const minWidth = wm.minWidth || 1000;
    const opacity = wm.opacity ?? 0.65;
    const scale = wm.scale ?? 0.16;
    const margin = wm.margin ?? 24;
    const autoContrast = wm.autoContrast !== false;

    let lightImgBuf: Buffer | null = null;
    let darkImgBuf: Buffer | null = null;
    if (wm.type === 'image') {
        lightImgBuf =
            (await loadImageSource(wm.image)) ||
            (fs.existsSync(DEFAULT_WM_LIGHT) ? fs.readFileSync(DEFAULT_WM_LIGHT) : null);
        darkImgBuf =
            (await loadImageSource(wm.imageDark)) ||
            (fs.existsSync(DEFAULT_WM_DARK) ? fs.readFileSync(DEFAULT_WM_DARK) : null) ||
            lightImgBuf;
    }

    const lightTextBuf = buildTextSvg(wmLabel, wm.color || '#ffffff', opacity, false);
    const darkTextBuf = buildTextSvg(wmLabel, wm.colorDark || '#111827', opacity, true);

    const ledger = loadLedger();
    const coverNames = collectCoverNames();

    const files = globSync(`${CONTENT_DIR}/**/*.{png,jpg,jpeg,webp,PNG,JPG,JPEG,WEBP}`);
    if (files.length === 0) {
        console.log('⏭️  未发现正文图片，跳过水印处理');
        return;
    }
    console.log(`▶️  扫描 ${files.length} 张图（跳过 ${coverNames.size} 张封面），模式: ${wm.type}，宽 ≥ ${minWidth}px...`);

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

            let compositeInput: { input: Buffer; top: number; left: number };

            if (wm.type === 'tile') {
                const luma = autoContrast ? await measureRegionLuma(orig, 0, 0, W, H) : 0;
                const tileColor = autoContrast && luma > LUMA_THRESHOLD ? (wm.colorDark || '#111827') : (wm.color || '#ffffff');
                const tileBuf = buildTileSvg(wmLabel, W, H, tileColor, opacity);
                compositeInput = { input: tileBuf, top: 0, left: 0 };
            } else {
                const useImage = wm.type === 'image' && Boolean(lightImgBuf);
                const wmW = Math.max(48, Math.round(W * scale));
                const estWmH = Math.max(16, Math.round(wmW * 0.25));
                const estPos = computePosition(wm.position, W, H, wmW, estWmH, margin);

                let useDark = false;
                if (autoContrast) {
                    const luma = await measureRegionLuma(
                        orig,
                        estPos.left,
                        estPos.top,
                        Math.min(W - estPos.left, wmW),
                        Math.min(H - estPos.top, estWmH)
                    );
                    useDark = luma > LUMA_THRESHOLD;
                }

                const rawSrc = useImage
                    ? (useDark ? darkImgBuf! : lightImgBuf!)
                    : (useDark ? darkTextBuf : lightTextBuf);

                let wmImg: Buffer = await sharp(rawSrc).resize({ width: wmW }).png().toBuffer();
                if (useImage) {
                    wmImg = await applyOpacity(wmImg, opacity);
                }
                const wmMeta = await sharp(wmImg).metadata();
                const realWmW = wmMeta.width ?? wmW;
                const realWmH = wmMeta.height ?? estWmH;
                const finalPos = computePosition(wm.position, W, H, realWmW, realWmH, margin);
                compositeInput = { input: wmImg, top: finalPos.top, left: finalPos.left };
            }

            const out = await sharp(orig)
                .composite([compositeInput])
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
