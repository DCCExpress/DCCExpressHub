import { TrackTurnoutDoubleSingleElement } from "../elements/TrackTurnoutDoubleSingleElement";
import { normalizeStationRoutes, type StationRouteDefinition } from "@/domain/layout/stationRoutes";
import type {
  Loco,
} from "@domain/types";
import {
  showWarningMessage,
} from "../../../helpers";
import i18n from "../../../i18n";
import {
  BlockElement,
} from "../elements/BlockElement";
import {
  RouteButtonElement,
} from "../elements/RouteButtonElement";
import {
  TrackTurnoutLeftElement,
} from "../elements/TrackTurnoutLeftElement";
import {
  TrackTurnoutRightElement,
} from "../elements/TrackTurnoutRightElement";
import {
  TrackTurnoutTwoWayElement,
} from "../elements/TrackTurnoutTwoWayElement";
import TrackTurnoutDoubleElement from "../elements/TrackTurnoutDoubleElement";
import {
  TrackTurnoutThreeWayElement,
} from "../elements/TrackTurnoutThreeWayElement";
import type {
  DrawOptions,
} from "../types/EditorTypes";
import {
  BaseElement,
} from "./BaseElement";
import {
  ElementFactory,
} from "./ElementFactory";
import type {
  Graph,
} from "@domain/railway/graph";
import type {
  RouteGraphTrackRuntimeDto,
} from "@domain/railway/routeGraphDto";
import {
  Layout as CommonLayout,
} from "@domain/layout/model/Layout";
import {
  TrackElement,
  TrackColors,
} from "./TrackElement";
import type {
  NeighborPointPair,
} from "./BaseElement";
import type {
  Point,
} from "@domain/Rect";
import {
  migrateSerializedLayoutIds,
} from "@domain/layout/layoutIdMigration";
import type {
  LayoutElementDto,
  SerializedLayoutDto,
  SerializedLayoutElementDto,
} from "@domain/layout/layoutDto";
import {
  ELEMENT_TYPES,
} from "@domain/layout/elementTypes";
import {
  LayerView,
  type LayerId,
} from "./LayerView";
import { resolveRouteSecondClosed } from "../turnout/routeTurnoutState";



export type RouteTurnoutElement =
  | TrackTurnoutDoubleSingleElement
  | TrackTurnoutLeftElement
  | TrackTurnoutRightElement
  | TrackTurnoutTwoWayElement;

export function isTurnoutElement(
  element: BaseElement | null | undefined
): element is RouteTurnoutElement {
  return (
    element instanceof TrackTurnoutDoubleSingleElement ||
    element instanceof TrackTurnoutLeftElement ||
    element instanceof TrackTurnoutRightElement ||
    element instanceof TrackTurnoutTwoWayElement
  );
}

function isMultiMotorTurnout(
  element: BaseElement | null | undefined
): element is
  | TrackTurnoutDoubleElement
  | TrackTurnoutThreeWayElement {
  return (
    element instanceof TrackTurnoutDoubleElement ||
    element instanceof TrackTurnoutThreeWayElement
  );
}

function isRouteButtonTurnout(
  element: BaseElement | null | undefined
): element is
  | RouteTurnoutElement
  | TrackTurnoutDoubleElement
  | TrackTurnoutThreeWayElement {
  return (
    isTurnoutElement(element) ||
    isMultiMotorTurnout(element)
  );
}

function routeTurnoutMatches(
  turnout:
    | RouteTurnoutElement
    | TrackTurnoutDoubleElement
    | TrackTurnoutThreeWayElement,
  reference: {
    closed: boolean;
    secondClosed?: boolean;
  }
): boolean {
  if (isMultiMotorTurnout(turnout)) {
    const secondClosed = resolveRouteSecondClosed(turnout, reference);
    if (typeof secondClosed !== "boolean") {
      return false;
    }

    return (
      turnout.turnout1Closed === reference.closed &&
      turnout.turnout2Closed === secondClosed
    );
  }

  return (
    turnout.turnoutClosed === reference.closed
  );
}

type RouteStateReference = {
  closed: boolean;
  secondClosed?: boolean;
};

type RouteStateMap =
  Map<number, RouteStateReference>;

function normalizeLegacyElementType(
  element: SerializedLayoutElementDto
): SerializedLayoutElementDto {
  if (element.type === "tracksignal2") {
    return {
      ...element,
      type: ELEMENT_TYPES.TRACK_SIGNAL,
    };
  }

  return element;
}

