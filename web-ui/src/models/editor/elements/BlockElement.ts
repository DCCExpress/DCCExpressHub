import i18next from "i18next";
import { BLOCK_TYPES, type BlockType, ELEMENT_TYPES } from "../../../domain/layout/elementTypes";
import type { IRect } from "../../../domain/Rect";
import type {
  PrecisionStopsDto,
  BlockDirectionEventConfigDto,
  BlockEventConfigDto,
  BlockEventSensorConditionDto,
} from "../../../domain/layout/layoutDto";
import { generateId } from "../../../helpers";
import i18n from "../../../i18n";
import { getBlockClosure } from "../../../services/blockClosures";
import { getBlockTargetLocoAddress } from "../../../services/blockTargetLocoRuntime";
import { getTrainTrackingPredictionForBlock } from "../../../services/trainTrackingPredictionRuntime";
import { getMovementBlockRuntime } from "../../../services/movementBlockRuntime";
import { wsClient } from "../../../services/wsClient";
import { TrackElement } from "../core/TrackElement";
import { getCanvasImage } from "../rendering/ImageCache";
import { DrawOptions, IBlockElement } from "../types/EditorTypes";
import { IEditableProperty } from "./PropertyDescriptor";
function normalizeBlockEventConditions(
  value: unknown
): BlockEventSensorConditionDto[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result:
    BlockEventSensorConditionDto[] = [];

  const used =
    new Set<number>();

  for (const raw of value) {
    if (
      !raw ||
      typeof raw !==
        "object"
    ) {
      continue;
    }

    const candidate =
      raw as Record<
        string,
        unknown
      >;

    const sensor =
      Math.trunc(
        Number(
          candidate.sensor
        )
      );

    if (
      !Number.isInteger(
        sensor
      ) ||
      sensor < 1 ||
      sensor > 65535 ||
      used.has(
        sensor
      )
    ) {
      continue;
    }

    used.add(
      sensor
    );

    result.push({
      sensor,
      state:
        candidate.state !==
        false,
    });
  }

  return result;
}

function normalizeBlockEventDelay(
  value: unknown
): number {
  const numeric =
    Math.round(
      Number(
        value ??
        0
      )
    );

  return Number.isFinite(
    numeric
  )
    ? Math.max(
        0,
        Math.min(
          600000,
          numeric
        )
      )
    : 0;
}

function normalizeBlockDirectionEvents(
  value: unknown
): BlockDirectionEventConfigDto {
  const candidate =
    value &&
    typeof value ===
      "object"
      ? value as Record<
          string,
          unknown
        >
      : {};

  const legacyLeave =
    Array.isArray(
      candidate.afterLeave
    ) &&
    candidate.afterLeave.length >
      0
      ? candidate.afterLeave
      : candidate.beforeLeave;

  return {
    arrival:
      normalizeBlockEventConditions(
        candidate.arrival ??
        candidate.beforeArrive
      ),
    arrivalDelayMs:
      normalizeBlockEventDelay(
        candidate.arrivalDelayMs ??
        candidate.beforeArriveDelayMs
      ),
    arrived:
      normalizeBlockEventConditions(
        candidate.arrived
      ),
    arrivedDelayMs:
      normalizeBlockEventDelay(
        candidate.arrivedDelayMs
      ),
    leave:
      normalizeBlockEventConditions(
        candidate.leave ??
        legacyLeave
      ),
    leaveDelayMs:
      normalizeBlockEventDelay(
        candidate.leaveDelayMs ??
        candidate.afterLeaveDelayMs ??
        candidate.beforeLeaveDelayMs
      ),
  };
}

export function emptyBlockEventConfig():
  BlockEventConfigDto {
  return {
    forward:
      normalizeBlockDirectionEvents(
        null
      ),
    reverse:
      normalizeBlockDirectionEvents(
        null
      ),
  };
}

function normalizeBlockEventConfig(
  value: unknown
): BlockEventConfigDto {
  const candidate =
    value &&
    typeof value ===
      "object"
      ? value as Record<
          string,
          unknown
        >
      : {};

  return {
    forward:
      normalizeBlockDirectionEvents(
        candidate.forward
      ),
    reverse:
      normalizeBlockDirectionEvents(
        candidate.reverse
      ),
  };
}

export class BlockElement extends TrackElement {
  private static reedMode = false;
  private static readonly detectionListeners = new Set<() => void>();

  static get reedDetectionMode(): boolean {
    return BlockElement.reedMode;
  }

