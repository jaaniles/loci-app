// Automatic board colors. The color bible derives region variants by rotating an approved fill's
// OKLCH hue while holding lightness and chroma. Labels take the same hue at reading lightness.

interface BoardColors {
  fill: string;
  ink: string;
  sectionInk: string;
}

const boardHueSlots = 8;
const boardInkLightness = 0.84;
const boardInkChroma = 0.065;
const sectionInkLightness = 0.76;
const sectionInkChroma = 0.04;

function linearChannel(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function gammaChannel(value: number): number {
  return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}

function hexToOklch(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map(index => linearChannel(Number.parseInt(hex.slice(index, index + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [lightness, Math.hypot(a, bb), (Math.atan2(bb, a) * 180 / Math.PI + 360) % 360];
}

function oklchToLinear(lightness: number, chroma: number, hue: number): [number, number, number] {
  const radians = hue * Math.PI / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function oklchToHex(lightness: number, chroma: number, hue: number): string {
  let channels = oklchToLinear(lightness, chroma, hue);
  // Reduce chroma until the color fits sRGB, as the color bible asks.
  for (let reduced = chroma; channels.some(value => value < -0.0001 || value > 1.0001) && reduced > 0;) {
    reduced = Math.max(0, reduced - 0.002);
    channels = oklchToLinear(lightness, reduced, hue);
  }
  return "#" + channels.map(value => Math.round(Math.min(1, Math.max(0, gammaChannel(value))) * 255)
    .toString(16).padStart(2, "0")).join("");
}

function boardHueIndex(key: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index++) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % boardHueSlots;
}

const boardColorCache = new Map<string, BoardColors>();

function colorsAroundHue(fill: string, hue: number): BoardColors {
  return {
    fill,
    ink: oklchToHex(boardInkLightness, boardInkChroma, hue),
    sectionInk: oklchToHex(sectionInkLightness, sectionInkChroma, hue),
  };
}

// A board the writer colored keeps that fill. Labels on it still follow the fill's hue.
function boardColorsForFill(fill: string): BoardColors {
  const cacheKey = "fill:" + fill;
  let colors = boardColorCache.get(cacheKey);
  if (!colors) {
    colors = colorsAroundHue(fill, hexToOklch(fill)[2]);
    boardColorCache.set(cacheKey, colors);
  }
  return colors;
}

// The same key always yields the same board color, so a board keeps its hue across sessions.
function automaticBoardColors(key: string, base: string): BoardColors {
  const cacheKey = base + ":" + key;
  let colors = boardColorCache.get(cacheKey);
  if (!colors) {
    const [lightness, chroma, hue] = hexToOklch(base);
    const rotated = (hue + boardHueIndex(key) * 360 / boardHueSlots) % 360;
    colors = colorsAroundHue(oklchToHex(lightness, chroma, rotated), rotated);
    boardColorCache.set(cacheKey, colors);
  }
  return colors;
}
