import { profiles, cargos, cargoLabel, cityText, cityDisplayKeys, type Cargo, type Town } from "@domain/cityEconomy";
import { drawCity } from "./cityDrawing";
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
  { id: "city", name: "City", input: "Food", output: "", color: "#526b91" },
  { id: "goodsFactory", name: "Goods Factory", input: "Lumber", output: "Goods", color: "#786b56" },
] as const;

// Original 24-unit line icons, rendered directly on the layout canvas.
const INDUSTRY_ICONS: Record<string, string> & { generic: string } = {
  forestry: "M8 3L2 12H5L1 18H15L11 12H14L8 3ZM8 18V22 M17 5L12 12H15L12 17H23L19 12H22L17 5ZM17 17V22",
  coalMine: "M2 20L9 5L14 12L17 8L23 20Z M8 20V16Q12 11 16 16V20 M5 13L9 5L11 10",
  farm: "M12 22V3 M12 9Q4 9 4 3Q12 3 12 9 M12 14Q20 14 20 8Q12 8 12 14 M12 19Q4 19 4 13Q12 13 12 19 M12 7Q20 7 20 1Q12 1 12 7",
  oilField: "M3 22H22 M6 22L12 3L18 22 M8 15H16 M10 9H14 M6 22L16 15L10 9L18 22 M12 3H20L22 7H17",
  sawmill: "M12 2V5 M12 19V22 M2 12H5 M19 12H22 M5 5L7 7 M17 17L19 19 M5 19L7 17 M17 7L19 5 M12 5A7 7 0 1 1 11.99 5 M12 10A2 2 0 1 1 11.99 10",
  steelMill: "M2 22V12L9 7V12L15 7V12H22V22Z M17 12V2H21V12 M5 16H8 M11 16H14 M17 16H20",
  oilRefinery: "M2 22V10H8V22 M2 10Q5 6 8 10 M11 22V4H16V22 M11 4Q13.5 0 16 4 M16 8H21V22 M8 15H11 M1 22H23",
  foodFactory: "M3 9H21L19 22H5Z M7 9L11 2 M17 9L13 2 M9 13V18 M15 13V18",
  powerPlant: "M13 2L4 14H11L10 22L21 9H14Z",
  warehouse: "M2 10L12 3L22 10V22H2Z M6 22V12H18V22 M6 15H18 M6 18H18",
  cityMarket: "M2 8L5 3H19L22 8 M2 8V12Q5 15 8 12Q12 15 16 12Q19 15 22 12V8Z M4 14V22H20V14 M10 22V15H15V22",
  city: "M2 22V10H8V22 M8 22V3H15V22 M15 22V8H22V22 M5 13V15 M11 7V9 M11 13V15 M18 11V13 M18 16V18 M1 22H23",
  goodsFactory: "M2 22V11L9 7V12L15 7V12H22V22Z M5 16H8 M11 16H14 M17 16H20",
  generic: "M2 22V11L9 7V12L15 7V12H22V22Z M5 16H8 M11 16H14 M17 16H20",
};

export class IndustryElement extends BaseElement {
  override type: typeof ELEMENT_TYPES.INDUSTRY = ELEMENT_TYPES.INDUSTRY;
  preset: string;
  citySize = "medium";
  externalTrade = true;
  liveTown: Town | undefined;
  cityArt = true;
  cityStocks = true;
  cityMood = true;
  cityInbound = true;
  cityMotion = true;
  cityZoom = true;
  liveView = true;
  gameSeconds = 0;
  gameRunning = false;
  inbound: Partial<Record<Cargo,number>> = {};
  flash = "";
  flashUntil = 0;
  get animating() {
    return this.liveView && this.cityMotion && this.gameRunning && this.visible &&
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }
  get profile() { return profiles.find(p => p.id === this.preset); }
  simulationEnabled = true;
  private runtimeInput: number | undefined;
  private runtimeOutput: number | undefined;
  productionLoss = 0;
  cityGoodsQuantity = 5;
  cityGoodsCapacity = 100;
  cityInitialGoods = 50;
  citySatisfaction = 70;
  private cityGoodsStock: number | undefined;
  get isCity(): boolean { return this.preset === "city"; }
  get currentCityGoods(): number { return this.cityGoodsStock ?? this.cityInitialGoods; }
  get cityGoodsCargo(): string { return "Goods"; }
  restoreCity(goods: number, satisfaction: number): void {
    this.cityGoodsStock = Math.max(0, Math.min(this.cityGoodsCapacity, goods));
    this.citySatisfaction = Math.max(0, Math.min(100, satisfaction));
  }
  inputStockFor(cargo: string): number {
    return this.isCity && cargo.trim().toLowerCase() === "goods" ? this.currentCityGoods : this.currentInputStock;
  }
  inputCapacityFor(cargo: string): number {
    return this.isCity && cargo.trim().toLowerCase() === "goods" ? this.cityGoodsCapacity : this.inputCapacity;
  }
  get acceptedCargo(): string[] { return this.isCity ? ["Food", "Goods"] : this.inputCargo.trim() ? [this.inputCargo] : []; }
  acceptsCargo(cargo: string): boolean { return this.acceptedCargo.some(c => c.trim().toLowerCase() === cargo.trim().toLowerCase()); }
  receiveCargo(cargo: string, quantity: number): void {
    if (!this.acceptsCargo(cargo)) return;
    if (this.isCity && cargo.trim().toLowerCase() === "goods") this.cityGoodsStock = Math.min(this.cityGoodsCapacity, this.currentCityGoods + quantity);
    else this.addInput(quantity);
  }
  productionStatus = "Ready";
  get currentInputStock(): number { return this.runtimeInput ?? this.initialInputStock; }
  get currentOutputStock(): number { return this.runtimeOutput ?? this.initialOutputStock; }

