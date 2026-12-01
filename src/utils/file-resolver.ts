import fs from 'fs';
import path from 'path';
import { normalizeString } from './path-utils';

// ----------------------------------------------------------------------------
// Configuration
// ----------------------------------------------------------------------------

const DEFAULT_SEARCH_DIRS = [
    'src/content',  // 内容集合 (posts, pages, books) 优先匹配正文资源
    'src/assets',   // 站点级图片资源（如头像、站点 logo）
    'public',       // 静态资源 (images, files)
];

let cachedFileMap: Map<string, string> | null = null;

// ----------------------------------------------------------------------------
// Core Logic
// ----------------------------------------------------------------------------

/**
 * 递归扫描目录，建立 "文件名 -> 绝对路径" 的映射
 */
function scanDirectory(dir: string, baseDir = ''): Map<string, string> {
    const map = new Map<string, string>();
    const fullDir = baseDir ? path.join(dir, baseDir) : dir;

    if (!fs.existsSync(fullDir)) return map;

    try {
        const files = fs.readdirSync(fullDir);

        for (const file of files) {
            // 忽略隐藏文件、依赖目录及随机默认封面目录（default-covers 仅作随机算法兜底，不参与正文文件名匹配）
            if (file.startsWith('.') || file === 'node_modules' || file === 'default-covers') continue;

            const relativePath = baseDir ? path.join(baseDir, file) : file;
            const fullPath = path.join(dir, relativePath);

            try {
                const stat = fs.statSync(fullPath);

                if (stat.isDirectory()) {
                    const subMap = scanDirectory(dir, relativePath);
                    subMap.forEach((value, key) => {
                        if (!map.has(key)) map.set(key, value);
                    });
                } else {
                    // 记录原始文件名
                    if (!map.has(file)) map.set(file, fullPath);

                    // 记录标准化的键（以便处理全角/半角、NFC/NFD 差异）
                    const normalizedKey = normalizeString(file);
                    if (normalizedKey !== file && !map.has(normalizedKey)) {
                        map.set(normalizedKey, fullPath);
                    }
                }
            } catch { }
        }
    } catch { }
    return map;
}

/**
 * 获取（或创建）全局文件索引
 */
export function getFileMap(searchDirs?: string[]): Map<string, string> {
    if (cachedFileMap && !searchDirs) {
        return cachedFileMap;
    }

    const projectRoot = process.cwd();
    const targetDirs = (searchDirs || DEFAULT_SEARCH_DIRS).map(d => path.resolve(projectRoot, d));
    const map = new Map<string, string>();

    for (const dir of targetDirs) {
        const dirMap = scanDirectory(dir);
        dirMap.forEach((absolutePath, filename) => {
            if (!map.has(filename)) map.set(filename, absolutePath);
        });
    }

    if (!searchDirs) {
        cachedFileMap = map;
    }

    return map;
}

function searchInMap(fileMap: Map<string, string>, cleanFilename: string, decodedFilename: string, extensions: string[]): string | null {
    // 1. 精确查找 (包括原名和 decode 后的名称)
    let absolutePath = fileMap.get(cleanFilename) || fileMap.get(decodedFilename);
    if (absolutePath) return absolutePath;

    // 2. 尝试常见扩展名
    for (const ext of extensions) {
        absolutePath = fileMap.get(cleanFilename + ext);
        if (absolutePath) return absolutePath;
    }

    // 3. 标准化/模糊查找
    const normalizedInput = normalizeString(cleanFilename);
    const hasExtensions = /\.[^/.]+$/.test(cleanFilename);

    absolutePath = fileMap.get(normalizedInput);
    if (absolutePath) return absolutePath;

    if (!hasExtensions) {
        for (const ext of extensions) {
            absolutePath = fileMap.get(normalizedInput + ext);
            if (absolutePath) return absolutePath;
        }
    }

    return null;
}

/**
 * 智能查找文件路径
 */
export function findFile(filename: string): string | null {
    let fileMap = getFileMap();
    const cleanFilename = path.basename(filename);
    let decodedFilename = cleanFilename;
    try {
        decodedFilename = decodeURIComponent(cleanFilename);
    } catch (e) { }

    const extensions = [
        '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico',
        '.pdf', '.md'
    ];

    let found = searchInMap(fileMap, cleanFilename, decodedFilename, extensions);
    if (!found && cachedFileMap) {
        // 未命中时重新扫描一次目录（应对 dev 运行时 Obsidian 新增或重命名笔记/素材）
        cachedFileMap = null;
        fileMap = getFileMap();
        found = searchInMap(fileMap, cleanFilename, decodedFilename, extensions);
    }

    return found;
}

// ----------------------------------------------------------------------------
// Public APIs
// ----------------------------------------------------------------------------

/**
 * 为 Astro 解析引用路径
 */
export function resolveForAstro(filename: string, currentFileDir?: string): string | null {
    const absolutePath = findFile(filename);
    if (!absolutePath) return null;

    const projectRoot = process.cwd();
    const publicDir = path.resolve(projectRoot, 'public');

    // Case 1: Public 资源 -> 返回 Web URL
    if (absolutePath.startsWith(publicDir)) {
        return '/' + path.relative(publicDir, absolutePath).split(path.sep).join('/');
    }

    // Case 2: Content 资源 -> 返回相对路径
    if (currentFileDir) {
        const relPath = path.relative(currentFileDir, absolutePath);
        const normalized = relPath.split(path.sep).join('/');
        return normalized.startsWith('.') ? normalized : './' + normalized;
    }

    if (process.env.NODE_ENV === 'development') {
        return `/@fs${absolutePath}`;
    }

    return absolutePath;
}

/**
 * 辅助：仅解析物理路径
 */
export function resolveAssetPath(filename: string): string | null {
    return findFile(filename);
}

/**
 * 调试：获取索引大小
 */
export function getIndexedFileCount(): number {
    return getFileMap().size;
}
