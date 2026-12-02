/**
 * Remark Directives Plugin
 * 
 * 修复内容：
 * 1. Collapse: 正确提取 label 避免显示 "true"
 * 2. Collapse: 将内容区域包裹在 div.collapse-content 中以应用样式
 * 3. Columns: 确保嵌套结构正确处理
 */

import { visit } from 'unist-util-visit';
import fs from 'fs';
import path from 'path';
import sizeOf from 'image-size';
import { resolveAssetPath, resolveForAstro } from '../utils/file-resolver';
import { extractYoutubeId, extractBilibiliId } from '../utils/youtube';

function sanitizeSafeUrl(rawUrl, fallback = '#') {
    if (!rawUrl || typeof rawUrl !== 'string') return fallback;
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('\\\\')) return fallback;
    if (trimmed.startsWith('/') || trimmed.startsWith('#') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
        return trimmed;
    }
    try {
        const parsed = new URL(trimmed);
        const proto = parsed.protocol.toLowerCase();
        if (proto === 'http:' || proto === 'https:' || proto === 'mailto:') {
            return trimmed;
        }
    } catch {
        if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
            return trimmed;
        }
    }
    return fallback;
}

/**
 * 解析图片路径
 * 支持:
 * 1. WikiLink: [[filename.png]]
 * 2. Markdown Link: [text](path.png) 或 [text](url-encoded-path.png)
 * 3. 直接 URL 或路径
 * 
 * @param {string} imgAttr - 图片属性值
 * @param {string} currentFileDir - 当前文件目录
 * @returns {string} - 解析后的图片路径
 */
function resolveImagePath(imgAttr, currentFileDir) {
    if (!imgAttr) return '';

    // 1. WikiLink 格式: [[filename.png]]
    const wikiMatch = imgAttr.match(/^\[\[(.+?)\]\]$/);
    if (wikiMatch) {
        const filename = wikiMatch[1];
        let resolved = resolveForAstro(filename, currentFileDir) || imgAttr;
        // 确保本地文件是相对路径
        if (resolved && path.isAbsolute(resolved) && currentFileDir) {
            const rel = path.relative(currentFileDir, resolved);
            resolved = rel.startsWith('.') ? rel : './' + rel;
        }
        return resolved;
    }

    // 2. Markdown Link 格式: [text](path.png) 或 [text](url-encoded-path)
    const mdLinkMatch = imgAttr.match(/^\[([^\]]*)\]\((.+?)\)$/);
    if (mdLinkMatch) {
        let linkPath = mdLinkMatch[2];
        // URL 解码（Obsidian 可能编码中文文件名）
        try {
            linkPath = decodeURIComponent(linkPath);
        } catch (e) {
            // 解码失败则使用原路径
        }
        // 尝试解析为本地文件
        let resolved = resolveForAstro(linkPath, currentFileDir);
        if (resolved) {
            if (path.isAbsolute(resolved) && currentFileDir) {
                const rel = path.relative(currentFileDir, resolved);
                resolved = rel.startsWith('.') ? rel : './' + rel;
            }
            return resolved;
        }
        // 无法解析则返回原路径（可能是外部 URL 或 .md 文件路径）
        return linkPath;
    }

    // 3. 直接 URL 或路径
    return imgAttr;
}

// 模块级缓存：bookmarks.json 只在首次使用时读取一次，避免每个 Markdown 文件都触发 I/O
let _bookmarkCache = null;

function getBookmarkCache() {
    if (_bookmarkCache !== null) return _bookmarkCache;

    const cachePath = path.resolve(process.cwd(), 'src/data/bookmarks.json');
    if (fs.existsSync(cachePath)) {
        try {
            _bookmarkCache = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
        } catch (e) {
            console.error(`[remark-directives] 💥 Failed to parse bookmarks cache:`, e);
            _bookmarkCache = {};
        }
    } else {
        console.error(`[remark-directives] ⚠️ Cache file not found: ${cachePath}`);
        _bookmarkCache = {};
    }

    return _bookmarkCache;
}

