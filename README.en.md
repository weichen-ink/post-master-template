# 🌿 Post Master Template

[简体中文](./README.md) · **English** · [Companion Plugin (Post Master)](https://github.com/weichen-ink/post-master) · [Issues](https://github.com/weichen-ink/post-master-template/issues)

> **A free, open-source alternative to Obsidian Publish (companion site template)** — with native wikilinks, an interactive knowledge graph, full-text search, a reading bookshelf, and rich layout blocks, powered by [Post Master](https://github.com/weichen-ink/post-master) for free deployment on Vercel, Cloudflare Pages, or GitHub Pages.

---

## 🎯 Who It’s For

| Audience | What You Get |
| --- | --- |
| 📝 **Obsidian writers** | Keep writing in native Obsidian Markdown—`[[wikilinks]]`, callouts, Mermaid diagrams, and local attachments work out of the box |
| 🌌 **Digital gardeners** | Three built-in collections (Posts, Pages, Books), plus an interactive graph view and automatic backlinks |
| 🛠️ **Writers who skip frontend upkeep** | Every site option lives in `site.config.json` and can be edited visually inside Post Master, with auto-deployments on every push |

---

## ✨ Key Features

| Area | Highlights |
| --- | --- |
| 🔗 **Native Obsidian syntax** | `[[wikilinks]]`, callouts, Mermaid diagrams, footnotes, code-block copy buttons, and automatic backlinks & site graph |
| 🧩 **8 isomorphic layout blocks** | Multi-column layouts, collapsible panels, media-with-text, grid/fluid/bento galleries, card grids, bookmark cards, buttons, and YouTube/Bilibili embeds |
| 🔍 **Search & reading polish** | Pagefind static full-text search, PhotoSwipe image lightbox, table of contents, reading progress bar, and RSS feed |
| 💬 **Comments & view counts** | Optional Artalk comments with independent toggles for per-article view counts and footer site visits |
| 📊 **Visitor analytics** | Built-in Google Analytics (GA4), Umami, and Cloudflare Web Analytics—just add your ID/token and scripts inject automatically in production |
| 💧 **Image watermarking** | Optional text, image, or tiled watermarking for large article images—no code edits needed |
| 🌍 **Bilingual interface** | Switch between Simplified Chinese and English anytime in `site.config.json` or Post Master’s Website Settings |

---

## 🚀 Quick Setup

### 1. Create Your Repository
Click **Use this template → Create a new repository** at the top of this page.

### 2. Deploy
Connect your new repository to **Vercel**, **Cloudflare Pages**, or **GitHub Pages**:

| Setting | Value |
| --- | --- |
| **Build command** | `npm run build` |
| **Output directory** | `dist` |
| **Node.js version** | `22.12+` |

### 3. Connect Post Master in Obsidian
Install [Post Master](https://github.com/weichen-ink/post-master) in Obsidian and enter your repository details and token. From there you can:
- Edit your site title, URL, navigation, social links, and footer visually in **Website settings**;
- Publish individual notes or batch-sync your vault to trigger your hosting provider’s automatic build.
- In **Website settings → Build and deploy**, choose **Upload settings only** to commit settings and their images with `[skip ci]`. GitHub Actions skips push workflows, and Vercel skips configuration-only updates. Choose **Trigger build** when you’re ready to deploy.

### 💻 Local Preview (Optional)
```bash
npm install
npm run dev
```

> 💡 Full customization guides and component documentation are coming soon.

---

## 🔗 Links

- Companion Obsidian plugin: [post-master](https://github.com/weichen-ink/post-master)
- Feedback & bug reports: [GitHub Issues](https://github.com/weichen-ink/post-master-template/issues)
- License: [MIT License](./LICENSE)