function routeStatesMatch(
  turnoutStates: readonly {
    closed: boolean;
  }[],
  first: boolean,
  second: boolean
): boolean {
  return (
    turnoutStates.length >= 2 &&
    turnoutStates[0]!.closed === first &&
    turnoutStates[1]!.closed === second
  );
}

function getMultiMotorBits(
  element:
    | TrackTurnoutDoubleElement
    | TrackTurnoutThreeWayElement,
  routeStates?: RouteStateMap
): {
  first: boolean;
  second: boolean;
} {
  const configured =
    routeStates?.get(element.id);

  if (
    configured &&
    typeof configured.secondClosed ===
      "boolean"
  ) {
    return {
      first: configured.closed,
      second: configured.secondClosed,
    };
  }

  return {
    first: element.turnout1Closed,
    second: element.turnout2Closed,
  };
}

function getActiveConnectionPairs(
  element: TrackElement,
  routeStates?: RouteStateMap
): NeighborPointPair[] {
  if (element instanceof TrackTurnoutDoubleSingleElement) {
    const physicalClosed = routeStates?.get(element.id)?.closed ?? element.turnoutClosed;
    return element.getActiveConnectionPairs(physicalClosed === element.turnoutClosedValue);
  }

  if (
    element instanceof
    TrackTurnoutDoubleElement
  ) {
    const bits =
      getMultiMotorBits(
        element,
        routeStates
      );

    const route =
      element.getAllowedRoutes().find(
        candidate =>
          routeStatesMatch(
            candidate.turnoutStates,
            bits.first,
            bits.second
          )
      );

    if (!route) {
      return [];
    }

    const c =
      element.getConnections();

    return [[
      c[route.from],
      c[route.to],
    ]];
  }

  if (
    element instanceof
    TrackTurnoutThreeWayElement
  ) {
    const bits =
      getMultiMotorBits(
        element,
        routeStates
      );

    const route =
      element.getAllowedRoutes().find(
        candidate =>
          routeStatesMatch(
            candidate.turnoutStates,
            bits.first,
            bits.second
          )
      );

    if (!route) {
      return [];
    }

    const c =
      element.getConnections();

    return [[
      c[route.from],
      c[route.to],
    ]];
  }

  return element.getNeighborPointPairs();
}

function getExitPointsForEntry(
  element: TrackElement,
  enteredFrom: Point,
  routeStates?: RouteStateMap
): Point[] {
  const exits: Point[] = [];

  for (
    const [first, second]
    of getActiveConnectionPairs(
      element,
      routeStates
    )
  ) {
    if (first.isEqual(enteredFrom)) {
      exits.push(second);
    } else if (
      second.isEqual(enteredFrom)
    ) {
      exits.push(first);
    }
  }

  return exits;
}

function acceptsConnectionFrom(
  element: TrackElement,
  neighborCenter: Point,
  routeStates?: RouteStateMap
): boolean {
  return (
    getActiveConnectionPairs(
      element,
      routeStates
    ).some(
      ([first, second]) =>
        first.isEqual(neighborCenter) ||
        second.isEqual(neighborCenter)
    )
  );
}

export type CheckRoutesResult = {
  graph: Graph | null;
  error: string | null;
};

type ReservedPath = {
  blocks: number[];
  states: Map<number, boolean>;
};

function reservedPath(raw: unknown): ReservedPath[] {
  if (!raw || typeof raw !== "object") return [];
  const lease = raw as Record<string, unknown>;
  const blocks = Array.isArray(lease.routeBlockIds)
    ? lease.routeBlockIds : [lease.fromBlockId, lease.toBlockId];
  if (blocks.length < 2 || !blocks.every(id => Number.isInteger(id) && id > 0) ||
      !Array.isArray(lease.turnoutAddresses)) return [];
  const states = new Map<number, boolean>();
  if (Array.isArray(lease.turnoutStates)) {
    for (const state of lease.turnoutStates) {
      if (!Number.isInteger(state?.address) || typeof state.closed !== "boolean") return [];
      states.set(state.address, state.closed);
    }
  }
  // Older servers only report addresses. Never guess which branch was requested.
  if (lease.turnoutAddresses.some(address => !states.has(address))) return [];
  return [{ blocks, states }];
}

