import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so the build works under https://<user>.github.io/knock-knock/
  base: './',
  build: {
    target: 'es2023',
    // voices.html is a separate page for choosing the walkie-talkie sound.
    rolldownOptions: { input: ['index.html', 'voices.html'] },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
