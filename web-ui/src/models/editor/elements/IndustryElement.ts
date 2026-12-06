import i18next from "i18next";
import { ELEMENT_TYPES } from "@domain/layout/elementTypes";
import type { IndustryElementDto } from "@domain/layout/layoutDto";
import { BaseElement } from "../core/BaseElement";
import type { DrawOptions } from "../types/EditorTypes";
import type { IEditableProperty } from "./PropertyDescriptor";

export const INDUSTRY_PRESETS = [
  { id: "forestry", name: "Forestry", input: "", output: "Wood", color: "#477650" },
  { id: "coalMine", name: "Coal Mine", input: "", output: "Coal", color: "#596575" },
  { id: "farm", name: "Farm", input: "", output: "Grain", color: "#91763c" },
  { id: "oilField", name: "Oil Field", input: "", output: "Crude Oil", color: "#756453" },
  { id: "sawmill", name: "Sawmill", input: "Wood", output: "Lumber", color: "#91633f" },
  { id: "steelMill", name: "Steel Mill", input: "Iron Ore", output: "Steel", color: "#65788d" },
  { id: "oilRefinery", name: "Oil Refinery", input: "Crude Oil", output: "Fuel", color: "#78638e" },
  { id: "foodFactory", name: "Food Factory", input: "Grain", output: "Food", color: "#657c48" },
  { id: "powerPlant", name: "Power Plant", input: "Coal", output: "", color: "#96743b" },
  { id: "warehouse", name: "Warehouse", input: "Goods", output: "", color: "#56778f" },
  { id: "cityMarket", name: "City Market", input: "Food", output: "", color: "#508078" },
  { id: "generic", name: "Generic Industry", input: "", output: "", color: "#707780" },
] as const;

export class IndustryElement extends BaseElement {
  override type: typeof ELEMENT_TYPES.INDUSTRY = ELEMENT_TYPES.INDUSTRY;
  preset: string;
  simulationEnabled = true;
  inputCargo: string;
  outputCargo: string;
  inputQuantity = 10;
  outputQuantity = 8;
  inputCapacity = 100;
  outputCapacity = 100;
  initialInputStock = 0;
  initialOutputStock = 0;
  cycleMinutes = 10;
  loadingBlock = "";
  unloadingBlock = "";
  loadingMinutes = 2;
  unloadingMinutes = 2;
  operatingCostPerHour = 150;
  idleCostPerHour = 300;

  constructor(x: number, y: number, presetId = "generic") {
    super(x, y);
    const preset = INDUSTRY_PRESETS.find(item => item.id === presetId) ?? INDUSTRY_PRESETS[11];
    this.preset = preset.id;
    this.name = preset.name;
    this.inputCargo = preset.input;
    this.outputCargo = preset.output;
    this.inputQuantity = preset.input ? 10 : 0;
    this.outputQuantity = preset.output ? 8 : 0;
    this.bg = preset.color;
    this.fg = "#ffffff";
    this.layerName = "buildings";
    this.w = 3;
    this.h = 1;
    this.rotationStep = 90;
  }

  override setRotation(rotation: number): void {
    if (this.locked) return;
    super.setRotation(Math.round(rotation / 90) * 90);
    this.w = this.rotation % 180 === 0 ? 3 : 1;
    this.h = this.rotation % 180 === 0 ? 1 : 3;
  }

  override rotateRight(): void { this.setRotation(this.rotation + 90); }
  override rotateLeft(): void { this.setRotation(this.rotation - 90); }

  override getNeighborPointPairs() { return []; }

  override draw(ctx: CanvasRenderingContext2D, options?: DrawOptions): void {
    if (!this.visible) return;
    this.beginDraw(ctx, options);
    ctx.translate(this.centerX, this.centerY);
    ctx.rotate(this.degreesToRadians(this.rotation));
    const w = this.GridSizeX * 3;
    const h = this.GridSizeY;
    ctx.fillStyle = this.bg;
    ctx.strokeStyle = this.fg;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = this.fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold " + Math.max(9, h * 0.27) + "px sans-serif";
    ctx.fillText(this.name, 0, -h * 0.12, w - 12);
    ctx.font = Math.max(8, h * 0.22) + "px sans-serif";
    const detail = [this.inputCargo, this.outputCargo].filter(Boolean).join(" → ");
    ctx.fillText(detail || "Industry", 0, h * 0.20, w - 12);
    this.endDraw(ctx);
    this.drawSelection(ctx);
  }

