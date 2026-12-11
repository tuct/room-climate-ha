// The panel's binary history: a step with any time "on" in it is on.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = readFileSync(new URL("../custom_components/room_climate/frontend/room-climate-panel.js", import.meta.url), "utf8");
const body = src.slice(src.indexOf("const binaryHistory ="), src.indexOf("// the room chart's strips"));
const binaryHistory = new Function(`${body}; return binaryHistory;`)();

test("a door open for a minute still shows in its step; unavailable is a gap", () => {
  const step = 300e3;
  const rows = [
    { s: "off", lu: 0 },
    { s: "on", lu: 360 }, // 6 min, in the second step
    { s: "off", lu: 420 },
    { s: "unavailable", lu: 1200 }, // 20 min
    { s: "off", lu: 1800 },
  ];
  assert.deepEqual(binaryHistory(rows, 0, 2100e3, step), [
    [0, "off"], [300e3, "on"], [600e3, "off"], [900e3, "off"], [1800e3, "off"], [2100e3, "off"],
  ]);
});
