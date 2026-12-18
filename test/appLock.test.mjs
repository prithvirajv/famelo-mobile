import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { shouldLockOnReturn, lockUnavailableReason, parseAppLockSetting, APP_LOCK_GRACE_SECONDS } from "../src/appLockLogic.ts";

test("locks on return only when on and away for the grace period or longer", () => {
  assert.equal(APP_LOCK_GRACE_SECONDS, 60);
  assert.equal(shouldLockOnReturn(true, 1_000, 1_000 + 59_999), false, "a quick trip to the photo picker does not lock");
  assert.equal(shouldLockOnReturn(true, 1_000, 1_000 + 60_000), true);
  assert.equal(shouldLockOnReturn(true, 1_000, 1_000 + 3_600_000), true);
  assert.equal(shouldLockOnReturn(false, 1_000, 1_000 + 3_600_000), false, "off means never");
  assert.equal(shouldLockOnReturn(true, null, 5_000_000), false, "never went to the background");
  assert.equal(shouldLockOnReturn(true, 0, 10_000, 5), true, "a different grace is honoured");
});

test("the lock cannot be turned on without Face ID, a fingerprint or a screen lock", () => {
  assert.match(lockUnavailableReason({ hasHardware: false, enrolled: false }), /no Face ID/);
  assert.match(lockUnavailableReason({ hasHardware: true, enrolled: false }), /Set up Face ID/);
  assert.equal(lockUnavailableReason({ hasHardware: true, enrolled: true }), "");
  assert.equal(parseAppLockSetting("on"), true);
  for (const value of ["off", "", null, undefined, "true"]) assert.equal(parseAppLockSetting(value), false);
});

test("the app wires the lock: config, cover screen, escape hatch and the Profile switch", () => {
  const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  const config = JSON.parse(fs.readFileSync(new URL("../app.json", import.meta.url), "utf8"));
  assert.ok(config.expo.plugins.some((plugin) => Array.isArray(plugin) && plugin[0] === "expo-local-authentication" && /Face ID/.test(plugin[1].faceIDPermission)), "iOS needs the Face ID usage text");
  assert.match(app, /LocalAuthentication\.authenticateAsync\(/);
  assert.match(app, /shouldLockOnReturn\(/);
  assert.match(app, /accessibilityLabel="Sign out from the lock screen"/, "someone who cannot unlock is never stuck");
  assert.match(app, /lockUnavailableReason\(/);
  assert.match(app, /Lock the app with Face ID or fingerprint/);
});