  override toJSON(): IndustryElementDto {
    return {
      ...super.toJSON(), type: ELEMENT_TYPES.INDUSTRY,
      preset: this.preset, simulationEnabled: this.simulationEnabled,
      inputCargo: this.inputCargo, outputCargo: this.outputCargo,
      inputQuantity: this.inputQuantity, outputQuantity: this.outputQuantity,
      inputCapacity: this.inputCapacity, outputCapacity: this.outputCapacity,
      initialInputStock: this.initialInputStock, initialOutputStock: this.initialOutputStock,
      cycleMinutes: this.cycleMinutes, loadingBlock: this.loadingBlock,
      unloadingBlock: this.unloadingBlock, loadingMinutes: this.loadingMinutes,
      unloadingMinutes: this.unloadingMinutes, operatingCostPerHour: this.operatingCostPerHour,
      idleCostPerHour: this.idleCostPerHour,
    };
  }

  static fromJSON(data: IndustryElementDto): IndustryElement {
    const element = new IndustryElement(data.x, data.y, data.preset);
    element.id = data.id;
    element.name = data.name ?? element.name;
    element.bg = data.bg ?? element.bg;
    element.fg = data.fg ?? element.fg;
    element.setRotation(data.rotation ?? 0);
    element.simulationEnabled = data.simulationEnabled ?? true;
    for (const key of ["inputCargo", "outputCargo", "loadingBlock", "unloadingBlock"] as const) {
      if (typeof data[key] === "string") element[key] = data[key];
    }
    for (const key of ["inputQuantity", "outputQuantity", "inputCapacity", "outputCapacity",
      "initialInputStock", "initialOutputStock", "cycleMinutes", "loadingMinutes",
      "unloadingMinutes", "operatingCostPerHour", "idleCostPerHour"] as const) {
      if (Number.isFinite(data[key])) element[key] = Math.max(key === "cycleMinutes" ? 1 : 0, data[key]);
    }
    element.initialInputStock = Math.min(element.initialInputStock, element.inputCapacity);
    element.initialOutputStock = Math.min(element.initialOutputStock, element.outputCapacity);
    return element;
  }

  override clone(): IndustryElement {
    return IndustryElement.fromJSON({ ...this.toJSON(), id: 0 });
  }

  override getEditableProperties(): IEditableProperty[] {
    const tr = (key: string, label: string) => i18next.t("industry." + key, { defaultValue: label });
    const text = (key: string, label: string): IEditableProperty => ({ key, label: tr(key, label), type: "string" });
    const num = (key: string, label: string, min = 0, max = 1000000): IEditableProperty =>
      ({ key, label: tr(key, label), type: "number", min, max,
        validate: value => Number.isFinite(value) && value >= min && value <= max });
    return [
      ...super.getEditableProperties(),
      { key: "simulationEnabled", label: tr("simulationEnabled", "Simulation enabled"), type: "checkbox" },
      { key: "bg", label: tr("color", "Card color"), type: "colorpicker" },
      text("loadingBlock", "Loading block name"),
      text("unloadingBlock", "Unloading block name"),
      text("inputCargo", "Input cargo"),
      num("inputQuantity", "Consumption per cycle (t)"),
      num("inputCapacity", "Input capacity (t)", this.initialInputStock),
      num("initialInputStock", "Initial input stock (t)", 0, this.inputCapacity),
      text("outputCargo", "Output cargo"),
      num("outputQuantity", "Production per cycle (t)"),
      num("outputCapacity", "Output capacity (t)", this.initialOutputStock),
      num("initialOutputStock", "Initial output stock (t)", 0, this.outputCapacity),
      num("cycleMinutes", "Production cycle (min)", 1),
      num("loadingMinutes", "Loading time (min)"),
      num("unloadingMinutes", "Unloading time (min)"),
      num("operatingCostPerHour", "Operating cost/hour"),
      num("idleCostPerHour", "Idle cost/hour"),
    ];
  }
}
