import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api/circle-works': {
        target: 'https://www.allcpp.cn',
        changeOrigin: true,
        rewrite: (path) => {
          const url = new URL(path, 'http://localhost');
          const circleId = url.searchParams.get('circleId') || '';
          const page = url.searchParams.get('page') || '1';
          const pageSize = url.searchParams.get('pageSize') || '30';
          return `/mobilepage/circle/allBenZi.do?circle_id=${encodeURIComponent(circleId)}&sub_event_id=8244&page=${encodeURIComponent(page)}&pageSize=${encodeURIComponent(pageSize)}`;
        },
      },
      '/api/work-detail': {
        target: 'https://www.allcpp.cn',
        changeOrigin: true,
        rewrite: (path) => {
          const url = new URL(path, 'http://localhost');
          const id = url.searchParams.get('id') || '';
          return `/allcpp/djs/detail.do?doujinshiID=${encodeURIComponent(id)}`;
        },
      },
    },
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
  },
});
