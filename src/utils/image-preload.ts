import { getImage } from "astro:assets";
import { resolveAsset } from "./assets";
import type { ImageMetadata } from "astro";

export interface PreloadImageConfig {
    src: string | ImageMetadata;
    width?: number;
    height?: number;
}

export interface PreloadImageResult {
    src: string;
    srcset?: string;
    sizes?: string;
}

/**
 * 优化单个图片用于 preload
 */
export async function optimizeForPreload(
    src: string | ImageMetadata,
    options: { width?: number; height?: number } = {}
): Promise<PreloadImageResult | null> {
    const asset = resolveAsset(src);

    if (!asset || typeof asset !== "object") {
        return null;
    }

    const optimized = await getImage({
        src: asset,
        width: options.width,
        height: options.height,
        format: "webp",
    });

    return {
        src: optimized.src,
    };
}

/**
 * 批量优化多个图片用于 preload
 */
export async function optimizeMultiple(
    configs: PreloadImageConfig[]
): Promise<PreloadImageResult[]> {
    const results = await Promise.all(
        configs.map((config) => optimizeForPreload(config.src, config))
    );

    return results.filter((r): r is PreloadImageResult => r !== null);
}
