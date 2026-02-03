export async function parseHtmlToFigma(element: HTMLElement): Promise<{ layers: any[], styles: any }> {
  const layers: any[] = [];
  const colors = new Set<string>();
  const fonts = new Set<string>();

  async function traverse(el: HTMLElement) {
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    if (rect.width === 0 || rect.height === 0) return null;

    const className = el.className && typeof el.className === 'string' ? el.className.split(' ')[0] : '';
    const layer: any = {
      name: className || el.tagName.toLowerCase(),
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
    };

    // Fills
    const bgColor = style.backgroundColor;
    if (bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent') {
        colors.add(bgColor);
        layer.fills = [{ type: 'SOLID', color: parseColor(bgColor), opacity: parseOpacity(bgColor) }];
    }

    // Image handling for background-image
    const bgImage = style.backgroundImage;
    if (bgImage && bgImage !== 'none' && bgImage.includes('url(')) {
        const urlMatch = bgImage.match(/url\(['"]?(.*?)['"]?\)/);
        if (urlMatch) {
            const imageData = await fetchImageAsBytes(urlMatch[1]);
            if (imageData) {
                layer.fills = [{ type: 'IMAGE', imageData }];
            }
        }
    }

    // Text content
    if (el.children.length === 0 && el.textContent?.trim()) {
      layer.type = 'TEXT';
      layer.characters = el.textContent.trim();
      layer.fontSize = parseFloat(style.fontSize);
      const color = style.color;
      colors.add(color);
      layer.fills = [{ type: 'SOLID', color: parseColor(color), opacity: parseOpacity(color) }];

      const fontFamily = style.fontFamily.split(',')[0].replace(/['"]/g, '');
      const fontWeight = style.fontWeight;
      const fontStyle = style.fontStyle;

      let figmaStyle = "Regular";
      if (fontWeight === 'bold' || parseInt(fontWeight) >= 700) {
          figmaStyle = fontStyle === 'italic' ? 'Bold Italic' : 'Bold';
      } else if (fontStyle === 'italic') {
          figmaStyle = 'Italic';
      }

      fonts.add(`${fontFamily} ${figmaStyle}`);
      layer.fontName = { family: fontFamily, style: figmaStyle };
    } else {
      layer.type = 'FRAME';
      layer.children = [];

      // Check for layout
      if (style.display === 'flex') {
          layer.layoutMode = style.flexDirection === 'row' ? 'HORIZONTAL' : 'VERTICAL';
          layer.itemSpacing = parseFloat(style.gap) || 0;
          layer.paddingLeft = parseFloat(style.paddingLeft);
          layer.paddingRight = parseFloat(style.paddingRight);
          layer.paddingTop = parseFloat(style.paddingTop);
          layer.paddingBottom = parseFloat(style.paddingBottom);
      }

      for (let i = 0; i < el.children.length; i++) {
        const childLayer = await traverse(el.children[i] as HTMLElement);
        if (childLayer) {
          layer.children.push(childLayer);
        }
      }
    }

    // Corner radius
    const borderRadius = parseFloat(style.borderRadius);
    if (borderRadius > 0) {
        layer.cornerRadius = borderRadius;
    }

    // Borders
    const borderWidth = parseFloat(style.borderWidth);
    if (borderWidth > 0) {
        layer.strokes = [{ type: 'SOLID', color: parseColor(style.borderColor) }];
        layer.strokeWeight = borderWidth;
    }

    // Box Shadow
    const boxShadow = style.boxShadow;
    if (boxShadow && boxShadow !== 'none') {
        layer.effects = [parseShadow(boxShadow)];
    }

    // Image handling for <img> tags
    if (el.tagName === 'IMG') {
        layer.type = 'RECTANGLE';
        const src = (el as HTMLImageElement).src;
        if (src) {
            const imageData = await fetchImageAsBytes(src);
            if (imageData) {
                layer.fills = [{ type: 'IMAGE', imageData }];
            }
        }
    }

    return layer;
  }

  const result = await traverse(element);
  return {
    layers: result ? [result] : [],
    styles: {
        colors: Array.from(colors),
        fonts: Array.from(fonts)
    }
  };
}

async function fetchImageAsBytes(url: string): Promise<number[] | null> {
    try {
        const response = await fetch(url);
        const buffer = await response.arrayBuffer();
        return Array.from(new Uint8Array(buffer)); // Use number array for JSON compatibility
    } catch (e) {
        console.error("Failed to fetch image", url, e);
        return null;
    }
}

function parseColor(color: string) {
  if (!color || color === 'transparent') return { r: 0, g: 0, b: 0 };

  // Handle hex
  if (color.startsWith('#')) {
      const r = parseInt(color.slice(1, 3), 16) / 255;
      const g = parseInt(color.slice(3, 5), 16) / 255;
      const b = parseInt(color.slice(5, 7), 16) / 255;
      return { r, g, b };
  }

  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (match) {
    return {
      r: parseInt(match[1]) / 255,
      g: parseInt(match[2]) / 255,
      b: parseInt(match[3]) / 255,
    };
  }
  return { r: 0, g: 0, b: 0 };
}

function parseOpacity(color: string) {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  if (match) {
    return parseFloat(match[4]);
  }
  return 1;
}

function parseShadow(shadow: string) {
    if (!shadow || shadow === 'none') return null;
    // Improved regex to handle multiple shadows and different color formats
    const shadowPart = shadow.split(',')[0].trim();
    const colorMatch = shadowPart.match(/(rgba?\(.*?\)|#[a-fA-F0-9]+|\w+)/);
    const colorStr = colorMatch ? colorMatch[0] : 'rgba(0,0,0,0.1)';
    const numbers = shadowPart.replace(colorStr, '').trim().split(/\s+/);

    if (numbers.length >= 2) {
        return {
            type: 'DROP_SHADOW',
            color: parseColor(colorStr),
            offset: { x: parseFloat(numbers[0]), y: parseFloat(numbers[1]) },
            radius: numbers[2] ? parseFloat(numbers[2]) : 0,
            spread: numbers[3] ? parseFloat(numbers[3]) : 0,
            visible: true,
            blendMode: 'NORMAL',
            opacity: parseOpacity(colorStr)
        };
    }
    return null;
}