  restoreProduction(input: number, output: number, loss: number, status: string): void {
    this.runtimeInput = Math.max(0, Math.min(this.inputCapacity, input));
    this.runtimeOutput = Math.max(0, Math.min(this.outputCapacity, output));
    this.productionLoss = Math.max(0, loss);
    this.productionStatus = status;
  }

  resetProduction(): void {
    this.cityGoodsStock = undefined;
    this.citySatisfaction = 70;
    this.runtimeInput = undefined;
    this.runtimeOutput = undefined;
    this.productionLoss = 0;
    this.productionStatus = "Ready";
  }

  addInput(amount: number): void {
    this.runtimeInput = Math.min(this.inputCapacity, this.currentInputStock + amount);
  }

  removeOutput(amount: number): void {
    this.runtimeOutput = Math.max(0, this.currentOutputStock - amount);
  }

  advanceProductionCycle(): void {
    if (!this.simulationEnabled) return;
    if (this.isCity) {
      const foodNeed = Math.max(0, this.inputQuantity);
      const goodsNeed = Math.max(0, this.cityGoodsQuantity);
      const food = Math.min(this.currentInputStock, foodNeed);
      const goods = Math.min(this.currentCityGoods, goodsNeed);
      this.runtimeInput = this.currentInputStock - food;
      this.cityGoodsStock = this.currentCityGoods - goods;
      const foodRatio = foodNeed > 0 ? food / foodNeed : 1;
      const goodsRatio = goodsNeed > 0 ? goods / goodsNeed : 1;
      const change = foodRatio === 1 && goodsRatio === 1 ? 2 : -8 * (1 - foodRatio) - 4 * (1 - goodsRatio);
      this.citySatisfaction = Math.max(0, Math.min(100, this.citySatisfaction + change));
      this.productionStatus = foodRatio < 1 ? "Food shortage" : goodsRatio < 1 ? "Goods shortage" : "Supplied";
      return;
    }
    if (!this.inputCargo && !this.outputCargo) {
      this.productionStatus = "Not configured";
      return;
    }
    const consumption = this.inputCargo ? this.inputQuantity : 0;
    const production = this.outputCargo ? this.outputQuantity : 0;
    if (this.currentInputStock < consumption || (this.outputCargo && this.currentOutputStock + production > this.outputCapacity)) {
      this.productionStatus = this.currentInputStock < consumption ? "No material" : "Storage full";
      this.productionLoss += this.idleCostPerHour * this.cycleMinutes / 60;
      return;
    }
    this.runtimeInput = this.currentInputStock - consumption;
    this.runtimeOutput = this.currentOutputStock + production;
    this.productionStatus = "Producing";
  }
  private cardSizeValue = "large";

  get cardSize(): string { return this.cardSizeValue; }
  set cardSize(value: string) {
    this.cardSizeValue = value === "compact" ? "compact" : "large";
    this.updateDimensions();
  }

