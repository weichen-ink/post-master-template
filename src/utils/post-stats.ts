/**
 * 构建期抓取 Artalk 的阅读量 / 评论数（SWR 的"基础数据"）。
 *
 * - 构建时一次性批量抓取全部文章的 PV / 评论数并烘焙进静态 HTML，
 *   首屏即时显示、无 pop-in、无 CLS，也让"热门"排序无需等待异步。
 * - 整个构建只抓一次（memoized）；分块请求避免超长 URL；带超时。
 * - 抓不到（Artalk 不可达等）则返回空，计数回退为 0，由前端运行时刷新补齐。
 *
 * page_key 约定与文章页一致：`/posts/{slug}`。
 */
import { getAllPosts, getPostSlug } from './posts';
import { siteConfig } from '../site.config';

export interface PostStat {
    pv: number;
    comments: number;
}

const BATCH_SIZE = 50;
const TIMEOUT_MS = 6000;

let cache: Promise<Map<string, PostStat>> | null = null;

async function fetchStatType(
    server: string,
    site: string,
    type: 'page_pv' | 'page_comment',
    keys: string[],
): Promise<Record<string, number>> {
    const merged: Record<string, number> = {};
    for (let i = 0; i < keys.length; i += BATCH_SIZE) {
        const chunk = keys.slice(i, i + BATCH_SIZE);
        // 用相对路径拼接，保留 server 可能带的子路径前缀（如 https://example.com/artalk）
        const url = new URL(`api/v2/stats/${type}`, server.endsWith('/') ? server : `${server}/`);
        url.searchParams.set('site_name', site);
        url.searchParams.set('page_keys', chunk.join(','));
        // 单批失败只跳过该批，保留其余已抓到的数据（部分成功优于全有全无）
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const payload = await res.json();
            Object.assign(merged, payload?.data ?? {});
        } catch (error) {
            console.warn(`[post-stats] ${type} batch ${i / BATCH_SIZE} failed:`, (error as Error).message);
        }
    }
    return merged;
}

async function build(): Promise<Map<string, PostStat>> {
    const map = new Map<string, PostStat>();
    const cfg = siteConfig.integrations?.comments;
    if (!cfg?.enabled || cfg.provider !== 'artalk' || !cfg.server || !cfg.site) {
        return map;
    }

    const posts = await getAllPosts();
    const keys = posts.map((post) => `/posts/${getPostSlug(post)}`);

    try {
        const [pv, comments] = await Promise.all([
            cfg.showPageViews ? fetchStatType(cfg.server, cfg.site, 'page_pv', keys) : undefined,
            fetchStatType(cfg.server, cfg.site, 'page_comment', keys),
        ]);
        for (const key of keys) {
            map.set(key, {
                pv: Number(pv?.[key]) || 0,
                comments: Number(comments[key]) || 0,
            });
        }
        console.log(`[post-stats] baked stats for ${keys.length} posts`);
    } catch (error) {
        console.warn(
            '[post-stats] build-time fetch failed; counts fall back to 0 + client refresh —',
            (error as Error).message,
        );
    }

    return map;
}

/** 构建期：返回全部文章的统计（整个构建只抓一次）。 */
export function getPostStats(): Promise<Map<string, PostStat>> {
    if (!cache) cache = build();
    return cache;
}

/** 热度分：阅读量 + 评论数 × 权重（评论更稀缺，加权）。 */
export function hotnessScore(stat: PostStat): number {
    return stat.pv + stat.comments * 10;
}

/** 数字缩写：1234 → 1.2k。 */
export function formatCount(n: number): string {
    if (n < 1000) return String(n);
    const k = n / 1000;
    return (n < 10000 ? k.toFixed(1).replace(/\.0$/, '') : Math.round(k)) + 'k';
}
