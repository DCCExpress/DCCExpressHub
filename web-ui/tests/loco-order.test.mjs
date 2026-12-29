import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./editor-test-runtime.mjs";

const { moveLoco, dropIndex, rowOffset } = await load("components/loco-dialog/locoOrder");

test("moving a locomotive preserves edited objects, inactive entries and the saved list", () => {
  const locos = [{ id: "a" }, { id: "b", active: false }, { id: "c", notes: "draft" }];
  const moved = moveLoco(locos, "c", 0);
  assert.deepEqual(moved.map(l => l.id), ["c", "a", "b"]);
  assert.equal(moved[0], locos[2]);
  assert.equal(moved[2], locos[1]);
  assert.deepEqual(moveLoco(moved, "c", 2), locos);
  assert.deepEqual(locos.map(l => l.id), ["a", "b", "c"]);
  assert.equal(moveLoco(locos, "b", 1), locos);
  assert.equal(moveLoco(locos, "missing", 0), locos);
  assert.equal(moveLoco(locos, "a", -1), locos);
  assert.equal(moveLoco(locos, "c", locos.length), locos);
});

test("insertion opens exactly one card-sized gap in either direction, including wrapped labels", () => {
  const rows = [{ top: 0, height: 110 }, { top: 120, height: 132 },
    { top: 262, height: 110 }, { top: 382, height: 155 }];
  for (const from of rows.keys()) {
    for (const to of rows.keys()) {
      const order = [...rows.keys()];
      order.splice(from, 1);
      order.splice(to, 0, from);
      let top = 0;
      for (const index of order) {
        assert.equal(rows[index].top + rowOffset(rows, from, to, index), top);
        top += rows[index].height + 10;
      }
    }
  }
  assert.equal(dropIndex(rows, 1, -2), 0);
  assert.equal(dropIndex(rows, 0, 185), 0);
  assert.equal(dropIndex(rows, 0, 187), 1);
  assert.equal(dropIndex(rows, 0, 550), 3);
  assert.equal(dropIndex(rows, 3, 315), 2);
  assert.equal(dropIndex(rows, 3, 319), 3);
});
