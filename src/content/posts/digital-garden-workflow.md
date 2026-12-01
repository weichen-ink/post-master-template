---
title: 如何打理一座持续生长的数字花园
description: 告别完美的出版焦虑，让思考在连接与迭代中自然生长。
created: 2026-01-12
updated: 2026-01-18
slug: digital-garden-workflow
share: true
featured: true
categories:
  - 方法论
  - 写作
cover: "[[demo-sky.jpg]]"
---

传统博客往往按时间倒序排列，像一条不断冲刷的河流；而**数字花园（Digital Garden）**更像一片可以反复修剪、彼此连接的林地。

在 [[welcome-to-post-master|Post Master 工作流]] 中，你可以随时回到旧笔记补充新想法：

1. **种下种子**：在 Obsidian 里随手记下灵感，成熟后加上 `share: true` 一键发布；
2. **建立连接**：用双链把新文章与已有概念（例如 [[about|关于本站]]）串联起来；
3. **持续修剪**：修改笔记或取消 `share: true` 后，使用批量同步即可原子更新站点并自动清理下线内容。

```mermaid
graph LR
  A["Obsidian 写作"] --> B["标记 share: true"]
  B --> C["Post Master 原子发布"]
  C --> D["自动构建图谱与搜索索引"]
```
