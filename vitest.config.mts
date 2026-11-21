import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Default pool ('forks') gagal start di lingkungan ini (worker tidak
    // ter-inisialisasi, setiap describe() melempar "Cannot read properties
    // of undefined (reading 'config')"); vmThreads tidak bermasalah.
    pool: 'vmThreads',
  },
});
