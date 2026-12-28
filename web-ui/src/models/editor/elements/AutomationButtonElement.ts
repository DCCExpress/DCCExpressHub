import i18next from "i18next";
import { ELEMENT_TYPES } from "@domain/layout/elementTypes";
import type { AutomationButtonElementDto } from "@domain/layout/layoutDto";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import { BaseElement } from "../core/BaseElement";
import type { DrawOptions } from "../types/EditorTypes";

export type AutomationButtonMode = "start" | "flag" | "ending" | "busy";

export function automationButtonMode(states: SequentialMovementStatePayload[], ready: boolean): AutomationButtonMode {
  if (!ready) return "busy";
  const active = states.filter(s => s.status === "running" || s.status === "waiting" || s.status === "finishing");
  if (!active.length) return "start";
  return active.some(s => s.status !== "finishing" && s.repeat && !s.finishAfterCycle) ? "flag" : "ending";
}

function ids(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === "string" && id.trim()))] : [];
}

export class AutomationButtonElement extends BaseElement {
  override type = ELEMENT_TYPES.BUTTON_AUTOMATION;
  stationRouteIds: string[] = [];
  sequenceIds: string[] = [];
  // The live action belongs to the mounted layout, never to the saved plan.
  mode: AutomationButtonMode = "start";
  onPress?: () => void;

  constructor(x: number, y: number) {
    super(x, y);
    this.layerName = "buttons";
    this.w = 3;
    this.name = "";
  }

  press() { this.onPress?.(); }

  override draw(ctx: CanvasRenderingContext2D, options?: DrawOptions) {
    if (!this.visible) return;
    this.beginDraw(ctx, options);
    const preview = options?.overrideX !== undefined;
    const h = this.height, w = preview ? h : this.width;
    const flag = this.mode === "flag" || this.mode === "ending";
    const pending = this.mode === "ending";
    if (preview) {
      const size = Math.min(ctx.canvas.width, ctx.canvas.height) * 0.8;
      ctx.scale(size / h, size / h);
    } else ctx.translate(this.posLeft, this.posTop);
    ctx.fillStyle = this.mode === "busy" ? "#465361" : pending ? "#294c85" : flag ? "#215adb" : "#09744f";
    ctx.strokeStyle = flag ? "#91bdff" : "#6ce2b0";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, h * 0.21);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "white";
    if (this.mode !== "busy") {
      ctx.save();
      ctx.scale(h / 24, h / 24);
      ctx.beginPath();
      if (flag) {
        ctx.rect(6, 5, 1.6, 14);
        ctx.moveTo(7, 5); ctx.lineTo(19, 5); ctx.lineTo(15, 9.5);
        ctx.lineTo(19, 14); ctx.lineTo(7, 14);
      } else {
        ctx.moveTo(8, 5.5); ctx.lineTo(18, 12); ctx.lineTo(8, 18.5);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const label = flag ? i18next.t("ui.sequenceLastCycle") : this.name.trim() || i18next.t("ui.start");
    ctx.font = "bold " + h * 0.34 + "px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (this.mode === "busy") ctx.fillText("…", w / 2, h / 2);
    else if (!preview) ctx.fillText(label, (w + h * 0.8) / 2, h / 2, w - h * 1.2);
    this.endDraw(ctx);
    this.drawSelection(ctx);
  }

  override toJSON(): AutomationButtonElementDto {
    return { ...super.toJSON(), type: ELEMENT_TYPES.BUTTON_AUTOMATION,
      stationRouteIds: [...this.stationRouteIds], sequenceIds: [...this.sequenceIds] };
  }

  static fromJSON(data: AutomationButtonElementDto) {
    const button = new AutomationButtonElement(data.x, data.y);
    button.id = data.id;
    button.name = data.name ?? "";
    button.stationRouteIds = ids(data.stationRouteIds);
    button.sequenceIds = ids(data.sequenceIds);
    return button;
  }

  override clone() {
    return AutomationButtonElement.fromJSON({ ...this.toJSON(), id: 0 });
  }
}
