// The app's colors. `colors` is one shared object whose values are swapped by applyTheme(): App.tsx rebuilds its stylesheet and re-renders after a
// change, so every screen picks up the new palette. Light is the default; dark is opt-in from More > Profile (Appearance).
export type ThemeMode = "light" | "dark" | "system";

const light = {
  navy: "#17233f",
  navySoft: "#263657",
  green: "#169873",
  greenSoft: "#e3f6ef",
  blue: "#3569d4",
  gold: "#d7961f",
  coral: "#e85b58",
  background: "#eef3f7",
  surface: "#ffffff",
  panel: "#eaf1fa",
  text: "#121b2d",
  muted: "#687386",
  border: "#d6e0ec",
  // Tinted backgrounds for the error and notice banners, and the field behind inputs.
  dangerSoft: "#fff0f0",
  noticeSoft: "#e8f6ef",
  input: "#f8fafc"
};

const dark: typeof light = {
  navy: "#0b1220",
  navySoft: "#263657",
  green: "#2bb98c",
  greenSoft: "#17372e",
  blue: "#7aa2f0",
  gold: "#e3ab42",
  coral: "#f0716e",
  background: "#0e1524",
  surface: "#172033",
  panel: "#1f2a42",
  text: "#e9eef7",
  muted: "#9ba7bc",
  border: "#2c3a55",
  dangerSoft: "#3b2024",
  noticeSoft: "#17372e",
  input: "#1b273d"
};

export const colors: typeof light = { ...light };
let darkNow = false;

export function applyTheme(useDark: boolean) {
  darkNow = useDark;
  Object.assign(colors, useDark ? dark : light);
}
export const themeIsDark = () => darkNow;

// Notes keep the tint the person picked. In dark mode the pale tints become deep versions of themselves, so the note text (which follows the theme)
// stays readable; the stored color is never changed.
const DARK_NOTE: Record<string, string> = { "#ffffff": "", "#fff7d6": "#3d3a1f", "#eef7ff": "#1c2d44", "#eaf8ef": "#1c3b2d", "#fff0ee": "#3e2523" };
export function noteBackground(color?: string | null): string {
  if (!darkNow) return color || colors.surface;
  const mapped = DARK_NOTE[String(color || "").toLowerCase()];
  return mapped === undefined ? (color || colors.surface) : mapped || colors.surface;
}
