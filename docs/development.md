# 开发指南

本文档描述 5.0 架构下仓库的真实结构、维护约定和工程判断。
它和 [内容管线说明](./content-pipeline.md) 的区别是：

- `content-pipeline.md` 讲“内容如何从 Markdown 走到 HTML”
- 本文讲“维护这个仓库时，应该从哪些入口理解和修改它”

## 1. 当前架构结论

5.0 当前已经形成了一套成熟、稳定且美学风格鲜明的个人知识库系统。

整体判断：

- **最佳实践**：优秀。Astro 6 Content Layer、单一真源配置、模块化样式、TypeScript 严格类型保护。
- **KISS**：整体合格。核心内容链保持纯粹，外部抓取与渲染期解耦。
- **DRY**：列表/卡片/分区已完全收敛为单一来源组件（`PostCard` / `CardGrid` / `SectionHeading` / `PostFilterList`）+ CSS Token 驱动；构建期单次扫描（`content-scanner`）供给图谱和元数据。
- **已收口成果**：
  1. 样式分层按关注点拆分至 `src/styles/layout/*`，消除冗余并统一暗色模式与间距节奏；
  2. 字体采用系统原生无衬线字体栈（-apple-system / PingFang SC），零外链字体体积与网络阻塞开销；
  3. 关系图谱客户端重构收敛为 `src/components/graph/` 独立引擎，实现多状态分层绘制、字号零跳动体系、自适应力学模型与全站统一动效；
  4. 全站链接交互收敛为一致的蓝色胶囊风格与矢量 SVG 外链标志；
  5. 自动化预构建流水线接入本地视频/音频服务与图片反抄袭水印。

## 2. 你应该先看哪些入口

### 配置入口

- [site.config.json](../site.config.json) — 整站声明式 JSON 单一真源（支持 Post Master 插件远程可视化读写）
- [src/site.config.ts](../src/site.config.ts) — TypeScript 强类型归一化导出层
- [src/content.config.ts](../src/content.config.ts)

### 布局入口

- [src/layouts/Base.astro](../src/layouts/Base.astro)
- [src/layouts/Layout.astro](../src/layouts/Layout.astro)
- [src/layouts/ContentLayout.astro](../src/layouts/ContentLayout.astro)

### 列表 / 卡片组件入口（全部文章、分类共用）

- [src/components/PostCard.astro](../src/components/PostCard.astro) — 唯一卡片
- [src/components/CardGrid.astro](../src/components/CardGrid.astro) — 唯一网格
- [src/components/SectionHeading.astro](../src/components/SectionHeading.astro) — 唯一分区标题
- [src/components/PostFilterList.astro](../src/components/PostFilterList.astro) — 过滤胶囊（默认置顶「✨ 最新」）+ 网格
- [src/utils/post-stats.ts](../src/utils/post-stats.ts) — 构建期烘焙阅读/评论数（SWR 基础值）

### 书架（Books）阅读管理入口

- [src/pages/books/index.astro](../src/pages/books/index.astro) — 书架主页面（全站统一分类胶囊「🌱 在看 / 💭 想看 / ✨ 已读」、同高右对齐即时搜索、4 列自适应平铺网格）
- [src/components/books/BookCard.astro](../src/components/books/BookCard.astro) — 素雅书籍卡片组件（封面无缝衔接标题、无下沿分割线、紧凑书名/作者、星级评分与点分读完日期）

### 关系图谱组件与核心引擎入口

- [src/components/graph/GraphManager.ts](../src/components/graph/GraphManager.ts) — 图谱单例管理器（拓扑数据、物理力场配置、实例生命周期与销毁）
- [src/components/graph/GraphRenderer.ts](../src/components/graph/GraphRenderer.ts) — Canvas 渲染引擎（多状态分层绘制、文字零跳动、视口恒定尺寸）
- [src/components/graph/types.ts](../src/components/graph/types.ts) — 图谱核心类型与主题接口
- [src/components/GraphSidebarWidget.astro](../src/components/GraphSidebarWidget.astro) — 侧栏 Mini 图谱小部件与弹窗模态框容器

### Markdown 预处理入口

- [astro.config.mjs](../astro.config.mjs)
- [src/plugins/remark-obsidian.mjs](../src/plugins/remark-obsidian.mjs)
- [src/plugins/remark-directives.mjs](../src/plugins/remark-directives.mjs)
- [src/plugins/rehype-optimize-image.mjs](../src/plugins/rehype-optimize-image.mjs)

### 构建期派生数据入口

