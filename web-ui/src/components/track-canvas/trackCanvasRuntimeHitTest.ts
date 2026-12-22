import type { BaseElement } from "../../models/editor/core/BaseElement";
import type { LayoutView } from "../../models/editor/core/LayoutView";
import { BlockElement } from "../../models/editor/elements/BlockElement";
import { IndustryElement } from "../../models/editor/elements/IndustryElement";
import { LabelElement } from "../../models/editor/elements/LabelElement";

/** Labels are visual decorations in runtime mode, never interaction targets.
 * Block artwork must also win over overlapping track and other layers.
 * Editor mode deliberately keeps the regular layout hit-test unchanged.
 */
export function getTrackCanvasHitElement(
  layout: LayoutView,
  x: number,
  y: number,
  editMode: boolean,
  showBuildings = true,
  showEconomyCards = true,
  showLabels = true,
): BaseElement | null {
  // Hidden layers must never participate in canvas hit-testing.
  const visibleElements = layout.getAllVisibleElements().filter(element =>
    element.visible && (showLabels || !(element instanceof LabelElement)) &&
    (element instanceof IndustryElement ? showEconomyCards : showBuildings || layout.findLayerOfElement(element)?.id !== "buildings")
  );

  if (editMode) {
    // Button artwork is commonly placed over track. Prefer its selectable layer
    // instead of letting the track layer intercept editor dragging.
    const button = layout.buttons.visible
      ? [...layout.buttons.elements].reverse().find(element =>
          element.visible && element.hitTest(x, y))
      : undefined;
    const label = visibleElements.find(element => element instanceof LabelElement && element.hitTest(x, y));
    return button ?? label ?? visibleElements.find(element => element.hitTest(x, y)) ?? null;
  }

  const block = layout.blocks.visible && layout.blocks.elements.find(
    element => element instanceof BlockElement &&
      element.visible && element.hitTest(x, y),
  );
  if (block) return block;
  const industry = visibleElements.find(element => element instanceof IndustryElement && element.hitTest(x, y));
  if (industry) return industry;

  return visibleElements.find(
    element => !(element instanceof LabelElement) && element.hitTest(x, y),
  ) ?? null;
}
