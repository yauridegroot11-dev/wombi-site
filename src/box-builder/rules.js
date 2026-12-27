/* ------------------------------------------------------------------
   Wombi box builder: the rules every design has to fit.
   Shared by the page, the print-file export and (copied into the
   prompt) the AI function, so what people see is what prints.
   Units are millimetres. Box: 130 x 66 x 36 closed, lid 18 tall.
------------------------------------------------------------------ */

// Surfaces people can decorate. u runs left to right and v top to
// bottom, as seen from outside the box, like an SVG.
export const PANELS = {
  top:   { label: 'Lid top',             w: 130, h: 66, safe: [4, 4, 126, 62], depth: 0.6 },
  long:  { label: 'Front and back',      w: 130, h: 18, safe: [7, 2, 123, 16], depth: 0.8 },
  short: { label: 'Left and right ends', w: 66,  h: 18, safe: [7, 2, 59, 16],  depth: 0.8 },
};

// Where the Wombi kangaroo and wordmark sit on the lid top (panel coords),
// with room around it. Art stays out of here when the logo is kept.
export const LOGO_ZONE = [40, 8, 90, 56];

// Smallest line and smallest gap the H2D prints cleanly with a 0.4 nozzle.
export const MIN_FEATURE = 0.9;
export const MIN_GAP = 0.9;
// Accent may cover at most this share of a panel's safe area.
export const MAX_COVER = 0.7;

// Filaments a box can be printed in. Yauri sets inStock to what's on the shelf.
// Colours are close to Bambu's swatches, not exact.
export const FILAMENTS = [
  { id: 'desert-tan', name: 'Desert Tan',  bambu: 'PLA Matte Desert Tan', hex: '#D9C3A0', inStock: true,  body: true,  accent: false },
  { id: 'gold',       name: 'Gold',        bambu: 'PLA Basic Gold',       hex: '#E4BD68', inStock: true,  body: false, accent: true },
  { id: 'ivory',      name: 'Ivory White', bambu: 'PLA Matte Ivory White',hex: '#F2EDE0', inStock: false, body: true,  accent: true },
  { id: 'charcoal',   name: 'Charcoal',    bambu: 'PLA Matte Charcoal',   hex: '#3B3B3D', inStock: false, body: true,  accent: true },
  { id: 'terracotta', name: 'Terracotta',  bambu: 'PLA Matte Terracotta', hex: '#B5644B', inStock: false, body: true,  accent: true },
  { id: 'dark-blue',  name: 'Dark Blue',   bambu: 'PLA Matte Dark Blue',  hex: '#2C3E63', inStock: false, body: true,  accent: true },
  { id: 'grass',      name: 'Grass Green', bambu: 'PLA Matte Grass Green',hex: '#6E9C55', inStock: false, body: true,  accent: true },
  { id: 'silver',     name: 'Silver',      bambu: 'PLA Basic Silver',     hex: '#B9BCC0', inStock: false, body: false, accent: true },
];

// The H2D has two nozzles, so one box colour plus one accent colour,
// with no AMS and no purge waste between colours.
export const MAX_ACCENT_COLOURS = 1;

export const LIMITS = {
  promptChars: 300,
  nameChars: 14,
  generationsPerDesign: 6,   // first try plus five changes
};

export const DEFAULT_DESIGN = {
  version: 1,
  title: '',
  prompt: '',
  body: 'desert-tan',
  accent: 'gold',
  keepLogo: true,
  surfaces: { top: true, lidSides: true, baseSides: false },
  art: { top: '', long: '', short: '' },
  name: '',
};
