import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    exclude: ['node_modules', 'dist', 'coverage'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules',
        'dist',
        'coverage',
        '**/*.config.ts',
        '**/*.d.ts',
        'prisma/**',
        'src/generated/**'
      ]
    },
    setupFiles: ['./src/test/setup.ts'],
    testTimeout: 30000,
    hookTimeout: 30000
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@config': path.resolve(import.meta.dirname, './src/config'),
      '@controllers': path.resolve(import.meta.dirname, './src/controllers'),
      '@services': path.resolve(import.meta.dirname, './src/services'),
      '@repositories': path.resolve(import.meta.dirname, './src/repositories'),
      '@utils': path.resolve(import.meta.dirname, './src/utils'),
      '@middlewares': path.resolve(import.meta.dirname, './src/middlewares'),
      '@types': path.resolve(import.meta.dirname, './src/types')
    }
  }
});
