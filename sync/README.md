# Obsidian 本地同步脚本（可选传统渠道）

> 💡 **推荐使用配套的 `post-master` Obsidian 插件**：可在桌面端与移动端一键增量发布、可视化管理网站配置与预览 Shortcode。如果你习惯在桌面终端通过本地 Git 仓库同步，也可以继续使用本目录下的原生脚本。

## 三向分流：posts / pages / books

`share: true` 的笔记**默认进入 `posts`**。如需指定为独立页面或书架藏书，在 Frontmatter 中添加 `type` 字段（同时向下兼容历史 `blog-type` 字段）：

1. **普通文章**（默认，无需额外字段或 `type: post`）：
```yaml
---
share: true
---
```
同步到 `src/content/posts/`。

2. **独立页面**（如关于、友链、演示页）：
```yaml
---
share: true
type: page
---
```
同步到 `src/content/pages/`。

3. **书架书籍笔记**：
```yaml
---
share: true
type: book
---
```
同步到 `src/content/books/`。

## 配置与使用

编辑对应系统脚本开头的「配置区域」填写本机路径：

```bash
OBSIDIAN_VAULT="/path/to/your/obsidian/vault"
TARGET_DIR_POSTS="/path/to/post-master-template/src/content/posts"
TARGET_DIR_PAGES="/path/to/post-master-template/src/content/pages"
TARGET_DIR_BOOKS="/path/to/post-master-template/src/content/books"
```

- **Linux**：`./sync-obsidian.sh`
- **macOS**：双击 `sync-obsidian.command` 或终端运行 `./sync-obsidian.command`
- **Windows**：双击 `sync-obsidian.bat`
