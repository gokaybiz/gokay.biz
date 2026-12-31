# [gokay.biz](https://gokay.biz)

[![Homepage of gokay.biz showing the hand-drawn navigation, selected projects and profile](demo.webp)](https://gokay.biz)

My personal website and blog, built with [Nuxt](https://nuxt.com/), Vue, TypeScript and Tailwind CSS.

### ✨ Features

- A [résumé](https://gokay.biz/cv) and [project portfolio](https://gokay.biz/projects) with category and status filters.
- A [Markdown blog](https://gokay.biz/blog) powered by Nuxt Content, with syntax highlighting and an [RSS feed](https://gokay.biz/blog/rss.xml).
- A [photo gallery](https://gokay.biz/photos) from VSCO and [listening history](https://gokay.biz/songs) from Last.fm.
- A hand-drawn theme with light and dark modes. Pull the cord to switch between them.
- A local [Decap CMS](https://decapcms.org/) editor for posts, projects, pages and images.

### 🔧 Getting Started

Install [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) 24.22.3 and [pnpm](https://pnpm.io/installation) 10.34.9, then run:

```bash
git clone https://github.com/gokaybiz/gokay.biz.git
cd gokay.biz
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000). To enable the music and photo feeds, copy [`.env.example`](.env.example) to `.env` and fill in the Last.fm and VSCO settings.

### ✍️ Editing Content

Edit Markdown and YAML files in [`content/`](content/) or run `pnpm cms` to open the [local editor](http://127.0.0.1:4815/). See the [editing guide](cms/README.md) for drafts, images and publishing.

### 🚀 Deployment

Run `pnpm generate` to build the static site in `dist/`, then `pnpm preview:static` to preview it at [localhost:4173](http://127.0.0.1:4173/).

The site is hosted on [Netlify](https://www.netlify.com/). Build settings are in [`netlify.toml`](netlify.toml).
