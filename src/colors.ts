// Colors are packed as 0xRRGGBBAA numbers, like the document styles, and
// become CSS text only when a view renders them.

export const White = 0xffffffff;
export const SelectionBlue = 0x2563ebff;
export const SelectionWash = 0xe8f0feff;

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

// Text color that reads on the given fill.
export function inkOn(fill: number): string {
  const luma = (red(fill) * 299 + green(fill) * 587 + blue(fill) * 114) / 1000;
  return luma < 140 ? LightInk : DarkInk;
}
