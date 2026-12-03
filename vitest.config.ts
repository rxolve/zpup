import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // The MCP server imports the other packages by name. Tests run it against
    // their source, so they need no build first.
    alias: {
      '@zpup/core': fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      '@zpup/motion': fileURLToPath(new URL('./motion/src/index.ts', import.meta.url)),
      '@zpup/inspect': fileURLToPath(new URL('./inspect/src/index.ts', import.meta.url)),
      '@zpup/kit': fileURLToPath(new URL('./kit/src/index.ts', import.meta.url)),
      '@zpup/text': fileURLToPath(new URL('./text/src/index.ts', import.meta.url)),
    },
  },
});
