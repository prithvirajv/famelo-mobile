import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { colors, applyTheme, themeIsDark, noteBackground } from "../src/theme.ts";

test("applying the dark palette swaps every color in place and light restores them", () => {
  const light = { ...colors };
  applyTheme(true);
  assert.equal(themeIsDark(), true);
  assert.notEqual(colors.background, light.background);
  assert.notEqual(colors.text, light.text);
  assert.ok(Object.keys(light).every((key) => key in colors), "same keys in both palettes");
  // text must stay readable on the surface: light text on a dark surface
  const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
  assert.ok(lum(colors.text) > lum(colors.surface) + 100 && lum(colors.text) > lum(colors.background) + 100);
  assert.ok(lum(colors.muted) > lum(colors.surface) + 60, "muted text is readable too");
  applyTheme(false);
  assert.deepEqual({ ...colors }, light);
  assert.equal(themeIsDark(), false);
});

test("notes keep their tint in light mode; in dark mode pale tints become deep ones and white becomes the surface", () => {
  assert.equal(noteBackground("#fff7d6"), "#fff7d6");
  assert.equal(noteBackground(undefined), colors.surface);
  applyTheme(true);
  assert.equal(noteBackground("#ffffff"), colors.surface);
  assert.notEqual(noteBackground("#fff7d6"), "#fff7d6");
  assert.equal(noteBackground("#123456"), "#123456", "a color we do not know is left alone");
  applyTheme(false);
});

test("the app applies the appearance during render, rebuilds its stylesheet, keeps the choice on the device, and offers it in Profile", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /const buildStyles = \(\) => StyleSheet\.create\(\{/);
  assert.match(app, /let styles = buildStyles\(\);/);
  assert.match(app, /if \(themeIsDark\(\) !== wantDark\) \{ applyTheme\(wantDark\); styles = buildStyles\(\); \}/);
  assert.match(app, /AsyncStorage\.setItem\("famelo-theme-mode", mode\)/);
  assert.match(app, /<StatusBar style=\{wantDark \? "light" : "dark"\} \/>/);
  assert.match(app, /Appearance[\s\S]{0,200}Light is the default/);
  assert.doesNotMatch(app.slice(app.indexOf("const buildStyles")), /backgroundColor: "#(fff0f0|e8f6ef|f8fafc)"/, "no light-only tints left in the stylesheet");
});