  private updateDimensions(): void {
    const depth = this.cardSizeValue === "compact" ? 1 : 2;
    this.w = this.rotation % 180 === 0 ? 3 : depth;
    this.h = this.rotation % 180 === 0 ? depth : 3;
  }
  inputCargo: string;
  outputCargo: string;
  inputQuantity = 10;
  outputQuantity = 8;
  inputCapacity = 100;
  outputCapacity = 100;
  initialInputStock = 0;
  initialOutputStock = 0;
  cycleMinutes = 10;
  freightTracks: string[] = [];
  loadingBlocks: string[] = [];
  unloadingBlocks: string[] = [];
  // Legacy single-block accessors retained for older layout documents.
  get loadingBlock(): string { return this.loadingBlocks[0] ?? ""; }
  set loadingBlock(value: string) { this.loadingBlocks = value ? [value] : []; }
  get unloadingBlock(): string { return this.unloadingBlocks[0] ?? ""; }
  set unloadingBlock(value: string) { this.unloadingBlocks = value ? [value] : []; }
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
    this.initialInputStock = preset.input ? 50 : 0;
    const defaults: Record<string, [number, number, number]> = {
      forestry: [0, 10, 5], coalMine: [0, 20, 5], farm: [0, 10, 10],
      oilField: [0, 15, 5], sawmill: [10, 8, 10], steelMill: [20, 12, 10],
      oilRefinery: [15, 12, 10], foodFactory: [10, 8, 10], powerPlant: [15, 0, 5],
      warehouse: [10, 0, 10], cityMarket: [10, 0, 10], city: [10, 0, 10], goodsFactory: [10, 8, 10],
    };
    const recipe = defaults[preset.id];
    if (recipe) [this.inputQuantity, this.outputQuantity, this.cycleMinutes] = recipe;
    this.bg = preset.color;
    this.fg = "#ffffff";
    const city = profiles.find(p => p.id === presetId);
    if (city) {
      this.preset = city.id;
      this.name = cityText(city.id);
      this.bg = city.color;
      this.fg = "#ffffff";
      this.inputCargo = this.outputCargo = "";
    }
    this.layerName = "buildings";
    this.updateDimensions();
    this.rotationStep = 90;
  }

  override setRotation(rotation: number): void {
    if (this.locked) return;
    super.setRotation(Math.round(rotation / 90) * 90);
    this.updateDimensions();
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
    const h = this.GridSizeY * (this.cardSize === "compact" ? 1 : 2);
    const compact = this.cardSize === "compact";
    const left = -w / 2 + 3;
    const top = -h / 2 + 3;
    ctx.fillStyle = this.bg;
    ctx.strokeStyle = this.fg;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(left, top, w - 6, h - 6, 5);
    ctx.fill();
    ctx.stroke();

    if (this.profile && this.liveView) {
      drawCity(ctx,this,w,h,options?.viewportScale ?? options?.scale ?? 1);
      this.endDraw(ctx);
      this.drawSelection(ctx);
      return;
    }
    const iconSize = Math.min(compact ? h * 0.44 : h * 0.34, w * 0.22);
    const headerHeight = compact ? h * 0.42 : h * 0.38;
    this.drawIconPath(ctx, INDUSTRY_ICONS[this.profile?.icon ?? this.preset] ?? INDUSTRY_ICONS.generic,
      left + 4, top + 2, iconSize, this.fg, 1.5);
    ctx.fillStyle = this.fg;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "bold " + Math.max(8, Math.min(13, headerHeight * 0.55)) + "px sans-serif";
    ctx.fillText(this.name, left + iconSize + 8, top + headerHeight / 2, w - iconSize - 18);

    if (this.profile) {
      const town = this.liveTown;
      const cap = town?.site.capacity ?? 10;
      const row = (h - headerHeight - 8) / 3;
      const terminal = this.profile.product === "terminal";
      cargos.forEach((cargo, index) => {
        const outgoing = cargo === this.profile?.product;
        const stock = town?.stock[cargo];
        const ratio = stock === undefined ? 0 : stock / cap;
        const y = top + headerHeight + index * row;
        const x = left + 6 + (compact ? index * (w - 16) / 3 : 0);
        const width = compact ? (w - 22) / 3 : w - 18;
        if (!compact) {
          ctx.fillStyle = this.fg;
          ctx.font = "600 " + Math.max(7, Math.min(11, row * .54)) + "px sans-serif";
          const caption = cargoLabel(cargo, terminal ? "both" : outgoing ? "out" : "in");
          ctx.fillText(caption, x, y + row * .32, width * .7);
          ctx.textAlign = "right";
          ctx.fillText(terminal ? "∞" : stock === undefined ? "–" : stock + "/" + cap, x + width, y + row * .32, width * .29);
          ctx.textAlign = "left";
        }
        const by = compact ? top + h * .59 : y + row * .72;
        const bh = compact ? Math.max(3, h * .11) : Math.max(2, row * .18);
        ctx.fillStyle = "#0b172a88";
        ctx.fillRect(x, by, width, bh);
        ctx.fillStyle = town?.deadlines[cargo] ? "#ff947a" : outgoing ? "#91d9ff" : "#7ff0c5";
        ctx.fillRect(x, by, width * (terminal ? 1 : ratio), bh);
      });
      if (town && Object.keys(town.deadlines).length) {
        ctx.strokeStyle = "#ff9464";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(left, top, w - 6, h - 6, 5); ctx.stroke();
      }
      this.endDraw(ctx);
      this.drawSelection(ctx);
      return;
    }
    const stocks = [
      { label: "IN", cargo: this.inputCargo, stock: this.currentInputStock, capacity: this.inputCapacity },
      { label: "OUT", cargo: this.outputCargo, stock: this.currentOutputStock, capacity: this.outputCapacity },
    ].filter(item => item.cargo.trim());
    if (this.isCity) {
      stocks.push({ label: "IN", cargo: "Goods", stock: this.currentCityGoods, capacity: this.cityGoodsCapacity });
      stocks.push({ label: "HAPPY", cargo: "Satisfaction", stock: this.citySatisfaction, capacity: 100 });
    }
    const rowHeight = (h - headerHeight - 8) / Math.max(1, stocks.length);
    stocks.forEach((item, index) => {
      const ratio = item.capacity > 0 ? Math.max(0, Math.min(1, item.stock / item.capacity)) : 0;
      const isInput = item.label === "IN";
      const color = isInput
        ? (ratio <= 0.2 ? "#ff6b6b" : ratio <= 0.4 ? "#ffd43b" : "#69db7c")
        : (ratio >= 0.9 ? "#ff6b6b" : ratio >= 0.75 ? "#ffd43b" : "#74c0fc");
      const y = top + headerHeight + index * rowHeight;
      const barX = left + 5;
      const barW = w - 16;
      const barH = compact ? Math.max(2, rowHeight * 0.25) : Math.max(4, rowHeight * 0.27);
      ctx.font = Math.max(7, Math.min(11, rowHeight * 0.48)) + "px sans-serif";
      ctx.fillStyle = this.fg;
      const caption = item.label === "HAPPY" ? "Happiness " + Math.round(item.stock) + "%" : compact ? item.label + " " + Math.round(ratio * 100) + "%" :
        item.label + " " + item.cargo + " " + item.stock + "/" + item.capacity + " t";
      ctx.fillText(caption, barX, y + rowHeight * 0.30, barW);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(barX, y + rowHeight * 0.60, barW, barH);
      ctx.fillStyle = color;
      ctx.fillRect(barX, y + rowHeight * 0.60, barW * ratio, barH);
    });
    this.endDraw(ctx);
    this.drawSelection(ctx);
  }

  override toJSON(): IndustryElementDto {
    return {
      ...super.toJSON(), type: ELEMENT_TYPES.INDUSTRY,
      cardSize: this.cardSize,
      ...(this.profile ? { citySize: this.citySize, externalTrade: this.externalTrade,
        cityDisplay: Object.fromEntries(cityDisplayKeys.map(key=>[key,this[key]])) } : {}),
      cityGoodsQuantity: this.cityGoodsQuantity, cityGoodsCapacity: this.cityGoodsCapacity, cityInitialGoods: this.cityInitialGoods,
      preset: this.preset, simulationEnabled: this.simulationEnabled,
      inputCargo: this.inputCargo, outputCargo: this.outputCargo,
      inputQuantity: this.inputQuantity, outputQuantity: this.outputQuantity,
      inputCapacity: this.inputCapacity, outputCapacity: this.outputCapacity,
      initialInputStock: this.initialInputStock, initialOutputStock: this.initialOutputStock,
      cycleMinutes: this.cycleMinutes, loadingMinutes: this.loadingMinutes,
      ...(this.profile ? { freightTracks: [...this.freightTracks] } : {
        loadingBlock: this.loadingBlock, unloadingBlock: this.unloadingBlock,
        loadingBlocks: [...this.loadingBlocks], unloadingBlocks: [...this.unloadingBlocks],
      }),
      unloadingMinutes: this.unloadingMinutes, operatingCostPerHour: this.operatingCostPerHour,
      idleCostPerHour: this.idleCostPerHour,
    };
  }

  static fromJSON(data: IndustryElementDto): IndustryElement {
    const element = new IndustryElement(data.x, data.y, data.preset);
    element.id = data.id;
    element.citySize = data.citySize ?? "medium";
    element.externalTrade = data.externalTrade ?? true;
    element.name = data.name ?? element.name;
    element.bg = data.bg ?? element.bg;
    element.fg = data.fg ?? element.fg;
    element.cardSize = data.cardSize ?? "compact";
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
    element.cityGoodsQuantity = Math.max(0, data.cityGoodsQuantity ?? 5);
    element.cityGoodsCapacity = Math.max(0, data.cityGoodsCapacity ?? 100);
    element.cityInitialGoods = Math.max(0, Math.min(element.cityGoodsCapacity, data.cityInitialGoods ?? 50));
    if (element.isCity) { element.inputCargo = "Food"; element.outputCargo = ""; }
    for (const key of ["loadingBlocks", "unloadingBlocks"] as const) {
      const blocks = data[key];
      if (Array.isArray(blocks)) element[key] = [...new Set(blocks.filter((name): name is string => typeof name === "string" && !!name.trim()))];
    }
    if (element.profile) {
      for (const key of cityDisplayKeys) element[key] = data.cityDisplay?.[key] ?? true;
      const tracks = Array.isArray(data.freightTracks) ? data.freightTracks :
        [...element.loadingBlocks, ...element.unloadingBlocks];
      element.freightTracks = [...new Set(tracks.filter(name => typeof name === "string" && name.trim()))];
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
    const num = (key: string, label: string, min = 0, max = 1000000): IEditableProperty =>
      ({ key, label: tr(key, label), type: "number", min, max,
        validate: value => Number.isFinite(value) && value >= min && value <= max });
    if (this.profile) {
      const props = super.getEditableProperties();
      if (this.profile.product !== "terminal") props.push(
        { key: "citySize", type: "select", label: cityText("citySize"),
          options: ["small", "medium", "large"].map((value, i) => ({ value, label: cityText(value) + " · " + (8 + 2*i) + " " + cityText("wagons") })) },
        { key: "externalTrade", type: "checkbox", label: cityText("external") });
      props.push(
        { key: "freightTracks", label: cityText("freightTracks"), type: "industryBlockSelect" },
        { key: "simulationEnabled", label: tr("simulationEnabled", "Simulation enabled"), type: "checkbox" },
        { key: "cardSize", label: tr("cardSize", "Card size"), type: "select", options: [
          { value: "compact", label: "3 × 1" }, { value: "large", label: "3 × 2" }] },
        { key: "bg", label: tr("color", "Card color"), type: "colorpicker" });
      for (const key of cityDisplayKeys) {
        if (key==="cityMood" && this.profile.product==="terminal") continue;
        props.push({key,label:cityText(key),type:"checkbox"});
      }
      return props;
    }
    return [
      ...super.getEditableProperties(),
      { key: "cardSize", label: tr("cardSize", "Card size"), type: "select", options: [
        { value: "compact", label: "3 × 1" }, { value: "large", label: "3 × 2" },
      ] },
      { key: "simulationEnabled", label: tr("simulationEnabled", "Simulation enabled"), type: "checkbox" },
      { key: "bg", label: tr("color", "Card color"), type: "colorpicker" },
      { key: "loadingBlocks", label: tr("loadingBlocks", "Loading blocks"), type: "industryBlockSelect" },
      { key: "unloadingBlocks", label: tr("unloadingBlocks", "Unloading blocks"), type: "industryBlockSelect" },
      ...(this.isCity ? [num("cityGoodsQuantity", "Goods consumption per cycle (t)"), num("cityGoodsCapacity", "Goods capacity (t)", this.cityInitialGoods), num("cityInitialGoods", "Initial goods (t)", 0, this.cityGoodsCapacity)] : [{ key: "inputCargo", label: tr("inputCargo", "Input cargo"), type: "industryCargoSelect" } as IEditableProperty]),
      num("inputQuantity", "Consumption per cycle (t)"),
      num("inputCapacity", "Input capacity (t)", this.initialInputStock),
      num("initialInputStock", "Initial input stock (t)", 0, this.inputCapacity),
      ...(this.isCity ? [] : [{ key: "outputCargo", label: tr("outputCargo", "Output cargo"), type: "industryCargoSelect" } as IEditableProperty]),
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
