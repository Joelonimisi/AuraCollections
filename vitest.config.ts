import { defineConfig } from 'vitest/config';

// firestore.rules.test.ts is an emulator payload suite, not a vitest file.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
});
