import { createNodesFromJSON } from './converter';

figma.showUI(__html__, { width: 450, height: 600, themeColors: true });

figma.ui.onmessage = async (msg) => {
  if (msg.type === 'notify') {
    figma.notify(msg.message);
  }

  if (msg.type === 'import-code' || msg.type === 'import-url') {
    figma.notify('Processing request...', { timeout: 2000 });
  }

  if (msg.type === 'create-layers') {
    const { layers, styles, settings, viewport, viewportWidth } = msg;

    try {
      const page = figma.currentPage;

      // Create styles if requested
      if (settings.createStyles) {
          if (styles.colors) {
              for (const colorStr of styles.colors) {
                  // Only create if it doesn't exist
                  const existing = figma.getLocalPaintStyles().find(s => s.name.includes(colorStr));
                  if (!existing) {
                      const style = figma.createPaintStyle();
                      const parsed = parseColorForStyle(colorStr);
                      style.name = `Extracted/${colorStr}`;
                      style.paints = [{ type: 'SOLID', color: { r: parsed.r, g: parsed.g, b: parsed.b }, opacity: parsed.a }];
                  }
              }
          }
      }

      let parent: BaseNode & ChildrenMixin = page;

      // Position viewports next to each other
      const existingFrames = page.children.filter(c => c.type === 'FRAME');
      let offsetX = 0;
      if (existingFrames.length > 0) {
          offsetX = Math.max(...existingFrames.map(f => f.x + f.width)) + 100;
      }

      const nodes = await createNodesFromJSON(layers, parent);

      if (nodes.length > 0) {
        const rootNode = nodes[0];
        if (rootNode.type === 'FRAME') {
            rootNode.name = `${viewport} - ${new Date().toLocaleTimeString()}`;
            rootNode.x = offsetX;
            rootNode.y = 0;
        }
        figma.currentPage.selection = nodes;
        figma.viewport.scrollAndZoomIntoView(nodes);
      }
      figma.notify(`${viewport} design imported! ✨`);
    } catch (error) {
      console.error(error);
      figma.notify('Error importing design', { error: true });
    }
  }
};

function parseColorForStyle(color: string) {
  if (!color || color === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (match) {
    return {
      r: parseInt(match[1]) / 255,
      g: parseInt(match[2]) / 255,
      b: parseInt(match[3]) / 255,
      a: match[4] ? parseFloat(match[4]) : 1
    };
  }
  return { r: 0, g: 0, b: 0, a: 1 };
}