export default function remarkDirectives() {
    return (tree, file) => {
        const currentFileDir = file.dirname || (file.path ? path.dirname(file.path) : process.cwd());

        visit(tree, (node) => {
            if (node.type === 'containerDirective') {
                if (node.name === 'collapse' || node.name === 'details') {
                    handleCollapse(node);
                } else if (node.name === 'columns' || node.name === 'cols') {
                    handleColumns(node);
                } else if (node.name === 'col') {
                    handleCol(node);
                } else if (node.name === 'gallery') {
                    handleGallery(node);
                } else if (node.name === 'cards') {
                    handleCards(node, currentFileDir);
                }
            } else if (node.type === 'leafDirective') {
                if (node.name === 'button' || node.name === 'btn') {
                    handleButton(node);
                } else if (node.name === 'media') {
                    handleMedia(node, currentFileDir);
                } else if (node.name === 'bookmark') {
                    handleBookmark(node, currentFileDir);
                } else if (node.name === 'card') {
                    handleCard(node, currentFileDir);
                } else if (node.name === 'video') {
                    handleYoutube(node);
                }
            } else if (node.type === 'textDirective') {
                // 未识别的 text directive（如 :00 被误解析为 directive）
                // 还原为原始文本，避免渲染为空 <div>
                const childText = (node.children || []).map(c => c.value || '').join('');
                node.type = 'text';
                node.value = `:${node.name}${childText ? `[${childText}]` : ''}`;
                delete node.children;
                delete node.name;
                delete node.attributes;
            }
        });
    };
}

function handleCollapse(node) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};

    // 1. 确定标题文本
    let summaryText = attributes.title || '点击展开';

    // 检查第一个子节点是否为 directiveLabel (即 [方括号] 中的内容)
    if (node.children && node.children.length > 0) {
        const firstChild = node.children[0];
        // directiveLabel 是一个布尔标记，表示这个段落是标签
        if (firstChild.data && firstChild.data.directiveLabel) {
            // 获取标签内的文本
            if (firstChild.children && firstChild.children.length > 0) {
                summaryText = firstChild.children.map(c => c.value || '').join('');
            }
            // 从内容子节点中移除标签节点
            node.children.shift();
        }
    }

    // 2. 设置 details 元素属性
    data.hName = 'details';
    data.hProperties = {
        class: 'directive-collapse',
        open: attributes.open !== undefined
    };

    // 3. 构建 summary 节点
    const summary = {
        type: 'paragraph',
        data: { hName: 'summary' },
        children: [{ type: 'text', value: summaryText }]
    };

    // 4. 构建内容容器 div.collapse-content
    // 必须有这个容器才能应用背景色和 padding
    const content = {
        type: 'element',
        data: {
            hName: 'div',
            hProperties: { class: 'collapse-content' }
        },
        children: node.children // 剩余的所有子节点放入 div 中
    };

    // 5. 重组 details 的子节点
    node.children = [summary, content];
}

function handleColumns(node) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};
    const cols = Math.max(1, Math.min(6, parseInt(attributes.cols, 10) || 2));

    data.hName = 'div';
    data.hProperties = {
        class: 'directive-columns',
        style: `--cols: ${cols}`
    };
}

function handleCol(node) {
    const data = node.data || (node.data = {});
    data.hName = 'div';
    data.hProperties = { class: 'directive-col' };
}

// function handleGallery(node) removed (duplicate)

/**
 * Button 按钮
 * 
 * 语法: ::button{text="按钮文字" href="https://..." style="primary|secondary|..."}
 */
