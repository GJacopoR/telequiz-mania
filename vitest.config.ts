import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{server,client}/test/*.test.ts'],
    restoreMocks: true,
  },
});
