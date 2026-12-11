import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const packageJsonPath = path.resolve(import.meta.dirname, 'package.json');
const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8')) as {version?: string};
const APP_VERSION = String(pkg.version || '1.0.0').trim();
const BUILD_TIMESTAMP = new Date().toISOString();
const BUILD_ID = `${APP_VERSION}-${BUILD_TIMESTAMP.replace(/[-:.TZ]/g, '').slice(0, 14)}`;

function kronosVersionManifestPlugin(): Plugin {
  const payload = JSON.stringify(
    {
      app: 'KRONOS',
      version: APP_VERSION,
      buildId: BUILD_ID,
      builtAt: BUILD_TIMESTAMP,
      apkDownloadUrl: '/download/KRONOS-Android.apk',
    },
    null,
    2
  );

  return {
    name: 'kronos-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(payload);
      });
    },
    closeBundle() {
      const distDir = path.resolve(import.meta.dirname, 'dist');
      if (fs.existsSync(distDir)) {
        fs.writeFileSync(path.join(distDir, 'version.json'), payload, 'utf-8');
      }
    },
  };
}

export default defineConfig(({command}) => {
  const isBuild = command === 'build';
  return {
    define: {
      __KRONOS_APP_VERSION__: JSON.stringify(APP_VERSION),
      __KRONOS_BUILD_ID__: JSON.stringify(BUILD_ID),
    },
    plugins: [
      react(),
      tailwindcss(),
      kronosVersionManifestPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'icon.svg',
          'kronos-icon-192.png',
          'kronos-icon-512.png',
          'kronos-icon-maskable-512.png',
        ],
        manifest: {
          id: '/',
          lang: 'es-PE',
          name: 'KRONOS - Control de Flotas',
          short_name: 'KRONOS',
          description:
            'KRONOS: control diario de embarque por bus y empresa, validación de personal, hoja de garita PDF y gestión multi-empresa.',
          theme_color: '#09090b',
          background_color: '#09090b',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          prefer_related_applications: false,
          categories: ['business', 'productivity', 'utilities'],
          icons: [
            {
              src: '/kronos-icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/kronos-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/kronos-icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          ignoreURLParametersMatching: [/^modo$/, /^invite$/, /^utm_/],
          navigateFallback: isBuild ? '/index.html' : null,
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/download\//,
            /^\/version\.json$/,
            /^\/\.well-known\//,
            /^\/privacidad$/,
            /\.(?:apk|exe|webmanifest)$/i,
          ],
          runtimeCaching: [
            {
              urlPattern: /\/(version\.json|api\/.*|download\/.*|\.well-known\/.*|privacidad)|\.(?:apk|exe)$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kronos-google-fonts-css',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kronos-google-fonts-files',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({request, url}) =>
                request.mode === 'navigate' &&
                !url.pathname.startsWith('/download/') &&
                !url.pathname.startsWith('/api/') &&
                !url.pathname.startsWith('/.well-known/') &&
                url.pathname !== '/privacidad' &&
                !/\.(?:apk|exe)$/i.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'kronos-pages-v1',
                networkTimeoutSeconds: 3,
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
          ],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/version.json',
            '**/assets/aistudio/**',
            '**/src/assets/**',
            '**/kronos-titan-backdrop.jpg',
            '**/*gabyt*',
            '**/*gaby_t*',
          ],
        },
        devOptions: {
          enabled: true,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      allowedHosts: true,
      hmr: process.env.ENABLE_HMR === 'true',
      watch: {
        ignored: ['**/node_modules/**', '**/dist/**'],
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('node_modules/jspdf')) {
              return 'vendor-pdf';
            }
            if (id.includes('node_modules/exceljs')) {
              return 'vendor-excel';
            }
            if (id.includes('node_modules/html5-qrcode')) {
              return 'vendor-qr';
            }
            return undefined;
          },
        },
      },
    },
  };
});