function handleButton(node) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};

    const href = sanitizeSafeUrl(attributes.href || '#');
    const text = attributes.text || '按钮';
    const rawStyle = String(attributes.style || 'green').trim();
    const lowerStyle = rawStyle.toLowerCase();
    const allowedStyles = new Set(['primary', 'secondary', 'green', 'blue', 'orange', 'purple', 'gray']);
    const isCustomHex = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(rawStyle);
    const style = allowedStyles.has(lowerStyle) ? lowerStyle : isCustomHex ? 'custom' : 'green';

    data.hName = 'a';
    data.hProperties = {
        href,
        class: `directive-button directive-button--${style}`,
        role: 'button',
        ...(isCustomHex ? { style: `--pm-btn-color: ${rawStyle}` } : {})
    };

    // 强制设置子节点为文本
    node.children = [{ type: 'text', value: text }];
}

/**
 * Media 通用图片排版
 *
 * 语法:
 * ::media{src="[[image.png]]" alt="说明" align="right" width="320" shape="circle" effect="lift" caption="题注"}
 */
function handleMedia(node, currentFileDir) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};

    const srcAttr = attributes.src || attributes.img || attributes.image || '';
    const alt = attributes.alt || '';
    const caption = attributes.caption || '';
    const align = ['left', 'right', 'center'].includes(attributes.align) ? attributes.align : 'center';
    const shape = attributes.shape === 'circle' ? 'circle' : 'rect';
    const effect = attributes.effect === 'lift' ? 'lift' : 'none';
    const src = resolveImagePath(srcAttr, currentFileDir);

    if (!src) {
        console.warn('[Media] Missing required attribute: src');
        return;
    }

    let width = String(attributes.width || '').trim();
    if (width && /^\d+(\.\d+)?$/.test(width)) {
        width = `${width}px`;
    } else if (width && !/^\d+(\.\d+)?(px|%|rem|em|vw)$/.test(width)) {
        width = '';
    }

    const classes = [
        'media',
        `media--${align}`,
        shape === 'circle' ? 'media--circle' : '',
        effect === 'lift' ? 'media--lift' : '',
    ].filter(Boolean).join(' ');

    data.hName = 'figure';
    data.hProperties = {
        class: classes,
        style: width ? `--media-width: ${width}` : undefined,
    };

    const frame = {
        type: 'element',
        data: {
            hName: 'div',
            hProperties: { class: 'media__frame' },
        },
        children: [
            {
                type: 'image',
                url: src,
                alt,
                data: {
                    hProperties: {
                        class: 'media__image',
                        loading: 'lazy',
                        decoding: 'async',
                    },
                },
            },
        ],
    };

    const children = [frame];

    if (caption) {
        children.push({
            type: 'element',
            data: {
                hName: 'figcaption',
                hProperties: { class: 'media__caption' },
            },
            children: [{ type: 'text', value: caption }],
        });
    }

    node.children = children;
}

/**
 * Cards 容器
 * 
 * 语法: :::cards{cols=2 layout=vertical|horizontal}
 * 创建卡片网格容器
 */
function handleCards(node, currentFileDir) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};

    const cols = Math.max(1, Math.min(6, parseInt(attributes.cols, 10) || 2));
    const layout = attributes.layout === 'vertical' ? 'vertical' : 'horizontal'; // vertical | horizontal
    const gap = /^\d+(\.\d+)?(px|rem|em)$/.test(String(attributes.gap || '')) ? attributes.gap : '16px';

    data.hName = 'div';
    data.hProperties = {
        class: `cards-grid layout-${layout}`,
        style: `--cols: ${cols}; --gap: ${gap}`
    };

    // 处理子节点中的 ::card 指令
    if (node.children) {
        visit(node, 'leafDirective', (childNode) => {
            if (childNode.name === 'card') {
                handleCard(childNode, currentFileDir);
            }
        });
    }
}

/**
 * Card 卡片
 * 
 * 语法: ::card{title="标题" desc="描述" img="[[image.png]]" url="https://..."}
 * 支持 WikiLink 图片解析
 * 支持动态图片尺寸（纵向布局）
 */
