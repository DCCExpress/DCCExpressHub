import i18next from "i18next";
import type { TrackElementDto } from "../../../domain/layout/layoutDto";
import { drawTextWithRoundedBackground } from "../../../graphics";
import { wsClient } from "../../../services/wsClient";
import type { IEditableProperty } from "../elements/PropertyDescriptor";
import type { DrawOptions } from "../types/EditorTypes";
import { BaseElement } from "./BaseElement";

export enum TrackStates {
  free,
  selected,
  occupied,
}

export type TravelDirection = "unknown" | "forward" | "reverse";

export const TrackColors = {
  free: "#e6e6e6",
  selected: "yellow",
  route: "yellow",
  reservedRoute: "#00FF00",
  plannedRoute: "#008000",
  occupied: "red",
  routeOccupied: "#ff3333",
  busy: "orange",
  transit: "#fd2020",
  unknown: "#6b7280",
};

// Central occupancy cache fed by the existing Hub sensorChanged /
// sensorSnapshot WebSocket protocol.
//
// Every normal track element already has an occupancy `address` property.
// Keeping the cache here means all track shapes -- including turnouts -- use
// the same S88 occupancy state and color priority.
const occupancyByAddress = new Map<number, boolean>();

function normalizeOccupancyAddress(value: unknown): number {
  const address = Math.trunc(Number(value ?? 0));
  return Number.isInteger(address) && address > 0 ? address : 0;
}

wsClient.on("sensorChanged", (data) => {
  const address = normalizeOccupancyAddress(data.address);

  if (address > 0) {
    occupancyByAddress.set(address, Boolean(data.on));
  }
});

wsClient.on("sensorSnapshot", (data) => {
  // A full snapshot replaces earlier cached knowledge. An omitted input
  // is UNKNOWN, so never keep its stale occupied flag across reconnects.
  occupancyByAddress.clear();
  for (const [baseAddress, activeBits, knownBits] of data.groups) {
    for (let offset = 0; offset < 16; ++offset) {
      const bit = 1 << offset;

      if ((knownBits & bit) === 0) {
        continue;
      }

      occupancyByAddress.set(baseAddress + offset, (activeBits & bit) !== 0);
    }
  }
});
wsClient.subscribeStatus(status => {
  if (status === "disconnected" || status === "reconnecting" || status === "error") {
    occupancyByAddress.clear();
  }
});

export abstract class TrackElement extends BaseElement {
  address: number = 0;

  length: number = 200;

  state: TrackStates = TrackStates.free;

  /** Drawing only. Leave occupancy and routing data intact on planning maps. */
  neutralTrackColor = false;

  section: number = 0;

  /** Visual-only subsegment name; not persisted as a physical section. */
  partSegment: string = "";
  /** Runtime-only direction conflict connections, identified by peer element ID. */
  directionConflictIds: number[] = [];

  isRoute: boolean = false;

  /** Runtime indices of the traversed connection pairs (crossing lines). */
  routeConnectionIndices: number[] = [];
  reservedConnectionIndices: number[] = [];
  plannedConnectionIndices: number[] = [];

  travelDirection: TravelDirection = "unknown";

  isBusy: boolean = false;

  /**
   * Csak runtime kliensoldali overlay:
   * true, ha egy aktív train task szerint
   * a mozdony éppen ezen a sín-szakaszon halad.
   */
  isTransit: boolean = false;

  override toJSON(): TrackElementDto {
    return {
      ...super.toJSON(),
      address: this.address,
      length: this.length,
      section: this.section,
      travelDirection: this.travelDirection,
    };
  }

  protected isSensorAddressOccupied(address: unknown): boolean {
    const normalizedAddress =
      normalizeOccupancyAddress(address);

    return (
      normalizedAddress > 0 &&
      occupancyByAddress.get(normalizedAddress) === true
    );
  }

  protected isSensorAddressUnknown(address: unknown): boolean {
    const normalizedAddress = normalizeOccupancyAddress(address);
    return normalizedAddress > 0 && !occupancyByAddress.has(normalizedAddress);
  }

  isTrackOccupied(): boolean {
    return (
      this.isSensorAddressOccupied(this.address) ||
      this.occupied === true ||
      this.state === TrackStates.occupied
    );
  }

