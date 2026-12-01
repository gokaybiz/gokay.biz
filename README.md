# gokay.biz

Look at the [Nuxt documentation](https://nuxt.com/docs/getting-started/introduction) to learn more.

## Setup

Use the Node 24 version in `.node-version` and the pnpm version pinned in `package.json`.

```bash
corepack enable
pnpm install --frozen-lockfile
```

Copy `.env.example` to `.env` for local development. Run `pnpm typecheck` to check the application and `pnpm generate` to build the prerendered site that Netlify publishes from `dist/`.

Run the profile-clock regression against a running dev server or production preview. It holds the avatar request open while checking the clock in Chromium. `BASE_URL` defaults to `http://127.0.0.1:3000`; if you customized `NUXT_PUBLIC_AVATAR_URL`, export the same value for the test.

```bash
pnpm exec playwright install chromium  # once
BASE_URL=http://127.0.0.1:3000 pnpm test:browser:profile-clock
```

## Development Server

Start the development server on `http://localhost:3000`:

```bash
# npm
npm run dev

# pnpm
pnpm dev

# yarn
yarn dev

# bun
bun run dev
```

## Production

Build the application for production:

```bash
# npm
npm run build

# pnpm
pnpm build

# yarn
yarn build

# bun
bun run build
```

Locally preview production build:

```bash
# npm
npm run preview

# pnpm
pnpm preview

# yarn
yarn preview

# bun
bun run preview
```

Check out the [deployment documentation](https://nuxt.com/docs/getting-started/deployment) for more information.
