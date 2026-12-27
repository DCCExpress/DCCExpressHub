import type { RouteTurnoutElement } from "../../models/editor/core/LayoutView";
import type { LayoutAddressWarning } from "@/services/layoutIntegrity";
import type {
  Dispatch,
  SetStateAction,
} from "react";

import type {
  Loco,
} from "@domain/types";

import type {
  LayoutElementId,
} from "@domain/layout/layoutDto";

import type {
  BaseElement,
} from "../../models/editor/core/BaseElement";

import type {
  LayoutView,
} from "../../models/editor/core/LayoutView";

import type {
  AudioListButtonElement,
} from "../../models/editor/elements/AudioListButtonElement";

import type {
  TrackSignalElement,
} from "../../models/editor/elements/TrackSignalElement";

import type TrackTurnoutDoubleElement from "../../models/editor/elements/TrackTurnoutDoubleElement";

import type {
  TrackTurnoutThreeWayElement,
} from "../../models/editor/elements/TrackTurnoutThreeWayElement";

import type {
  EditorTool,
} from "../../models/editor/types/EditorTypes";

import type {
  SignalAspectPreviews,
} from "./trackCanvasSignalAspect";

export type TrackCanvasProps = {
  addressWarnings?: LayoutAddressWarning[];
  editMode?: boolean;
  onTransfer?: ((blockId: number, address: number) => void) | undefined;
  onIndustryClick?: (id: number) => void;
  onBlockSelectionChange?: (active: boolean) => void;
  cancelBlockSelectionCounter?: number;
  emergencyStopActive?: boolean;
  tool: EditorTool;
  onToolChange?: Dispatch<SetStateAction<EditorTool>>;
  layout: LayoutView;
  onLayoutChange: Dispatch<SetStateAction<LayoutView>>;
  onBeforeLayoutChange?: () => void;
  selectedElement: BaseElement | null;
  onSelectedElementChange: (element: BaseElement | null) => void;
  invalidateCounter: number;
  onInvalidate: () => void;
  fitCounter: number;
  centerCounter?: number;
  viewStorageKey?: string;
  turnoutSelectionMode: boolean;
  setBusy?: (busy: boolean, text?: string) => void;
  locos: Loco[];
};

export type ViewState = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

export type PanState = {
  isPanning: boolean;
  lastX: number;
  lastY: number;
};

export type DragState = {
  isDraggingElement: boolean;
  elementId: LayoutElementId | null;
  startMouseGridX: number;
  startMouseGridY: number;
  startElementX: number;
  startElementY: number;
  draggedElements: Array<{
    id: LayoutElementId;
    startX: number;
    startY: number;
  }>;
};

export type PointerPanState = {
  activePointerId: number | null;
  isTouchPanning: boolean;
};

export type TouchPoint = {
  x: number;
  y: number;
};

export type PinchState = {
  isPinching: boolean;
  pointer1Id: number | null;
  pointer2Id: number | null;
  startDistance: number;
  startScale: number;
  worldCenterX: number;
  worldCenterY: number;
};

export type CanvasSize = {
  width: number;
  height: number;
};

export type SelectionRect = {
  startGridX: number;
  startGridY: number;
  endGridX: number;
  endGridY: number;
};

export type SelectionState = {
  isSelecting: boolean;
  additive: boolean;
  startGridX: number;
  startGridY: number;
  endGridX: number;
  endGridY: number;
};

/** Legacy name kept because it is exported from this shared file. */
export type SignalAspectValue = number;

export type SignalAspectPopoverState = {
  opened: boolean;
  x: number;
  y: number;
  signal: TrackSignalElement | null;
  previews: SignalAspectPreviews | null;
};

export type DoubleTurnoutPopoverState = {
  opened: boolean;
  x: number;
  y: number;
  turnout:
    | TrackTurnoutDoubleElement
    | RouteTurnoutElement | TrackTurnoutThreeWayElement
    | null;
};

export type AudioListPopoverState = {
  opened: boolean;
  x: number;
  y: number;
  audioListButton: AudioListButtonElement | null;
};