  getConnectionColor(index: number): string {
    return this.getStateColor(this.routeConnectionIndices.includes(index),
      this.reservedConnectionIndices.includes(index), this.plannedConnectionIndices.includes(index));
  }

  getStateColor(isRoute = this.isRoute, reserved = this.reservedConnectionIndices.length > 0,
    planned = this.plannedConnectionIndices.length > 0): string {
    if (this.neutralTrackColor) return TrackColors.free;
    const occupied = this.isTrackOccupied();

    /**
     * Visual priority:
     *
     * route + occupied -> red
     * occupied         -> red
     * transit          -> transit red
     * busy             -> orange
     * dispatcher       -> lime
     * movement plan    -> green
     * route            -> yellow (also when the sensor is UNKNOWN)
     * unknown sensor   -> graphite gray (when no route is highlighted)
     * selected         -> yellow
     * free             -> light gray
     *
     * All normal track elements and turnouts call this same function.
     */
    if (occupied && isRoute) {
      return TrackColors.routeOccupied;
    }

    if (occupied) {
      return TrackColors.occupied;
    }

    if (this.isTransit) {
      return TrackColors.transit;
    }

    if (this.isBusy) {
      return TrackColors.busy;
    }

    // A route highlight describes the configured physical path, not sensor
    // availability. Keep it visible even when occupancy feedback is UNKNOWN.
    // Train safety still sees and handles the underlying UNKNOWN sensor state.
    if (isRoute && reserved) return TrackColors.reservedRoute;
    if (planned) return TrackColors.plannedRoute;
    if (isRoute) return TrackColors.route;

    if (this.hasOccupancySensor && this.isSensorAddressUnknown(this.address)) {
      return TrackColors.unknown;
    }

    if (this.state === TrackStates.selected) {
      return TrackColors.selected;
    }

    return TrackColors.free;
  }
  get stateColor(): string {
    return this.getStateColor();
  }
  drawSectionInfo(ctx: CanvasRenderingContext2D, options?: DrawOptions): void {
    if (!options?.showSection || this.section <= 0) {
      return;
    }

    ctx.save();

    drawTextWithRoundedBackground(
      ctx,
      this.centerX,
      this.centerY + 12,
      this.partSegment || "S" + this.section.toString(),
      "white",
      "black",
    );

    drawTextWithRoundedBackground(
      ctx,
      this.centerX,
      this.centerY,
      this.getTravelDirectionArrow(),
      "white",
      "black",
      2,
      2,
    );

    ctx.restore();
  }
  getTravelDirectionArrow(): string {
    if (this.travelDirection === "unknown") {
      return "?";
    }

    const target = this.travelDirection === "forward" ? this.getNextItemXy() : this.getPrevItemXy();

    const dx = target.x - this.pos.x;

    const dy = target.y - this.pos.y;

    if (dx > 0 && dy === 0) return "→";
    if (dx > 0 && dy > 0) return "↘";
    if (dx === 0 && dy > 0) return "↓";
    if (dx < 0 && dy > 0) return "↙";
    if (dx < 0 && dy === 0) return "←";
    if (dx < 0 && dy < 0) return "↖";
    if (dx === 0 && dy < 0) return "↑";
    if (dx > 0 && dy < 0) return "↗";

    return "?";
  }

  protected get hasOccupancySensorProperty(): boolean {
    return true;
  }

  /**
   * Public capability flag for UI code that needs to distinguish physical
   * occupancy-aware track elements from sensor/signal/block overlays.
   */
  get hasOccupancySensor(): boolean {
    return this.hasOccupancySensorProperty;
  }

  override getEditableProperties(): IEditableProperty[] {
    const properties = super.getEditableProperties();
    if (!this.hasOccupancySensorProperty) return properties;
    return [
      ...properties,
      {
        label: i18next.t("ui.sensorAddress"),
        key: "address",
        type: "number",
        readonly: false,
        min: 0,
      },
    ];
  }

  get TrackWidth7(): number {
    return 7;
  }

  get TrackWidth3(): number {
    return 3;
  }

  get TrackPrimaryColor(): string {
    return "black";
  }
}
