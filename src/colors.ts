// Colors are packed as 0xRRGGBBAA numbers, like the document styles, and
// become CSS text only when a view renders them.

const White = 0xffffffff;
export const SelectionTint = 0x2aa885ff;

const DarkInk = "rgb(17,24,39)";
const LightInk = "rgb(248,250,252)";

function red(packed: number): number {
  return (packed >>> 24) & 255;
}

function green(packed: number): number {
  return (packed >>> 16) & 255;
}

function blue(packed: number): number {
  return (packed >>> 8) & 255;
}

function alpha(packed: number): number {
  return packed & 255;
}

function pack(r: number, g: number, b: number, a: number): number {
  return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
}

export function cssColor(packed: number): string {
  const channels = `${red(packed)},${green(packed)},${blue(packed)}`;
  if (alpha(packed) === 255) {
    return `rgb(${channels})`;
  }
  const opacity = Math.round((alpha(packed) / 255) * 100) / 100;
  return `rgba(${channels},${opacity})`;
}

// Mixes `tint` into `base`; weight 0 keeps the base and 255 is the tint.
export function blend(base: number, tint: number, weight: number): number {
  const keep = 255 - weight;
  const mix = (from: number, to: number): number =>
    Math.floor((from * keep + to * weight) / 255);
  return pack(
    mix(red(base), red(tint)),
    mix(green(base), green(tint)),
    mix(blue(base), blue(tint)),
    255
  );
}

function dark(color: number): boolean {
  return red(color) * 299 + green(color) * 587 + blue(color) * 114 < 140000;
}

export function inkOn(fill: number): string {
  return dark(fill) ? LightInk : DarkInk;
}

// If only the text was colored, keep light text readable on an unfilled cell.
export function paperFor(ink: number): number {
  return dark(ink) ? White : 0x101c1fff;
}
