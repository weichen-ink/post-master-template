import { visit } from 'unist-util-visit';
import { applyUrlReplacements, parseImageAlt } from '../utils/url-replacer';

function normalizeClassList(className) {
    if (!className) return [];
    if (Array.isArray(className)) return className.filter(Boolean);
    if (typeof className === 'string') return className.split(/\s+/).filter(Boolean);
    return [];
}

/**
 * Rehype Plugin: LCP Optimization
 * 
 * Responsibilities:
 * 1. Identify the first image in the article (LCP candidate).
 * 2. Inject `loading="eager"`, `fetchpriority="high"`, and `decoding="async"` for the first image.
 * 3. Inject `loading="lazy"`, `decoding="async"` for all subsequent images.
 * 
 * Note: Actual image compression and format conversion (WebP) is handled by Astro's native pipeline.
 */
export default function rehypeOptimizeImage() {
    return (tree) => {
        let hasPriorityYoutubeCover = false;
        let hasPriorityContentImage = false;

        visit(tree, 'element', (node) => {
            if (node.tagName === 'img' && node.properties) {
                // Initialize property objects if they don't exist (defensive)
                if (!node.properties) node.properties = {};
                if (typeof node.properties.src === 'string') {
                    node.properties.src = applyUrlReplacements(node.properties.src);
                }

                // 解析 alt 中的排版尺寸语法（如 |300, \|300, 500, 图说|300）
                if (typeof node.properties.alt === 'string') {
                    const parsed = parseImageAlt(node.properties.alt);
                    node.properties.alt = parsed.alt;
                    if (parsed.width && !node.properties.width) {
                        node.properties.width = parsed.width;
                    }
                    if (parsed.height && !node.properties.height) {
                        node.properties.height = parsed.height;
                    }
                    if (parsed.style) {
                        node.properties.style = (node.properties.style ? node.properties.style + '; ' : '') + parsed.style;
                    }
                }

                const classList = normalizeClassList(node.properties.class || node.properties.className);
                const isComponentImage = classList.some((className) =>
                    className === 'media__image' ||
                    className === 'gallery-img' ||
                    className === 'bookmark__icon' ||
                    className === 'bookmark__thumbnail-image' ||
                    className === 'youtube-embed__cover'
                );
                const isYoutubeCover = classList.includes('youtube-embed__cover');

                if (!isComponentImage && !classList.includes('prose__image')) {
                    classList.push('prose__image');
                }

                if (classList.length > 0) {
                    node.properties.className = classList;
                }
                // class 与 className 并存会序列化出重复的 class 属性
                delete node.properties.class;

                if (isYoutubeCover && !hasPriorityYoutubeCover) {
                    node.properties.loading = 'eager';
                    node.properties.fetchpriority = 'high';
                    node.properties.decoding = 'sync';
                    hasPriorityYoutubeCover = true;
                } else if (!isComponentImage && !hasPriorityContentImage) {
                    // Give the first prose image its own high-priority slot.
                    node.properties.loading = 'eager';
                    node.properties.fetchpriority = 'high';
                    node.properties.decoding = 'sync';
                    hasPriorityContentImage = true;
                } else {
                    // Lazy Load Strategy: Defer off-screen images
                    // Only set if not already present (respect user manual overrides)
                    if (!node.properties.loading) node.properties.loading = 'lazy';
                    if (!node.properties.fetchpriority) node.properties.fetchpriority = 'auto';
                    // Use sync decoding for all images to prevent async pop-in flash
                    if (!node.properties.decoding) node.properties.decoding = 'sync';
                }
            }
        });
    };
}
