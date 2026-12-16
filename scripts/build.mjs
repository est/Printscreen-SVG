import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, context } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const site = path.join(root, 'site');
const watch = process.argv.includes('--watch');

const esbuildOptions = {
  entryPoints: [path.join(root, 'src/main.ts')],
  outfile: path.join(dist, 'loader.js'),
  bundle: true,
  format: 'esm',
  target: ['chrome110'],
  minify: true,
  sourcemap: false,
  legalComments: 'inline',
  banner: {
    js:
      '/*! Printscreen-SVG (MIT). Bundles dom-to-svg, postcss, postcss-value-parser and gradient-parser (all MIT). ' +
      'Source: https://github.com/est/Printscreen-SVG */',
  },
};

async function copySite() {
  await mkdir(dist, { recursive: true });
  await cp(site, dist, { recursive: true });
  await cp(path.join(root, 'LICENSE'), path.join(dist, 'LICENSE'), { force: true }).catch(() => {});
  await cp(path.join(root, 'THIRD_PARTY_NOTICES'), path.join(dist, 'THIRD_PARTY_NOTICES'), { force: true }).catch(() => {});
  await writeFile(path.join(dist, '.nojekyll'), '');
}

async function main() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  if (watch) {
    const ctx = await context(esbuildOptions);
    await ctx.watch();
    await copySite();
    console.log('Watching src/ → dist/loader.js (site files copied once).');
    return;
  }

  await build(esbuildOptions);
  await copySite();
  console.log('Built dist/loader.js and copied site/.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