function matchesReservation(track: TrackElement, states: Map<number, boolean>): boolean {
  if (isMultiMotorTurnout(track)) {
    return states.get(track.turnout1Address) === (track.turnout1Closed === track.turnout1ClosedValue)
      && states.get(track.turnout2Address) === (track.turnout2Closed === track.turnout2ClosedValue);
  }
  return !isTurnoutElement(track) ||
    states.get(track.turnoutAddress) === (track.turnoutClosed === track.turnoutClosedValue);
}

// Resolve a future leg without changing the displayed or physical switch position.
function plannedPairs(rail: TrackElement, states: Map<number, boolean>,
  previewBranches?: ReadonlyMap<number, boolean>): NeighborPointPair[] {
  if (isMultiMotorTurnout(rail)) {
    const first = states.get(rail.turnout1Address);
    const second = states.get(rail.turnout2Address);
    if (first === undefined || second === undefined) return [];
    return getActiveConnectionPairs(rail, new Map([[rail.id, {
      closed: first === rail.turnout1ClosedValue, secondClosed: second === rail.turnout2ClosedValue,
    }]]));
  }
  if (!isTurnoutElement(rail)) return getActiveConnectionPairs(rail);
  // Only a static preview can supply a branch for an unaddressed turnout.
  // It is keyed by element ID, never by a shared address of zero.
  const closed = rail.turnoutAddress <= 0 && previewBranches
    ? previewBranches.get(rail.id) : states.get(rail.turnoutAddress);
  if (closed === undefined) return [];
  if (rail instanceof TrackTurnoutDoubleSingleElement) return rail.getActiveConnectionPairs(closed);
  const c = rail.getConnections();
  return [[c.entry, closed ? c.straight : c.div]];
}

