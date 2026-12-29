import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
    const env = loadEnv(mode, '.', '');
    return {
          base: '/ferroviariotennis/',
          plugins: [react(), tailwindcss()],
          define: {
                  'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
          },
          resolve: {
                  alias: {
                            '@': path.resolve(__dirname, '.'),
                  },
          },
          build: {
                  rollupOptions: {
                            output: {
                                      // Bibliotecas em arquivos próprios: numa atualização do app o
                                      // celular baixa de novo só o que mudou.
                                      manualChunks(id: string) {
                                                if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'react';
                                                if (/node_modules\/@firebase\/(app|auth|component|firestore|logger|util|webchannel-wrapper)\//.test(id)) return 'firebase';
                                                if (/node_modules\/(motion|motion-dom|motion-utils|framer-motion)\//.test(id)) return 'motion';
                                      },
                            },
                  },
          },
          server: {
                  // HMR is disabled in AI Studio via DISABLE_HMR env var.
            // Do not modify — file watching is disabled to prevent flickering during agent edits.
            hmr: process.env.DISABLE_HMR !== 'true',
          },
    };
});