- [scripts/content-scanner.ts](../scripts/content-scanner.ts)
- [scripts/prepare-content-data.ts](../scripts/prepare-content-data.ts)
- [scripts/build-graph.ts](../scripts/build-graph.ts)
- [scripts/prepare-media.ts](../scripts/prepare-media.ts)
- [scripts/watermark-images.ts](../scripts/watermark-images.ts)
- [scripts/update-bookmarks.ts](../scripts/update-bookmarks.ts)
- [scripts/update-youtube.ts](../scripts/update-youtube.ts)

## 3. 配置系统

全站用户可编辑配置集中在根目录 [site.config.json](../site.config.json)，由 [src/site.config.ts](../src/site.config.ts) 提供强类型读取与默认值归一化（与 **Post Master** 插件可视化站点设置面板共用同一份 JSON 协议）。

配置严格按职责分组：

- `siteUrl`、`title`、`description`、`author`、`locale`
- `branding`
- `hero`
- `entries`、`social`
- `navigation`
- `content`
- `footer`
- `integrations`、`watermark`

维护原则：

1. 不保留未被消费的配置字段。
2. 配置名称要反映真实用途，不要再出现历史兼容别名。
3. 新增配置前，先确认它是否真的属于“全站配置”，而不是某个组件的局部参数。

当前主要消费关系：

- `entries` -> 首页快捷入口卡片
- `social` -> 首页社交链接
- `navigation.header` -> Header
- `content.heroPost` -> 首页和文章列表过滤逻辑
- `content.homeDefaultView` -> 首页与 `/posts` 默认视图模式（`latest` / `featured`）
- `content.categoryDescriptions` -> 分类页
- `branding.avatar` -> Header / OG 默认图
- `branding.defaultCover` -> 文章封面回退逻辑
- `integrations.comments` -> Artalk

## 4. 内容系统

内容集合在 [src/content.config.ts](../src/content.config.ts) 中定义。

当前有三个 collection：

- `posts`
- `pages`
- `books`

笔记进哪个 collection 由 **Post Master 插件** 或 **本地同步脚本** 按 frontmatter 的 `type` 决定（默认 `posts`，`type: page` 进 `pages`，`type: book` 进 `books`；向下兼容历史 `blog-type`），见 [sync/README.md](../sync/README.md)。

重要约定：

1. `posts`、`pages` 和 `books` 都使用 Astro 6 `glob()` loader。
2. `generateId()` 只移除扩展名，不依赖旧版隐式 `entry.slug`。
3. frontmatter 的归一化尽量在 schema 层完成，不把脏数据留给布局。

### 当前 frontmatter 结构

文章字段：

- `title`
- `description`
- `created`
- `updated`
- `date`
- `slug`
- `share`
- `draft`
- `categories`
- `cover`
- `featured`

功能开关（均为可选，默认开启；在某篇 frontmatter 中显式设为 `false` 即可关闭该篇对应区块）：

- `showTitle`：文章头部标题（含其下方元数据区）。默认 `true`
- `showMeta`：标题下方的元数据行（发布日期 / 更新日期 / 分类）。默认 `true`
- `showToc`：右侧目录（仅 `posts` 默认开启）
- `showNav`：文章底部「上一篇 / 下一篇」导航。默认 `true`
- `showComments`：评论区（Artalk）。默认 `true`

> 注：`showMeta` 嵌套在 `showTitle` 之内——`showTitle: false` 时整块头部（含元数据）都不渲染。

### 重要行为

- 网站分类字段由 `siteConfig.content.frontmatterFields.category` 指定，当前为 `categories`；空值显示为 `未分类`
- 配置了网站字段后，只读取指定字段，不会额外回退读取历史字段
- `cover` 支持 WikiLink；当前 `cover` **只用作 Open Graph 社交分享图**（`<head>` 里的 og:image），文章正文内不渲染封面 Banner
- 预计阅读时间：根据字符数自动计算（计算基准：300 字/分钟）并呈现在顶部元数据区中
- `heroPost` 对应的文章会被 `getAllPosts()` 排除出常规文章列表

## 5. Markdown 渲染链

Markdown 渲染的详细流程见 [内容管线说明](./content-pipeline.md)。

这里重点只记维护原则：

1. `remark-obsidian` 负责 Obsidian 兼容，不要把 directive 逻辑塞进去。
2. `remark-directives` 负责结构化内容增强，不要再往布局组件里塞“靠 class 猜语义”的 HTML。
3. `rehype-optimize-image` 负责正文图片和组件图片的边界划分，改图片 hover 或图片行为时要先看它。
4. `rehype-table-wrapper` 是表格移动端可用性的保护层，不要轻易删。
5. Mermaid 目前走 `excludeLangs + rehype-mermaid-pre + Base.astro 按需加载` 这条链，优先保持本地、CI 和 Vercel 构建行为一致。