function handleCard(node, currentFileDir) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};

    const title = attributes.title || '';
    const desc = attributes.desc || attributes.description || '';
    const imgAttr = attributes.img || attributes.image || '';
    const url = sanitizeSafeUrl(attributes.url || attributes.link || '#');

    if (!title) {
        console.warn('[Card] Missing required attribute: title');
        return;
    }

    // 解析图片路径（支持 WikiLink 和 Markdown Link）
    const imgSrc = resolveImagePath(imgAttr, currentFileDir);

    // 计算图片宽高比（用于纵向布局的动态尺寸）
    let aspectRatio = null;
    if (imgSrc) {
        const absolutePath = resolveAssetPath(imgSrc);
        if (absolutePath && fs.existsSync(absolutePath)) {
            try {
                const dimensions = sizeOf(absolutePath);
                if (dimensions.width && dimensions.height) {
                    aspectRatio = (dimensions.width / dimensions.height).toFixed(3);
                }
            } catch (e) {
                // 忽略错误，使用默认比例
            }
        }
    }

    // 构建卡片结构
    data.hName = 'a';
    data.hProperties = {
        href: url,
        class: 'directive-card',
        target: url.startsWith('http') ? '_blank' : undefined,
        rel: url.startsWith('http') ? 'noopener noreferrer' : undefined
    };

    const children = [];

    // 图片部分
    if (imgSrc) {
        const imageProps = { class: 'card-image' };
        // 注入 aspect-ratio 用于动态布局
        if (aspectRatio) {
            imageProps.style = `aspect-ratio: ${aspectRatio}`;
        }

        children.push({
            type: 'paragraph', // 使用 paragraph 包裹，确保符合 mdast 结构
            data: {
                hName: 'div',
                hProperties: imageProps
            },
            children: [{
                type: 'image',
                url: imgSrc,
                alt: title,
                data: {
                    hProperties: {
                        loading: 'lazy',
                        decoding: 'async'
                    }
                }
            }]
        });
    }

    // 内容部分
    const bodyChildren = [];

    if (title) {
        bodyChildren.push({
            type: 'paragraph',
            data: {
                hName: 'h4',
                hProperties: { class: 'card-title' }
            },
            children: [{ type: 'text', value: title }]
        });
    }

    if (desc) {
        bodyChildren.push({
            type: 'paragraph',
            data: {
                hName: 'p',
                hProperties: { class: 'card-desc' }
            },
            children: [{ type: 'text', value: desc }]
        });
    }

    children.push({
        type: 'containerDirective', // 使用 containerDirective 作为 generic div wrapper
        data: {
            hName: 'div',
            hProperties: { class: 'card-body' }
        },
        children: bodyChildren
    });

    node.children = children;
}

/**
 * Bookmark 链接预览卡片
 * 
 * 使用 div 包裹整体结构，避免 .prose a 样式干扰
 * 内部使用完整的 <a> 覆盖实现点击跳转
 * 
 * HTML 结构 (Pure BEM):
 * <div class="bookmark">
 *   <div class="bookmark__content">
 *     <div class="bookmark__title">标题</div>
 *     <div class="bookmark__description">描述</div>
 *     <div class="bookmark__meta">
 *       <img class="bookmark__icon" src="favicon">
 *       <span class="bookmark__site">hostname</span>
 *     </div>
 *   </div>
 *   <div class="bookmark__thumbnail" style="background-image: url(...)"></div>
 *   <a class="bookmark__link-overlay" href="url"></a>
 * </div>
 */
/**
 * Bookmark 链接预览
 * 
 * 语法: ::bookmark{url="https://..." title="自定义标题" image="[[cover.jpg]]"}
 * 自动抓取 Open Graph 元数据，支持 WikiLink 图片
 */
