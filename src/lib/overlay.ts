export type OverlayPosition = 'top' | 'middle' | 'bottom';
export type OverlayStyle = 'dark' | 'light' | 'bold';

export type OverlayOptions = {
  text: string;
  position: OverlayPosition;
  style: OverlayStyle;
};

export const OVERLAY_MAX_CHARS = 120;

export const OVERLAY_STYLES: { id: OverlayStyle; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'bold', label: 'Bold' },
];

export const OVERLAY_POSITIONS: { id: OverlayPosition; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'middle', label: 'Middle' },
  { id: 'bottom', label: 'Bottom' },
];

// Fixed colors, so a post looks the same in light and dark mode.
const COLORS: Record<OverlayStyle, { band: string; text: string }> = {
  dark: { band: 'rgba(26, 17, 16, 0.78)', text: '#FFF8F0' },
  light: { band: 'rgba(255, 248, 240, 0.9)', text: '#2B1D16' },
  bold: { band: '#E23E57', text: '#FFFFFF' },
};

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Draws `text` on a photo, in a rounded band so it stays readable on any picture.
 * Returns a JPEG no larger than `maxSide` on its longest edge. The original photo is not changed.
 */
export async function renderTextOverlay(photo: Blob, opts: OverlayOptions, maxSide = 2048, quality = 0.88): Promise<Blob> {
  const bitmap = await createImageBitmap(photo);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("This browser can't add text to photos. Try another browser.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const text = opts.text.trim().slice(0, OVERLAY_MAX_CHARS);
  if (text) {
    const colors = COLORS[opts.style];
    const margin = width * 0.06;
    const pad = width * 0.04;
    const fontSize = Math.round(Math.min(width, height) * 0.075);
    ctx.font = `800 ${fontSize}px "Bricolage Grotesque", Figtree, system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    const lines = wrap(ctx, text, width - 2 * margin - 2 * pad).slice(0, 5);
    const lineHeight = fontSize * 1.2;
    const bandHeight = lines.length * lineHeight + 2 * pad;
    const y = opts.position === 'top' ? margin : opts.position === 'bottom' ? height - margin - bandHeight : (height - bandHeight) / 2;

    ctx.fillStyle = colors.band;
    ctx.beginPath();
    ctx.roundRect(margin, y, width - 2 * margin, bandHeight, width * 0.02);
    ctx.fill();
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'center';
    lines.forEach((l, i) => ctx.fillText(l, width / 2, y + pad + i * lineHeight));
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((out) => (out ? resolve(out) : reject(new Error("Couldn't add the text to that photo."))), 'image/jpeg', quality),
  );
}
