import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const MODS_DIR = path.resolve(ROOT, '../mods');

/**
 * Serve the 119 MB mods/ tree under /mods/ without putting it in publicDir.
 *
 * publicDir would make Vite watch and stat every file in there, which is slow
 * enough to stall the dev server. A plain middleware still lets the game's
 * relative data/ lookups resolve, because the iframe keeps its own base URL.
 */
function serveMods() {
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.gif': 'image/gif',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.txt': 'text/plain; charset=utf-8',
    // Stage-name sidecars written by tools/extract_stage_names.py.
    '.json': 'application/json; charset=utf-8',
  };

  return {
    name: 'serve-mods',
    configureServer(server) {
      server.middlewares.use('/mods', (req, res, next) => {
        const rel = decodeURIComponent((req.url || '/').split('?')[0]);
        const target = path.join(MODS_DIR, rel);
        // Never escape the mods root.
        if (!target.startsWith(MODS_DIR)) {
          res.statusCode = 403;
          return res.end('forbidden');
        }
        fs.stat(target, (err, st) => {
          if (err || !st.isFile()) return next();
          res.setHeader('Content-Type', MIME[path.extname(target).toLowerCase()] || 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-cache');
          // Chrome requests byte ranges for the preloaded music tracks.
          const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
          let start = 0, end = st.size - 1;
          if (range) {
            start = Number(range[1]);
            if (range[2]) end = Math.min(end, Number(range[2]));
            if (start > end) {
              res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
              return res.end();
            }
            res.statusCode = 206;
            res.setHeader('Content-Range', `bytes ${start}-${end}/${st.size}`);
          }
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Content-Length', end - start + 1);
          if (!st.size || req.method === 'HEAD') return res.end();
          const stream = fs.createReadStream(target, { start, end });
          res.on('close', () => stream.destroy());
          stream.on('error', (error) => res.destroy(error));
          stream.pipe(res);
        });
      });
    },
  };
}

/**
 * Copy mods/ into dist/mods at build time so the output is self-contained and
 * can be dropped straight onto nginx.
 */
function copyModsOnBuild() {
  return {
    name: 'copy-mods-on-build',
    apply: 'build',
    closeBundle() {
      const dest = path.resolve(ROOT, '../dist/mods');
      fs.mkdirSync(dest, { recursive: true });
      fs.cpSync(MODS_DIR, dest, { recursive: true });
      // Not game content: macOS metadata, the Apache bundle, and the
      // third-party readme that ships loose at the top of the pack.
      const dropDirs = new Set(['__MACOSX', 'httpd-2.4.43-win64-VS16']);
      const dropFiles = new Set(['玩不了看这里-简要教程.txt', '.DS_Store', 'Thumbs.db', 'desktop.ini']);

      (function prune(dir) {
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
        for (const ent of entries) {
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) {
            if (dropDirs.has(ent.name)) { fs.rmSync(full, { recursive: true, force: true }); continue; }
            prune(full);
          } else if (dropFiles.has(ent.name)) {
            fs.rmSync(full, { force: true });
          }
        }
      })(dest);

      console.log('\n  mods/ copied into dist/mods');
    },
  };
}

export default defineConfig({
  plugins: [vue(), serveMods(), copyModsOnBuild()],

  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },

  server: {
    port: 5173,
    fs: { allow: ['..'] },
  },

  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        launcher: fileURLToPath(new URL('./launcher.html', import.meta.url)),
      },
    },
  },
});
