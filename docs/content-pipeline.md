# 内容管线说明

本文档只描述当前仓库真实存在的内容管线：从 Markdown 文件进入 Astro，到最终 HTML、图谱和搜索索引生成。

## 1. 内容源

站点内容目前分成三类：

- `src/content/posts/*.md`
- `src/content/pages/*.md`
- `src/content/books/*.md`

其中：

- `posts` 用于文章、周刊、专题内容
- `pages` 用于独立页面和演示页
- `books` 用于书架阅读管理（在看、想看、已读书籍笔记与本地封面）

首页是独立页面模板，会读取 `siteConfig.content.heroPost` 指向的那篇文章作为首屏介绍内容，并在同一页面渲染最新文章列表。

## 2. Astro 内容集合

入口在 [src/content.config.ts](../src/content.config.ts)。

当前做法：

- 使用 Astro 6 的 `glob()` loader
- `posts`、`pages` 与 `books` 都用 `generateId()` 去掉扩展名
- schema 使用 `astro/zod`
- 在 schema 层做内容归一化

已经在 schema 层统一的行为包括：

- YAML 空值 `null` 转 `undefined`
- `categories` 字符串按中英文逗号切成数组
- 网站展示实际读取的分类字段由 `siteConfig.content.frontmatterFields` 指定
- 配置了网站字段后，不回退读取 Obsidian 内部字段；分类空值由工具层显示为 `未分类`
- `cover` 支持 `[[image.png]]` 这种 Obsidian 写法，剥离双链中括号以适配静态资产解析器
- `books` 集合内置字段自动归一化：
  - `author`：支持字符串或 YAML 数组，自动拼合成 `作者1 / 作者2`；
  - `status`：模糊容错匹配，归一化为标准的「在读」、「想看」或「已读」；
  - `rating`：星级评分文本（如 `⭐⭐⭐⭐⭐`）；
  - `completion_date`：读完日期，支持 Date 实例与 ISO 字符串，统一转为紧凑点分日期格式 `YYYY.MM.DD 已读`。

这一层的意义是：**尽量让后续布局 and 工具函数面对的是结构已归一化的数据，而字段选择规则统一放在配置和工具层。**

## 3. Markdown -> HTML 编译链

Markdown 编译配置在 [astro.config.mjs](../astro.config.mjs)。

当前顺序是：

1. `remark-directive`
2. `remark-obsidian`
3. `remark-directives`
4. `remark-smart-autolink-fix`
5. `rehype-mermaid-pre`
6. `rehype-optimize-image`
7. `rehype-table-wrapper`
8. `rehype-external-links`

另外，`markdown.syntaxHighlight.excludeLangs` 当前显式排除了 `mermaid`，避免 Mermaid 代码块先被 Shiki 转成 `astro-code`，导致后续图表插件接不到原始节点。

### 3.1 remark 阶段

#### `remark-obsidian`

位置：[src/plugins/remark-obsidian.mjs](../src/plugins/remark-obsidian.mjs)

负责：

- WikiLink：`[[Page]]`
- WikiLink 别名：`[[Page|显示文字]]`
- Obsidian 图片嵌入：`![[image.png]]`
- 本地视频/音频嵌入：`![[demo.webm]]` / `![[voice.mp3]]` → 原生 `<video>` / `<audio>`（文件由 `prepare-media` 复制到 `public/media/` 服务）
- Markdown transclusion：`![[article]]` 和 `![[article#heading]]`
- Obsidian Callout：`> [!NOTE]`
- `==highlight==`
- 构建期 404 警告输出

这一步是当前内容链里最“重”的插件，也是 Obsidian 兼容的核心。

#### `remark-directives`

位置：[src/plugins/remark-directives.mjs](../src/plugins/remark-directives.mjs)

负责把 `::directive{...}` 和 `:::container{...}` 转成实际 HTML 结构。

当前真实支持：

- `media`
- `button`
- `bookmark`
- `card`
- `cards`
- `gallery`
- `video`（YouTube / Bilibili 双平台；`youtube=` / `bilibili=` 接受完整链接或裸 ID，用法见 [开发指南 §6](./development.md)）
- `collapse`
- `columns`
- `col`

这一步是首页、演示页和教程页“结构化排版能力”的主要来源。

#### `remark-smart-autolink-fix`

位置：[src/plugins/remark-smart-autolink-fix.mjs](../src/plugins/remark-smart-autolink-fix.mjs)

负责修复 GFM autolink 在中文全角标点下的贪婪匹配问题。  
它是一个很小但很实用的中文写作修补层。

### 3.2 rehype 阶段

#### `rehype-mermaid-pre`

