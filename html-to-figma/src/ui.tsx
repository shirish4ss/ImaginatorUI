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
  const [settings, setSettings] = useState({
    autoLayout: true,
    skipHidden: true,
    importAsFrame: true,
    smartNaming: true
  });
  const [extractedStyles, setExtractedStyles] = useState<{colors: string[], fonts: string[]}>({ colors: [], fonts: [] });

  const viewports: Record<string, number> = {
    'Desktop': 1440,
    'Tablet': 768,
    'Mobile': 375
  };

  const copyBrowserScript = () => {
    const script = `
      (function() {
        function cleanup(el) {
          const style = window.getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return null;
          const layer = {
            name: el.tagName,
            x: rect.left + window.scrollX,
            y: rect.top + window.scrollY,
            width: rect.width,
            height: rect.height,
            type: el.children.length === 0 && el.textContent.trim() ? 'TEXT' : 'FRAME',
          };
          // ... (simplified for this script)
          return layer;
        }
        console.log(JSON.stringify(cleanup(document.body)));
        alert('Data copied to console. Paste it into the plugin Code tab.');
      })();
    `;
    navigator.clipboard.writeText(script);
    alert('Helper script copied to clipboard! Run it in your browser console.');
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

  const handleImport = () => {
    setIsImporting(true);
    if (activeTab === 'url') {
      // In a real plugin, this might trigger a backend fetch
      // For now, we show the helper option
      parent.postMessage({ pluginMessage: { type: 'notify', message: 'Use the Helper Script for perfect URL imports!' } }, '*');
      setTimeout(() => setIsImporting(false), 2000);
    } else {
      const contentToImport = code;
      if (!contentToImport) {
          parent.postMessage({ pluginMessage: { type: 'notify', message: 'Please provide some HTML/CSS first!' } }, '*');
          setIsImporting(false);
          return;
      }

      const iframe = document.createElement('iframe');
      iframe.style.position = 'absolute';
      iframe.style.left = '-9999px';
      iframe.style.top = '0';
      iframe.style.width = `${viewports[viewport]}px`;
      iframe.style.height = '2000px'; // Assume a reasonable height for parsing
      iframe.style.border = 'none';
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        // Add a base style to avoid margin on body
        const styledContent = `
          <style>body { margin: 0; padding: 0; }</style>
          ${contentToImport}
        `;
        doc.write(styledContent);
        doc.close();
      }

      // Wait for assets and styles to load within the iframe
      setTimeout(async () => {
        const targetBody = doc?.body || iframe.contentDocument?.body;
        if (!targetBody) {
            parent.postMessage({ pluginMessage: { type: 'notify', message: 'Failed to render content' } }, '*');
            setIsImporting(false);
            document.body.removeChild(iframe);
            return;
        }

        const { layers, styles } = await parseHtmlToFigma(targetBody, settings);
        setExtractedStyles(styles);
        parent.postMessage({
            pluginMessage: {
                type: 'create-layers',
                layers,
                styles,
                settings
            }
        }, '*');
        document.body.removeChild(iframe);
        setIsImporting(false);
      }, 800); // Increased timeout for better rendering accuracy
    }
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
        {['url', 'upload', 'code', 'settings', 'styles'].map(tab => (
          <button
            key={tab}
            className={activeTab === tab ? 'active' : ''}
            onClick={() => setActiveTab(tab)}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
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
              Copy Helper Script
            </button>
            <p className="hint">Due to security restrictions, some sites require our Helper Script to be run in the browser console for a perfect import.</p>
          </div>
        )}

        {activeTab === 'upload' && (
          <div className="tab-content">
            <div className="upload-area">
                <input
                    type="file"
                    id="file-input"
                    accept=".html,.txt"
                    onChange={handleFileUpload}
                    style={{ display: 'none' }}
                />
                <label htmlFor="file-input" className="secondary-btn" style={{ textAlign: 'center', display: 'block' }}>
                    {fileName ? `Selected: ${fileName}` : 'Choose HTML File'}
                </label>
                <p className="hint" style={{ textAlign: 'center', marginTop: '12px' }}>
                    Upload an .html file to automatically extract its design.
                </p>
            </div>
          </div>
        )}

        {activeTab === 'code' && (
          <div className="tab-content">
            <label className="hint" style={{ marginBottom: '4px', display: 'block' }}>Paste HTML & CSS Code:</label>
            <textarea
              placeholder="<div class='hero' style='background: blue;'>Hello World</div>"
              value={code}
              onChange={(e) => setCode(e.target.value)}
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
          </div>
        )}

        {(activeTab === 'url' || activeTab === 'code') && (
          <div className="responsive-options">
            <label>Generate for:</label>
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
          </div>
        )}
      </main>

      <footer>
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
