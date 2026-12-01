---
title: 快速上手 Post Master 工作流
description: 从 Obsidian 笔记到静态数字花园：理解三向内容分流、双链图谱与一键原子发布。
created: 2026-01-10
updated: 2026-01-15
slug: welcome-to-post-master
share: true
featured: true
categories:
  - 指南
  - Obsidian
cover: "[[demo-emerald.jpg]]"
---

欢迎使用 **Post Master**！本模板专为 Obsidian 写作者打造，让你无需离开熟悉的编辑器，就能将日常积累的卡片笔记发布为兼具水墨留白美学与现代交互体验的独立站点。

## 1. 极简发布契约

只有你在 Frontmatter 中显式标记 `share: true` 的笔记才会被发布，其余私人笔记始终留在本地仓库中：

```yaml
---
title: 我的新文章
share: true
type: post       # 可选：post（默认文章） | page（独立页面） | book（书架藏书）
categories:
  - 随笔
---
```

> [!TIP]
> 无需转换双链语法！直接书写 `[[digital-garden-workflow|数字花园工作流]]` 或嵌入本地图片 `![[demo-sky.jpg]]`，构建管线会自动解析路径并生成右侧的交互式关系图谱。

## 2. 核心特性一览

::::columns{cols=2}

:::col
### 🕸️ 原生双链与关系图谱
构建期单次扫描全站 `[[WikiLink]]`，自动生成全站与局部动力学图谱，鼠标悬停内链即可预览摘要。
:::

:::col
### 📚 独立书架体系
只需标记 `type: book`，即可将读书笔记自动归入 `/books` 书架页面，支持「🌱 在看 / 💭 想看 / ✨ 已读」状态筛选。
:::

::::

想查看所有扩展排版语法（折叠、分栏、双平台视频、相册、卡片等），可以前往 [[shortcode-demo|排版与 Shortcode 演示]] 页面。
