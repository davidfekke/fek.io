# Astro Starter Kit: Minimal

## Blog recommendations and hybrid search

Use Node from `.nvmrc` and a recent Rust toolchain with Cargo. Pages uses
Rust 1.100.1. From the repository root, run `npm ci`, then `npm run dev`.
Open **Search blog** or press **⌘K** or **Ctrl+K**. Try `IOHIDManager` and
then a question like “How do I build a recommendation engine in Rust?”

`npm run dev`, `npm start` and `npm run build` run `npm run index` before Astro.
Run `npm run index` again after editing posts during a development session,
then refresh the page. A generation failure stops the build.

1. `npm run recommendations` runs the Rust CLI in `tools/astro-related`.
   It reads published posts from `src/content/blog`, embeds one excerpt per post
   with Candle and writes `src/data/recommendations.json`. The optional
   `--search-dir tools/astro-related/.search` flag exports `documents.json` and
   `embeddings.bin` in matching row order. Each row holds 384 little-endian
   float32 values. The full-text document export stays in the build directory.
2. `scripts/build-search.mjs` builds the BM25 index, checks the vector count
   and prepares the local model and runtime under `public/blog-search/`.
   On a cold build, Cargo and the two MiniLM model formats require network
   access. GitHub Actions caches the Rust build, model files and post vectors.
   Remove `tools/astro-related/.related-cache` to force fresh post embeddings.
3. On opening the dialog, the browser loads the keyword index. BM25 searches
   titles, tags, prose and code. With semantic search enabled, the first query
   of at least two characters loads about 38 MiB of uncompressed assets from
   this site. A worker uses Transformers.js to embed the query locally.
   `src/utils/search.mjs` combines the keyword and cosine rankings with
   reciprocal rank fusion. BM25 continues working if the model fails to load.

Run `npm run test:search` to check ranking and
`cargo test --release --locked --manifest-path tools/astro-related/Cargo.toml`
to check the CLI. Use `npm run build` and `npm run preview` for a production
preview. Commit source and lockfiles. Generated indexes and caches are ignored.
Only `dist/` is deployed to Pages.

## Product pages

There are two kinds of product pages:

- `src/data/products.json` drives the original mobile app pages at
  `/products/<name>` via `src/pages/products/[name].astro`.
- `src/data/apps.json` drives the custom desktop/Mac app pages at
  `/apps/<slug>` via `src/pages/apps/[name].astro`. Each entry supplies its own
  tagline, features, steps, shortcuts, specs and model details, plus download
  and source links. The icon and screenshots live under `public/images/`.

Both appear on `/products`, with a "Mac app" badge on desktop entries. To list
another Mac app, add an object to `src/data/apps.json` and put its icon and
screenshots in `public/images/<app>/`. Screenshots are listed as root-absolute
paths in the entry's `screens` array and link to the full-size image on click.
For a one-off hand-written page, add a static `.astro` file under
`src/pages/apps/` using the same `inner-page.css` design system.

### Social preview images

`npm run og` (`scripts/build-og-images.mjs`) generates 1200×630 PNG cards in
`public/og/<slug>.png` from the app/product data and icons; `npm run build`
runs it automatically. Every product page and `/products` passes its card to
`MyLayout`, which emits `og:image`, `og:image:alt`, dimensions and `twitter:image`
for LinkedIn, Facebook, X and Bluesky. A Mac app entry can set an optional
`ogImage` path to override its generated card.

## Cookie consent

Google Analytics loads only in production with `GA_ID` set and a valid, explicit
acceptance. `src/scripts/consent.ts` stores either choice for 180 days; increment
`CONSENT_VERSION` when the purposes or vendors change to request consent again.
Keep `src/pages/cookies.astro` in sync with any tracking changes. Fonts are local.
External blog frames are held in inert templates until a per-embed consent click;
X widget scripts are removed while their text and links remain readable.

Run `npm run test:consent` and `npm run build` after changing this behavior. For
manual checks, use a production preview with a test `GA_ID`: before accepting,
and after rejecting, there must be no Google Analytics/tag requests. Check reload,
footer settings, withdrawal, expired consent, blocked storage and blog embeds.
Rebuild with the intended production environment before deployment.

The banner handles browser consent, not the entire legal/privacy configuration.
Review the Google Analytics property's retention, sharing and linked products,
provider agreements/transfers, and the site's wider privacy notice and terms for
the jurisdictions that apply. No Analytics account settings are changed by this code.

```sh
npm create astro@latest -- --template minimal
```

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/withastro/astro/tree/latest/examples/minimal)
[![Open with CodeSandbox](https://assets.codesandbox.io/github/button-edit-lime.svg)](https://codesandbox.io/p/sandbox/github/withastro/astro/tree/latest/examples/minimal)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/withastro/astro?devcontainer_path=.devcontainer/minimal/devcontainer.json)

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
├── public/
├── src/
│   └── pages/
│       └── index.astro
└── package.json
```

Astro looks for `.astro` or `.md` files in the `src/pages/` directory. Each page is exposed as a route based on its file name.

There's nothing special about `src/components/`, but that's where we like to put any Astro/React/Vue/Svelte/Preact components.

Any static assets, like images, can be placed in the `public/` directory.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## 👀 Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).
