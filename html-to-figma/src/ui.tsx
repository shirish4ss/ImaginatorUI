import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './ui.css';
import { parseHtmlToFigma } from './parser';

const App = () => {
  const [activeTab, setActiveTab] = useState('url');
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [fileName, setFileName] = useState('');
  const [viewport, setViewport] = useState('Desktop');
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [importAll, setImportAll] = useState(false);
  const [settings, setSettings] = useState({
    autoLayout: true,
    skipHidden: true,
    importAsFrame: true,
    smartNaming: true,
    createStyles: true
  });
  const [extractedStyles, setExtractedStyles] = useState<{colors: string[], fonts: string[]}>({ colors: [], fonts: [] });

  const viewports: Record<string, number> = {
    'Desktop': 1440,
    'Tablet': 768,
    'Mobile': 375
  };

  const copyBrowserScript = () => {
    const script = `
(async function() {
  console.log("HTML to Figma: Starting extraction...");

  function parseColor(color) {
    if (!color || color === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    const match = color.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
    if (match) {
      return {
        r: parseInt(match[1]) / 255, g: parseInt(match[2]) / 255, b: parseInt(match[3]) / 255,
        a: match[4] ? parseFloat(match[4]) : 1
      };
    }
    return { r: 0, g: 0, b: 0, a: 1 };
  }

  async function traverse(el) {
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if ((rect.width === 0 || rect.height === 0) && el.children.length === 0 && el.tagName !== 'IMG') return null;

    if (el.tagName === 'svg' || el.tagName === 'SVG') {
      return {
        type: 'SVG',
        name: 'svg',
        x: rect.left, y: rect.top, width: rect.width, height: rect.height,
        svg: new XMLSerializer().serializeToString(el)
      };
    }

    const layer = {
      name: (typeof el.className === 'string' ? el.className.split(' ')[0] : '') || el.tagName.toLowerCase(),
      type: 'FRAME',
      x: rect.left, y: rect.top, width: rect.width, height: rect.height,
      fills: [], children: [],
      zIndex: parseInt(style.zIndex) || 0
    };

    const bgColor = style.backgroundColor;
    if (bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent') {
      const c = parseColor(bgColor);
      layer.fills.push({ type: 'SOLID', color: { r: c.r, g: c.g, b: c.b }, opacity: c.a });
    }

    if (style.display === 'flex' || style.display === 'grid') {
      layer.layoutMode = (style.flexDirection === 'column' || style.display === 'grid') ? 'VERTICAL' : 'HORIZONTAL';
      layer.itemSpacing = parseFloat(style.gap) || 0;
      layer.paddingLeft = parseFloat(style.paddingLeft);
      layer.paddingRight = parseFloat(style.paddingRight);
      layer.paddingTop = parseFloat(style.paddingTop);
      layer.paddingBottom = parseFloat(style.paddingBottom);
    }

    for (const child of el.childNodes) {
      if (child.nodeType === 3) {
        const text = child.textContent.trim();
        if (text) {
          const range = document.createRange(); range.selectNodeContents(child);
          const tRect = range.getBoundingClientRect();
          const c = parseColor(style.color);
          layer.children.push({
            type: 'TEXT', characters: child.textContent,
            x: tRect.left, y: tRect.top, width: tRect.width, height: tRect.height,
            fontSize: parseFloat(style.fontSize),
            letterSpacing: style.letterSpacing !== 'normal' ? { value: parseFloat(style.letterSpacing), unit: 'PIXELS' } : undefined,
            textCase: (style.textTransform === 'uppercase' ? 'UPPER' : style.textTransform === 'lowercase' ? 'LOWER' : style.textTransform === 'capitalize' ? 'TITLE' : 'ORIGINAL'),
            textDecoration: (style.textDecorationLine.includes('underline') ? 'UNDERLINE' : style.textDecorationLine.includes('line-through') ? 'STRIKETHROUGH' : 'NONE'),
            fills: [{ type: 'SOLID', color: { r: c.r, g: c.g, b: c.b }, opacity: c.a }]
          });
        }
      } else if (child.nodeType === 1) {
        const childLayer = await traverse(child);
        if (childLayer) layer.children.push(childLayer);
      }
    }
    return layer;
  }

  const result = await traverse(document.body);
  const json = JSON.stringify({ layers: [result], styles: { colors: [], fonts: [] } });

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'figma_design.json';
  a.click();

  console.log("HTML to Figma: Extraction complete. File downloaded.");
  alert("Design extracted! Upload the downloaded .json file in the 'Import' tab.");
})();`;
    navigator.clipboard.writeText(script);
    alert('AI-Helper script copied to clipboard! Run it in your browser console.');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFileName(file.name);
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        setCode(content);
        setActiveTab('code');
      };
      reader.readAsText(file);
    }
  };

  const handleImport = async () => {
    if (!code && activeTab !== 'url') {
        parent.postMessage({ pluginMessage: { type: 'notify', message: 'Please provide some content first!' } }, '*');
        return;
    }

    setIsImporting(true);
    setImportStatus('Initializing conversion engine...');

    const viewportsToImport = importAll ? Object.keys(viewports) : [viewport];

    for (const vp of viewportsToImport) {
      setImportStatus(`Processing ${vp} viewport...`);
      if (activeTab === 'url') {
        parent.postMessage({ pluginMessage: { type: 'notify', message: 'Use the AI-Helper Script for perfect URL imports!' } }, '*');
        break;
      }

      const contentToImport = code;

      // Check if content is JSON (from Helper Script)
      try {
          const jsonData = JSON.parse(contentToImport);
          if (jsonData.layers) {
              parent.postMessage({
                  pluginMessage: {
                      type: 'create-layers',
                      layers: jsonData.layers,
                      styles: jsonData.styles || { colors: [], fonts: [] },
                      settings,
                      viewport: vp,
                      viewportWidth: viewports[vp]
                  }
              }, '*');
              if (jsonData.styles) setExtractedStyles(jsonData.styles);
              continue;
          }
      } catch (e) {
          // Not JSON, proceed with HTML parsing
      }

      const iframe = document.createElement('iframe');
      iframe.style.position = 'absolute';
      iframe.style.left = '-9999px';
      iframe.style.top = '0';
      iframe.style.width = `${viewports[vp]}px`;
      iframe.style.height = '4000px';
      iframe.style.border = 'none';
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        const styledContent = `<style>body { margin: 0; padding: 0; overflow-x: hidden; font-family: sans-serif; }</style>${contentToImport}`;
        doc.write(styledContent);
        doc.close();
      }

      await new Promise(resolve => setTimeout(resolve, 1500));

      const targetBody = doc?.body || iframe.contentDocument?.body;
      if (targetBody) {
        const { layers, styles } = await parseHtmlToFigma(targetBody, settings);
        setExtractedStyles(styles);
        parent.postMessage({
            pluginMessage: {
                type: 'create-layers',
                layers,
                styles,
                settings,
                viewport: vp,
                viewportWidth: viewports[vp]
            }
        }, '*');
      }
      document.body.removeChild(iframe);
    }

    setIsImporting(false);
    setImportStatus('');
  };

  const toggleSetting = (key: keyof typeof settings) => {
    setSettings(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="container">
      <header>
        <div className="logo">HTML <span>2</span> FIGMA</div>
        <div className="version">v2026.1</div>
      </header>

      <div className="tabs">
        {['url', 'import', 'code', 'settings', 'styles'].map(tab => (
          <button
            key={tab}
            className={activeTab === tab || (tab === 'import' && activeTab === 'upload') ? 'active' : ''}
            onClick={() => setActiveTab(tab === 'import' ? 'upload' : tab)}
          >
            {tab === 'url' ? 'URL' : tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      <main>
        {activeTab === 'url' && (
          <div className="tab-content">
            <input
              type="text"
              placeholder="https://example.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button className="secondary-btn" onClick={copyBrowserScript} style={{ marginTop: '12px' }}>
              Copy AI-Helper Script
            </button>
            <p className="hint">Run this script in the browser console of the target site to bypass security and export high-fidelity JSON.</p>
          </div>
        )}

        {activeTab === 'upload' && (
          <div className="tab-content">
            <div className="upload-area">
                <input
                    type="file"
                    id="file-input"
                    accept=".html,.txt,.json"
                    onChange={handleFileUpload}
                    style={{ display: 'none' }}
                />
                <label htmlFor="file-input" className="secondary-btn" style={{ textAlign: 'center', display: 'block' }}>
                    {fileName ? `Selected: ${fileName}` : 'Drop HTML or JSON'}
                </label>
                <p className="hint" style={{ textAlign: 'center', marginTop: '12px' }}>
                    Supports raw .html or pre-parsed .json from the Helper Script.
                </p>
            </div>
          </div>
        )}

        {activeTab === 'code' && (
          <div className="tab-content">
            <label className="hint" style={{ marginBottom: '4px', display: 'block' }}>Paste HTML & CSS Code:</label>
            <textarea
              spellCheck={false}
              placeholder="<div class='hero' style='background: linear-gradient(to right, #00f2ff, #7000ff); padding: 50px;'>
  <h1>Future of Design</h1>
</div>"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              style={{ fontFamily: 'monospace' }}
            ></textarea>
            <p className="hint">Directly transform your code snippets into beautiful Figma layers.</p>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="tab-content">
            <div className="feature-grid">
              <div className="feature-card">
                <span>Auto Layout</span>
                <div className={`toggle ${settings.autoLayout ? 'on' : ''}`} onClick={() => toggleSetting('autoLayout')}></div>
              </div>
              <div className="feature-card">
                <span>Skip Hidden</span>
                <div className={`toggle ${settings.skipHidden ? 'on' : ''}`} onClick={() => toggleSetting('skipHidden')}></div>
              </div>
              <div className="feature-card">
                <span>Import as Frame</span>
                <div className={`toggle ${settings.importAsFrame ? 'on' : ''}`} onClick={() => toggleSetting('importAsFrame')}></div>
              </div>
              <div className="feature-card">
                <span>Smart Naming</span>
                <div className={`toggle ${settings.smartNaming ? 'on' : ''}`} onClick={() => toggleSetting('smartNaming')}></div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'styles' && (
          <div className="tab-content">
            <h3>Detected Colors</h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {extractedStyles.colors.map(c => (
                <div key={c} className="color-swatch" style={{ backgroundColor: c }} title={c}></div>
              ))}
            </div>
            <h3>Detected Fonts</h3>
            <ul style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
              {extractedStyles.fonts.map(f => <li key={f}>{f}</li>)}
            </ul>
            <button className="secondary-btn" style={{ marginTop: '16px' }} onClick={() => {
                const blob = new Blob([JSON.stringify(extractedStyles, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'design_tokens.json';
                a.click();
            }}>
                Export Design Tokens
            </button>
          </div>
        )}

        {(activeTab === 'url' || activeTab === 'code') && (
          <div className="responsive-options">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label>Generate for:</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px' }}>
                    <span>All Viewports</span>
                    <div className={`toggle mini ${importAll ? 'on' : ''}`} onClick={() => setImportAll(!importAll)}></div>
                </div>
            </div>
            {!importAll && (
                <div className="chips">
                {Object.keys(viewports).map(v => (
                    <span
                    key={v}
                    className={`chip ${viewport === v ? 'active' : ''}`}
                    onClick={() => setViewport(v)}
                    >
                    {v}
                    </span>
                ))}
                </div>
            )}
          </div>
        )}
      </main>

      <footer>
        {importStatus && <div className="status-msg">{importStatus}</div>}
        <button
          className={`primary-btn ${isImporting ? 'loading' : ''}`}
          onClick={handleImport}
          disabled={isImporting}
        >
          {isImporting ? 'Converting...' : 'Import Design'}
        </button>
      </footer>
    </div>
  );
};

const init = () => {
  console.log("HTML 2 FIGMA UI Initializing...");
  try {
    const container = document.getElementById('react-page');
    if (!container) {
        throw new Error("Could not find react-page container");
    }
    const root = createRoot(container);
    root.render(<App />);
    console.log("React app rendered successfully");
  } catch (error) {
    console.error("UI Initialization Error:", error);
    document.body.innerHTML = `<div style="color: white; padding: 20px;">
        <h2>Initialization Error</h2>
        <p>${error instanceof Error ? error.message : String(error)}</p>
    </div>`;
  }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

window.onerror = (message, source, lineno, colno, error) => {
    console.error("Global Error:", message, error);
    return false;
};