## 6. Directives / Shortcodes

当前由 [src/plugins/remark-directives.mjs](../src/plugins/remark-directives.mjs) 统一处理。

真实支持的 directive：

- `media`
- `button` / `btn`
- `bookmark`
- `card`
- `cards`
- `gallery`
- `video`（YouTube / Bilibili 双平台，属性 `youtube=` / `bilibili=`）
- `collapse` / `details`
- `columns` / `cols`
- `col`

维护原则：

1. 文档只写当前真实支持的参数。
2. 新增 directive 时，要同步补样式文件和演示页。
3. 先判断是否能复用已有 `media`、`cards`、`gallery`，再新增语义。
4. `textDirective` 的兜底恢复逻辑不能删，否则正文里的 `1:00` 这类文本会被误判。

### `::video` 视频嵌入（YouTube / Bilibili）

唯一的视频 directive，名字就是 `video`（不保留 `::youtube` / `::yt` 别名）。
封面默认走本地缓存（构建期由 [scripts/update-youtube.ts](../scripts/update-youtube.ts) 预抓取），
首屏不请求外站，点击后才加载对应平台 iframe（YouTube 走 `youtube-nocookie`）。

属性：

- `youtube=`：YouTube 视频（`url=` 是其历史别名，仍可用）
- `bilibili=`：Bilibili 视频
- `title=`：可选标题，显示在信息栏

两个属性都接受**完整链接或裸 ID**，可混用：

- YouTube：`watch?v=`、`youtu.be/`、`/embed/`、`/shorts/` 长短地址，或纯 11 位 ID
- Bilibili：`bilibili.com/video/`、`b23.tv/` 地址，或纯 `BV...` / `av...` 号

播放器内部统一用提取出的 ID 重新拼完整 URL，所以写法不影响渲染、跳转和封面抓取。

```md
单平台：     ::video{youtube="dQw4w9WgXcQ"}
双平台：     ::video{youtube="dQw4w9WgXcQ" bilibili="BV1EDjG6yEs8" title="可选标题"}
仅 Bilibili：::video{bilibili="https://www.bilibili.com/video/BV1EDjG6yEs8"}
```

渲染规则：

- 单平台：缩略图中央一个播放按钮 + 一条「在 X 上观看」外链
- 双平台：缩略图上叠加两个带平台 logo 的播放按钮，信息栏并排两条外链
- 封面优先级：YouTube 本地缓存 > Bilibili 本地缓存 > 缺图占位（显示平台名）
- Bilibili 封面经 view API 取 `pic` 字段并带 `Referer` 下载，与 YouTube 一样压成 WebP

## 7. 构建期派生数据

当前脚本链已经拆成两层，见 [package.json](../package.json)：

- `prepare-content-data`
- `prepare-remote-data`
- `prepare-data`

默认行为：

- `predev` 运行 `prepare-content-data && media`
- `prebuild` 运行 `prepare-data && media`，Astro 在生产构建时准备水印副本。

这样做的原因是：

- `graph` 是本地确定性派生数据，由统一准备链一次扫描生成
- `bookmarks/youtube` 是外部刷新任务
- 生产构建通过 `prepare-data` 尝试刷新书签和视频封面，开发服务器可按需手动运行 `prepare-remote-data`

不要再把这两类任务重新绑回同一条开发主链。

### 图片水印（反抄袭）

[scripts/watermark-images.ts](../scripts/watermark-images.ts) 读取根目录 `site.config.json` 的 `watermark` 配置，给 `src/content/posts` 下宽 ≥ `minWidth`（默认 1000px）的正文图，在右下角按亮度反差合成浅色/深色水印（优先读取 `src/assets/watermark/` 下的自定义 PNG，否则基于 `watermark.text` 动态生成高清矢量水印）并烘焙进图像像素。

- **跳过封面图**：封面在卡片/OG 会被裁剪，角标水印会被裁得不一致，故从文章 frontmatter 的 `cover` 字段收集封面文件名并跳过（正文图照常加）

- 部署环境（`VERCEL`/`CI`）自动执行；**本地默认自动跳过**，避免污染工作区、不影响同步脚本的内容比对（仓库源图保持干净）
- `npm run watermark` 将预览图片写入 `.astro/watermark-preview/`，保留原文件名及子目录。
- Astro 生产构建使用 `.astro/watermarks/` 下的带水印副本。每次从 `src/content/posts` 下的原图合成，原图保持原样。
- 水印素材：[src/assets/watermark/](../src/assets/watermark/) 的两张 PNG 在本机（有中文字体）预渲染并提交，构建期只做合成，**不依赖构建环境的中文字体**

