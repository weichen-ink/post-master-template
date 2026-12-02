# 🌿 信使模板（Post Master Template）

**简体中文** · [English](./README.en.md) · [配套插件（信使）](https://github.com/weichen-ink/post-master) · [问题反馈](https://github.com/weichen-ink/post-master-template/issues)

> **Obsidian Publish 的免费开源替代方案（配套站点模板）** — 原生兼容双链图谱、全文搜索、书架管理与可视化排版组件，搭配 [信使（Post Master）](https://github.com/weichen-ink/post-master) 一键免费发布到 Vercel / Cloudflare Pages / GitHub Pages。

---

## 🎯 适合谁用

| 场景 | 你将获得 |
| --- | --- |
| 📝 **Obsidian 笔记写作者** | 无需改写 Markdown 语法，原样保留 `[[双链]]`、Callout、Mermaid 与本地图片 |
| 🌌 **数字花园创作者** | 开箱自带文章、独立页面、阅读书架三类栏目，以及交互式关系图谱与反向链接 |
| 🛠️ **不想维护前端工程的人** | 全站配置集中在 `site.config.json`，可直接在信使插件里可视化修改，推送即自动构建 |

---

## ✨ 核心特性

| 模块 | 亮点能力 |
| --- | --- |
| 🔗 **Obsidian 原生语法** | 支持 `[[双链]]`、Callout、Mermaid 图表、脚注、代码块复制与自动反向链接图谱 |
| 🧩 **8 类同构排版组件** | 双栏/三栏、折叠面板、图文混排、网格/瀑布流/拼贴相册、卡片组、书签卡片、按钮、YouTube/Bilibili 视频 |
| 🔍 **搜索与阅读体验** | 内置 Pagefind 静态全文搜索、PhotoSwipe 灯箱预览、目录大纲、阅读进度条与 RSS |
| 💬 **评论与阅读统计** | 可选接入 Artalk 评论系统，并支持独立开关文章阅读次数与页脚全站总访问量 |
| 📊 **访客统计** | 内置 Google Analytics（GA4）、Umami 与 Cloudflare Web Analytics，在配置中填写 ID/Token 即可在生产环境自动启用 |
| 💧 **图片水印保护** | 可选为正文大图自动添加文字、图片或斜向平铺水印，无需手改代码 |
| 🌍 **中英双语界面** | 默认简体中文，可在 `site.config.json` 或信使插件「网站设置」中一键切换语言 |

---

## 🚀 新手快速配置

### 1. 基于模板创建仓库
点击本仓库右上角 **Use this template → Create a new repository**，创建你的个人站点仓库。

### 2. 部署到托管平台
将刚创建的仓库导入 **Vercel**、**Cloudflare Pages** 或 **GitHub Pages**：

| 配置项 | 推荐值 |
| --- | --- |
| **构建命令** | `npm run build` |
| **输出目录** | `dist` |
| **Node.js 版本** | `22.12+` |

### 3. 连接信使插件开始发布
在 Obsidian 中安装 [信使（Post Master）](https://github.com/weichen-ink/post-master)，填入 GitHub 仓库与令牌后即可：
- 在插件 **网站设置** 中可视化修改网站名称、网址、顶部导航、社交链接与页脚；
- 一键发布笔记或批量同步全库，推送后由托管平台自动构建。
- 在 **网站设置 → 构建与部署** 里选择 **仅上传配置**，可用 `[skip ci]` 保存设置及配套图片。GitHub Actions 的推送工作流会跳过，Vercel 也会跳过纯配置更新。需要上线时，点 **手动触发构建**。

### 💻 本地预览（可选）
```bash
npm install
npm run dev
```

> 💡 详细主题定制与组件使用教程将在后续补充。

---

## 🔗 相关链接

- 配套 Obsidian 插件：[post-master](https://github.com/weichen-ink/post-master)
- 问题反馈与建议：[GitHub Issues](https://github.com/weichen-ink/post-master-template/issues)
- 开源协议：[MIT License](./LICENSE)
