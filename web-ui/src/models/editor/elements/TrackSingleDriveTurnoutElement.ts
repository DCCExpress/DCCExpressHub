import i18next from "i18next";
import { showNotification } from "@mantine/notifications";
import type {
  TrackTurnoutElementDto,
  TurnoutOutputModeDto,
} from "../../../domain/layout/layoutDto";
import { Point } from "../../../domain/Rect";
import { drawTextWithRoundedBackground } from "../../../graphics";
import { TURNOUT_OUTPUT_MODE_OPTIONS, sendTurnoutOutput } from "../../../services/layoutOutput";
import {
  canReuseTurnoutLock,
  isSwitchManModeEnabled,
  operateSwitchManTurnouts,
} from "../../../services/switchManModeRuntime";
import { TrackElement } from "../core/TrackElement";
import { drawTurnoutLockIndicator } from "../turnout/turnoutLockIndicator";
import {
  getTurnoutClosedAspect,
  getTurnoutOpenedAspect,
  normalizeTurnoutAspect,
  normalizeTurnoutOutputMode,
} from "../turnout/turnoutAccessoryHelpers";
import type { DrawOptions } from "../types/EditorTypes";
import type { IEditableProperty } from "./PropertyDescriptor";

export abstract class TrackSingleDriveTurnoutElement extends TrackElement {
  outputMode: TurnoutOutputModeDto = "accessory";
  turnoutAddress: number = 0;
  turnoutClosedValue: boolean = false;
  turnoutClosed: boolean = false;

  constructor(x: number, y: number) {
    super(x, y);
    this.rotationStep = 45;
  }

  get isClosed(): boolean {
    return this.turnoutClosed === this.turnoutClosedValue;
  }

  abstract getConnections(): Record<string, Point>;

  turnoutLockedColor: string | CanvasGradient | CanvasPattern = "red";
  turnoutUnLockedColor: string | CanvasGradient | CanvasPattern = "white";

  abstract drawTurnout(ctx: CanvasRenderingContext2D, closed: boolean): void;

  override draw(ctx: CanvasRenderingContext2D, options?: DrawOptions): void {
    if (!this.visible) {
      return;
    }

    this.beginDraw(ctx, options);
    this.drawTurnout(ctx, this.isClosed);
    this.endDraw(ctx);

    this.beginDraw(ctx, options);
    drawTurnoutLockIndicator(
      ctx,
      this.centerX,
      this.centerY,
      this.locked,
      this.lockIndicatorColor
    );

    if (options?.showTurnoutAddress) {
      drawTextWithRoundedBackground(
        ctx,
        this.posLeft,
        this.posBottom - 10,
        "T#" + this.turnoutAddress.toString(),
      );
    }

    if (options?.showOccupancySensorAddress) {
      drawTextWithRoundedBackground(
        ctx,
        this.posLeft,
        this.posBottom + 2,
        "S#" + this.address.toString(),
      );
    }

    this.drawSectionInfo(ctx, options);
    this.endDraw(ctx);
    this.drawSelection(ctx);
  }

  toggle(): void {
    if (!this.enabled) return;

    if (this.locked) {
      if (!canReuseTurnoutLock(this.turnoutAddress)) {
        showNotification({ color: "orange", title: i18next.t("ui.turnoutLocked"), message: i18next.t("ui.turnoutLockedMessage", { value1: this.turnoutAddress }) });
        return;
      }
    }

    const nextPhysicalValue = !this.turnoutClosed;

    if (isSwitchManModeEnabled()) {
      void operateSwitchManTurnouts([
        {
          address: this.turnoutAddress,
          closed:
            nextPhysicalValue ===
            this.turnoutClosedValue,
        },
      ]);
      return;
    }

    this.turnoutClosed = nextPhysicalValue;

    sendTurnoutOutput(String(this.outputMode), this.turnoutAddress, nextPhysicalValue, {
      closedValue: this.turnoutClosedValue,
      closedAspect: getTurnoutClosedAspect(this),
      openedAspect: getTurnoutOpenedAspect(this),
    });
  }

  override mouseDown(_ev: MouseEvent): void {
    this.toggle();
  }

  override getEditableProperties(): IEditableProperty[] {
    return [
      ...super.getEditableProperties(),
      {
        label: i18next.t("ui.outputType"),
        key: "outputMode",
        type: "select",
        readonly: false,
        options: TURNOUT_OUTPUT_MODE_OPTIONS,
      },
      {
        label: `${i18next.t("ui.accessoryAddress")}/id`,
        key: "turnoutAddress",
        type: "number",
        readonly: false,
        min: 1,
        max: this.outputMode === "vpin" || this.outputMode === "dccex-turnout" ? 32767 : 2048,
        validate: () => true,
      },
      {
        label: i18next.t("ui.turnoutPositions"),
        key: "turnoutClosedValue",
        type: "bittoggle",
        readonly: false,
        validate: () => true,
      },
    ];
  }

  turnoutClosedAspect = 0;
  turnoutOpenedAspect = 1;

  protected readTurnoutConfiguration(data: {
    outputMode?: TurnoutOutputModeDto;
    turnoutClosedAspect?: number;
    turnoutOpenedAspect?: number;
  }): void {
    this.outputMode = normalizeTurnoutOutputMode(data.outputMode);
    this.turnoutClosedAspect = normalizeTurnoutAspect(data.turnoutClosedAspect, 0);
    this.turnoutOpenedAspect = normalizeTurnoutAspect(data.turnoutOpenedAspect, 1);
  }

  override toJSON(): TrackTurnoutElementDto {
    return {
      ...super.toJSON(),
      turnoutAddress: this.turnoutAddress,
      turnoutClosedValue: this.turnoutClosedValue,
      outputMode: normalizeTurnoutOutputMode(this.outputMode),
      turnoutClosedAspect: getTurnoutClosedAspect(this),
      turnoutOpenedAspect: getTurnoutOpenedAspect(this),
    };
  }
}
