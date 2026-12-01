/**
 * 浏览器端共享工具（首页卡片统计 & 文章头统计共用）。
 *
 * 说明：这是 client 代码，由组件的 <script>（被 Astro 打包）import。
 * 不要从这里 import 任何 SSR/构建专用模块（如 post-stats.ts 会引入 fs）。
 */

/** 初始加载与 Astro 视图切换都执行 fn（兼容有无 View Transitions）。 */
export function onPageReady(fn: () => void): void {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", fn, { once: true });
    } else {
        fn();
    }
    document.addEventListener("astro:page-load", fn);
}

/** 数字缩写：1234 → 1.2k（与构建期 post-stats.formatCount 保持一致）。 */
export function formatCount(n: number): string {
    if (n < 1000) return String(n);
    const k = n / 1000;
    return (n < 10000 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)) + "k";
}

/** 从 <head> 的 meta 读取 Artalk 配置；未配置返回 null。 */
export function artalkConfig(): { server: string; site: string } | null {
    const server = document.querySelector('meta[name="artalk-server"]')?.getAttribute("content") || "";
    const site = document.querySelector('meta[name="artalk-site"]')?.getAttribute("content") || "";
    return server && site ? { server, site } : null;
}

/**
 * 批量抓取某一类统计（page_pv / page_comment），按 50 个 key 分块、单块失败不影响其余。
 * 返回 { pageKey: 数值 } 映射；任何网络问题都静默降级（保留调用方已有/烘焙值）。
 */
export async function fetchArtalkStat(
    server: string,
    site: string,
    type: "page_pv" | "page_comment",
    keys: string[],
): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    const chunks: string[][] = [];
    for (let i = 0; i < keys.length; i += 50) chunks.push(keys.slice(i, i + 50));
    await Promise.all(
        chunks.map(async (chunk) => {
            // 用相对路径拼接，保留 server 可能带的子路径前缀（如 https://example.com/artalk）
            const url = new URL("api/v2/stats/" + type, server.endsWith("/") ? server : server + "/");
            url.searchParams.set("site_name", site);
            url.searchParams.set("page_keys", chunk.join(","));
            try {
                const res = await fetch(url.toString(), { credentials: "omit" });
                if (res.ok) Object.assign(out, (await res.json())?.data ?? {});
            } catch {
                /* 静默降级 */
            }
        }),
    );
    return out;
}
