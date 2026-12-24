import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const isWatch = process.argv.includes('--watch');
const outDir = path.join(process.cwd(), 'dist-electron');
fs.mkdirSync(outDir, { recursive: true });

const commonOptions = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron', 'sql.js'],
  sourcemap: isWatch,
  minify: !isWatch,
  logLevel: 'info',
};

async function build() {
  const mainOpts = {
    ...commonOptions,
    entryPoints: ['electron/main.ts'],
    outfile: 'dist-electron/main.cjs',
  };
  const preloadOpts = {
    ...commonOptions,
    entryPoints: ['electron/preload.ts'],
    outfile: 'dist-electron/preload.cjs',
  };

  if (isWatch) {
    const mainCtx = await esbuild.context(mainOpts);
    const preloadCtx = await esbuild.context(preloadOpts);
    await Promise.all([mainCtx.watch(), preloadCtx.watch()]);
    console.log('Watching electron files...');
  } else {
    await Promise.all([esbuild.build(mainOpts), esbuild.build(preloadOpts)]);
    console.log('Electron build complete.');
  }
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
