// Writes the version into index.html, so a browser never runs an old saved copy of the code. Run it after any change to the
// JS or CSS: node slitlamp/tests/stamp.mjs   (shell.test.js fails when it was forgotten)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const files = (dir, ext) => readdirSync(new URL(dir, ROOT), { recursive: true }).map((f) => `${dir}${f}`.replaceAll('\\', '/')).filter((f) => f.endsWith(ext)).sort();

/** index.html as it should be: every script and style sheet asked for by an address that changes when any of them does. */
export function stamped(html = readFileSync(new URL('index.html', ROOT), 'utf8')) {
  const scripts = [...files('js/', '.js'), ...files('vendor/', '.js')];
  const styles = ['tokens.css', 'app.css', ...files('css/', '.css')];
  const hash = createHash('sha256');
  for (const f of [...scripts, ...styles]) hash.update(f).update(readFileSync(new URL(f, ROOT), 'utf8').replaceAll('\r\n', '\n'));
  const v = hash.digest('hex').slice(0, 8);
  const map = scripts.map((f) => `"./${f}": "./${f}?v=${v}"`).join(',\n  ');
  return html
    .replace(/(<script type="importmap">)[\s\S]*?(<\/script>)/, (m, a, b) => `${a}{ "imports": {\n  ${map}\n} }${b}`)
    .replace(/((?:href|src)="(?!https?:|\/)[^"?]+\.(?:css|js))(?:\?v=\w*)?"/g, `$1?v=${v}"`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('index.html', ROOT), stamped());