  static set reedDetectionMode(reed: boolean) {
    if (BlockElement.reedMode === reed) return;
    BlockElement.reedMode = reed;
    for (const listener of BlockElement.detectionListeners) listener();
  }

  static subscribeDetectionMode(listener: () => void) {
    BlockElement.detectionListeners.add(listener);
    return () => { BlockElement.detectionListeners.delete(listener); };
  }

  text: string = "HELLO";
  textColor: string = "black";
  locoAddress: number = 0;
  override length: number = 1;
  precisionStops?: PrecisionStopsDto;
  sensorAddress: number = 0;
  /** Same address reports occupancy and RailCom locomotive identities. */
  railCom: boolean = false;
  blockType: BlockType = BLOCK_TYPES.NORMAL;
  stationId: string | null = null;
  eventConfig:
    BlockEventConfigDto =
      emptyBlockEventConfig();
  /**
   * A blokk vizuálisan 3x1 overlay, de az x/y továbbra is
   * a blokkhoz tartozó középső fizikai síncella.
   */
  override getBounds(): IRect {
    if (this.rotation === 0 || this.rotation === 180) {
      return {
        x: this.x - 1,
        y: this.y,
        width: this.w,
        height: this.h,
      };
    }
    return {
      x: this.x,
      y: this.y - 1,
      width: this.h,
      height: this.w,
    };
  }
  /**
   * Ütközéshez nem a teljes vizuális overlayt foglaljuk,
   * hanem csak a blokk középső síncelláját.
   *
   * Így a blokk kattintható/kijelölhető a teljes rajzolt méretén,
   * de a szerkesztőben nem tiltja túl agresszíven a szomszédos elemeket.
   */
  override getCollisionBounds(): IRect {
    return {
      x: this.x,
      y: this.y,
      width: 1,
      height: 1,
    };
  }
  override type: typeof ELEMENT_TYPES.TRACK_BLOCK = ELEMENT_TYPES.TRACK_BLOCK;
  /**
   * Csak kliensoldali, átmeneti overlay:
   * ha a task két blokk között halad,
   * mindkét érintett blokkban ezt a címet mutatjuk.
   */
  runtimeTransitLocoAddress: number = 0;
  /**
   * Csak runtime vizuális adat.
   * A blokk alatt fekvő valódi sín elem abszolút forward irányszöge.
   */
  runtimeForwardRotation: number | null = null;
  constructor(x: number, y: number) {
    super(x, y);
    this.layerName = "blocks";
    this.rotationStep = 90;
    this.w = 3;
    this.h = 1;
  }
  override draw(ctx: CanvasRenderingContext2D, options?: DrawOptions): void {
    const previousTransit = this.runtimeTransitLocoAddress;
    const targetAddress = getBlockTargetLocoAddress(this.id);
    if (this.locoAddress <= 0 && targetAddress > 0) this.runtimeTransitLocoAddress = targetAddress;
    try {
      this.drawBlock(ctx, options);
    } finally {
      this.runtimeTransitLocoAddress = previousTransit;
    }
  }

