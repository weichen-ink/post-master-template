/**
 * 从各种 YouTube URL 格式中提取视频 ID
 *
 * 支持格式：
 * - https://www.youtube.com/watch?v=VIDEO_ID
 * - https://youtu.be/VIDEO_ID
 * - https://www.youtube.com/embed/VIDEO_ID
 * - https://www.youtube.com/shorts/VIDEO_ID
 * - VIDEO_ID（直接传入 11 位 ID）
 */
export function extractYoutubeId(url: string): string | null {
    if (!url) return null;

    const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
        /^([a-zA-Z0-9_-]{11})$/
    ];

    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match && match[1]) {
            return match[1];
        }
    }

    return null;
}

/**
 * 从 Bilibili URL 中提取 BV 号或 av 号
 *
 * 支持格式：
 * - https://www.bilibili.com/video/BV1xx411c7mD
 * - https://www.bilibili.com/video/BV1xx411c7mD?p=1
 * - https://b23.tv/BV1xx411c7mD
 * - https://www.bilibili.com/video/av12345
 * - BV1xx411c7mD（直接传入裸 BV 号）
 * - av12345（直接传入裸 av 号）
 */
export function extractBilibiliId(url: string): string | null {
    if (!url) return null;

    const bvMatch = url.match(/(?:bilibili\.com\/video\/|b23\.tv\/)(BV[a-zA-Z0-9]+)/i);
    if (bvMatch) return 'BV' + bvMatch[1].slice(2);

    const avMatch = url.match(/bilibili\.com\/video\/(av\d+)(?:[/?#]|$)/i);
    if (avMatch) return avMatch[1].toLowerCase();

    if (/^BV[a-zA-Z0-9]+$/i.test(url)) return 'BV' + url.slice(2);
    if (/^av\d+$/i.test(url)) return url.toLowerCase();

    return null;
}
