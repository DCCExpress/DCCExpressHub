import { TrackTurnoutDoubleSingleElement } from "../../models/editor/elements/TrackTurnoutDoubleSingleElement";
import {
  getDirection,
  getDirectionXy,
} from "../helpers.js";
import {
  Point,
} from "../Rect.js";
import {
  ELEMENT_TYPES,
} from "../layout/elementTypes.js";
import type {
  LayoutElementId,
  RotationStepDto,
  SerializedLayoutDto,
  SerializedLayoutElementDto,
} from "../layout/layoutDto.js";
import {
  INVALID_LAYOUT_ELEMENT_ID,
} from "../layout/layoutDto.js";
import {
  migrateSerializedLayoutIds,
} from "../layout/layoutIdMigration.js";

import {
  BaseElement,
} from "../../models/editor/core/BaseElement";
import {
  TrackElement,
  type TravelDirection,
} from "../../models/editor/core/TrackElement";

import { TrackBridgeElement } from "../../models/editor/elements/TrackBridgeElement";
import { TrackStraightElement } from "../../models/editor/elements/TrackStraightElement";
import { TrackLevelCrossingElement } from "../../models/editor/elements/TrackLevelCrossingElement";
import { TrackDirectionElement } from "../../models/editor/elements/TrackDirectionElement";
import { TrackEndElement } from "../../models/editor/elements/TrackEndElement";
import { TrackCornerElement } from "../../models/editor/elements/TrackCornerElement";
import { TrackCurveElement } from "../../models/editor/elements/TrackCurveElement";
import { TrackCrossingElement } from "../../models/editor/elements/TrackCrossingElement";
import { TrackTurnoutLeftElement } from "../../models/editor/elements/TrackTurnoutLeftElement";
import { TrackTurnoutRightElement } from "../../models/editor/elements/TrackTurnoutRightElement";
import { TrackTurnoutTwoWayElement } from "../../models/editor/elements/TrackTurnoutTwoWayElement";
import { TrackTurnoutThreeWayElement } from "../../models/editor/elements/TrackTurnoutThreeWayElement";
import TrackTurnoutDoubleElement from "../../models/editor/elements/TrackTurnoutDoubleElement";
import { BlockElement } from "../../models/editor/elements/BlockElement";
import { TrackSensorElement } from "../../models/editor/elements/TrackSensorElement";
import { TrackSignalElement } from "../../models/editor/elements/TrackSignalElement";

export type {
  SerializedLayoutDto,
  SerializedLayoutElementDto,
  SerializedLayoutLayerDto,
} from "../layout/layoutDto.js";

export type {
  TravelDirection,
} from "../../models/editor/core/TrackElement";

export {
  TrackStraightElement as TopologyStraightElement,
  TrackLevelCrossingElement as TopologyLevelCrossingElement,
  TrackDirectionElement as TopologyDirectionElement,
  TrackEndElement as TopologyEndElement,
  TrackCornerElement as TopologyCornerElement,
  TrackCurveElement as TopologyCurveElement,
  TrackCrossingElement as TopologyCrossingElement,
  TrackTurnoutLeftElement as TopologyTurnoutLeftElement,
  TrackTurnoutRightElement as TopologyTurnoutRightElement,
  TrackTurnoutTwoWayElement as TopologyTurnoutTwoWayElement,
  TrackTurnoutThreeWayElement as TopologyTurnoutThreeWayElement,
  TrackTurnoutDoubleElement as TopologyTurnoutDoubleElement,
  BlockElement as TopologyBlockElement,
  TrackSensorElement as TopologySensorElement,
  TrackSignalElement as TopologySignalElement,
};

export type TopologyPoint = Point;
export { getDirection };

export function getDirectionPoint(point: Point, angle: number): Point {
  return getDirectionXy(point, angle);
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" ? value : fallback;
}