function handleBookmark(node, currentFileDir) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};

    const url = sanitizeSafeUrl(attributes.url || '', '');

    if (!url) {
        console.warn('[Bookmark] Missing or unsafe required attribute: url');
        return;
    }

    // 初始化默认元数据
    let metadata = {
        title: url,
        description: '',
        image: '',
        favicon: '',
        siteName: ''
    };

    try {
        const hostname = new URL(url).hostname;
        metadata.siteName = hostname;
    } catch (e) {
        metadata.siteName = url;
    }

    // 从缓存读取元数据（使用模块级缓存，避免重复 I/O）
    const cache = getBookmarkCache();
    if (cache[url] && cache[url].data) {
        const cached = cache[url].data;
        metadata.title = cached.title || metadata.title;
        metadata.description = cached.description || '';
        const existingLocal = (file) => file && fs.existsSync(path.join('public', file));
        metadata.image = existingLocal(cached.localImage) ? cached.localImage : cached.image || '';
        // 优先本地 favicon → 远程 favicon → Google 代理
        metadata.favicon = existingLocal(cached.localFavicon)
            ? cached.localFavicon
            : cached.favicon || `https://www.google.com/s2/favicons?domain=${metadata.siteName}&sz=64`;
        metadata.siteName = cached.siteName || metadata.siteName;
    } else {
        console.warn(`[remark-directives] ❌ Cache miss: ${url}`);
    }


    // 用户自定义属性（最高优先级）
    // 支持: ::bookmark{url="..." title="..." description="..." image="[[image.png]]" favicon="[[favicon.ico]]" siteName="..."}
    // 支持 WikiLink 格式：[[filename]] 或直接 URL
    if (attributes.title) {
        metadata.title = attributes.title;
    }
    if (attributes.description) {
        metadata.description = attributes.description;
    }

    // 解析 image 属性（支持 WikiLink 和 Markdown Link）
    if (attributes.image) {
        const resolved = resolveImagePath(attributes.image, currentFileDir);
        if (resolved) metadata.image = resolved;
    }

    // 解析 favicon 属性（支持 WikiLink 和 Markdown Link）
    if (attributes.favicon) {
        const resolved = resolveImagePath(attributes.favicon, currentFileDir);
        if (resolved) metadata.favicon = resolved;
    }

    if (attributes.siteName || attributes.site) {
        metadata.siteName = attributes.siteName || attributes.site;
    }

    // 使用 div 作为外层容器，避免 .prose a 样式干扰
    data.hName = 'div';
    data.hProperties = { class: 'bookmark' };

    // 构建内部结构
    const contentChildren = [
        {
            type: 'element',
            data: { hName: 'div', hProperties: { class: 'bookmark__title' } },
            children: [{ type: 'text', value: metadata.title }]
        }
    ];

    // 描述（可选）
    if (metadata.description) {
        contentChildren.push({
            type: 'element',
            data: { hName: 'div', hProperties: { class: 'bookmark__description' } },
            children: [{ type: 'text', value: metadata.description }]
        });
    }

    // 元信息：favicon + hostname
    const metaChildren = [];
    if (metadata.favicon) {
        metaChildren.push({
            type: 'element',
            data: {
                hName: 'img',
                hProperties: {
                    src: metadata.favicon,
                    class: 'bookmark__icon',
                    alt: '',
                    loading: 'lazy'
                }
            },
            children: []
        });
    }
    metaChildren.push({
        type: 'element',
        data: { hName: 'span', hProperties: { class: 'bookmark__site' } },
        children: [{ type: 'text', value: metadata.siteName }]
    });

    contentChildren.push({
        type: 'element',
        data: { hName: 'div', hProperties: { class: 'bookmark__meta' } },
        children: metaChildren
    });

    // 主内容区
    const content = {
        type: 'element',
        data: { hName: 'div', hProperties: { class: 'bookmark__content' } },
        children: contentChildren
    };

    // 缩略图（可选）
    // 使用 <img> 标签而不是 CSS background-image，这样 Astro 可以正确处理 WikiLink 相对路径
    const thumbnail = metadata.image ? {
        type: 'element',
        data: {
            hName: 'div',
            hProperties: {
                class: 'bookmark__thumbnail'
            }
        },
        children: [{
            type: 'element',
            data: {
                hName: 'img',
                hProperties: {
                    src: metadata.image,
                    class: 'bookmark__thumbnail-image',
                    alt: metadata.title,
                    loading: 'lazy'
                }
            },
            children: []
        }]
    } : null;

    // 覆盖链接层（实现整卡片可点击）
    const linkOverlay = {
        type: 'element',
        data: {
            hName: 'a',
            hProperties: {
                href: url,
                class: 'bookmark__link-overlay',
                target: '_blank',
                rel: 'noopener noreferrer'
            }
        },
        children: []
    };

    // 组装子节点
    node.children = thumbnail
        ? [content, thumbnail, linkOverlay]
        : [content, linkOverlay];
}

