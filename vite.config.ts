import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so the build works under https://<user>.github.io/knock-knock/
  base: './',
  build: { target: 'es2023' },
  test: { include: ['tests/**/*.test.ts'] },
});
