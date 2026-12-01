import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import { siteConfig } from './src/site.config';
import { prepareWatermarks } from './scripts/watermark-images';
import remarkObsidian from './src/plugins/remark-obsidian.mjs';
import remarkDirective from 'remark-directive';
import remarkDirectives from './src/plugins/remark-directives.mjs';
import remarkSmartAutolinkFix from './src/plugins/remark-smart-autolink-fix.mjs';
import rehypeMermaidPre from './src/plugins/rehype-mermaid-pre.mjs';
import rehypeOptimizeImage from './src/plugins/rehype-optimize-image.mjs';
import rehypeSitePath from './src/plugins/rehype-site-path.mjs';
import rehypeTableWrapper from './src/plugins/rehype-table-wrapper.mjs';
import sitemap from '@astrojs/sitemap';
import compress from 'astro-compress';
import rehypeExternalLinks from 'rehype-external-links';

function stripViteFsPrefix(id) {
    if (!id.startsWith('/@fs/')) return id;
    const absolute = id.slice('/@fs/'.length);
    return path.isAbsolute(absolute) ? absolute : `/${absolute}`;
}

function resolveContentAssets() {
    const encoded = /%[0-9A-Fa-f]{2}/;
    let watermarks;
    return {
        name: 'resolve-content-assets',
        enforce: 'pre',
        async config(_config, { command }) {
            if (command === 'build') {
                watermarks ??= prepareWatermarks();
                await watermarks;
            }
        },
        async resolveId(id, importer) {
            const isRelative = id.startsWith('./') || id.startsWith('../');
            if (!path.isAbsolute(id) && (!isRelative || !importer)) return null;
            if (id.includes('?')) return null; // Astro resolves content image imports again without its query.

            const sourcePath = stripViteFsPrefix(id);
            let decodedPath = sourcePath;
            if (isRelative && encoded.test(sourcePath)) {
                try {
                    decodedPath = decodeURIComponent(sourcePath);
                } catch {
                    return null;
                }
            }

            const original = isRelative
                ? path.resolve(path.dirname(stripViteFsPrefix(importer)), decodedPath)
                : path.resolve(sourcePath.startsWith('/src/') ? `.${sourcePath}` : sourcePath);
            const derivative = (await watermarks)?.get(original);
            if (derivative) return derivative.split(path.sep).join('/');
            return decodedPath !== sourcePath && fs.existsSync(original) ? original : null;
        },
    };
}

const base = process.env.BASE_PATH || "/";
const githubPages = process.env.POST_MASTER_GITHUB_PAGES === "true";

// https://astro.build/config
export default defineConfig({
    // 全局图片优化配置
    image: {
        // 使用 Sharp 服务进行图片处理
        service: {
            entrypoint: 'astro/assets/services/sharp',
            config: {
                limitInputPixels: false, // 允许处理大图
                webp: {
                    quality: 85, // 85 高清标准，消除文字与截屏边缘伪影，兼顾快速构建
                },
                jpeg: {
                    quality: 85,
                },
            }
        },
    },
    // 网站地址（RSS 必需，生成 Sitemap 使用）——优先读取 CI 注入的 SITE_URL，默认取 src/site.config.ts
    site: process.env.SITE_URL || siteConfig.siteUrl,
    base,
    // 统一 URL 格式：不使用尾部斜杠
    // 避免 /posts/about 和 /posts/about/ 被视为不同页面
    trailingSlash: githubPages ? 'always' : 'never',
    prefetch: {
        prefetchAll: true,
        defaultStrategy: 'hover'
    },
    integrations: [
        sitemap(),
        compress({
            HTML: true,
            CSS: true,
            JavaScript: true,
            Image: false, // Astro 已优化图片，无需重复
            SVG: false,
        }),
    ],
    build: {
        format: githubPages ? 'directory' : 'file',
        inlineStylesheets: 'auto'
    },
    markdown: {
        processor: unified({
            remarkPlugins: [remarkDirective, remarkObsidian, remarkDirectives, remarkSmartAutolinkFix],
            rehypePlugins: [
                rehypeMermaidPre,
                rehypeOptimizeImage,
                rehypeTableWrapper,
                [rehypeSitePath, { base, directoryRoutes: githubPages }],
                [
                    rehypeExternalLinks,
                    {
                        target: '_blank',
                        rel: ['noopener', 'noreferrer']
                    }
                ]
            ],
        }),
        syntaxHighlight: {
            type: 'shiki',
            excludeLangs: ['mermaid'],
        },
        shikiConfig: {
            themes: {
                light: 'github-light',
                dark: 'one-dark-pro',
            },
            defaultColor: false,
            wrap: true,
        },
    },
    server: {
        host: true, // 允许局域网访问
    },
    vite: {
        define: {
            'import.meta.env.POST_MASTER_DIRECTORY_ROUTES': JSON.stringify(String(githubPages)),
        },
        plugins: [resolveContentAssets()],
        server: {
            allowedHosts: siteConfig.dev.allowedHosts,
        },
        build: {
            // Mermaid's diagram renderers are lazy-loaded chunks. Some individual renderers
            // exceed Vite's generic 500KB warning threshold without affecting initial page JS.
            chunkSizeWarningLimit: 700,
            rollupOptions: {
                external: ['/pagefind/pagefind.js'],
            },
        },
    },
});