function handleGallery(node) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};
    const cols = Math.max(1, Math.min(6, parseInt(attributes.cols, 10) || 3));
    const rawLayout = attributes.layout || 'grid';
    const layout = ['grid', 'fluid', 'masonry', 'bento'].includes(rawLayout) ? rawLayout : 'grid';
    const width = attributes.width === 'wide' ? 'wide' : 'none';

    data.hName = 'div';
    data.hProperties = {
        class: [
            'directive-gallery',
            `gallery-${layout}`,
            width !== 'none' ? `gallery-${width}` : ''
        ].filter(Boolean).join(' '),
        style: `--cols: ${cols}`
    };

    // Flatten children to find all images
    const images = [];
    const findImages = (children) => {
        for (const child of children) {
            // 1. 标准图片: ![]() 或 ![[...]] (被 remark-obsidian 处理后)
            if (child.type === 'image') {
                images.push(child);
            }
            // 2. 链接图片: []() 或 [[...]] (被 remark-obsidian 处理后，如果是图片格式可能仍是 link 类型)
            else if (child.type === 'link') {
                const url = child.url || '';
                const isImgUrl = /\.(png|jpg|jpeg|gif|webp|svg|bmp|ico)$/i.test(url);
                if (isImgUrl) {
                    // 转换 link 为 image 节点以便统一处理
                    child.type = 'image';
                    // 如果没有 alt，尝试使用子节点的文字
                    if (!child.alt && child.children && child.children.length > 0) {
                        child.alt = child.children[0].value;
                    }
                    images.push(child);
                }
            }
            // 3. 递归处理段落或其他容器
            else if (child.children) {
                findImages(child.children);
            }
        }
    };
    findImages(node.children);

    // Transform images into gallery items
    node.children = images.map(img => {
        const imgData = img.data || (img.data = {});
        const imgProps = imgData.hProperties || (imgData.hProperties = {});

        // 解析 Bento Span: ![alt{span=2}](url) 或 [[img.png|{span=2}]]
        let span = 1;

        // 尝试从 alt 或是 imgProps.alt 解析
        let altSource = img.alt || imgProps.alt || '';

        const spanMatch = altSource.match(/\{span=(\d+)\}/);
        if (spanMatch) {
            span = parseInt(spanMatch[1], 10);
            altSource = altSource.replace(/\{span=\d+\}/, '').trim();
            img.alt = altSource;
            if (imgProps.alt) imgProps.alt = altSource;
        }

        // Fluid Layout: Aspect Ratio calculation
        let aspectRatio = null;
        if (layout === 'fluid' || layout === 'masonry') {
            const assetPath = resolveAssetPath(img.url);
            if (assetPath && fs.existsSync(assetPath)) {
                try {
                    const dimensions = sizeOf(assetPath);
                    if (dimensions.width && dimensions.height) {
                        aspectRatio = (dimensions.width / dimensions.height).toFixed(3);
                    }
                } catch (e) { }
            }
        }

        // 确保图片本身不带 margin
        imgProps.class = (imgProps.class || '') + ' gallery-img';

        return {
            type: 'element',
            data: {
                hName: 'div',
                hProperties: {
                    class: 'gallery-item',
                    style: [
                        layout === 'bento' && span > 1 ? `--span: ${Math.min(span, cols)};` : '',
                        aspectRatio ? `flex-grow: ${aspectRatio}; --ratio: ${aspectRatio};` : ''
                    ].filter(Boolean).join(' ')
                }
            },
            children: [img]
        };
    });
}

