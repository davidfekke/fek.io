// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import astroExpressiveCode from 'astro-expressive-code';

import icon from 'astro-icon';

const base = process.env.BASE_PATH || '/';

// https://astro.build/config
export default defineConfig({
  site: 'https://fek.io',
  base,
  integrations: [
    astroExpressiveCode({
      emitExternalStylesheet: false,
      themes: ['github-dark']
    }),
    mdx(),
    icon()],
    vite: {
      ssr: {
        noExternal: ['neotraverse', 'astro-icon']
      }
    }
});