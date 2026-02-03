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
  const uiCss = fs.existsSync('dist/ui.css') ? fs.readFileSync('dist/ui.css', 'utf8') : '';

  let uiHtml = fs.readFileSync('src/ui.html', 'utf8');

  // Inject CSS into head if possible, otherwise after the div
  const styleTag = `<style>${uiCss}</style>`;
  if (uiHtml.includes('</head>')) {
      uiHtml = uiHtml.replace('</head>', `${styleTag}</head>`);
  } else {
      uiHtml = uiHtml.replace('<div id="react-page"></div>', `<div id="react-page"></div>${styleTag}`);
  }

  // Inject JS
  const scriptTag = `<script>${uiJs}</script>`;
  if (uiHtml.includes('<script src="ui.js"></script>')) {
      uiHtml = uiHtml.replace('<script src="ui.js"></script>', scriptTag);
  } else {
      uiHtml = uiHtml + scriptTag;
  }

  fs.writeFileSync('dist/ui.html', uiHtml);

  console.log('Build complete');
}

build();