/**
 * 平台元信息：标签、链接文案、SVG logo path（24x24 viewBox）
 */
const VIDEO_PLATFORM_META = {
    youtube: {
        label: 'YouTube',
        linkLabel: '在 YouTube 上观看',
        coverDir: 'youtube',
    },
    bilibili: {
        label: '哔哩哔哩',
        linkLabel: '在哔哩哔哩上观看',
        coverDir: 'bilibili',
    },
};

/**
 * 生成平台图标 span（用 CSS mask 渲染 logo，颜色随 currentColor）
 */
function makePlatformIcon(key, extraClass = '') {
    const cls = `youtube-embed__pf-icon youtube-embed__pf-icon--${key}${extraClass ? ` ${extraClass}` : ''}`;
    return {
        type: 'element',
        data: {
            hName: 'span',
            hProperties: { class: cls, 'aria-hidden': 'true' },
        },
        children: [],
    };
}

/**
 * 视频嵌入（支持 YouTube + Bilibili 双平台）
 *
 * 语法:
 *   ::video{youtube="https://youtube.com/watch?v=..." title="可选标题"}
 *   ::video{youtube="https://youtube.com/..." bilibili="https://bilibili.com/video/BVxxx"}
 *   ::video{bilibili="https://bilibili.com/video/BVxxx"}
 *
 * 属性 `url` 作为 `youtube` 的别名（向后兼容旧文章 / 演示页）。
 *
 * 单平台：保持简洁的中央播放三角 + 单条外链。
 * 双平台：缩略图上叠加带平台 logo+文案的播放按钮；点击加载对应 iframe；
 *         info 栏并排「在 X 上观看」外链（均带平台小图标）。
 * 缩略图：优先 YouTube 本地缓存，回退 Bilibili 本地缓存。
 */
