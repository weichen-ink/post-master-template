# Changelog / 更新记录

## v1.0.9 · 2026-12-02

- 收紧顶部导航与移动端菜单间距，保持菜单项和搜索按钮对齐。
- 图谱节点打开时平缓起步，展开节奏略有错落，随后逐渐减速。
- 修复旧站点升级时遗漏社交图标文件的问题。
- 更新 Astro、Markdown 渲染器、Mermaid、image-size 和 GitHub Actions 依赖。

### English summary

- Tighten desktop and mobile navigation spacing and align search with the menu.
- Ease the graph opening animation with slight variation between nodes.
- Include the social icon catalog in template upgrades.

## v1.0.8 · 2026-12-02

- 文章关系图展开更平缓，当前文章节点会回拢到画面中央。全站图谱的孤立节点分散在主图周围。
- Artalk 页脚访问量兼容数字和对象两种响应格式，并支持带路径前缀的 Artalk 服务。关闭文章阅读数时，文章页和列表卡片会隐藏阅读数。
- 网站内置的单色社交图标与信使插件的图标下拉菜单一致。
- Vercel 支持跳过标记为仅上传配置的构建。GitHub Pages 的产物校验兼容自定义 favicon。

### English summary

- Slow the initial graph animation, keep the current article near the center, and distribute isolated nodes across the site graph.
- Fix Artalk visit totals, server subpaths, and the page-view toggle.
- Share the social icon catalog with the Post Master plugin.
- Support Vercel configuration-only uploads and custom favicons in GitHub Pages checks.

## v1.0.5 · 2026-12-02

- **水印保护原图。** CI 和 Vercel 构建时，Astro 使用从原图生成的水印副本。支持 Markdown 和 Obsidian 图片嵌入，关闭水印后恢复使用原图。
- **本地预览。** `npm run watermark` 将预览图片写入 `.astro/watermark-preview/`，保留文件名和目录结构。旧版水印记录用于识别已加过水印的图片，避免再次叠加。

### English summary

- Build watermarked derivatives while preserving source images. Local previews are saved under `.astro/watermark-preview/`.

## v1.0.4 · 2026-12-02

- **首页关系图谱。** 首页按规范路径 `/` 查询图谱节点。文章、独立页面和书籍按各自的规范路径查询。节点高亮和点击也使用同一个路径标识，避免标题、文件名和部署子路径影响匹配。
- **网站图标。** `branding.favicon` 支持 Emoji、短文字、站点文件和 HTTP(S) 图片地址。空值使用默认图标。站点文件路径会适配 GitHub Pages 等子路径部署。
- **构建期下载。** 书签和远程水印共用下载器。下载前校验协议和公网解析结果，连接到已校验的地址，并限制超时、响应体大小和重定向次数。
- **模板发布与升级。** 发布工作流核对 Git tag、`.post-master-template-version` 和 `package.json`，并从上一版模拟升级，确认现有笔记、配置、资源和工作流得以保留。

### English summary

- Use canonical content paths for the home graph and for post, page, and book graphs.
- Add favicon support for emoji, text, site assets, and HTTP(S) images.
- Share bounded public HTTP(S) fetching between bookmark metadata and watermarks.
- Validate release versions and verify an upgrade from the previous release before publishing.
