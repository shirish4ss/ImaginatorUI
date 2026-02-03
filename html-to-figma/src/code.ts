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
    const { layers, styles } = msg;

    try {
      const page = figma.currentPage;
      const selection = figma.currentPage.selection;
      let parent: BaseNode & ChildrenMixin = page;

      if (selection.length > 0 && 'appendChild' in selection[0]) {
        parent = selection[0] as any;
      }

      const nodes = await createNodesFromJSON(layers, parent);
      if (nodes.length > 0) {
        figma.currentPage.selection = nodes;
        figma.viewport.scrollAndZoomIntoView(nodes);
      }
      figma.notify('Design imported successfully! ✨');
    } catch (error) {
      console.error(error);
      figma.notify('Error importing design', { error: true });
    }
  }
};