位置：[src/plugins/rehype-mermaid-pre.mjs](../src/plugins/rehype-mermaid-pre.mjs)

负责：

- 接住 `pre > code.language-mermaid`
- 将其转换为纯文本的 `pre.mermaid`
- 把真正的图表渲染留给前端 Mermaid 运行时

当前策略是轻量的“标记代码块 + 前端按需渲染”：

- Markdown 编译阶段不依赖额外的浏览器运行环境
- 本地、CI、Vercel 构建行为更一致
- 仍然保留 ` ```mermaid ` 的写作体验

#### `rehype-optimize-image`

位置：[src/plugins/rehype-optimize-image.mjs](../src/plugins/rehype-optimize-image.mjs)

负责：

- 给普通正文图片打上 `prose__image`
- 识别组件图片，避免正文样式串到 `media`、`gallery`、`bookmark`、`video`
- 首图加 `loading="eager"` 和 `fetchpriority="high"`
- 其他图片默认 `lazy`

这一步解决的是“图片行为一致性”，不是实际压缩；图片压缩仍由 Astro 原生图片管线负责。

#### `rehype-table-wrapper`

位置：[src/plugins/rehype-table-wrapper.mjs](../src/plugins/rehype-table-wrapper.mjs)

负责给表格包一层可横向滚动容器，避免移动端表格撑爆。

#### `rehype-external-links`

负责统一给外链加 `target="_blank"` 和 `rel="noopener"`。

## 4. 路由与页面生成

### 4.1 首页

入口：[src/pages/index.astro](../src/pages/index.astro)

当前实现：

- 调用 `getHeroPost()`
- 读取 `siteConfig.content.heroPost`
- `render(heroPost)`
- 在 `index.astro` 内直接渲染 Hero 内容和文章列表

这意味着首页首屏内容仍由 Markdown 驱动，但首页路由本身负责组合 Hero、筛选按钮和文章卡片列表。

### 4.2 文章详情页

入口：[src/pages/posts/[...slug].astro](../src/pages/posts/[...slug].astro)

负责：

- 从 `getAllPosts()` 拿到文章集合
- 构建 `getStaticPaths()`
- `render(post)`
- 交给 `ContentLayout.astro`

### 4.3 独立页面

入口：[src/pages/[...slug].astro](../src/pages/[...slug].astro)

负责：

- 从 `pages` collection 生成路径
- `render(page)`
- 交给 `ContentLayout.astro`

## 5. 布局层

### `Base.astro`

位置：[src/layouts/Base.astro](../src/layouts/Base.astro)

负责：

- 全局 `<head>`
- OG / Twitter meta
- 全站原生无衬线字体栈与主题初始化
- Mermaid 图表按需懒加载与重渲染
- 搜索、返回顶部、阅读进度、复制代码按钮等全局挂载点
- 引入 `app.css`、`layout.css`、`prose.css`

### `Layout.astro`

位置：[src/layouts/Layout.astro](../src/layouts/Layout.astro)

负责：

- Header / Sidebar / Footer
- 三栏页面骨架
- 移动端侧栏开关

### `ContentLayout.astro`

位置：[src/layouts/ContentLayout.astro](../src/layouts/ContentLayout.astro)

负责：

- 页面主标题与结构化元数据（发布、更新、分类、估算阅读时间）
- 封面图仅用作 Open Graph 社交分享图（不在正文内渲染）
- 正文容器与排版节奏控制
- 评论区（Artalk 挂载与加载）
- 右栏图谱（[GraphSidebarWidget.astro](../src/components/GraphSidebarWidget.astro) 驱动，由 `src/components/graph/` 引擎渲染 Mini 与弹窗视图）与目录（Aside）
- LCP 首屏候选图片（包含封面图）预加载

这是内容页的核心汇合点。

## 6. 构建期派生数据

### 当前脚本分层

见 [package.json](../package.json)：

- `prepare-content-data`
  - `prepare-content-data.ts`
  - `build-graph.ts`
- `prepare-remote-data`
  - `update-bookmarks.ts`
  - `update-youtube.ts`
- `media`
  - `prepare-media.ts`（把本地视频/音频复制到 `public/media/`）

默认触发策略：

- `predev` 跑 `prepare-content-data && media`
- `prebuild` 运行 `prepare-data && media`，先生成图谱，再刷新书签和视频封面，Astro 随后准备水印副本

开发服务器默认只生成本地数据。生产构建会尝试把书签和视频封面缓存到本地，第三方资源下载失败时继续构建并使用各组件的降级样式。

生产构建用 `astro build --force` 重新解析文章。书签元数据和视频封面可以在 Markdown 正文没有变化时更新，重新解析后才会写入页面。

### 6.1 共享内容扫描层

位置：[scripts/content-scanner.ts](../scripts/content-scanner.ts)

负责：

- 扫描 `posts` 和 `pages`
- 用 `js-yaml` 解析 frontmatter
- 统一输出 `raw / body / frontmatter / slug / title / date / isPage`
- 统一解析 `[[WikiLink]]`

这是 `graph` 的数据底层。

### 6.2 内容图谱

位置：[scripts/prepare-content-data.ts](../scripts/prepare-content-data.ts)

输出：

- `src/data/graph.json`

职责：

- 扫描所有内容中的 wikilink
- 生成图谱节点与边
- 为节点生成真实 `path`
- 计算基础节点权重

### 6.4 远程缓存

站点可以把 `src/data/bookmarks.json` 和对应的 `public/images/bookmarks/`、`public/images/youtube/`、`public/images/bilibili/` 一起提交到站点仓库。新部署会从这份快照开始，构建时再补抓缺失资源。可用 `npm run prepare-remote-data` 更新快照。

#### `update-bookmarks.ts`

- 抓取书签标题、描述、站点名、封面、favicon
- 输出到 `src/data/bookmarks.json`
- 页面或图片请求失败时保留仍然存在的上次成功缓存。部分图片下载失败的条目会在后续构建重试。

#### `update-youtube.ts`

- 扫描 `::video` 引用，抓取视频封面并压成 WebP
- YouTube 走 `i.ytimg.com`，输出到 `public/images/youtube/`
- Bilibili 走 view API 取 `pic` 字段（带 `Referer` 下载），输出到 `public/images/bilibili/`
- 清理孤立封面有安全阀：扫描结果为空时跳过删除，避免内容迁移中途误删整批缓存

### 6.5 本地媒体

位置：[scripts/prepare-media.ts](../scripts/prepare-media.ts)

- 扫描 `src/content/posts` 与 `src/content/books` 下的视频/音频（webm/mp4/mov/m4v/ogv、mp3/m4a/wav/aac/flac/ogg/opus/oga）
- 复制到 `public/media/`，通过 `/media/<文件名>` 静态服务（Astro 图片管线只处理图片，不碰视频/音频）
- 幂等（按文件大小比对）+ 清理孤儿；`public/media/` 已 gitignore，媒体源文件仍在 `src/content`

### 6.6 图片水印

位置：[scripts/watermark-images.ts](../scripts/watermark-images.ts)

- 给 `src/content/posts` 下宽 ≥ 1000px 的正文插图自动合成深/浅水墨水印，防止网络爬虫无损洗稿。
- 自动采样图片亮度决策浅色/深色文字水印，自动跳过封面图与小图标。
- 每次从原图合成。Astro 使用 `.astro/watermarks/` 下的带水印副本。
- 在 CI 或 Vercel 上构建时按站点配置生成水印。本地用 `npm run watermark` 将预览图输出到 `.astro/watermark-preview/`。

## 7. 样式系统

当前样式形成严密的分工与图层架构：

- [app.css](../src/styles/app.css)
  token、主题变量、全站排版基础
- [layout.css](../src/styles/layout.css) 与 [layout/](../src/styles/layout/)
  模块化布局：`_home.css`（蒲公英 Hero 与专栏）、`_article.css`（阅读体验）、`_lists.css`（年份与网格）、`_components.css`（卡片与胶囊）
- [prose.css](../src/styles/prose.css)
  正文排版与内容模块基线

## 8. 当前实现是否符合最佳实践

### 做得好的地方

- 内容入口统一在 Astro Content Collections
- frontmatter 归一化与 schema 检查基本成型
- remark / rehype 职责分层清楚
- graph 已完成扫描层收口，并在统一准备链中单次扫描生成
- 样式系统有明确 token / layout / prose 分层，各页面模块完全解耦
- 构建前运行 `prepare-content-data` 和 `media`，Astro 构建时按配置生成水印副本
- 图谱客户端渲染引擎重构为 `src/components/graph/`，实现多状态分层绘制、字号零跳动体系与全站/局部统一的物理动力学自适应算法

### 仍然值得改进的地方

- `remark-obsidian` 承担较多 Obsidian 语法解析职责，未来可继续模块化
- 部分客户端微交互可进一步抽离共享单例

## 9. 维护建议

后续继续迭代时，建议遵守这几个原则：

1. 先改 schema，再改布局，不要让布局自己兜底太多格式分支。
2. 新增 directive 前，先确认能否复用现有 `media` / `card` / `gallery` 语义。
3. 新的构建期派生数据优先接入 `prepare-content-data` 或 `prepare-remote-data`，不要直接塞进 `build`。
4. 文档里只写“当前真实支持”的行为，不写理想状态。