/** Kliensoldali layout-view. */
export class LayoutView
  extends CommonLayout<BaseElement, LayerView> {
  stations: Array<{ id: string; name: string }> = [];
  stationRoutes: StationRouteDefinition[] = [];
  private reservedPaths: ReservedPath[] = [];
  private plannedPaths: ReservedPath[] = [];
  private planKey = "[]";
  private pendingBranches: { rail: TrackElement; pair: NeighborPointPair }[] = [];

  setPlannedRoutes(legs: unknown[]): boolean {
    const key = JSON.stringify(legs);
    if (this.planKey === key) return false;
    this.planKey = key;
    this.plannedPaths = legs.flatMap(leg => reservedPath({ turnoutAddresses: [], ...leg as object }));
    this.checkRoutes();
    return true;
  }
  private showReservedRoutes = true;

  setReservedRoutesVisible(visible: boolean): void {
    if (this.showReservedRoutes === visible) return;
    this.showReservedRoutes = visible;
    this.checkRoutes();
  }

  setDispatcherRoutes(leases: unknown[], routes: unknown[]): void {
    this.reservedPaths = [...leases, ...routes].flatMap(reservedPath);
    this.checkRoutes();
  }

  // Capture the rail lookup once for a static preview. Tracing itself does
  // not set route flags, operate turnouts or consult occupancy.
  createPathTracer() {
    const key = (p: { x: number; y: number }) => p.x + "," + p.y;
    const rails = new Map<string, TrackElement[]>();
    for (const rail of this.track.elements) {
      if (!(rail instanceof TrackElement)) continue;
      const cell = key(rail);
      const bucket = rails.get(cell) ?? [];
      bucket.push(rail);
      rails.set(cell, bucket);
    }
    const blocks = new Map<number, string>();
    const stops = new Set<string>();
    for (const block of this.blocks.elements) {
      if (!(block instanceof BlockElement)) continue;
      blocks.set(block.id, key(block));
      stops.add(key(block));
    }

    // Trace each direction from the block anchor. Keep the entry port at
    // crossings, stop at the very next block and only paint complete paths.
    type Step = { rail: TrackElement; index: number };
    const trace = (start: string, end: string, states: Map<number, boolean>, planned: boolean,
      previewBranches?: ReadonlyMap<number, boolean>) => {
      const pairs = (rail: TrackElement) => planned ? plannedPairs(rail, states, previewBranches) : getActiveConnectionPairs(rail);
      const paths: Step[][] = [];
      for (const source of rails.get(start) ?? []) {
        if (!planned && !matchesReservation(source, states)) continue;
        for (const [index, pair] of pairs(source).entries()) {
          for (const exit of pair) {
            const path: Step[] = [{ rail: source, index }];
            const seen = new Set<string>();
            let previous = source;
            let next = exit;
            while (true) {
              const cell = key(next);
              const visit = key(previous) + ">" + cell;
              if (seen.has(visit)) break;
              seen.add(visit);
              const options = (rails.get(cell) ?? []).flatMap(rail =>
                pairs(rail).flatMap(([a, b], index) => {
                  const out = a.isEqual(previous.pos) ? b : b.isEqual(previous.pos) ? a : null;
                  return out ? [{ rail, index, out }] : [];
                }));
              const step = options[0];
              if (!step || options.length !== 1 || (!planned && !matchesReservation(step.rail, states))) break;
              path.push(step);
              if (stops.has(cell)) {
                if (cell === end) paths.push(path);
                break;
              }
              previous = step.rail;
              next = step.out;
            }
          }
        }
      }
      return paths.length === 1 ? paths[0] : null;
    };

    return (ids: number[], states: Map<number, boolean>, planned: boolean,
      previewBranches?: ReadonlyMap<number, boolean>) => {
      const path: Step[] = [];
      for (let i = 1; i < ids.length; i++) {
        const from = blocks.get(ids[i - 1]!);
        const to = blocks.get(ids[i]!);
        const leg = from && to && trace(from, to, states, planned, previewBranches);
        if (!leg) return [];
        path.push(...leg);
      }
      return path;
    };
  }

  private highlightReservations(): void {
    const reserved = this.showReservedRoutes ? this.reservedPaths : [];
    if (!reserved.length && !this.plannedPaths.length) return;
    const trace = this.createPathTracer();
    for (const group of [this.plannedPaths, reserved]) {
      const planned = group === this.plannedPaths;
      for (const { blocks: ids, states } of group) {
        const path = trace(ids, states, planned);
        for (const { rail, index } of path) {
          if (planned) {
            if (!matchesReservation(rail, states)) {
              const pair = plannedPairs(rail, states)[index];
              if (pair) this.pendingBranches.push({ rail, pair });
            } else if (!rail.plannedConnectionIndices.includes(index)) {
              rail.plannedConnectionIndices.push(index);
            }
            continue;
          }
          rail.isRoute = true;
          if (!rail.reservedConnectionIndices.includes(index)) rail.reservedConnectionIndices.push(index);
          if (!rail.routeConnectionIndices.includes(index)) rail.routeConnectionIndices.push(index);
        }
      }
    }
  }
  constructor() {
    super(
      (id, name, options) =>
        new LayerView(id, name, options)
    );
  }

  override getElement(x: number, y: number): BaseElement | null {
    // Raised bridge is the topmost selectable rail at a shared anchor.
    const bridge = this.track.elements.find(element =>
      element.type === ELEMENT_TYPES.TRACK_BRIDGE && element.hitTest(x, y)
    );
    return bridge ?? super.getElement(x, y);
  }

  override removeElement(
    element: BaseElement
  ): void {
    const elements = this.getAllElements();

    for (const current of elements) {
      if (!(current instanceof RouteButtonElement)) {
        continue;
      }

      for (const turnout of current.routeTurnouts) {
        if (turnout.turnoutId !== element.id) {
          continue;
        }

        current.removeTurnout(element.id);

        showWarningMessage(
          current.name,
          i18n.t("editor.messages.routeTurnoutRemoved")
        );

        break;
      }
    }

    super.removeElement(element);
  }

  public getTrackElements(): TrackElement[] {
    return [
      ...this.track.elements,
      ...this.blocks.elements,
      ...this.signals.elements,
      ...this.sensors.elements,
    ].filter((element): element is TrackElement => element instanceof TrackElement);
  }

  getSelected(): BaseElement | null {
    for (const layer of [
      this.track, this.blocks, this.signals, this.sensors,
      this.buildings, this.labels, this.buttons,
    ]) {
      if (!layer.visible) continue;
      for (const element of layer.elements) {
        if (element.visible && element.selected) return element;
      }
    }
    return null;
  }

  setSelected(element: BaseElement): void {
    this.unselectAll();
    const layer = this.findLayerOfElement(element);
    if (!layer?.visible || !element.visible) return;
    element.selected = true;
  }

  unselectAll(): void {
    for (const layer of [
      this.track,
      this.blocks,
      this.signals,
      this.sensors,
      this.buildings,
      this.labels,
      this.buttons,
    ]) {
      for (const element of layer.elements) {
        element.selected = false;
      }
    }
  }

  draw(
    ctx: CanvasRenderingContext2D,
    options: DrawOptions
  ): void {
    // Render elevated bridge rails above the ordinary track.
    for (const element of this.track.elements) if (element.type !== ELEMENT_TYPES.TRACK_BRIDGE) element.draw(ctx, options);
    // Show an unset future branch as a dotted guide, leaving the active blade visible.
    for (const { rail, pair } of this.pendingBranches) {
      if (!rail.visible || rail.isTrackOccupied() || rail.isBusy || rail.isTransit || rail.reservedConnectionIndices.length) continue;
      ctx.save();
      ctx.strokeStyle = TrackColors.plannedRoute;
      ctx.lineWidth = 3;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (const end of pair) {
        ctx.moveTo(rail.centerX, rail.centerY);
        ctx.lineTo(rail.centerX + (end.x - rail.x) * rail.GridSizeX / 2,
          rail.centerY + (end.y - rail.y) * rail.GridSizeY / 2);
      }
      ctx.stroke();
      ctx.restore();
    }
    for (const element of this.track.elements) if (element.type === ELEMENT_TYPES.TRACK_BRIDGE) element.draw(ctx, options);
    this.sensors.draw(ctx, options);
    this.signals.draw(ctx, options);
    this.blocks.draw(ctx, options);

    // Keep legacy storage, but render economy cards on their own display layer.
    if (options.showBuildings !== false) {
      for (const item of this.buildings.elements)
        if (item.type !== ELEMENT_TYPES.INDUSTRY) item.draw(ctx, options);
    }
    if (options.showLabels !== false && this.labels.visible) this.labels.draw(ctx, options);
    if (options.showEconomyCards !== false) {
      for (const item of this.buildings.elements)
        if (item.type === ELEMENT_TYPES.INDUSTRY) item.draw(ctx, options);
    }
    this.buttons.draw(ctx, options);

    this.getAllElements().forEach(
      element => {
        if (
          element.type === ELEMENT_TYPES.INDUSTRY
            ? options.showEconomyCards === false
            : options.showBuildings === false && element.layerName === "buildings"
        ) {
          return;
        }

        if (element.type === ELEMENT_TYPES.LABEL && (options.showLabels === false || !this.labels.visible)) return;
        element.drawMarked(ctx);
      }
    );
  }

  setBlockLocoAddress(
    selectedBlock: BlockElement,
    loco: Loco
  ): void {
    const elements = this.getAllElements();

    for (const element of elements) {
      if (!(element instanceof BlockElement)) {
        continue;
      }

      if (element.locoAddress === loco.address) {
        element.locoAddress = 0;
      }
    }

    selectedBlock.locoAddress = loco.address;
  }

  static fromJSON(data: unknown): LayoutView {
    const migration =
      migrateSerializedLayoutIds(
        (data ?? {}) as SerializedLayoutDto
      );

    const source = migration.layout;
    const layout = new LayoutView();

    layout.gridSize =
      source.gridSize ?? 40;
    layout.stationRoutes = normalizeStationRoutes(source.stationRoutes);
    layout.stations = Array.isArray(source.stations)
      ? source.stations.filter(item => item && typeof item.id === "string" && typeof item.name === "string")
          .map(item => ({ id: item.id, name: item.name }))
      : [];

    if (source._activeLayerId) {
      layout.activeLayerId =
        source._activeLayerId as LayerId;
    }

    if (!Array.isArray(source.layers)) {
      return layout;
    }

    for (const layerData of source.layers) {
      if (!layerData.id) continue;

      const layer =
        layout.getLayer(layerData.id as LayerId);

      if (!layer) {
        continue;
      }

      layer.name =
        layerData.name ?? layer.name;

      layer.visible =
        layerData.visible ?? true;

      layer.locked =
        layerData.locked ?? false;

      layer.elements =
        ElementFactory.createMany(
          (layerData.elements ?? [])
            .map(normalizeLegacyElementType) as LayoutElementDto[]
        );
    }

    // Collect after reading every layer so a later labels layer cannot replace migrated entries.
    for (const layerData of source.layers) {
      const layer = layout.getLayer(layerData.id as LayerId);
      if (!layer || layer === layout.labels) continue;
      layer.elements = layer.elements.filter(element => {
        if (element.type !== ELEMENT_TYPES.LABEL) return true;
        layout.labels.elements.push(element);
        return false;
      });
    }
    for (const label of layout.labels.elements) label.layerName = "labels";

    // Legacy layout files often store buttons under buildings or track.
    // Move by actual element type, preserving IDs and all button properties.
    const buttonTypes = new Set<string>([
      "button", "buttonscript", "audiobutton", "audiolistbutton",
      "routebutton", "extendedroutebutton", "automationbutton",
    ]);
    for (const layerData of source.layers) {
      const layer = layout.getLayer(layerData.id as LayerId);
      if (!layer || layer === layout.buttons) continue;
      const retained: BaseElement[] = [];
      for (const element of layer.elements) {
        if (buttonTypes.has(element.type)) {
          element.layerName = "buttons";
          layout.buttons.elements.push(element);
        } else {
          retained.push(element);
        }
      }
      layer.elements = retained;
    }
    for (const element of layout.buttons.elements) element.layerName = "buttons";

    // The raw migration guarantees stable unique IDs. Rebuild synchronizes the
    // allocator so every subsequently added/cloned element continues at max+1.
    layout.rebuildElementIdSequence();

    // Repair old single-bit references in memory so the editor previews and
    // the next explicit save also retain the recovered second motor value.
    for (const element of layout.getAllElements()) {
      if (!(element instanceof RouteButtonElement)) continue;
      for (const reference of element.routeTurnouts) {
        const turnout = layout.getElementById(reference.turnoutId);
        if (!isMultiMotorTurnout(turnout)) continue;
        const secondClosed = resolveRouteSecondClosed(turnout, reference);
        if (typeof secondClosed === "boolean") reference.secondClosed = secondClosed;
      }
    }

    return layout;
  }

  resetRoutes(): void {
    this.pendingBranches = [];
    const elements =
      this.getTrackElements();

    elements.forEach(
      (element: TrackElement) => {
        element.isVisited = false;
        element.isRoute = false;
        element.routeConnectionIndices = [];
        element.reservedConnectionIndices = [];
        element.plannedConnectionIndices = [];
        element.section = 0;
        element.directionConflictIds = [];
      }
    );
  }

  checkRoutes(
    existingGraph?: Graph | null
  ): CheckRoutesResult {
    this.pendingBranches = [];
    const elements =
      this.getTrackElements();

    const graph: Graph | null =
      existingGraph ?? null;

    const routeGraphError: string | null =
      null;

    elements.forEach(
      (element: TrackElement) => {
        element.isVisited = false;
        element.isRoute = false;
        element.routeConnectionIndices = [];
        element.reservedConnectionIndices = [];
        element.plannedConnectionIndices = [];
      }
    );

    const routeButtons =
      this.getAllElements().filter(
        (element: BaseElement) =>
          element instanceof
          RouteButtonElement
      ) as RouteButtonElement[];

    for (const routeButton of routeButtons) {
      const active =
        routeButton.routeTurnouts.length > 0 &&
        routeButton.routeTurnouts.every(
          reference => {
            const turnout =
              this.getElementById(
                reference.turnoutId
              );

            return (
              isRouteButtonTurnout(turnout) &&
              routeTurnoutMatches(
                turnout,
                reference
              )
            );
          }
        );

      routeButton.active = active;

      if (!active) {
        continue;
      }

      const routeStates:
        RouteStateMap =
          new Map();

      for (
        const reference
        of routeButton.routeTurnouts
      ) {
        routeStates.set(
          reference.turnoutId,
          {
            closed:
              reference.closed,
            ...(typeof reference.secondClosed ===
              "boolean"
              ? {
                  secondClosed:
                    reference.secondClosed,
                }
              : {}),
          }
        );
      }

      // A button can configure several independent connected track sections.
      // Seed every configured turnout, sharing visits without losing crossing
      // entries. The order in the property editor must not affect the result.
      const visitedConnections = new Set<string>();
      for (const reference of routeButton.routeTurnouts) {
        const turnout = this.getElementById(reference.turnoutId);
        if (isRouteButtonTurnout(turnout)) {
          this.walkActiveRoute(turnout, null, visitedConnections, routeStates);
        }
      }
    }

    this.highlightReservations();

    // Blocks, signals and sensors are drawn over physical rails. Looking up
    // the rail first during traversal must not leave those overlays unmarked.
    for (const overlay of elements) {
      if (this.track.elements.includes(overlay)) continue;
      const track = this.track.elements.find(element =>
        element instanceof TrackElement &&
        element.x === overlay.x && element.y === overlay.y
      ) as TrackElement | undefined;
      if (track) {
        overlay.isRoute = track.isRoute;
        overlay.routeConnectionIndices = [...track.routeConnectionIndices];
        overlay.reservedConnectionIndices = [...track.reservedConnectionIndices];
        overlay.plannedConnectionIndices = [...track.plannedConnectionIndices];
      }
    }

    return {
      graph,
      error: routeGraphError,
    };
  }

  startWalk(
    obj: TrackElement,
    routeStates?: RouteStateMap
  ): void {
    this.walkActiveRoute(
      obj,
      null,
      new Set<string>(),
      routeStates
    );
  }

  /**
   * A RouteButton may command just one turnout while its selected rail line
   * passes through arbitrarily many *other* turnouts.
   *
   * Before painting an unconfigured turnout, follow only its ACTUAL active
   * inlet/outlet pair and the active pairs of any following turnouts. The
   * continuation is valid only when that chain reaches a connected ordinary
   * track element. A turnout leading into a wrong-facing or disconnected
   * turnout is not itself a confirmed continuation, and must remain unmarked.
   *
   * Check without painting; a failed lookahead must not leave yellow turnouts.
   * Visiting (turnout, entry port) rather than just a turnout ID handles
   * crossings and prevents turnout-only cycles from looping forever.
   */
  private hasTrackBeyondTurnouts(
    turnout: TrackElement,
    enteredFrom: Point,
    routeStates?: RouteStateMap
  ): boolean {
    const pending: Array<{ turnout: TrackElement; enteredFrom: Point }> = [
      { turnout, enteredFrom },
    ];
    const visited = new Set<string>();

    while (pending.length > 0) {
      const current = pending.pop()!;
      const key = `${current.turnout.id}:${current.enteredFrom.x}:${current.enteredFrom.y}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const exits = getExitPointsForEntry(
        current.turnout,
        current.enteredFrom,
        routeStates
      );

      for (const exit of exits) {
        const neighbor = this.track.elements.find(element =>
          element instanceof TrackElement &&
          element !== current.turnout &&
          element.x === exit.x &&
          element.y === exit.y &&
          acceptsConnectionFrom(element, current.turnout.pos, routeStates)
        );

        if (!(neighbor instanceof TrackElement)) continue;

        // A real, reciprocally connected ordinary rail is a valid end to
        // the turnout chain; its length is not limited by the switch count.
        if (!isRouteButtonTurnout(neighbor)) return true;

        // Another turnout is valid only if its active passage can continue.
        pending.push({
          turnout: neighbor,
          enteredFrom: current.turnout.pos,
        });
      }
    }
    return false;
  }

  private walkActiveRoute(
    obj: TrackElement,
    enteredFrom:
      Point |
      null,
    visitedConnections: Set<string>,
    routeStates?: RouteStateMap
  ): void {
    const visitKey =
      enteredFrom
        ? `${obj.id}:${enteredFrom.x}:${enteredFrom.y}`
        : `${obj.id}:start`;

    if (
      visitedConnections.has(
        visitKey
      )
    ) {
      return;
    }

    visitedConnections.add(
      visitKey
    );

    obj.isVisited = true;
    const pairs = getActiveConnectionPairs(obj, routeStates);
    for (const [index, [first, second]] of pairs.entries()) {
      if (!enteredFrom || first.isEqual(enteredFrom) || second.isEqual(enteredFrom)) {
        obj.isRoute = true;
        if (!obj.routeConnectionIndices.includes(index)) {
          obj.routeConnectionIndices.push(index);
        }
      }
    }

    const exitPoints =
      enteredFrom
        ? getExitPointsForEntry(
            obj,
            enteredFrom,
            routeStates
          )
        : getActiveConnectionPairs(
            obj,
            routeStates
          ).flatMap(
            ([first, second]) => [
              first,
              second,
            ]
          );

    for (
      const exit
      of exitPoints
    ) {
      // Connectivity uses anchor cells, not visual hit boxes. A three-cell
      // block overlay must never hide a neighboring standalone sensor/rail.
      const candidate =
        this.track.elements.find(element =>
          element instanceof TrackElement &&
          element.x === exit.x &&
          element.y === exit.y &&
          acceptsConnectionFrom(element, obj.pos, routeStates)
        );

      if (
        !candidate ||
        candidate === obj ||
        !(candidate instanceof
          TrackElement)
      ) {
        continue;
      }

      const next =
        candidate as
          TrackElement;

      if (
        !acceptsConnectionFrom(
          next,
          obj.pos,
          routeStates
        )
      ) {
        continue;
      }

      // Do not colour an unconfigured turnout merely because we can
      // enter it. The selected exit must also connect through any number of
      // subsequent turnouts to real track. A dead turnout chain is not a route.
      if (
        routeStates &&
        isRouteButtonTurnout(next) &&
        !routeStates.has(next.id) &&
        !this.hasTrackBeyondTurnouts(next, obj.pos, routeStates)
      ) {
        continue;
      }

      next.isRoute = true;

      this.walkActiveRoute(
        next,
        obj.pos,
        visitedConnections,
        routeStates
      );
    }
  }


  walkTrack(
    obj: TrackElement,
    section: number
  ): void {
    obj.isVisited = true;
    obj.isRoute = true;
    obj.section = section;

    const nextPosition = obj.getNextItemXy();
    const prevPosition = obj.getPrevItemXy();

    const next = this.track.elements.find(element => element instanceof TrackElement && element.x === nextPosition.x && element.y === nextPosition.y && (obj.pos.isEqual(element.getNextItemXy()) || obj.pos.isEqual(element.getPrevItemXy()))) as TrackElement;

    if (
      next &&
      !isRouteButtonTurnout(next) &&
      !next.isVisited &&
      (
        obj.pos.isEqual(next.getNextItemXy()) ||
        obj.pos.isEqual(next.getPrevItemXy())
      )
    ) {
      next.isRoute = true;
      this.walkTrack(next, section);
    }

    const prev = this.track.elements.find(element => element instanceof TrackElement && element.x === prevPosition.x && element.y === prevPosition.y && (obj.pos.isEqual(element.getNextItemXy()) || obj.pos.isEqual(element.getPrevItemXy()))) as TrackElement;

    if (
      prev &&
      !isRouteButtonTurnout(prev) &&
      !prev.isVisited &&
      (
        obj.pos.isEqual(prev.getNextItemXy()) ||
        obj.pos.isEqual(prev.getPrevItemXy())
      )
    ) {
      prev.isRoute = true;
      this.walkTrack(prev, section);
    }
  }

  applyRouteGraphRuntime(
    trackRuntime:
      RouteGraphTrackRuntimeDto[] |
      null |
      undefined
  ): void {
    const trackElements =
      this.getTrackElements();

    for (const element of trackElements) {
      element.section = 0;
      element.partSegment = "";
      element.directionConflictIds = [];
      element.travelDirection = "unknown";
    }

    if (!trackRuntime) {
      return;
    }

    const elementsById = new Map(
      trackElements.map(element => [
        element.id,
        element,
      ])
    );

    for (const runtime of trackRuntime) {
      const element =
        elementsById.get(runtime.id);

      if (!element) {
        continue;
      }

      element.section =
        runtime.section;

      element.partSegment =
        runtime.partSegment ?? "";

      element.directionConflictIds = [...(runtime.directionConflictIds ?? [])];

      element.travelDirection =
        runtime.travelDirection;
    }

    const physicalTrackElements =
      this.track.elements.filter(
        (element): element is TrackElement =>
          element instanceof TrackElement
      );

    const normalizeRotation = (
      angle: number
    ): number => {
      const result = angle % 360;
      return result < 0 ? result + 360 : result;
    };

    for (const element of trackElements) {
      if (!(element instanceof BlockElement)) {
        continue;
      }

      const centerTrack =
        physicalTrackElements.find(track =>
          track.x === element.x &&
          track.y === element.y
        );

      if (
        !centerTrack ||
        centerTrack.travelDirection === "unknown"
      ) {
        element.runtimeForwardRotation = null;
        continue;
      }

      element.runtimeForwardRotation =
        normalizeRotation(
          centerTrack.travelDirection === "forward"
            ? centerTrack.rotation
            : centerTrack.rotation + 180
        );
    }
  }
}
