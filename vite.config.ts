import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';

// Muda a cada publicação. Vai dentro do app e no version.json; quando os dois
// diferem, o app aberto no celular sabe que saiu versão nova.
const APP_VERSION = String(Date.now());

const versionFile = (): Plugin => ({
    name: 'version-file',
    apply: 'build',
    generateBundle() {
          this.emitFile({type: 'asset', fileName: 'version.json', source: JSON.stringify({version: APP_VERSION})});
    },
});

export default defineConfig(({mode}) => {
    const env = loadEnv(mode, '.', '');
    return {
          base: '/ferroviariotennis/',
          plugins: [react(), tailwindcss(), versionFile()],
          define: {
                  '__APP_VERSION__': JSON.stringify(APP_VERSION),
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
