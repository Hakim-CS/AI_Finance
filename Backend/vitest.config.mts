import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Tests live next to the code they cover; dist/ never holds tests (see tsconfig.build.json)
    include: ['src/**/*.test.ts'],
  },
});
