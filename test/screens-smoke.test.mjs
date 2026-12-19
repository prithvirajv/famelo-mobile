// Draws each main phone screen with sample data and fails on a crash (a hook used out of order, a prop that is missing, a bad branch). The screens run for real;
// react-native and the Expo modules are stand-ins (test/support), so nothing is shown on a device. Uses the web repo's default household state as sample data.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { register, createRequire } from "node:module";

const webStatePath = new URL("../../here-s-a-prompt-you-can/server/default-state.js", import.meta.url);
if (!fs.existsSync(webStatePath)) {
  test("phone screens draw (skipped: the web repo is not next to this one)", { skip: true }, () => {});
} else {
  register("./support/rn-hooks.mjs", import.meta.url);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const React = (await import("react")).default;
  const TestRenderer = (await import("react-test-renderer")).default;
  const screens = await import("../App.tsx");
  const { defaultState } = createRequire(import.meta.url)(webStatePath.pathname);

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const today = new Date();
  const monthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const sampleState = () => {
    const state = clone(defaultState);
    state.budget.month = monthKey;
    state.paychecks = (state.paychecks || []).map((paycheck, index) => ({ id: `pc-${index + 1}`, recurrence: "monthly", ...paycheck })); // the server gives real paychecks ids
    const line = state.budget.categories[0].lines[0];
    state.transactions = [
      { date: `${monthKey}-02`, payee: "Walgreens Pharmacy", amount: 30, lineId: line.id, tags: ["medical"], memo: "" },
      { date: `${monthKey}-03`, payee: "Corner Market", amount: 52.4, lineId: line.id, tags: [], memo: "" },
      { date: `${monthKey}-04`, payee: "Power Co", amount: 90, lineId: line.id, tags: [], memo: "" }
    ];
    return state;
  };
  const user = { id: "u1", name: "Sam Sample", email: "sam@example.com" };
  const privateData = () => ({ plans: { tasks: [], goals: [] }, journal: { entries: [] }, notes: [] });
  const noop = () => {};
  const save = async () => {};
  const common = () => ({ state: sampleState(), user, onSave: save, onBack: noop });
  const CASES = {
    Home: () => ({ ...common(), privateData: privateData(), onSavePlans: save, onGoTab: noop, onOpenPaychecks: noop, onOpenBills: noop, onOpenWealth: noop }),
    Budget: () => ({ ...common(), members: [{ name: "Sam Sample", email: "sam@example.com" }], onOpenPaychecks: noop }),
    Calendar: () => ({ ...common(), access: null }),
    Meals: () => ({ ...common(), onOpenRecipes: noop }),
    Notes: () => common(),
    Reports: () => common(),
    Wealth: () => common(),
    Paychecks: () => common(),
    Bills: () => ({ ...common(), onOpenBudget: noop }),
    ForecastScreen: () => common(),
    Decisions: () => common(),
    BankStream: () => common(),
    SharedExpenses: () => common(),
    Recipes: () => common(),
    SharingScreen: () => ({ ...common(), access: null, onRefreshAccess: save }),
    InvestmentsScreen: () => common(),
    HelpScreen: () => common(),
    Journal: () => ({ privateData: privateData(), state: sampleState(), viewerEmail: user.email, onSave: save }),
    Plan: () => ({ privateData: privateData(), onSave: save, sinkingFundNames: [] }),
    TaxSheetCard: () => ({ state: sampleState(), year: today.getFullYear(), onSave: save }),
    ProfileScreen: () => ({ user, onUserChange: noop, plans: privateData().plans, onSavePlans: save, themeMode: "system", onThemeChange: noop, appLockOn: false, onAppLockChange: noop, onBack: noop }),
    LockScreen: () => ({ visible: true, onUnlock: noop, onSignOut: save })
  };

  // The renderer's own notices (deprecation, "not wrapped in act" for effects that finish after a test) are not screen problems: keep the output readable.
  const quiet = (original) => (...args) => { if (!/not wrapped in act|react-test-renderer is deprecated/i.test(args.map(String).join(" "))) original(...args); };
  console.error = quiet(console.error);
  const flush = async () => { for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
  for (const [name, makeProps] of Object.entries(CASES)) {
    test(`${name} draws with sample data`, async (t) => {
      const Component = screens[name];
      assert.equal(typeof Component, "function", `${name} is exported from App.tsx`);
      const errors = [];
      const original = console.error;
      console.error = (...args) => { errors.push(args.map(String).join(" ")); if (process.env.SMOKE_STACK) process.stderr.write(`${args.map(String).join(" | ")}\n`); };
      let renderer;
      try {
        await TestRenderer.act(async () => { renderer = TestRenderer.create(React.createElement(Component, makeProps())); await flush(); });
        assert.ok(renderer.toJSON(), `${name} drew something`);
        await TestRenderer.act(async () => { renderer.update(React.createElement(Component, makeProps())); await flush(); }); // a second draw: effects that set state, repeated hooks
        renderer.unmount();
      } finally { console.error = original; }
      const real = errors.filter((line) => !/not wrapped in act|IS_REACT_ACT_ENVIRONMENT|react-test-renderer is deprecated/i.test(line));
      assert.deepEqual(real, [], `${name} logged React errors`);
    });
  }

  test("the Tax sheet card, Flow card and foldable Calendar cards are on screen", async () => {
    const find = async (name, text) => {
      let renderer;
      const props = CASES[name]();
      await TestRenderer.act(async () => { renderer = TestRenderer.create(React.createElement(screens[name], props)); await flush(); });
      const json = JSON.stringify(renderer.toJSON());
      renderer.unmount();
      return json.includes(text);
    };
    assert.ok(await find("Budget", "Where this month's income is allocated"));
    assert.ok(await find("Calendar", "Chore rotation") && await find("Calendar", "Export and import"));
    assert.ok(await find("TaxSheetCard", "Tax sheet for"));
    assert.ok(await find("Budget", "Collapse all categories"), "Budget can fold its categories");
    assert.ok(await find("ProfileScreen", "Page layout"), "Profile offers Simple / Full page layout");
  });

  test("Home shows the Tagged for you card when a charge was tagged automatically", async () => {
    const props = CASES.Home();
    const day = `${monthKey}-${String(today.getDate()).padStart(2, "0")}`;
    props.state.transactions.unshift({ date: day, payee: "CVS Pharmacy", amount: 14, lineId: props.state.budget.categories[0].lines[0].id, tags: ["medical"], memo: "", autoTax: { tags: ["medical"], at: day } });
    let renderer;
    await TestRenderer.act(async () => { renderer = TestRenderer.create(React.createElement(screens.Home, props)); await flush(); });
    const json = JSON.stringify(renderer.toJSON());
    renderer.unmount();
    assert.ok(json.includes("Tagged for you") && json.includes("CVS Pharmacy"));
  });
}
