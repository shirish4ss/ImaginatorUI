export async function parseHtmlToFigma(element: HTMLElement, options: any = {}): Promise<{ layers: any[], styles: any }> {
  const layers: any[] = [];
  const colors = new Set<string>();
  const fonts = new Set<string>();

  async function traverse(el: HTMLElement) {
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    if (options.skipHidden && (style.display === 'none' || style.visibility === 'hidden')) {
        return null;
    }

    // Only skip if it's truly invisible and has no children
    if ((rect.width === 0 || rect.height === 0) && el.children.length === 0 && el.tagName !== 'IMG') return null;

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
        const parsed = parseColor(bgColor);
        colors.add(bgColor);
        layer.fills = [{ type: 'SOLID', color: { r: parsed.r, g: parsed.g, b: parsed.b }, opacity: parsed.a }];
    }

    // Image and Gradient handling for background-image
    const bgImage = style.backgroundImage;
    if (bgImage && bgImage !== 'none') {
        if (bgImage.includes('url(')) {
            const urlMatch = bgImage.match(/url\(['"]?(.*?)['"]?\)/);
            if (urlMatch) {
                const imageData = await fetchImageAsBytes(urlMatch[1]);
                if (imageData) {
                    layer.fills = [{ type: 'IMAGE', imageData }];
                }
            }
        } else if (bgImage.includes('gradient')) {
            const gradient = parseGradient(bgImage);
            if (gradient) {
                layer.fills = [gradient];
            }
        }
    }

    // Text content
    if (el.children.length === 0 && el.textContent?.trim()) {
      layer.type = 'TEXT';
      layer.characters = el.textContent.trim();
      layer.fontSize = parseFloat(style.fontSize);

      const lineHeight = style.lineHeight;
      if (lineHeight !== 'normal') {
          layer.lineHeight = { value: parseFloat(lineHeight), unit: lineHeight.includes('px') ? 'PIXELS' : 'PERCENT' };
      }

      const letterSpacing = style.letterSpacing;
      if (letterSpacing !== 'normal') {
          layer.letterSpacing = { value: parseFloat(letterSpacing), unit: 'PIXELS' };
      }

      const color = style.color;
      const parsed = parseColor(color);
      colors.add(color);
      layer.fills = [{ type: 'SOLID', color: { r: parsed.r, g: parsed.g, b: parsed.b }, opacity: parsed.a }];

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
      layer.type = options.importAsFrame === false ? 'GROUP' : 'FRAME';
      layer.children = [];

      // Check for layout
      if (options.autoLayout !== false && style.display === 'flex') {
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
        const strokeColor = parseColor(style.borderColor);
        layer.strokes = [{ type: 'SOLID', color: { r: strokeColor.r, g: strokeColor.g, b: strokeColor.b }, opacity: strokeColor.a }];
        layer.strokeWeight = borderWidth;
    }

    // Overflow
    if (style.overflow === 'hidden') {
        layer.clipsContent = true;
    }

    // Box Shadow
    const boxShadow = style.boxShadow;
    if (boxShadow && boxShadow !== 'none') {
        const shadows = boxShadow.split(/,(?![^(]*\))/).map(s => parseShadow(s.trim())).filter(Boolean);
        if (shadows.length > 0) {
            layer.effects = shadows;
        }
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

    // SVG handling
    if (el.tagName === 'svg') {
        layer.type = 'RECTANGLE';
        const svgData = new XMLSerializer().serializeToString(el);
        const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        const imageData = await fetchImageAsBytes(url);
        if (imageData) {
            layer.fills = [{ type: 'IMAGE', imageData }];
        }
        URL.revokeObjectURL(url);
    }

    // Handle absolute positioning
    if (style.position === 'absolute' || style.position === 'fixed') {
        layer.isAbsolute = true;
    }

    const zIndex = parseInt(style.zIndex);
    if (!isNaN(zIndex)) {
        layer.zIndex = zIndex;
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
  if (!color || color === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  // Handle hex
  if (color.startsWith('#')) {
      const r = parseInt(color.slice(1, 3), 16) / 255;
      const g = parseInt(color.slice(3, 5), 16) / 255;
      const b = parseInt(color.slice(5, 7), 16) / 255;
      return { r, g, b, a: 1 };
  }

  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (match) {
    return {
      r: parseInt(match[1]) / 255,
      g: parseInt(match[2]) / 255,
      b: parseInt(match[3]) / 255,
      a: match[4] ? parseFloat(match[4]) : 1
    };
  }

  // Named colors (very basic)
  const named: Record<string, any> = {
      'white': { r: 1, g: 1, b: 1, a: 1 },
      'black': { r: 0, g: 0, b: 0, a: 1 },
      'red': { r: 1, g: 0, b: 0, a: 1 },
      'blue': { r: 0, g: 0, b: 1, a: 1 },
      'green': { r: 0, g: 0.5, b: 0, a: 1 },
  };
  return named[color.toLowerCase()] || { r: 0, g: 0, b: 0, a: 1 };
}

function parseGradient(gradientStr: string) {
    if (gradientStr.includes('linear-gradient')) {
        const matches = gradientStr.match(/linear-gradient\((.*)\)/);
        if (!matches) return null;

        const parts = matches[1].split(/,(?![^(]*\))/).map(p => p.trim());
        const stops: any[] = [];

        // Check if first part is an angle or direction
        let startIndex = 0;
        if (parts[0].includes('deg') || parts[0].includes('to ')) {
            startIndex = 1;
        }

        const colorParts = parts.slice(startIndex);
        colorParts.forEach((part, i) => {
            const colorMatch = part.match(/(rgba?\(.*?\)|#[a-fA-F0-9]+|\w+)/);
            if (colorMatch) {
                const colorStr = colorMatch[0];
                const positionMatch = part.replace(colorStr, '').trim().match(/(\d+)%/);
                const position = positionMatch ? parseInt(positionMatch[1]) / 100 : i / (colorParts.length - 1);

                stops.push({
                    color: parseColor(colorStr),
                    position
                });
            }
        });

        return {
            type: 'GRADIENT_LINEAR',
            gradientTransform: [[0, 1, 0], [-1, 0, 1]], // Top to bottom
            gradientStops: stops
        };
    }
    return null;
}

function parseShadow(shadow: string) {
    if (!shadow || shadow === 'none') return null;

    const isInset = shadow.includes('inset');
    let cleanShadow = shadow.replace('inset', '').trim();

    const colorMatch = cleanShadow.match(/(rgba?\(.*?\)|#[a-fA-F0-9]+)/);
    const colorStr = colorMatch ? colorMatch[0] : 'rgba(0,0,0,0.1)';

    // Remove color from string to parse numbers
    const shadowWithoutColor = cleanShadow.replace(colorStr, '').trim();
    const numbers = shadowWithoutColor.split(/\s+/).map(n => parseFloat(n) || 0);

    if (numbers.length >= 2) {
        const color = parseColor(colorStr);
        return {
            type: isInset ? 'INNER_SHADOW' : 'DROP_SHADOW',
            color: { r: color.r, g: color.g, b: color.b, a: color.a },
            offset: { x: numbers[0], y: numbers[1] },
            radius: numbers[2] || 0,
            spread: numbers[3] || 0,
            visible: true,
            blendMode: 'NORMAL'
        };
    }
    return null;
}
