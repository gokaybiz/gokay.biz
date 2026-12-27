# gokay.biz

Look at the [Nuxt documentation](https://nuxt.com/docs/getting-started/introduction) to learn more.

## Setup

Use the Node 24 version in `.node-version` and the pnpm version pinned in `package.json`.

```bash
corepack enable
pnpm install --frozen-lockfile
```

Copy `.env.example` to `.env` for local development. Run `pnpm typecheck` to check the application and `pnpm generate` to build the prerendered site that Netlify publishes from `dist/`.

The focused browser regressions use the development-only Playwright dependency and a running dev or production server. Install Chromium once, then run:

```bash
pnpm exec playwright install chromium
BASE_URL=http://127.0.0.1:4313 pnpm run test:profile-clock:browser
BASE_URL=http://127.0.0.1:4313 pnpm run test:profile-avatar:browser
BASE_URL=http://127.0.0.1:4313 pnpm run test:navigation:browser
```

The clock test holds Nuxt scripts while the visible clock ticks, then checks hydration with the avatar pending and clock cleanup across real SPA navigation. The avatar tests cover early SSR requests, opposing curtains, already-loaded photos, no-JavaScript rendering, reduced motion, and the static failure sketch. Navigation checks cover prompt paint after content readiness, mobile scroll resets, history restoration, and anchor destinations.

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

### VSCO photos troubleshooting

For the Netlify photos function, open **Cloud compute > Functions > photos > Logs** after redeploying to inspect bounded VSCO failure records. Records contain only the failure stage and safe classification, optional upstream status or allowlisted connection code, and Node/OpenSSL versions; they never include request URLs, headers, credentials, response bodies, or raw errors. Example:

```json
{"event":"vsco.request_failed","stage":"site-lookup","kind":"http","status":403,"node":"24.22.3","openssl":"3.5.9"}
```

This diagnostic does not identify or fix the upstream cause. Local/Nitro photos handling remains silent.

If a public photo is blocked in the browser, you can provide an owner-managed local original at `app/assets/photos/<date>.jpg`, where `<date>` is the numeric millisecond timestamp shown by `/api/photos`. The gallery also supports `.jpeg`, `.png`, `.webp`, and `.avif`. For example, a feed item dated `1700000000000` can use `app/assets/photos/1700000000000.jpg`. Only add public photos you are authorized to publish. Rebuild/redeploy the site after adding or replacing files so Vite can include them. A matching local copy is served as a same-origin build asset and does not require a separate image request to VSCO; unmatched items continue using their feed URL.
