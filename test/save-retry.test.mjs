import test from "node:test";
import assert from "node:assert/strict";
import { classifySaveFailure, retryDelayMs, WAITING_TO_SAVE_MESSAGE } from "../src/saveRetryLogic.ts";
// ApiError (src/api.ts) is an Error carrying an HTTP status
class ApiError extends Error { constructor(message, status) { super(message); this.status = status; } }

test("no reply from the server is offline; any reply from it is not", () => {
  assert.equal(classifySaveFailure(new TypeError("Network request failed")), "offline");
  assert.equal(classifySaveFailure(new Error("timeout")), "offline");
  assert.equal(classifySaveFailure(new ApiError("Someone else saved first", 409)), "server");
  assert.equal(classifySaveFailure(new ApiError("Request failed", 500)), "server");
  assert.equal(classifySaveFailure(null), "offline");
});

test("retries back off to every 30 seconds", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 10].map(retryDelayMs), [5000, 10000, 20000, 30000, 30000, 30000]);
  assert.match(WAITING_TO_SAVE_MESSAGE, /saved when you are back online/);
});

test("App.tsx keeps an offline save, retries it, and does not reload over it", async () => {
  const { readFileSync } = await import("node:fs");
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /if \(classifySaveFailure\(cause\) === "offline"\) \{ pendingStateRef\.current = next; setWaitingToSave\(true\); return; \}/);
  assert.match(app, /if \(changed && !savingRef\.current && !pendingStateRef\.current\) void loadWorkspace\(\);/, "a reload would throw the waiting change away");
  assert.match(app, /\{waitingToSave \? <View accessibilityRole="alert" style=\{styles\.notice\}>/);
});