### 当前输出

- `src/data/graph.json`
- `src/data/bookmarks.json`
- `public/images/youtube/*`

## 8. 样式系统

当前样式入口分三层：

- [src/styles/app.css](../src/styles/app.css)
- [src/styles/layout.css](../src/styles/layout.css)
- [src/styles/prose.css](../src/styles/prose.css)

职责划分：

- `app.css`
  token、主题变量、基础元素和全站共享规则
- `layout.css`
  页面外壳、导航、页头、页脚、响应式结构。本身是 barrel 入口，实际规则按关注点拆分在 `src/styles/layout/*`（`_topbar` / `_article` / `_lists` / `_footer` / `_error` / `_responsive` / `_home` / `_components`），各分片包裹同一 `@layer components`，@import 顺序即级联顺序——挪规则或调顺序前先确认不破坏覆盖关系
- `prose.css`
  正文排版和 Markdown 基线

组件样式放在 `src/styles/components/*.css`。

### 字体加载规范

全站字体依托系统原生无衬线字体栈：
- 全站 `--font-sans` 变量配置为 `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif`；
- 零外部字体切片或网络 CDN 依赖，消除字体加载闪烁（FOUT/FOIT）并根治外部 CDN 404 故障；
- 英文与数字优先调用 SF Pro / Segoe UI，中文优雅回退至苹方 / 微软雅黑，兼具极致性能与水墨排版质感。

补充约定：

- `pre.mermaid` 不是普通代码块
- 复制代码按钮、语言标签这类增强逻辑要主动跳过 Mermaid 容器

当前 5.0 的一个重要改动是：**不再依赖 `display: contents` 撑平板/移动 aside 结构**。
后续如果改响应式布局，优先调整真实结构流，而不是继续引入结构穿透 hack。

## 9. 搜索、评论、图谱

### 搜索

- 搜索使用 Pagefind
- `npm run build` 后会生成 `dist/pagefind`

### 评论

- 评论使用 Artalk
- 入口在 [src/components/Comments.astro](../src/components/Comments.astro)

### 图谱

- **数据层**：构建期由 `scripts/prepare-content-data.ts` 结合 `content-scanner.ts` 一次扫描全局双链生成 `src/data/graph.json`。
- **客户端渲染架构**：5.0 中客户端渲染层已全面重构解耦为 `src/components/graph/`：
  - `GraphManager`：单例管控 ForceGraph 实例、拓扑邻接索引、资源懒加载与销毁生命周期；
  - `GraphRenderer`：负责纯 Canvas 多状态绘制（暗色/亮色自适应、3 层高亮遮罩分层）与视口自适应缩放；
  - **自适应动力学参数算法**：自动识别稀疏图（1~2 个卫星点）与密集图，动态调配连接距离与斥力场，杜绝节点拥挤或越界溢出；
  - **柔性引力归心与切向动量**：解除硬编码钉死（去除 `fx/fy` 死锁），采用 `forceX/forceY` 柔性归心与初始切向微风动量，让局部图谱与全站图谱享有完全一致的优雅舒展绽放、浮动与平滑停驻动效；
  - **文字零跳动（Zero Layout Shift）**：全局统一 `BASE_FONT_SIZE = 12` 基础字号，层级完全通过字重（400/600/700）与高亮色区分，悬浮交互视觉极度稳定。

## 10. 当前最值得继续优化的点

按优先级排序：

1. `remark-obsidian` 继续按职责拆小
2. frontmatter YAML helper 再进一步收口，避免 `path-utils.ts` 和 `content-scanner.ts` 分别维护相近逻辑
3. 一些写在 `.astro` 里的客户端脚本继续抽离共享单例

## 11. 维护 checklist

每次涉及内容系统改动时，至少检查这些：

1. `npm run build`
2. 首页 `/`
3. 普通文章页 `/posts/...`
4. 独立页面 `/demo` 或 `/media-shortcode-demo`
5. ` ```mermaid ` 代码块是否仍能正常渲染，且不会出现复制按钮或语言标签
6. 搜索是否仍正常生成
7. graph 是否跟内容同步

如果改动涉及 directive、图片解析或 WikiLink，再额外检查：

1. 中文文件名图片
2. `[[Page]]`
3. `![[image.png]]`
4. ` ```mermaid ` 是否仍能正常渲染
5. `::video{...}`
6. `::media{...}`
