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

    // Pseudo-elements
    const beforeStyle = window.getComputedStyle(el, '::before');
    const afterStyle = window.getComputedStyle(el, '::after');

    if (beforeStyle.content !== 'none' && beforeStyle.content !== '') {
        const beforeLayer = parsePseudoElement(el, '::before', beforeStyle, rect);
        if (beforeLayer) layer.before = beforeLayer;
    }
    if (afterStyle.content !== 'none' && afterStyle.content !== '') {
        const afterLayer = parsePseudoElement(el, '::after', afterStyle, rect);
        if (afterLayer) layer.after = afterLayer;
    }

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

    // Every container is a FRAME/GROUP, text is handled as child nodes
    layer.type = options.importAsFrame === false ? 'GROUP' : 'FRAME';
    layer.children = [];

    // Check for layout
    if (options.autoLayout !== false && (style.display === 'flex' || style.display === 'grid')) {
        layer.layoutMode = (style.flexDirection === 'column' || style.display === 'grid') ? 'VERTICAL' : 'HORIZONTAL';
        layer.itemSpacing = parseFloat(style.gap) || 0;
        layer.paddingLeft = parseFloat(style.paddingLeft);
        layer.paddingRight = parseFloat(style.paddingRight);
        layer.paddingTop = parseFloat(style.paddingTop);
        layer.paddingBottom = parseFloat(style.paddingBottom);

        // Primary Axis
        if (style.justifyContent === 'center') layer.primaryAxisAlignItems = 'CENTER';
        else if (style.justifyContent === 'flex-end' || style.justifyContent === 'end') layer.primaryAxisAlignItems = 'MAX';
        else if (style.justifyContent === 'space-between') layer.primaryAxisAlignItems = 'SPACE_BETWEEN';
        else layer.primaryAxisAlignItems = 'MIN';

        // Counter Axis
        if (style.alignItems === 'center') layer.counterAxisAlignItems = 'CENTER';
        else if (style.alignItems === 'flex-end' || style.alignItems === 'end') layer.counterAxisAlignItems = 'MAX';
        else if (style.alignItems === 'baseline') layer.counterAxisAlignItems = 'BASELINE';
        else layer.counterAxisAlignItems = 'MIN';

        if (style.flexWrap === 'wrap') layer.layoutWrap = 'WRAP';

        // Grid specific
        if (style.display === 'grid') {
            const gridCols = style.gridTemplateColumns.split(' ').length;
            if (gridCols > 1) {
                layer.layoutMode = 'HORIZONTAL';
                layer.layoutWrap = 'WRAP';
            }
        }
    }

    // Flex item properties
    if (style.flexGrow !== '0') layer.layoutGrow = parseFloat(style.flexGrow);
    if (style.alignSelf && style.alignSelf !== 'auto') {
        if (style.alignSelf === 'stretch') layer.layoutAlign = 'STRETCH';
        else if (style.alignSelf === 'center') layer.counterAxisAlignItems = 'CENTER';
    }

    // Sizing
    if (style.width.includes('%') || style.flexBasis.includes('%') || style.flexGrow !== '0') {
        layer.layoutSizingHorizontal = 'FILL';
    }
    if (style.height.includes('%') || (style.alignSelf === 'stretch' && style.flexDirection !== 'column')) {
        layer.layoutSizingVertical = 'FILL';
    }

    const childNodes = Array.from(el.childNodes);
    for (const child of childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
            const text = child.textContent?.trim();
            if (text) {
                const range = document.createRange();
                range.selectNodeContents(child);
                const textRect = range.getBoundingClientRect();

                if (textRect.width > 0 && textRect.height > 0) {
                    const textLayer: any = {
                        type: 'TEXT',
                        name: 'text',
                        x: textRect.left,
                        y: textRect.top,
                        width: textRect.width,
                        height: textRect.height,
                        characters: child.textContent || "",
                        fontSize: parseFloat(style.fontSize),
                        letterSpacing: style.letterSpacing !== 'normal' ? { value: parseFloat(style.letterSpacing), unit: 'PIXELS' } : undefined,
                        textCase: (style.textTransform === 'uppercase' ? 'UPPER' : style.textTransform === 'lowercase' ? 'LOWER' : style.textTransform === 'capitalize' ? 'TITLE' : 'ORIGINAL') as any,
                        textDecoration: (style.textDecorationLine.includes('underline') ? 'UNDERLINE' : style.textDecorationLine.includes('line-through') ? 'STRIKETHROUGH' : 'NONE') as any,
                    };

                    const lineHeight = style.lineHeight;
                    if (lineHeight !== 'normal') {
                        textLayer.lineHeight = { value: parseFloat(lineHeight), unit: lineHeight.includes('px') ? 'PIXELS' : 'PERCENT' };
                    }

                    const color = style.color;
                    const parsed = parseColor(color);
                    colors.add(color);
                    textLayer.fills = [{ type: 'SOLID', color: { r: parsed.r, g: parsed.g, b: parsed.b }, opacity: parsed.a }];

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
                    textLayer.fontName = { family: fontFamily, style: figmaStyle };
                    layer.children.push(textLayer);
                }
            }
        } else if (child.nodeType === Node.ELEMENT_NODE) {
            const childLayer = await traverse(child as HTMLElement);
            if (childLayer) {
                layer.children.push(childLayer);
            }
        }
    }

    // Corner radius
    const topLeftRadius = parseFloat(style.borderTopLeftRadius);
    const topRightRadius = parseFloat(style.borderTopRightRadius);
    const bottomLeftRadius = parseFloat(style.borderBottomLeftRadius);
    const bottomRightRadius = parseFloat(style.borderBottomRightRadius);

    if (topLeftRadius === topRightRadius && topLeftRadius === bottomLeftRadius && topLeftRadius === bottomRightRadius) {
        if (topLeftRadius > 0) layer.cornerRadius = topLeftRadius;
    } else {
        layer.topLeftRadius = topLeftRadius;
        layer.topRightRadius = topRightRadius;
        layer.bottomLeftRadius = bottomLeftRadius;
        layer.bottomRightRadius = bottomRightRadius;
    }

    // Opacity
    const opacity = parseFloat(style.opacity);
    if (!isNaN(opacity) && opacity < 1) {
        layer.opacity = opacity;
    }

    // Borders
    const borderTopWidth = parseFloat(style.borderTopWidth);
    const borderRightWidth = parseFloat(style.borderRightWidth);
    const borderBottomWidth = parseFloat(style.borderBottomWidth);
    const borderLeftWidth = parseFloat(style.borderLeftWidth);

    if (borderTopWidth > 0 || borderRightWidth > 0 || borderBottomWidth > 0 || borderLeftWidth > 0) {
        const strokeColor = parseColor(style.borderColor);
        layer.strokes = [{ type: 'SOLID', color: { r: strokeColor.r, g: strokeColor.g, b: strokeColor.b }, opacity: strokeColor.a }];

        if (borderTopWidth === borderRightWidth && borderTopWidth === borderBottomWidth && borderTopWidth === borderLeftWidth) {
            layer.strokeWeight = borderTopWidth;
        } else {
            layer.individualStrokes = {
                top: borderTopWidth,
                right: borderRightWidth,
                bottom: borderBottomWidth,
                left: borderLeftWidth
            };
        }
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

    // Box Sizing
    layer.boxSizing = style.boxSizing;

    // Image handling for <img> tags
    if (el.tagName === 'IMG') {
        layer.type = 'RECTANGLE';
        const src = (el as HTMLImageElement).src;
        if (src) {
            const imageData = await fetchImageAsBytes(src);
            if (imageData) {
                const objectFit = style.objectFit;
                let scaleMode = 'FILL';
                if (objectFit === 'contain') scaleMode = 'FIT';
                else if (objectFit === 'none') scaleMode = 'TILE';

                layer.fills = [{ type: 'IMAGE', imageData, scaleMode }];
            }
        }
    }

    // SVG handling
    if (el.tagName === 'svg' || el.tagName === 'SVG') {
        layer.type = 'SVG';
        layer.svg = new XMLSerializer().serializeToString(el);
        return layer; // Don't traverse SVG children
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

  function parsePseudoElement(parentEl: HTMLElement, pseudo: string, style: CSSStyleDeclaration, parentRect: DOMRect) {
    // Basic pseudo-element parsing
    // In a real browser, we can't get boundingClientRect for pseudo-elements easily
    // We assume they cover or are positioned relative to the parent
    const content = style.content.replace(/['"]/g, '');
    if (content === 'none' || content === '') return null;

    const layer: any = {
        name: pseudo,
        type: content && content !== '""' ? 'TEXT' : 'FRAME',
        characters: content !== '""' ? content : '',
        width: parseFloat(style.width) || parentRect.width,
        height: parseFloat(style.height) || parentRect.height,
        x: parentRect.left + (parseFloat(style.left) || 0),
        y: parentRect.top + (parseFloat(style.top) || 0),
    };

    const bgColor = style.backgroundColor;
    if (bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent') {
        const parsed = parseColor(bgColor);
        layer.fills = [{ type: 'SOLID', color: { r: parsed.r, g: parsed.g, b: parsed.b }, opacity: parsed.a }];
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
    const isLinear = gradientStr.includes('linear-gradient');
    const isRadial = gradientStr.includes('radial-gradient');

    if (!isLinear && !isRadial) return null;

    const matches = gradientStr.match(/(?:linear|radial)-gradient\((.*)\)/);
    if (!matches) return null;

    const parts = matches[1].split(/,(?![^(]*\))/).map(p => p.trim());
    const stops: any[] = [];

    let angle = 180; // default to-bottom
    let startIndex = 0;

    if (isLinear) {
        if (parts[0].includes('deg')) {
            angle = parseFloat(parts[0]);
            startIndex = 1;
        } else if (parts[0].includes('to ')) {
            if (parts[0].includes('right')) angle = 90;
            if (parts[0].includes('left')) angle = 270;
            if (parts[0].includes('top')) angle = 0;
            if (parts[0].includes('bottom')) angle = 180;
            if (parts[0].includes('top right')) angle = 45;
            startIndex = 1;
        }
    } else if (isRadial) {
        if (parts[0].includes('at ')) startIndex = 1;
    }

    const colorParts = parts.slice(startIndex);
    colorParts.forEach((part, i) => {
        const colorMatch = part.match(/(rgba?\(.*?\)|#[a-fA-F0-9]+|\w+)/);
        if (colorMatch) {
            const colorStr = colorMatch[0];
            const positionMatch = part.replace(colorStr, '').trim().match(/(\d+)%/);
            const position = positionMatch ? parseInt(positionMatch[1]) / 100 : i / (colorParts.length - 1);

            const color = parseColor(colorStr);
            stops.push({
                color: { r: color.r, g: color.g, b: color.b },
                opacity: color.a,
                position
            });
        }
    });

    if (isLinear) {
        const rad = (angle - 90) * (Math.PI / 180);
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        // This is a simplified mapping for Figma's gradientTransform
        return {
            type: 'GRADIENT_LINEAR',
            gradientTransform: [
                [cos, sin, (1 - cos - sin) / 2],
                [-sin, cos, (1 + sin - cos) / 2]
            ],
            gradientStops: stops
        };
    } else {
        return {
            type: 'GRADIENT_RADIAL',
            gradientTransform: [[1, 0, 0], [0, 1, 0]],
            gradientStops: stops
        };
    }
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
