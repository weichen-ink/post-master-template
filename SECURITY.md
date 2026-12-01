# Security Policy / 安全说明

## 信任模型 · Trust model

**内容即代码。** 本模板的 Markdown 管线允许原始 HTML（`rehype-raw`，无 sanitize），`site.config.json` 的 `footer.customHtml` 也会原样输出。
这意味着：**任何能向仓库写入内容或配置的人（包括持有仓库写权限 GitHub Token 的人）都能在你的站点注入脚本。**

- 请仅让可信作者拥有仓库写权限，并为 Token 设置最小权限（仅限单仓库 Contents 读写）和过期时间。
- 不要合并来源不明的 PR 中的内容或 `site.config.json` 改动而不审阅。
- 如需更严格的策略，可在 `public/_headers` / `vercel.json` 中增加带 `script-src` 的 CSP（注意 Mermaid、Artalk、统计脚本需要相应放行）。

### 严格 CSP 示例（可选，需按需放行）

默认的 `_headers` **不含** `script-src`，以兼容自建的 Artalk、统计脚本。如果你不使用这些，可以在 `public/_headers` 的 `/*` 块里把 CSP 替换为：

```
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' https:; frame-src https://www.youtube.com https://player.bilibili.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'
```

注意：站点使用内联脚本（Astro 页面脚本、Mermaid 初始化），因此保留了 `'unsafe-inline'`；它能阻止加载外部恶意脚本，但不能阻止内联注入。启用 Artalk 或统计时，请把其域名加入 `script-src` / `connect-src`。启用前请在预览环境确认搜索、图谱和 Mermaid 正常。

## 构建期网络抓取 · Build-time fetching

`scripts/update-bookmarks.ts` 会抓取笔记中书签的 URL。已内置：仅 http(s)、拒绝私网/回环/链路本地地址（含 DNS 解析后校验）、逐跳校验重定向（最多 5 跳）、10 MB 响应体上限。

## VPS 部署 · VPS deploy

`RSYNC_DELETE` 默认 `true`，使线上与仓库保持一致。`VPS_TARGET_DIR` 必须是站点专用的绝对路径目录，`scripts/deploy-vps.sh` 会拒绝过浅或系统目录。

## 报告漏洞 · Reporting

请通过 GitHub Security Advisories 私下报告，勿公开提交 issue。
