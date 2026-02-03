const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

async function build() {
  if (!fs.existsSync('dist')) {
    fs.mkdirSync('dist');
  }

  // Build code.ts
  await esbuild.build({
    entryPoints: ['src/code.ts'],
    bundle: true,
    platform: 'node',
    outfile: 'dist/code.js',
    minify: true,
  });

  // Build ui.tsx
  // We'll let it write to dist temporarily to get the files
  await esbuild.build({
    entryPoints: ['src/ui.tsx'],
    bundle: true,
    minify: true,
    outdir: 'dist',
    loader: { '.tsx': 'tsx', '.css': 'css' },
  });

  const js = fs.readFileSync('dist/ui.js', 'utf8');
  const css = fs.existsSync('dist/ui.css') ? fs.readFileSync('dist/ui.css', 'utf8') : '';

  // Escape </script to prevent breaking the inlined script tag
  const escapedJs = js.replace(/<\/script/gi, '<\\/script');

  const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { background-color: #020617; margin: 0; overflow: hidden; }
    ${css}
  </style>
</head>
<body>
  <div id="react-page"></div>
  <script>${escapedJs}</script>
</body>
</html>`;

  fs.writeFileSync('dist/ui.html', htmlContent);

  // Cleanup temp files
  if (fs.existsSync('dist/ui.js')) fs.unlinkSync('dist/ui.js');
  if (fs.existsSync('dist/ui.css')) fs.unlinkSync('dist/ui.css');

  console.log('Build complete');
}

build().catch(err => {
  console.error(err);
  process.exit(1);
});
