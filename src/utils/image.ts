/**
 * 图片与日期的公共工具函数
 *
 * 职责：
 * - isImageMetadata: 判断一个对象是否为 Astro ImageMetadata
 * - formatDate: 将 Date 格式化为中文友好字符串
 * - estimateReadingTime: 根据正文估算阅读时长
 */

import type { ImageMetadata } from 'astro';

/**
 * 类型守卫：判断是否为 Astro ImageMetadata 对象
 */
export function isImageMetadata(image: unknown): image is ImageMetadata {
    return typeof image === 'object' && image !== null && 'src' in image;
}

/**
 * 格式化日期为中文年月日
 * 返回 undefined 表示日期无效或未提供
 */
export function formatDate(date: Date | undefined | null): string | undefined {
    if (!date || date.valueOf() <= 0) return undefined;
    // 固定 UTC，与 PostCard 等处的 toISOString() 保持同一时区口径
    return date.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
    });
}

/**
 * 根据正文字数估算阅读时长（分钟）
 */
export function estimateReadingTime(text: string): number {
    const wordsPerMinute = 300;
    const cleanText = text.replace(/<\/?[^>]+(>|$)/g, '');
    const charCount = cleanText.length;
    return Math.max(1, Math.ceil(charCount / wordsPerMinute));
}
