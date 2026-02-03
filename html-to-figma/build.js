const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

async function build() {
  const isWatch = process.argv.includes('--watch');

  if (!fs.existsSync('dist')) {
    fs.mkdirSync('dist');
  }

  // Build Main (code.js)
  await esbuild.build({
    entryPoints: ['src/code.ts'],
    bundle: true,
    platform: 'browser',
    target: 'es2017',
    outfile: 'dist/code.js',
    minify: !isWatch,
  }).catch(() => process.exit(1));

  // Build UI (dist/ui.js and dist/ui.css)
  await esbuild.build({
    entryPoints: ['src/ui.tsx'],
    bundle: true,
    platform: 'browser',
    target: 'es2017',
    outdir: 'dist',
    minify: !isWatch,
    loader: { '.tsx': 'tsx', '.css': 'css' },
  }).catch(() => process.exit(1));

  const js = fs.readFileSync('dist/ui.js', 'utf8');
  const css = fs.existsSync('dist/ui.css') ? fs.readFileSync('dist/ui.css', 'utf8') : '';

  const escapedJs = js.replace(/<\/script/gi, '<\\/script');

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>
    :root {
      --bg-color: #020617;
      --text-color: #f8fafc;
    }
    body {
      background-color: var(--bg-color);
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: var(--text-color);
      overflow: hidden;
    }
    ${css}
  </style>
</head>
<body>
  <div id="react-page"></div>
  <script>
    try {
      ${escapedJs}
    } catch (err) {
      console.error('UI Script Execution Error:', err);
      document.body.innerHTML = '<div style="padding: 20px; color: #ef4444;"><h3>Plugin Load Error</h3><pre>' + err.stack + '</pre></div>';
    }
  </script>
</body>
</html>`;

  fs.writeFileSync('dist/ui.html', htmlContent);

  // Clean up
  if (fs.existsSync('dist/ui.js')) fs.unlinkSync('dist/ui.js');
  if (fs.existsSync('dist/ui.css')) fs.unlinkSync('dist/ui.css');

  console.log('Figma Plugin build complete!');
}

build();
