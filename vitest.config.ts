import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{server,client,relay}/test/*.test.ts'],
    restoreMocks: true,
  },
});
