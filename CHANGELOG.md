# Changelog / 更新记录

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
