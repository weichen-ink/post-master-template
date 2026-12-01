import type { ImageMetadata } from 'astro';

/**
 * Asset Resolver
 * 
 * Allows resolving assets via string paths from the `src/assets` directory.
 * This enables configuration files to reference assets by string path
 * without needing to import them directly.
 */

const allAssets = import.meta.glob<{ default: ImageMetadata }>([
    '/src/content/posts/**/*.{jpeg,jpg,png,tiff,webp,gif,svg}',
    '/src/content/books/**/*.{jpeg,jpg,png,tiff,webp,gif,svg}',
    '/src/assets/**/*.{jpeg,jpg,png,tiff,webp,gif,svg}'
], { eager: true });

export function resolveAsset(path: string | ImageMetadata | undefined): ImageMetadata | string | undefined {
    if (!path) return undefined;

    // If it's already an object (ImageMetadata), return it
    if (typeof path === 'object') return path;

    // If it's a remote URL or direct public path, return as is
    if (path.startsWith('http') || path.startsWith('/')) {
        // However, if it STARTS with /src/assets/, try to resolve it
        if (path.startsWith('/src/assets/')) {
            const asset = allAssets[path];
            if (asset) return asset.default;
            console.warn(`[Asset Resolver] Warning: Asset not found: ${path}`);
            return path; // Fallback to string path (might fail if not in public)
        }
        return path;
    }

    // 1. Try treating as full path /src/assets/...
    const fullPathMatch = allAssets[path] || allAssets[`/src/assets/${path}`] || allAssets[`/src/content/posts/${path}`];
    if (fullPathMatch) return fullPathMatch.default;

    // 2. Try searching by filename only (smart search, excluding default covers fallback)
    const filename = path.split('/').pop();
    if (filename) {
        const foundPath = Object.keys(allAssets).find(key => 
            !key.includes('/default-covers/') && key.endsWith(`/${filename}`)
        );
        if (foundPath) return allAssets[foundPath].default;
    }

    return path;
}

/**
 * Get all images from a specific folder in src/assets
 * @param folderPath Path relative to src/assets or full /src/assets path
 */
export function getAssetsFromFolder(folderPath: string): ImageMetadata[] {
    const normalizedPath = folderPath.startsWith('/src/assets/')
        ? folderPath
        : `/src/assets/${folderPath.replace(/^\//, '')}`;

    return Object.entries(allAssets)
        .filter(([path]) => path.startsWith(normalizedPath))
        .map(([_, module]) => module.default);
}
