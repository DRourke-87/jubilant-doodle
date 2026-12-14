// Builds the self-contained phone app into android/app/src/main/assets/www (or a folder given as argv[2]).
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'android/app/src/main/assets/www'));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });

const stub = (p) => path.join(root, 'mobile', p);
const swap = {
  'db.js': stub('db.js'), 'ai.js': stub('stubs/ai.js'), 'auth.js': stub('stubs/offline.js'),
  'email.js': stub('stubs/offline.js'), 'microsoft.js': stub('stubs/offline.js'),
};
await build({
  entryPoints: [path.join(root, 'mobile/main.js')],
  bundle: true, format: 'iife', platform: 'browser', target: 'chrome100', minify: true, legalComments: 'none',
  outfile: path.join(out, 'hub.js'),
  external: ['fs', 'path', 'crypto', 'node:fs', 'node:path', 'node:crypto', 'node:url', 'node:module'],
  define: { 'process.env': '{}' },
  plugins: [{
    name: 'phone-swaps',
    setup(b) {
      b.onResolve({ filter: /^nodemailer$|^imapflow$|^@anthropic-ai\/sdk$/ }, () => ({ path: stub('stubs/offline.js') }));
      b.onResolve({ filter: /\.js$/ }, (a) => {
        if (!a.importer.startsWith(path.join(root, 'src'))) return undefined;
        const target = path.resolve(a.resolveDir, a.path);
        const name = path.basename(target);
        return swap[name] && target !== swap[name] ? { path: swap[name] } : undefined;
      });
    },
  }],
});

fs.copyFileSync(path.join(root, 'node_modules/sql.js/dist/sql-wasm.wasm'), path.join(out, 'sql-wasm.wasm'));
fs.copyFileSync(path.join(root, 'public/app.js'), path.join(out, 'app.js'));
fs.copyFileSync(path.join(root, 'public/styles.css'), path.join(out, 'styles.css'));
for (const f of fs.readdirSync(path.join(root, 'public/icons'))) fs.copyFileSync(path.join(root, 'public/icons', f), path.join(out, 'icons', f));

let html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8')
  .replace(/\s*<link rel="manifest"[^>]*>/, '')
  .replace('<meta name="robots"', `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'none'; base-uri 'none'">\n  <meta name="robots"`)
  .replace('<script src="/app.js" defer></script>', '<script src="hub.js" defer></script>\n  <script src="app.js" defer></script>')
  .replace(/href="\/(styles\.css|icons\/[^"]+)"/g, 'href="$1"');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(`Phone app built into ${path.relative(root, out)}`);