  protected drawBlock(ctx: CanvasRenderingContext2D, options?: DrawOptions): void {
    if (!this.visible) return;
    this.beginDraw(ctx, options);
    // The block is anchored at the CENTRAL rail cell (x, y), whereas its
    // 3x1 artwork uses a left-origin rectangle. Rotate the artwork around
    // the anchor cell's center and translate its unrotated center there.
    // This keeps the drawn rectangle identical to getBounds()/hitTest()
    // for 0, 90, 180 and 270 degrees (selection and drag hit the artwork).
    ctx.translate(
      this.centerX,
      this.centerY
    );
    ctx.rotate((this.rotation * Math.PI) / 180);
    ctx.translate(-this.centerX, -this.centerY);
    const blockX = this.posLeft + 5;
    const blockY = this.posTop + 10;
    const blockW = this.width - 10;
    const blockH = this.height - 20;

    const hasAssignedLoco =
      this.locoAddress > 0;

    const targetAddress =
      getBlockTargetLocoAddress(
        this.id
      );

    const trackingPrediction =
      getTrainTrackingPredictionForBlock(
        this.id
      );

    const sensorOccupied =
      !BlockElement.reedDetectionMode && this.isSensorAddressOccupied(
        this.sensorAddress
      );

    // A block is physically/operationally occupied when either the Hub
    // runtime already has a locomotive assigned to it or its dedicated
    // occupancy sensor is active.
    const occupied =
      hasAssignedLoco ||
      sensorOccupied;

    // Target-loco/transit coloring remains lower priority than real
    // occupancy. If neither a real loco nor the occupancy sensor marks the
    // block occupied, the existing amber target state is preserved.
    const inTransit =
      !occupied &&
      this.runtimeTransitLocoAddress > 0;

    const bg = occupied
      ? options?.darkMode
        ? "#7f1d1d"
        : "#ffc9c9"
      : inTransit
        ? options?.darkMode
          ? "#8a5a00"
          : "#ffe8a3"
        : options?.darkMode
          ? "#888888"
          : "#f0f0f0";
    const fg = "black";

    // Keep showing the target locomotive while it is heading to this block.
    // If the occupancy sensor turns ON before the Hub moves the runtime loco
    // assignment, the block turns red but the target locomotive stays visible.
    // A reserved target is not yet occupied, but its loco number must still
    // be visible in the amber block in BOTH detection modes. Only suppress
    // unconfirmed Train Tracking predictions in reed mode.
    const displayLocoAddress =
      hasAssignedLoco
        ? this.locoAddress
        : targetAddress > 0
          ? targetAddress
          : this.runtimeTransitLocoAddress > 0
            ? this.runtimeTransitLocoAddress
            : BlockElement.reedDetectionMode
              ? 0
              : trackingPrediction?.locoAddress ?? 0;

    const showBlockName = options?.showBlockNames === true && this.name.trim().length > 0;
    const blockNameHeight = showBlockName ? 9 : 0;
    ctx.fillStyle = bg;
    ctx.strokeStyle = fg;
    ctx.lineWidth = 1;
    ctx.fillRect(blockX, blockY, blockW, blockH);
    ctx.strokeRect(blockX, blockY, blockW, blockH);

    if (getBlockClosure(this.id)) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(blockX, blockY, blockW, blockH);
      ctx.clip();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#e03131";
      ctx.strokeRect(blockX, blockY, blockW, blockH);
      ctx.globalAlpha *= 0.6;
      ctx.beginPath();
      for (let x = -blockH; x < blockW; x += 7) {
        ctx.moveTo(blockX + x, blockY + blockH);
        ctx.lineTo(blockX + x + blockH - blockNameHeight, blockY + blockNameHeight);
      }
      ctx.stroke();
      ctx.restore();
    }

    /*
     * Dispatcher/Movement target remains the primary intent marker. When
     * Train Tracking predicts a next block without an active Movement target,
     * show the older dashed yellow tracking halo so the operator can see the
     * physical prediction separately from route authority.
     */
    if (
      targetAddress > 0 &&
      this.locoAddress <= 0
    ) {
      const phase =
        (
          Math.sin(
            Date.now() /
              230
          ) +
          1
        ) /
        2;

      ctx.save();
      ctx.globalAlpha =
        0.35 +
        phase *
          0.65;
      ctx.strokeStyle =
        "#ffb000";
      ctx.lineWidth =
        1;
      ctx.strokeRect(
        blockX - 1,
        blockY - 1,
        blockW + 2,
        blockH + 2
      );
      ctx.restore();
    } else if (
      trackingPrediction
    ) {
      const phase =
        (
          Math.sin(
            Date.now() /
              180
          ) +
          1
        ) /
        2;

      ctx.save();
      ctx.globalAlpha =
        0.35 +
        phase *
          0.65;
      ctx.strokeStyle =
        "#ffd43b";
      ctx.lineWidth =
        1;
      ctx.setLineDash([
        5,
        3,
      ]);
      ctx.strokeRect(
        blockX - 1,
        blockY - 1,
        blockW + 2,
        blockH + 2
      );
      ctx.restore();
    }

