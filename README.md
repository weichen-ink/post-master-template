# 信使模板（Post Master Template）

简体中文 | [English](./README.en.md)

**信使模板（Post Master Template）** 是配套 Obsidian 插件 [信使（Post Master）](https://github.com/weichen-ink/post-master) 打造的开源个人博客与数字花园站点模板，原生兼容 Obsidian 双链、关系图谱、书架管理与可视化排版组件。

---

## 适合谁用

- **使用信使（Post Master）插件的 Obsidian 写作者**：零改造直接承接 Obsidian 笔记与附件，开箱即得现代、克制的中文/双语个人站点。
- **希望拥有数字花园体验的创作者**：不仅能写博客文章，还能沉淀独立页面、阅读书架与双链知识网络。
- **不想维护复杂前端工程的人**：一套 `site.config.json` 管理全站配置，可直接在 Obsidian 插件里可视化修改，托管到 Vercel / Cloudflare Pages 即可自动构建。

---

## 核心特性

- **原生兼容 Obsidian 语法**：支持 `[[双链]]`、Callout、Mermaid 图表、代码块与附件路径自动解析，并自动生成全站关系图谱与反向链接。
- **三类内容栏目**：开箱支持 **文章（`posts`）**、**独立页面（`pages`）** 与 **阅读书架（`books`）**，通过笔记 Frontmatter 中的 `type` 自动归类。
- **丰富的排版组件**：与信使插件完全同构，支持双栏/三栏、折叠面板、图文混排、多种相册布局、卡片组、书签卡片、按钮与 YouTube/Bilibili 视频嵌入。
- **搜索、评论与图片优化**：内置 Pagefind 静态全文搜索、PhotoSwipe 灯箱、可选 Artalk 评论与正文大图自动水印。
- **中英文双语界面**：默认中文，可在 `site.config.json` 或信使插件的「网站设置」中一键切换简体中文 / English。

---

## 新手快速配置

### 1. 基于模板创建仓库
点击本仓库右上角的 **Use this template → Create a new repository**，创建一个属于你自己的站点仓库。

### 2. 部署到托管平台
将刚创建的仓库导入 **Vercel**、**Cloudflare Pages** 或 **GitHub Pages**：
- **构建命令**：`npm run build`
- **输出目录**：`dist`
- **Node 版本**：`22.12+`

### 3. 连接信使插件开始写作
在 Obsidian 中安装 [信使（Post Master）](https://github.com/weichen-ink/post-master) 插件，填入你的 GitHub 仓库信息与访问令牌，即可：
- 在插件的 **网站设置** 中可视化修改网站名称、网址、导航栏、社交链接与页脚；
- 一键发布笔记或批量同步全库，推送后托管平台会自动重新构建网站。

### 本地预览（可选）
```bash
npm install
npm run dev
```

> 详细主题定制与组件使用教程将在后续补充。

---

## 相关链接

- 配套 Obsidian 插件：[post-master](https://github.com/weichen-ink/post-master)
- 问题反馈与建议：[GitHub Issues](https://github.com/weichen-ink/post-master-template/issues)
- 开源协议：[MIT License](./LICENSE)
