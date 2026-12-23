import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { hasRouteEndpoints, matchesRouteBlock } = await load("components/routes/routeFilters");

test("either first character shows routes until both filters are cleared", () => {
  for (const empty of [null, "", "   "]) {
    assert.equal(hasRouteEndpoints(empty, empty), false);
    assert.equal(hasRouteEndpoints(empty, "B"), true);
    assert.equal(hasRouteEndpoints("A", empty), true);
    assert.equal(hasRouteEndpoints("A1", empty, true), false);
  }
  assert.equal(hasRouteEndpoints("A1", "B1"), true);
  assert.equal(hasRouteEndpoints("", "B", true), true);
});

test("typing matches partial names while selected blocks use exact IDs", () => {
  const block = { id: 10, name: "A10" };
  assert.equal(matchesRouteBlock(block, null, " a "), true);
  assert.equal(matchesRouteBlock(block, null, ""), true);
  assert.equal(matchesRouteBlock(block, null, "B"), false);
  assert.equal(matchesRouteBlock(block, "1", "A1"), false);
  assert.equal(matchesRouteBlock(block, "10", "A10"), true);
});
