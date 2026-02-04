export async function createNodesFromJSON(layers: any[], parent: BaseNode & ChildrenMixin, parentX = 0, parentY = 0) {
  const createdNodes: SceneNode[] = [];

  // If we're at the root, find the min X and Y to normalize
  if (parentX === 0 && parentY === 0 && layers.length > 0) {
    parentX = Math.min(...layers.map(l => l.x || 0));
    parentY = Math.min(...layers.map(l => l.y || 0));

    // Also consider current viewport center if parent is the page
    if (parent.type === 'PAGE') {
      const center = figma.viewport.center;
      // We'll adjust parentX/Y so the top-left of the design lands at center
      parentX -= center.x;
      parentY -= center.y;
    }
  }

  // Sort layers by z-index and preserve DOM order as secondary sort
  const sortedLayers = layers.map((layer, index) => ({ layer, index }))
    .sort((a, b) => {
      const zA = a.layer.zIndex || 0;
      const zB = b.layer.zIndex || 0;
      if (zA !== zB) return zA - zB;
      return a.index - b.index;
    })
    .map(item => item.layer);

  for (const layer of sortedLayers) {
    let node: SceneNode | null = null;

    const processFills = (fills: any[]): Paint[] => {
      if (!fills) return [];
      return fills.map(fill => {
        if (fill.type === 'IMAGE' && fill.imageData) {
          const image = figma.createImage(new Uint8Array(fill.imageData));
          return {
            type: 'IMAGE',
            scaleMode: fill.scaleMode || 'FILL',
            imageHash: image.hash,
          };
        }
        return fill;
      });
    };

    const applyBorders = (node: any, layer: any) => {
        if (layer.strokes) node.strokes = processFills(layer.strokes);
        if (layer.strokeWeight) node.strokeWeight = layer.strokeWeight;
        if (layer.individualStrokes) {
            node.dashPattern = [0, 0]; // Reset
            if (layer.individualStrokes.top !== undefined) node.strokeTopWeight = layer.individualStrokes.top;
            if (layer.individualStrokes.right !== undefined) node.strokeRightWeight = layer.individualStrokes.right;
            if (layer.individualStrokes.bottom !== undefined) node.strokeBottomWeight = layer.individualStrokes.bottom;
            if (layer.individualStrokes.left !== undefined) node.strokeLeftWeight = layer.individualStrokes.left;
        }
    };

    if (layer.type === 'TEXT') {
      const text = figma.createText();
      const fontName = layer.fontName || { family: "Inter", style: "Regular" };
      try {
        await figma.loadFontAsync(fontName);
      } catch (e) {
        console.log("Could not load font", fontName, "falling back to Inter Regular");
        await figma.loadFontAsync({ family: "Inter", style: "Regular" });
      }
      text.characters = layer.characters || "";
      if (layer.fontSize) text.fontSize = layer.fontSize;
      if (layer.fills) text.fills = processFills(layer.fills) as Paint[];
      if (layer.lineHeight) text.lineHeight = layer.lineHeight;
      if (layer.letterSpacing) text.letterSpacing = layer.letterSpacing;
      if (layer.textCase) text.textCase = layer.textCase;
      if (layer.textDecoration) text.textDecoration = layer.textDecoration;
      node = text;
    } else if (layer.type === 'RECTANGLE') {
      const rect = figma.createRectangle();
      if (layer.fills) rect.fills = processFills(layer.fills) as Paint[];
      applyBorders(rect, layer);
      if (layer.cornerRadius) rect.cornerRadius = layer.cornerRadius;
      if (layer.topLeftRadius !== undefined) rect.topLeftRadius = layer.topLeftRadius;
      if (layer.topRightRadius !== undefined) rect.topRightRadius = layer.topRightRadius;
      if (layer.bottomLeftRadius !== undefined) rect.bottomLeftRadius = layer.bottomLeftRadius;
      if (layer.bottomRightRadius !== undefined) rect.bottomRightRadius = layer.bottomRightRadius;
      if (layer.effects) rect.effects = layer.effects.filter((e: any) => e !== null);
      node = rect;
    } else if (layer.type === 'FRAME' || layer.type === 'GROUP') {
      const frame = figma.createFrame();
      if (layer.fills) frame.fills = processFills(layer.fills) as Paint[];
      applyBorders(frame, layer);
      if (layer.cornerRadius) frame.cornerRadius = layer.cornerRadius;
      if (layer.topLeftRadius !== undefined) frame.topLeftRadius = layer.topLeftRadius;
      if (layer.topRightRadius !== undefined) frame.topRightRadius = layer.topRightRadius;
      if (layer.bottomLeftRadius !== undefined) frame.bottomLeftRadius = layer.bottomLeftRadius;
      if (layer.bottomRightRadius !== undefined) frame.bottomRightRadius = layer.bottomRightRadius;
      if (layer.effects) frame.effects = layer.effects.filter((e: any) => e !== null);
      if (layer.clipsContent !== undefined) frame.clipsContent = layer.clipsContent;

      if (layer.layoutMode && layer.layoutMode !== 'NONE') {
          frame.layoutMode = layer.layoutMode;
          frame.itemSpacing = layer.itemSpacing;
          frame.paddingLeft = layer.paddingLeft;
          frame.paddingRight = layer.paddingRight;
          frame.paddingTop = layer.paddingTop;
          frame.paddingBottom = layer.paddingBottom;
          frame.primaryAxisAlignItems = layer.primaryAxisAlignItems;
          frame.counterAxisAlignItems = layer.counterAxisAlignItems;
          if (layer.layoutWrap) frame.layoutWrap = layer.layoutWrap;
      }
      node = frame;
    } else if (layer.type === 'SVG' && layer.svg) {
      try {
        node = figma.createNodeFromSvg(layer.svg);
      } catch (e) {
        console.error("Failed to create node from SVG", e);
        // Fallback to a rectangle if SVG fails
        node = figma.createRectangle();
        (node as RectangleNode).fills = [{ type: 'SOLID', color: { r: 0.5, g: 0.5, b: 0.5 }, opacity: 0.5 }];
      }
    }

    if (node) {
      if (layer.layoutGrow !== undefined) (node as any).layoutGrow = layer.layoutGrow;

      if (layer.layoutSizingHorizontal === 'FILL') {
          if ('layoutSizingHorizontal' in node) (node as any).layoutSizingHorizontal = 'FILL';
          else if ('layoutAlign' in node) (node as any).layoutAlign = 'STRETCH';
      } else if (layer.layoutSizingHorizontal === 'HUG') {
          if ('layoutSizingHorizontal' in node) (node as any).layoutSizingHorizontal = 'HUG';
      }

      if (layer.layoutSizingVertical === 'FILL') {
          if ('layoutSizingVertical' in node) (node as any).layoutSizingVertical = 'FILL';
      } else if (layer.layoutSizingVertical === 'HUG') {
          if ('layoutSizingVertical' in node) (node as any).layoutSizingVertical = 'HUG';
      }

      if (layer.layoutAlign) {
          if ('layoutAlign' in node) (node as any).layoutAlign = layer.layoutAlign;
      }

      node.x = (layer.x || 0) - parentX;
      node.y = (layer.y || 0) - parentY;

      if (layer.opacity !== undefined) node.opacity = layer.opacity;

      if (layer.width && layer.height) {
          node.resize(Math.max(layer.width, 0.01), Math.max(layer.height, 0.01));
      }

      parent.appendChild(node);

      if (layer.isAbsolute && 'layoutPositioning' in node) {
          (node as any).layoutPositioning = 'ABSOLUTE';
      }

      if ((layer.type === 'FRAME' || layer.type === 'GROUP')) {
        if (layer.children) {
            await createNodesFromJSON(layer.children, node as any, layer.x || 0, layer.y || 0);
        }

        // Pseudo-elements
        if (layer.before) {
            await createNodesFromJSON([layer.before], node as any, layer.x || 0, layer.y || 0);
        }
        if (layer.after) {
            await createNodesFromJSON([layer.after], node as any, layer.x || 0, layer.y || 0);
        }
      }
      createdNodes.push(node);
    }
  }
  return createdNodes;
}