function handleYoutube(node) {
    const data = node.data || (node.data = {});
    const attributes = node.attributes || {};

    const youtubeUrl = attributes.youtube || attributes.url || '';
    const bilibiliUrl = attributes.bilibili || '';
    const title = attributes.title || '';

    const videoId = youtubeUrl ? extractYoutubeId(youtubeUrl) : null;
    const bilibiliId = bilibiliUrl ? extractBilibiliId(bilibiliUrl) : null;

    if (!videoId && !bilibiliId) {
        console.warn('[Video] No valid YouTube or Bilibili URL found. Usage: ::video{youtube="..." bilibili="..."}');
        return;
    }

    // 收集平台信息（YouTube 在前）
    const platforms = [];
    if (videoId) {
        platforms.push({
            key: 'youtube',
            ...VIDEO_PLATFORM_META.youtube,
            watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
            embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`,
        });
    }
    if (bilibiliId) {
        const embedParam = bilibiliId.startsWith('BV') ? `bvid=${bilibiliId}` : `aid=${bilibiliId.replace(/^av/, '')}`;
        platforms.push({
            key: 'bilibili',
            ...VIDEO_PLATFORM_META.bilibili,
            watchUrl: bilibiliUrl.startsWith('http') ? bilibiliUrl : `https://www.bilibili.com/video/${bilibiliId}`,
            embedUrl: `https://player.bilibili.com/player.html?${embedParam}&autoplay=1&high_quality=1&danmaku=0`,
        });
    }

    const isMulti = platforms.length > 1;

    // 封面图：优先 YouTube 本地缓存，回退 Bilibili 本地缓存
    let coverUrl = '';
    if (videoId) {
        const p = path.resolve(process.cwd(), `public/images/youtube/${videoId}.webp`);
        if (fs.existsSync(p)) coverUrl = `/images/youtube/${videoId}.webp`;
    }
    if (!coverUrl && bilibiliId) {
        const p = path.resolve(process.cwd(), `public/images/bilibili/${bilibiliId}.webp`);
        if (fs.existsSync(p)) coverUrl = `/images/bilibili/${bilibiliId}.webp`;
    }
    const hasLocalCover = coverUrl !== '';

    // 根容器
    data.hName = 'div';
    const rootProps = { class: 'youtube-embed' };
    if (videoId) rootProps['data-video-id'] = videoId;
    if (bilibiliId) rootProps['data-bilibili-id'] = bilibiliId;
    data.hProperties = rootProps;

    // 封面层
    const coverChildren = [];
    if (hasLocalCover) {
        coverChildren.push({
            type: 'element',
            data: {
                hName: 'img',
                hProperties: {
                    src: coverUrl,
                    alt: title || 'Video',
                    class: 'youtube-embed__cover',
                    decoding: 'async',
                },
            },
            children: [],
        });
    } else {
        coverChildren.push({
            type: 'element',
            data: {
                hName: 'div',
                hProperties: {
                    class: 'youtube-embed__cover youtube-embed__cover--missing',
                    'aria-hidden': 'true',
                },
            },
            children: [{ type: 'text', value: platforms[0].label }],
        });
    }

    if (isMulti) {
        // 多平台：叠加带 logo + 文案的播放按钮
        const platformBtns = platforms.map(p => ({
            type: 'element',
            data: {
                hName: 'button',
                hProperties: {
                    class: `youtube-embed__platform-btn youtube-embed__platform-btn--${p.key}`,
                    'data-platform': p.key,
                    'data-embed-url': p.embedUrl,
                    type: 'button',
                    'aria-label': `在 ${p.label} 播放`,
                },
            },
            children: [
                makePlatformIcon(p.key, 'youtube-embed__pf-icon--btn'),
                {
                    type: 'element',
                    data: { hName: 'span', hProperties: { class: 'youtube-embed__platform-label' } },
                    children: [{ type: 'text', value: p.label }],
                },
            ],
        }));

        coverChildren.push({
            type: 'element',
            data: {
                hName: 'div',
                hProperties: { class: 'youtube-embed__platforms' },
            },
            children: platformBtns,
        });
    } else {
        // 单平台：中央播放三角
        coverChildren.push({
            type: 'element',
            data: {
                hName: 'div',
                hProperties: { class: 'youtube-embed__play-btn' },
            },
            children: [],
        });
    }

    // 播放器区域
    const playerProps = {
        class: 'youtube-embed__player',
        role: isMulti ? undefined : 'button',
        tabindex: isMulti ? undefined : '0',
    };
    if (!isMulti) {
        playerProps['data-embed-url'] = platforms[0].embedUrl;
        playerProps['aria-label'] = title ? `播放视频：${title}` : `播放 ${platforms[0].label} 视频`;
    }

    const playerArea = {
        type: 'element',
        data: {
            hName: 'video-player',
            hProperties: playerProps,
        },
        children: coverChildren,
    };

    // 链接节点：[平台图标] 在 X 上观看
    const makeLink = (p) => ({
        type: 'element',
        data: {
            hName: 'a',
            hProperties: {
                href: p.watchUrl,
                class: `youtube-embed__link youtube-embed__link--${p.key}`,
                target: '_blank',
                rel: 'noopener noreferrer',
            },
        },
        children: [
            makePlatformIcon(p.key, 'youtube-embed__pf-icon--link'),
            {
                type: 'element',
                data: { hName: 'span', hProperties: { class: 'youtube-embed__link-text' } },
                children: [{ type: 'text', value: p.linkLabel }],
            },
        ],
    });

    // 信息栏
    const infoChildren = [];
    if (title) {
        infoChildren.push({
            type: 'element',
            data: {
                hName: 'span',
                hProperties: { class: 'youtube-embed__title' },
            },
            children: [{ type: 'text', value: title }],
        });
    }

    infoChildren.push({
        type: 'element',
        data: {
            hName: 'div',
            hProperties: { class: 'youtube-embed__links' },
        },
        children: platforms.map(makeLink),
    });

    const infoArea = {
        type: 'element',
        data: {
            hName: 'div',
            hProperties: { class: 'youtube-embed__info' },
        },
        children: infoChildren,
    };

    node.children = [playerArea, infoArea];
}
