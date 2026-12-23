# Astro Starter Kit: Minimal

## Building with blog recommendations

Use Node from `.nvmrc` and a recent stable Rust toolchain with Cargo. The Pages
workflow uses Rust 1.100.1. From the repository root, run `npm ci` and then
`npm run build`.

The build first runs `npm run recommendations`. Cargo builds the CLI under
`tools/astro-related` with its committed lockfile. The CLI reads
`src/content/blog` and writes `src/data/recommendations.json` before Astro
checks and builds the site. A failed generation stops the build. Run
`npm run recommendations` on its own to refresh the file during development.

The first run needs access to crates.io and Hugging Face for the public
`sentence-transformers/all-MiniLM-L6-v2` model. Inference runs on the CPU.
GitHub Actions caches Cargo files, the model and per-post embeddings. The CLI
still ranks all posts each time, so a new post can appear on older pages.
Remove `tools/astro-related/.related-cache` to recompute all local embeddings.

Commit the Rust sources, `Cargo.toml`, and `Cargo.lock` with the site. Git
ignores the compiled files, embeddings and generated JSON. The JSON is build
input for Astro components. Only `dist/` is deployed to Pages.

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
