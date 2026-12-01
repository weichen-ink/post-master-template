/**
 * 本地媒体准备脚本（视频 + 音频）
 *
 * 构建前运行，把 src/content/posts 下的视频/音频文件复制到 public/media/，
 * 让它们能通过 /media/<文件名> 被静态服务。
 *
 * 为什么需要这一步：图片有 Astro 内建的 astro:assets 管线会自动处理并输出到
 * dist；但视频/音频没有对应管线，相对路径不会被处理、文件进不了 dist。
 * 所以照搬 update-youtube 的套路——构建时把资源抓到 public/ 交给 Astro 原样服务。
 *
 * 配套语法（在 src/plugins/remark-obsidian.mjs 里处理）：
 *   ![[demo.webm]] → <video src="/media/demo.webm">
 *   ![[voice.mp3]] → <audio src="/media/voice.mp3">
 *
 * 幂等：按「文件大小」比对，未变化则跳过；源文件删除后自动清理 public/media 的孤儿。
 * public/media 已在 .gitignore（构建产物，不进仓库；媒体源文件仍在 src/content）。
 *
 * 用法：npx tsx scripts/prepare-media.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { globSync } from 'glob';

const CONTENT_DIRS = ['src/content/posts', 'src/content/books'];
const OUT_DIR = 'public/media';

// 扩展名需与 src/plugins/remark-obsidian.mjs 的判定保持一致
const VIDEO_EXTS = ['webm', 'mp4', 'mov', 'm4v', 'ogv'];
const AUDIO_EXTS = ['mp3', 'm4a', 'wav', 'aac', 'flac', 'ogg', 'opus', 'oga'];
const EXTS = [...VIDEO_EXTS, ...AUDIO_EXTS];

function main(): void {
    const files = CONTENT_DIRS.flatMap((dir) =>
        globSync(`${dir}/**/*.{${EXTS.join(',')},${EXTS.map((e) => e.toUpperCase()).join(',')}}`)
    );

    fs.mkdirSync(OUT_DIR, { recursive: true });

    const wanted = new Set<string>();
    let copied = 0;
    let skipped = 0;

    for (const src of files) {
        const base = path.basename(src);
        if (wanted.has(base)) {
            console.warn(`   ⚠️ 媒体文件名重复，后者被忽略：${base}`);
            continue;
        }
        wanted.add(base);

        const dest = path.join(OUT_DIR, base);
        const srcStat = fs.statSync(src);
        if (fs.existsSync(dest) && fs.statSync(dest).size === srcStat.size) {
            skipped++;
            continue;
        }
        fs.copyFileSync(src, dest);
        copied++;
    }

    // 清理孤儿：源里已不存在的媒体，从 public/media 删掉
    let removed = 0;
    if (fs.existsSync(OUT_DIR)) {
        for (const f of fs.readdirSync(OUT_DIR)) {
            if (!wanted.has(f)) {
                fs.unlinkSync(path.join(OUT_DIR, f));
                removed++;
            }
        }
    }

    console.log(
        `✅ 媒体准备完成 — 复制 ${copied} / 跳过 ${skipped} / 服务 ${wanted.size} 个` +
        (removed ? ` / 清理 ${removed}` : '')
    );
}

main();