    if (
      occupied ||
      inTransit
    ) {
      this.drawForwardDirectionTriangle(
        ctx,
        blockX,
        blockY,
        blockW,
        blockH,
        displayLocoAddress,
        inTransit
      );
    }
    if (getBlockClosure(this.id)) {
      // Stop boards straddle the two ends so an assigned locomotive stays visible.
      const side = Math.min(10, blockH - 2);
      ctx.save();
      ctx.lineWidth = 1.4;
      ctx.fillStyle = "#d00000";
      ctx.strokeStyle = "#fff";
      for (const edge of [blockX, blockX + blockW]) {
        const x = edge - side / 2;
        const y = blockY + (blockH - side) / 2;
        ctx.fillRect(x, y, side, side);
        ctx.strokeRect(x, y, side, side);
      }
      ctx.restore();
    }
    const withReadableOverlayAt180 = (drawFn: () => void): void => {
      if (this.rotation === 180) {
        ctx.translate(this.centerX, this.centerY);
        ctx.rotate(Math.PI);
        ctx.translate(-this.centerX, -this.centerY);
      }
      drawFn();
      if (this.rotation === 180) {
        ctx.translate(this.centerX, this.centerY);
        ctx.rotate(-Math.PI);
        ctx.translate(-this.centerX, -this.centerY);
      }
    };
    const drawBlockName = (): void => {
      if (!showBlockName) return;
      ctx.fillStyle = fg;
      ctx.font = "bold 8px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(this.name.trim(), blockX + blockW / 2, blockY + 2);
    };
    if (displayLocoAddress <= 0) {
      withReadableOverlayAt180(() => {
        drawBlockName();
      });
    }
    if (displayLocoAddress > 0) {
      const loco = options?.locos?.find((item) => item.address === displayLocoAddress);
      if (loco?.image) {
        const img = getCanvasImage(loco.image);
        if (img.naturalWidth > 0) {
          const padding = 2;
          const availableImageHeight = blockH - blockNameHeight - padding * 2;
          const maxW = blockW - padding * 2;
          const maxH = Math.max(1, availableImageHeight);
          const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
          const imgW = img.naturalWidth * scale;
          const imgH = img.naturalHeight * scale;
          const contentY = blockY + blockNameHeight;
          const contentH = blockH - blockNameHeight;
          const imgX = blockX + (blockW - imgW) / 2;
          const imgY = contentY + (contentH - imgH) / 2;
          withReadableOverlayAt180(() => {
            drawBlockName();
            ctx.drawImage(img, imgX, imgY, imgW, imgH);
            {
              const preview = getMovementBlockRuntime(this.id);
              const orientation = hasAssignedLoco
                ? wsClient.getLatestLocoState(displayLocoAddress)?.orientationReversed
                : preview?.targetPreview && preview.locoAddress === displayLocoAddress
                  ? preview.orientationReversed
                  : undefined;
              if (options?.showOrientation !== false && orientation !== undefined) {
                const relativeRotation = (this.runtimeForwardRotation ?? this.rotation) - this.rotation
                  + (this.rotation === 180 ? 180 : 0) + (orientation ? 180 : 0);
                const right = Math.cos(relativeRotation * Math.PI / 180) >= 0;
                const size = Math.min(10, Math.max(6, imgH * 0.55));
                const paddingX = imgW * 0.02;
                const badgeX = right ? imgX + imgW - size - paddingX : imgX + paddingX;
                const badgeY = imgY + imgH - size;
                ctx.save();
                ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
                ctx.fillRect(badgeX, badgeY, size, size);
                ctx.fillStyle = "#fff";
                ctx.font = "bold " + (size * 0.8) + "px Arial";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("A", badgeX + size / 2, badgeY + size / 2);
                ctx.restore();
              }
            }
            ctx.fillStyle = fg;
            ctx.font = "8px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("#" + displayLocoAddress.toString(), imgX - 10, contentY + contentH / 2);
          });
        }
      } else {
        withReadableOverlayAt180(() => {
          drawBlockName();
          ctx.fillStyle = fg;
          ctx.font = "8px Arial";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const addressY = blockY + blockNameHeight + (blockH - blockNameHeight) / 2;
          ctx.fillText(displayLocoAddress.toString(), blockX + blockW / 2, addressY);
        });
      }
    }
    // The block already has the viewport and rotation transforms applied.
    // BaseElement.drawSelection() calls beginDraw() AGAIN, which applies the
    // viewport transform twice and shifts/scales the selection outline away
    // from the artwork. Paint it in the same coordinates as the block.
    if (this.selected) {
      ctx.beginPath();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "red";
      ctx.strokeRect(this.posLeft, this.posTop, this.width, this.height);
    }
    this.endDraw(ctx);
  }
  private drawForwardDirectionTriangle(
    ctx: CanvasRenderingContext2D,
    blockX: number,
    blockY: number,
    blockW: number,
    blockH: number,
    displayLocoAddress: number,
    inTransit: boolean,
  ): void {
    const movementRuntime =
      getMovementBlockRuntime(
        this.id
      );

    const liveLocoState =
      displayLocoAddress > 0
        ? wsClient.getLatestLocoState(
            displayLocoAddress
          )
        : null;

    /*
     * The live locomotive runtime is authoritative for direction regardless of
     * whether the locomotive is already assigned to this block or is only the
     * target locomotive heading toward it. This is critical for secondary
     * clients: Movement runtime is local to the controller that started the
     * Movement, while locoState is broadcast by the backend to every client.
     */
    const liveDirection =
      liveLocoState
        ? (liveLocoState.orientationReversed
          ? (liveLocoState.direction === "forward" ? "reverse" : "forward")
          : liveLocoState.direction)
        : null;

    const fallbackDirection =
      movementRuntime?.direction ??
      null;

    const isTargetPreview = this.locoAddress <= 0 &&
      movementRuntime?.targetPreview === true &&
      movementRuntime.locoAddress === displayLocoAddress;
    const direction = isTargetPreview
      ? movementRuntime.direction
      : liveDirection ?? fallbackDirection;

    if (!direction) {
      return;
    }

    const normalizeRotation = (angle: number): number => {
      const result = angle % 360;
      return result < 0 ? result + 360 : result;
    };

    const baseForwardRotation =
      this.runtimeForwardRotation ??
      this.rotation;

    const effectiveForwardRotation =
      normalizeRotation(
        baseForwardRotation +
        (
          direction ===
            "reverse"
            ? 180
            : 0
        )
      );

    const localForwardRotation =
      normalizeRotation(
        effectiveForwardRotation -
        this.rotation
      );

    const localForwardRad =
      (
        localForwardRotation *
        Math.PI
      ) /
      180;

    const pointsRight =
      Math.cos(
        localForwardRad
      ) >= 0;

    const arrowLength = 6;
    const arrowHalfHeight = 4;
    const centerY = blockY + blockH / 2;
    const edgePadding = 2;

    const points = pointsRight
      ? {
          tipX: blockX + blockW - edgePadding,
          backX: blockX + blockW - edgePadding - arrowLength,
        }
      : {
          tipX: blockX + edgePadding,
          backX: blockX + edgePadding + arrowLength,
        };

    ctx.save();

    ctx.beginPath();
    ctx.moveTo(
      points.tipX,
      centerY
    );
    ctx.lineTo(
      points.backX,
      centerY -
        arrowHalfHeight
    );
    ctx.lineTo(
      points.backX,
      centerY +
        arrowHalfHeight
    );
    ctx.closePath();

    const liveMoving =
      liveLocoState !==
        null
        ? liveLocoState.speed >
          0
        : null;

    const moving =
      liveMoving ??
      (
        movementRuntime?.phase ===
          "moving"
      );

    const blinking =
      moving;

    const blinkOn =
      !blinking ||
      Math.floor(
        Date.now() /
          350
      ) %
        2 ===
      0;

    ctx.globalAlpha =
      blinkOn
        ? 1
        : 0.22;

    if (moving) {
      ctx.fillStyle =
        "#a3e635";

      ctx.strokeStyle =
        "#365314";
    } else if (
      movementRuntime?.phase ===
        "error"
    ) {
      ctx.fillStyle =
        "#ff6b6b";

      ctx.strokeStyle =
        "#7f1d1d";
    } else {
      ctx.fillStyle =
        "#ffd43b";

      ctx.strokeStyle =
        "#5f3d00";
    }

    ctx.fill();
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  override clone(): BlockElement {
    const copy = new BlockElement(this.x, this.y);
    copy.id = generateId();
    copy.name = this.name;
    copy.rotation = this.rotation;
    copy.rotationStep = this.rotationStep;
    copy.selected = this.selected;
    copy.bg = this.bg;
    copy.fg = this.fg;
    copy.address = this.address;
    copy.locoAddress = this.locoAddress;
    copy.length = this.length;
    if (this.precisionStops) copy.precisionStops = structuredClone(this.precisionStops);
    copy.sensorAddress = this.sensorAddress;
    copy.railCom = this.railCom;
    copy.blockType = this.blockType;
    copy.stationId = this.stationId;
    copy.eventConfig =
      normalizeBlockEventConfig(
        this.eventConfig
      );
    return copy;
  }
  static fromJSON(data: IBlockElement): BlockElement {
    const element = new BlockElement(data.x, data.y);
    element.id = data.id;
    element.name = data.name;
    element.layerName = data.layerName;
    element.rotation = data.rotation;
    element.rotationStep = data.rotationStep;
    element.bg = data.bg;
    element.fg = data.fg;
    element.address = data.address;
    element.length = data.length ?? 100;
    if (data.precisionStops) element.precisionStops = structuredClone(data.precisionStops);
    element.sensorAddress = data.sensorAddress ?? 0;
    element.railCom = data.railCom === true;
    /**
     * Futáskor majd runtime kezeli,
     * ezért induláskor nem töltjük vissza.
     */
    element.locoAddress = 0;
    element.blockType =
      data.blockType ??
      BLOCK_TYPES.NORMAL;
    element.stationId = typeof data.stationId === "string" ? data.stationId : null;
    element.eventConfig =
      normalizeBlockEventConfig(
        data.eventConfig
      );
    return element;
  }
  override toJSON(): IBlockElement {
    return {
      ...super.toJSON(),
      type: ELEMENT_TYPES.TRACK_BLOCK,
      address: this.address,
      length: this.length,
      ...(this.precisionStops && { precisionStops: structuredClone(this.precisionStops) }),
      // Occupancy belongs to /runtime-state.json, never to the saved layout.
      locoAddress: 0,
      sensorAddress: this.sensorAddress,
      railCom: this.railCom,
      blockType:
        this.blockType as BlockType,
      stationId: this.stationId,
      eventConfig:
        normalizeBlockEventConfig(
          this.eventConfig
        ),
    };
  }
  override getEditableProperties(): IEditableProperty[] {
    return [
      ...super.getEditableProperties(),
      {
        label: i18next.t("ui.blockType"),
        key: "blockType",
        type: "blockTypeSelect",
        readonly: false,
      },
      {
        label: "Station",
        key: "stationId",
        type: "stationSelect",
      },
      {
        label: i18next.t("ui.length"),
        key: "length",
        type: "number",
        readonly: false,
        min: 1,
      },
      {
        label: i18next.t("ui.sensorAddress"),
        key: "sensorAddress",
        type: "number",
        readonly: false,
        min: 0,
      },
      {
        label: "RailCom",
        key: "railCom",
        type: "checkbox",
        readonly: false,
      },
    ];
  }
  override getHelp(): string {
    return `
      <h3 style="margin-top:0;">
        ${i18n.t("help.block.title")}
      </h3>

      <p>
        ${i18n.t("help.block.description")}
      </p>

      <p>
        ${i18n.t("help.block.occupancyDescription")}
      </p>

      <ul>
        <li>
          <b>${i18n.t("help.block.fields.name.title")}</b>:
          ${i18n.t("help.block.fields.name.description")}
        </li>
        <li>
          <b>${i18n.t("help.block.fields.blockType.title")}</b>:
          ${i18n.t("help.block.fields.blockType.description")}
        </li>
        <li>
          <b>${i18n.t("help.block.fields.length.title")}</b>:
          ${i18n.t("help.block.fields.length.description")}
        </li>
        <li>
          <b>${i18n.t("help.block.fields.sensorAddress.title")}</b>:
          ${i18n.t("help.block.fields.sensorAddress.description")}
        </li>
      </ul>

      <h4>${i18n.t("help.block.types.title")}</h4>

      <ul>
        <li>
          <b>${i18n.t("help.block.types.normal.title")}</b>:
          ${i18n.t("help.block.types.normal.description")}
        </li>
        <li>
          <b>${i18n.t("help.block.types.station.title")}</b>:
          ${i18n.t("help.block.types.station.description")}
        </li>
        <li>
          <b>${i18n.t("help.block.types.terminal.title")}</b>:
          ${i18n.t("help.block.types.terminal.description")}
        </li>
        <li>
          <b>${i18n.t("help.block.types.staging.title")}</b>:
          ${i18n.t("help.block.types.staging.description")}
        </li>
        <li>
          <b>${i18n.t("help.block.types.siding.title")}</b>:
          ${i18n.t("help.block.types.siding.description")}
        </li>
        <li>
          <b>${i18n.t("help.block.types.yard.title")}</b>:
          ${i18n.t("help.block.types.yard.description")}
        </li>
      </ul>
    `;
  }

  override get posLeft(): number {
    return (this.x - 1) * this.GridSizeX;
  }

  override get posRight(): number {
    return (this.x - 1) * this.GridSizeX + this.w * this.GridSizeX;
  }

  override get posTop(): number {
    return this.y * this.GridSizeY;
  }

  override get posBottom(): number {
    return this.y * this.GridSizeY + this.h * this.GridSizeY;
  }

  override get centerX(): number {
    return this.x * this.GridSizeX + this.GridSizeX / 2;
  }

  override get centerY(): number {
    return this.y * this.GridSizeY + this.GridSizeY / 2;
  }
  protected override get hasOccupancySensorProperty(): boolean {
    return false;
  }
}
