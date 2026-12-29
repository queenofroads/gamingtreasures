import preact from '@astrojs/preact';
import { defineConfig } from 'astro/config';

/**
 * A second, tiny site for the parts of src/table that no finished game uses yet. It has its own
 * pages and its own output, so nothing here can reach the real site in dist/.
 */
export default defineConfig({
  srcDir: './tests/harness',
  outDir: './.astro/harness',
  integrations: [preact()],
});
