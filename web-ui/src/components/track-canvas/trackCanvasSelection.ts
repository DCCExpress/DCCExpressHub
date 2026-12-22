
import type { BaseElement } from "../../models/editor/core/BaseElement";
import type { LayoutView } from "../../models/editor/core/LayoutView";
import type { SelectionRect, SelectionState } from "./TrackCanvas.types";

export function normalizeSelectionRect(rect: SelectionRect) {
  return {
    left: Math.min(rect.startGridX, rect.endGridX),
    right: Math.max(rect.startGridX, rect.endGridX),
    top: Math.min(rect.startGridY, rect.endGridY),
    bottom: Math.max(rect.startGridY, rect.endGridY),
  };
}

export function getSelectionRect(selection: SelectionState): SelectionRect | null {
  if (!selection.isSelecting) return null;

  return {
    startGridX: selection.startGridX,
    startGridY: selection.startGridY,
    endGridX: selection.endGridX,
    endGridY: selection.endGridY,
  };
}

export function getAllLayoutElements(layout: LayoutView): BaseElement[] {
  return [
    ...layout.track.elements,
    ...layout.sensors.elements,
    ...layout.signals.elements,
    ...layout.blocks.elements,
    ...layout.buildings.elements,
    ...layout.labels.elements,
    ...layout.buttons.elements,
  ];
}

export function applySelectionRect(
  layout: LayoutView,
  rect: SelectionRect,
  additive = false,
  showBuildings = true,
  showEconomyCards = true,
  showLabels = true
): BaseElement[] {
  const visible = (element: BaseElement, layerId: string) =>
    layerId === "labels" ? showLabels :
    element.type === "industry" ? showEconomyCards : showBuildings || layerId !== "buildings";
  const normalized = normalizeSelectionRect(rect);
  const all = getAllLayoutElements(layout);

  if (!additive) {
    layout.unselectAll();
  }

  const selected = all.filter(element => {
    const layer = layout.findLayerOfElement(element);
    if (!layer?.visible || !element.visible || !visible(element, layer.id)) return false;
    const bounds = element.getBounds();
    const left = bounds.x;
    const right = bounds.x + bounds.width - 1;
    const top = bounds.y;
    const bottom = bounds.y + bounds.height - 1;

    return left <= normalized.right &&
      right >= normalized.left &&
      top <= normalized.bottom &&
      bottom >= normalized.top;
  });

  for (const element of selected) {
    element.selected = true;
  }

  return all.filter(element => {
    const layer = layout.findLayerOfElement(element);
    return element.selected && element.visible && layer?.visible === true &&
      visible(element, layer.id);
  });
}
