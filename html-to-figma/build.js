const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

async function build() {
  // Ensure dist exists
  if (!fs.existsSync('dist')) {
    fs.mkdirSync('dist');
  }

  // Build code.ts
  await esbuild.build({
    entryPoints: ['src/code.ts'],
    bundle: true,
    platform: 'node',
    outfile: 'dist/code.js',
  }).catch(() => process.exit(1));

  // Build ui.tsx
  await esbuild.build({
    entryPoints: ['src/ui.tsx'],
    bundle: true,
    outfile: 'dist/ui.js',
    loader: { '.tsx': 'tsx', '.css': 'css' },
  }).catch(() => process.exit(1));

  // Copy ui.html and inject CSS/JS if we wanted,
  // but for now let's just copy it and the generated ui.js/ui.css
  fs.copyFileSync('src/ui.html', 'dist/ui.html');

  // Also need to handle CSS. esbuild will produce ui.css if imported.
  // Actually, let's just inline everything into ui.html for simplicity in Figma
  const uiJs = fs.readFileSync('dist/ui.js', 'utf8');
  const uiCss = fs.readFileSync('dist/ui.css', 'utf8');
  const uiHtml = fs.readFileSync('src/ui.html', 'utf8')
    .replace('<link rel="stylesheet" href="ui.css">', `<style>${uiCss}</style>`) // in case I add it
    .replace('<script src="ui.js"></script>', `<style>${uiCss}</style><script>${uiJs}</script>`);

  fs.writeFileSync('dist/ui.html', uiHtml);

  console.log('Build complete');
}

build();
