---
title: Markdown 与 Shortcode 演示
description: 一页完整预览本站与 Post Master 插件同构支持的 Markdown 排版与 8 类 Shortcode 组件。
created: 2026-01-05
updated: 2026-01-20
share: true
type: page
slug: demo
showToc: true
showComments: false
---

这是一份整站排版的基准样板页。安装配套的 **Post Master** Obsidian 插件后，以下所有 Shortcode 在你的 Obsidian 笔记中也能直接实时渲染出一致的视觉效果，并可通过编辑器右键菜单一键插入。

## 文本与 Callout

这里包含 **加粗文本**、*斜体文本*、~~删除线~~、==重点高亮== 以及行内代码 `share: true`。

> [!note]
> 这是一个 `note` 提示块，适合放置背景知识与补充阅读说明。

> [!warning]
> 这是一个 `warning` 提示块，适合标记注意事项与边界条件。

## 1. 折叠面板 (`:::collapse`)

:::collapse[点击展开补充说明]
折叠组件适合放置长篇附注、参考答案或次要推导过程：

- 支持嵌套列表与 **富文本格式**
- 支持双链引用，例如 [[welcome-to-post-master]]
- 也可添加 `{open}` 属性使其默认展开
:::

## 2. 多栏布局 (`::::columns` + `:::col`)

::::columns{cols=2}

:::col
### 左栏对比
多栏布局适合并列展示两种方案、优缺点对照或精简摘要。桌面端自动并排，移动端窄屏下优雅退化为上下堆叠。
:::

:::col
### 右栏说明
每一栏内部都是独立的标准 Markdown 容器，可以自由放置列表、引用或代码片段。
:::

::::

## 3. 胶囊按钮 (`::button`)

::button{href="/posts" text="浏览文章" style="green"}

::button{href="/books" text="打开书架" style="blue"}

::button{href="/about" text="关于本站" style="purple"}

::button{href="/categories" text="全部分类" style="gray"}

## 4. 单图混排 (`::media`)

::media{src="[[demo-avatar.jpg]]" alt="作者头像示例" align="right" width="140" shape="circle" effect="lift"}

`::media` 适合将头像或轻量插图自然融入段落流中。设置 `align="right"` 与 `shape="circle"` 后，桌面端会形成精巧的右图左文环绕效果，不会打断阅读节奏。

::media{src="[[demo-emerald.jpg]]" alt="居中插图示例" align="center" width="520" caption="居中模式适合展示完整流程示意图与宽幅截图"}

## 5. 多图相册 (`:::gallery`)

### 网格相册
:::gallery{cols=3}
![[demo-emerald.jpg]]
![[demo-coral.jpg]]
![[demo-sky.jpg]]
:::

### Bento 拼贴相册
:::gallery{layout="bento"}
![{span=2}](demo-sky.jpg)
![](demo-emerald.jpg)
![](demo-coral.jpg)
![](demo-mist.jpg)
:::

## 6. 网页书签 (`::bookmark`)

::bookmark{url="https://obsidian.md" title="Obsidian — Sharpen your thinking" description="本地优先、自由扩展的个人双链笔记与知识管理工具。" image="[[demo-mist.jpg]]" siteName="obsidian.md"}

::bookmark{url="https://github.com/remarkjs/remark-directive"}

## 7. 视频嵌入 (`::video`)

支持 YouTube 与哔哩哔哩单平台或双平台同框切换：

::video{youtube="https://www.youtube.com/watch?v=cLmCJKT5ssw" title="单平台视频嵌入示例"}

::video{youtube="https://www.youtube.com/watch?v=dQw4w9WgXcQ" bilibili="https://www.bilibili.com/video/BV1EDjG6yEs8" title="双平台可选播放示例"}

## 8. 导航卡片组 (`:::cards` + `::card`)

:::cards{cols=3 layout="vertical"}
::card{title="文章归档" desc="按年份与多维分类浏览全部发布的笔记" img="[[demo-emerald.jpg]]" url="/posts"}

::card{title="阅读书架" desc="记录在读、想看与已读书籍的思考留痕" img="[[demo-sky.jpg]]" url="/books"}

::card{title="关于花园" desc="了解站点架构与 Post Master 发布流程" img="[[demo-coral.jpg]]" url="/about"}
:::
