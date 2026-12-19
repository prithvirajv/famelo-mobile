import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");

test("a Budget category folds when its name is tapped, not only its arrow", () => {
  assert.match(app, /accessibilityLabel=\{`\$\{folded\.includes\(category\.name\) \? "Show" : "Hide"\} the subcategories of \$\{category\.name\}`\} style=\{\{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40 \}\} onPress=\{\(\) => toggleFold\(category\.name\)\}/);
});

test("a folded note opens when its title or summary is tapped; an open note's title still edits", () => {
  assert.match(app, /inTrash \? undefined : folded \? setFoldedNotesSaved\(foldedNotes\.filter\(\(id\) => id !== note\.id\)\) : startEdit\(note\)/);
  assert.match(app, /accessibilityLabel=\{`Show \$\{note\.title \|\| "this note"\}`\}/);
});

test("the page cards already fold from their whole header", () => {
  assert.match(app, /style=\{styles\.row\} onPress=\{toggle\}>\s*<View style=\{styles\.rowCopy\}>\s*<Text style=\{styles\.label\}>\{label\}/);
});
