import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { hasRouteEndpoints } = await load("components/routes/routeFilters");

test("route list requires both endpoints, including after clearing a filter", () => {
  for (const empty of [null, "", "   "]) {
    assert.equal(hasRouteEndpoints(empty, "B1"), false);
    assert.equal(hasRouteEndpoints("A1", empty), false);
    assert.equal(hasRouteEndpoints("", empty, true), false);
  }
  assert.equal(hasRouteEndpoints("A1", "B1"), true);
  assert.equal(hasRouteEndpoints("", "B1", true), true);
});
