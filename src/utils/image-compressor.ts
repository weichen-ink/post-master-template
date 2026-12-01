/**
 * 图片压缩工具（共享）
 *
 * 为 YouTube 和 Bookmark 脚本提供统一的图片压缩功能
 * 使用 Sharp 库进行高质量压缩和格式转换
 */

import sharp from 'sharp';

export interface CompressOptions {
    maxWidth?: number;      // 最大宽度（默认1280）
    quality?: number;       // WebP质量（默认75）
    format?: 'webp' | 'jpg'; // 输出格式（默认webp）
}

/**
 * 压缩图片
 *
 * @param buffer 原始图片Buffer
 * @param options 压缩选项
 * @returns 压缩后的Buffer
 */
export async function compressImage(
    buffer: Buffer,
    options: CompressOptions = {}
): Promise<Buffer> {
    const {
        maxWidth = 1280,
        quality = 75,
        format = 'webp'
    } = options;

    try {
        let pipeline = sharp(buffer)
            .resize(maxWidth, null, {
                withoutEnlargement: true,  // 不放大小图
                fit: 'inside'               // 保持宽高比
            });

        // 根据格式选择压缩方式
        if (format === 'webp') {
            pipeline = pipeline.webp({ quality });
        } else {
            pipeline = pipeline.jpeg({ quality, mozjpeg: true });
        }

        return await pipeline.toBuffer();
    } catch (error) {
        console.warn(`   ⚠️ 图片压缩失败，使用原图:`, error instanceof Error ? error.message : '');
        return buffer;
    }
}

/**
 * 获取图片尺寸信息（用于日志）
 */
export async function getImageInfo(buffer: Buffer): Promise<{ width: number; height: number; size: number }> {
    try {
        const metadata = await sharp(buffer).metadata();
        return {
            width: metadata.width || 0,
            height: metadata.height || 0,
            size: buffer.length
        };
    } catch {
        return { width: 0, height: 0, size: buffer.length };
    }
}

/**
 * 格式化文件大小（用于日志）
 */
export function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}
