# Post Master Template

[简体中文](./README.md) | English

**Post Master Template** is the companion open-source blog and digital garden template for the [Post Master](https://github.com/weichen-ink/post-master) Obsidian plugin—built with native support for wikilinks, a knowledge graph, a reading bookshelf, and rich layout blocks.

---

## Who It’s For

- **Obsidian writers using Post Master**: Drop in your notes and attachments with zero friction to get a clean, fast personal site out of the box.
- **Digital gardeners**: Go beyond chronological blog posts with standalone pages, a structured reading bookshelf, and interconnected wikilinks.
- **Writers who don’t want to maintain a custom frontend**: All site settings live in a single `site.config.json` that you can edit directly inside Obsidian, with automatic deployments on Vercel or Cloudflare Pages.

---

## Key Features

- **Native Obsidian Compatibility**: Understands `[[wikilinks]]`, callouts, Mermaid diagrams, and local attachments, automatically generating backlinks and an interactive site graph.
- **Three Built-In Collections**: Organizes content into **Posts (`posts`)**, **Pages (`pages`)**, and **Books (`books`)** based on the `type` field in note frontmatter.
- **Rich Layout Components**: Shares the exact same syntax and styling as the Post Master plugin—supporting multi-column layouts, collapsible panels, media-with-text, galleries, card grids, bookmark cards, buttons, and YouTube/Bilibili embeds.
- **Search, Comments & Media Polish**: Ships with Pagefind static full-text search, PhotoSwipe image lightbox, optional Artalk comments, and automatic image watermarking.
- **Bilingual Interface**: Supports Simplified Chinese and English, switchable via `site.config.json` or Post Master’s Website Settings.

---

## Quick Setup

### 1. Create Your Repository
Click **Use this template → Create a new repository** at the top of this page to create your own site repository.

### 2. Deploy
Connect your new repository to **Vercel**, **Cloudflare Pages**, or **GitHub Pages**:
- **Build command**: `npm run build`
- **Output directory**: `dist`
- **Node.js version**: `22.12+`

### 3. Connect Post Master in Obsidian
Install [Post Master](https://github.com/weichen-ink/post-master) in Obsidian and enter your GitHub repository details and access token. From there you can:
- Customize your site title, URL, navigation, social links, and footer directly in **Website settings**;
- Publish individual notes or batch-sync your vault—every push automatically triggers a fresh site build.

### Local Preview (Optional)
```bash
npm install
npm run dev
```

> Full customization guides and component docs are coming soon.

---

## Links

- Companion Obsidian plugin: [post-master](https://github.com/weichen-ink/post-master)
- Feedback & bug reports: [GitHub Issues](https://github.com/weichen-ink/post-master-template/issues)
- License: [MIT License](./LICENSE)