function elementIdValue(value: unknown): LayoutElementId {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : INVALID_LAYOUT_ELEMENT_ID;
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function rotationStepValue(value: unknown, fallback: RotationStepDto): RotationStepDto {
  return value === 0 || value === 45 || value === 90 ? value : fallback;
}

function boolValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function applyBaseData<T extends BaseElement>(
  element: T,
  data: SerializedLayoutElementDto
): T {
  element.id = elementIdValue(data.id);
  element.name = stringValue(data.name, "element");
  element.layerName = stringValue(data.layerName, element.layerName);
  element.rotation = numberValue(data.rotation, element.rotation);
  element.rotationStep = rotationStepValue(data.rotationStep, element.rotationStep);
  element.bg = stringValue(data.bg, element.bg);
  element.fg = stringValue(data.fg, element.fg);
  element.trackName = stringValue(data.trackName, "");
  return element;
}

function applyTrackData<T extends TrackElement>(
  element: T,
  data: SerializedLayoutElementDto
): T {
  applyBaseData(element, data);
  element.address = numberValue(data.address, element.address);
  element.length = numberValue(data.length, element.length);
  return element;
}

function createStraightElement(data: SerializedLayoutElementDto): TrackStraightElement {
  return applyTrackData(new TrackStraightElement(numberValue(data.x, 0), numberValue(data.y, 0)), data);
}

function createLevelCrossingElement(data: SerializedLayoutElementDto): TrackLevelCrossingElement {
  const element = applyTrackData(
    new TrackLevelCrossingElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.barrierType = stringValue(data.barrierType, element.barrierType) as typeof element.barrierType;
  element.barrierClosed = boolValue(data.barrierClosed, element.barrierClosed);
  element.lightsEnabled = boolValue(data.lightsEnabled, element.lightsEnabled);
  element.roadColor = stringValue(data.roadColor, element.roadColor);
  element.basicAccessoryAddress = numberValue(data.basicAccessoryAddress, element.basicAccessoryAddress);
  element.basicAccessoryClosedValue = boolValue(data.basicAccessoryClosedValue, element.basicAccessoryClosedValue);
  return element;
}

function createDirectionElement(data: SerializedLayoutElementDto): TrackDirectionElement {
  return applyTrackData(new TrackDirectionElement(numberValue(data.x, 0), numberValue(data.y, 0)), data);
}
function createEndElement(data: SerializedLayoutElementDto): TrackEndElement {
  return applyTrackData(new TrackEndElement(numberValue(data.x, 0), numberValue(data.y, 0)), data);
}
function createCornerElement(data: SerializedLayoutElementDto): TrackCornerElement {
  return applyTrackData(new TrackCornerElement(numberValue(data.x, 0), numberValue(data.y, 0)), data);
}
function createCurveElement(data: SerializedLayoutElementDto): TrackCurveElement {
  return applyTrackData(new TrackCurveElement(numberValue(data.x, 0), numberValue(data.y, 0)), data);
}
function createCrossingElement(data: SerializedLayoutElementDto): TrackCrossingElement {
  return applyTrackData(new TrackCrossingElement(numberValue(data.x, 0), numberValue(data.y, 0)), data);
}

function createTurnoutLeftElement(data: SerializedLayoutElementDto): TrackTurnoutLeftElement {
  const element = applyTrackData(
    new TrackTurnoutLeftElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.turnoutAddress = numberValue(data.turnoutAddress, element.turnoutAddress);
  element.turnoutClosedValue = boolValue(data.turnoutClosedValue, element.turnoutClosedValue);
  if (data.outputMode === "vpin" || data.outputMode === "accessory" || data.outputMode === "extended" || data.outputMode === "dccex-turnout") element.outputMode = data.outputMode;
  return element;
}

function createTurnoutRightElement(data: SerializedLayoutElementDto): TrackTurnoutRightElement {
  const element = applyTrackData(
    new TrackTurnoutRightElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.turnoutAddress = numberValue(data.turnoutAddress, element.turnoutAddress);
  element.turnoutClosedValue = boolValue(data.turnoutClosedValue, element.turnoutClosedValue);
  if (data.outputMode === "vpin" || data.outputMode === "accessory" || data.outputMode === "extended" || data.outputMode === "dccex-turnout") element.outputMode = data.outputMode;
  return element;
}

function createTurnoutTwoWayElement(data: SerializedLayoutElementDto): TrackTurnoutTwoWayElement {
  const element = applyTrackData(
    new TrackTurnoutTwoWayElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.turnoutAddress = numberValue(data.turnoutAddress, element.turnoutAddress);
  element.turnoutClosedValue = boolValue(data.turnoutClosedValue, element.turnoutClosedValue);
  if (data.outputMode === "vpin" || data.outputMode === "accessory" || data.outputMode === "extended" || data.outputMode === "dccex-turnout") element.outputMode = data.outputMode;
  return element;
}

function createTurnoutThreeWayElement(data: SerializedLayoutElementDto): TrackTurnoutThreeWayElement {
  const element = applyTrackData(
    new TrackTurnoutThreeWayElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.turnout1Address = numberValue(data.turnout1Address, element.turnout1Address);
  element.turnout2Address = numberValue(data.turnout2Address, element.turnout2Address);
  element.turnout1ClosedValue = boolValue(data.turnout1ClosedValue, element.turnout1ClosedValue);
  element.turnout2ClosedValue = boolValue(data.turnout2ClosedValue, element.turnout2ClosedValue);
  if (data.outputMode === "vpin" || data.outputMode === "accessory" || data.outputMode === "dccex-turnout") element.outputMode = data.outputMode;
  return element;
}

function createTurnoutDoubleElement(data: SerializedLayoutElementDto): TrackTurnoutDoubleElement {
  const element = applyTrackData(
    new TrackTurnoutDoubleElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.turnout1Address = numberValue(data.turnout1Address, element.turnout1Address);
  element.turnout2Address = numberValue(data.turnout2Address, element.turnout2Address);
  element.turnout1ClosedValue = boolValue(data.turnout1ClosedValue, element.turnout1ClosedValue);
  element.turnout2ClosedValue = boolValue(data.turnout2ClosedValue, element.turnout2ClosedValue);
  if (data.outputMode === "vpin" || data.outputMode === "accessory" || data.outputMode === "extended" || data.outputMode === "dccex-turnout") element.outputMode = data.outputMode;
  return element;
}

function createBlockElement(data: SerializedLayoutElementDto): BlockElement {
  const element = applyTrackData(
    new BlockElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.sensorAddress = numberValue(data.sensorAddress, element.sensorAddress);
  element.locoAddress = numberValue(data.locoAddress, element.locoAddress);
  element.blockType = stringValue(data.blockType, element.blockType) as typeof element.blockType;
  return element;
}

function createSensorElement(data: SerializedLayoutElementDto): TrackSensorElement {
  const element = applyTrackData(
    new TrackSensorElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.radius = numberValue(data.radius, element.radius);
  element.colorOn = stringValue(data.colorOn, element.colorOn);
  element.colorOff = stringValue(data.colorOff, element.colorOff);
  element.kind = numberValue(data.kind, element.kind) as typeof element.kind;
  return element;
}

function createSignalElement(data: SerializedLayoutElementDto): TrackSignalElement {
  const element = applyTrackData(
    new TrackSignalElement(numberValue(data.x, 0), numberValue(data.y, 0)),
    data
  );
  element.aspect = numberValue(data.aspect, element.aspect);
  element.addressLength = numberValue(data.addressLength, element.addressLength);
  element.dispalyAsSingleLamp = boolValue(data.dispalyAsSingleLamp, element.dispalyAsSingleLamp);
  element.valueGreen = numberValue(data.valueGreen, element.valueGreen);
  element.valueRed = numberValue(data.valueRed, element.valueRed);
  element.valueYellow = numberValue(data.valueYellow, element.valueYellow);
  element.valueWhite = numberValue(data.valueWhite, element.valueWhite);
  return element;
}

export type TopologyTurnoutElement =
  | TrackTurnoutLeftElement
  | TrackTurnoutRightElement
  | TrackTurnoutTwoWayElement
  | TrackTurnoutThreeWayElement
  | TrackTurnoutDoubleSingleElement
  | TrackTurnoutDoubleElement;

export type TopologyTrackElement =
  | TrackStraightElement
  | TrackBridgeElement
  | TrackLevelCrossingElement
  | TrackDirectionElement
  | TrackEndElement
  | TrackCornerElement
  | TrackCurveElement
  | TrackCrossingElement
  | TopologyTurnoutElement;

export type RailwayTopologyElement =
  | TopologyTrackElement
  | BlockElement
  | TrackSensorElement
  | TrackSignalElement;

export function isTopologyTurnoutElement(
  element: RailwayTopologyElement | undefined | null
): element is TopologyTurnoutElement {
  return (
    element instanceof TrackTurnoutLeftElement ||
    element instanceof TrackTurnoutRightElement ||
    element instanceof TrackTurnoutTwoWayElement ||
    element instanceof TrackTurnoutThreeWayElement ||
    element instanceof TrackTurnoutDoubleSingleElement ||
    element instanceof TrackTurnoutDoubleElement
  );
}

export class RailwayTopologyLayout {
  constructor(private readonly elements: RailwayTopologyElement[]) {}

  getAllElements(): RailwayTopologyElement[] { return this.elements; }

  getPhysicalTrackElements(): TopologyTrackElement[] {
    return this.elements.filter(
      (element): element is TopologyTrackElement =>
        element instanceof TrackStraightElement ||
        element instanceof TrackBridgeElement ||
        element instanceof TrackLevelCrossingElement ||
        element instanceof TrackDirectionElement ||
        element instanceof TrackEndElement ||
        element instanceof TrackCornerElement ||
        element instanceof TrackCurveElement ||
        element instanceof TrackCrossingElement ||
        isTopologyTurnoutElement(element)
    );
  }

  getTurnouts(): TopologyTurnoutElement[] { return this.elements.filter(isTopologyTurnoutElement); }
  getBlocks(): BlockElement[] { return this.elements.filter((element): element is BlockElement => element instanceof BlockElement); }
  getSensors(): TrackSensorElement[] { return this.elements.filter((element): element is TrackSensorElement => element instanceof TrackSensorElement); }
  getSignals(): TrackSignalElement[] { return this.elements.filter((element): element is TrackSignalElement => element instanceof TrackSignalElement); }
  getDirectionElements(): TrackDirectionElement[] { return this.elements.filter((element): element is TrackDirectionElement => element instanceof TrackDirectionElement); }

  getPhysicalTrackAt(point: Point, from?: Point): TopologyTrackElement | undefined {
    return this.getPhysicalTrackElements().find(element =>
      element.x === point.x && element.y === point.y &&
      (!from || (isTopologyTurnoutElement(element)
        // Topology includes every physical port, independent of live position.
        // RouteGraphBuilder applies the required turnout state to each edge.
        ? Object.values(element.getConnections())
        : element.getNeighborPointPairs().flat()
      ).some(endpoint => endpoint.x === from.x && endpoint.y === from.y))
    );
  }

  getElementById(id: LayoutElementId): RailwayTopologyElement | undefined {
    return this.elements.find(element => element.id === id);
  }
}

export function buildRailwayTopologyFromLayout(
  layout: SerializedLayoutDto | null | undefined
): RailwayTopologyLayout {
  if (!layout?.layers || !Array.isArray(layout.layers)) {
    return new RailwayTopologyLayout([]);
  }

  const migrated = migrateSerializedLayoutIds(layout).layout;
  const elements: RailwayTopologyElement[] = [];

  for (const layer of migrated.layers ?? []) {
    for (const data of layer.elements ?? []) {
      const element = createTopologyElement(data);
      if (element) elements.push(element);
    }
  }

  return new RailwayTopologyLayout(elements);
}

function createTopologyElement(data: SerializedLayoutElementDto): RailwayTopologyElement | null {
  switch (data.type) {
    case ELEMENT_TYPES.TRACK_STRAIGHT: return createStraightElement(data);
    case ELEMENT_TYPES.TRACK_BRIDGE: return applyTrackData(new TrackBridgeElement(numberValue(data.x, 0), numberValue(data.y, 0)), data);
    case ELEMENT_TYPES.TRACK_LEVEL_CROSSING: return createLevelCrossingElement(data);
    case ELEMENT_TYPES.TRACK_DIRECTION: return createDirectionElement(data);
    case ELEMENT_TYPES.TRACK_END: return createEndElement(data);
    case ELEMENT_TYPES.TRACK_CORNER: return createCornerElement(data);
    case ELEMENT_TYPES.TRACK_CURVE: return createCurveElement(data);
    case ELEMENT_TYPES.TRACK_CROSSING: return createCrossingElement(data);
    case ELEMENT_TYPES.TRACK_TURNOUT_LEFT: return createTurnoutLeftElement(data);
    case ELEMENT_TYPES.TRACK_TURNOUT_RIGHT: return createTurnoutRightElement(data);
    case ELEMENT_TYPES.TRACK_TURNOUT_TWO_WAY: return createTurnoutTwoWayElement(data);
    case ELEMENT_TYPES.TRACK_TURNOUT_THREE_WAY: return createTurnoutThreeWayElement(data);
    case ELEMENT_TYPES.TRACK_TURNOUT_DOUBLE_SINGLE: {
      const element = applyTrackData(new TrackTurnoutDoubleSingleElement(numberValue(data.x, 0), numberValue(data.y, 0)), data);
      element.turnoutAddress = numberValue(data.turnoutAddress, 0);
      return element;
    }
    case ELEMENT_TYPES.TRACK_TURNOUT_DOUBLE: return createTurnoutDoubleElement(data);
    case ELEMENT_TYPES.TRACK_BLOCK: return createBlockElement(data);
    case ELEMENT_TYPES.TRACK_SENSOR: return createSensorElement(data);
    case ELEMENT_TYPES.TRACK_SIGNAL:
    case "tracksignal2":
      return createSignalElement(data);
    default:
      return null;
  }
}
