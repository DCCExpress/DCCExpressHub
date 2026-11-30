import { getDirectionXy } from "../../../domain/helpers";
import { ELEMENT_TYPES } from "../../../domain/layout/elementTypes";
import { Point } from "../../../domain/Rect";
import { generateId } from "../../../helpers";
import type { TrackTurnoutDoubleSingleElementDto } from "../../../domain/layout/layoutDto";
import type { NeighborPointPair } from "../core/BaseElement";
import type { DoubleTurnoutConnections, DoubleTurnoutSide } from "./TrackTurnoutDoubleElement";
import { TrackSingleDriveTurnoutElement } from "./TrackSingleDriveTurnoutElement";

export class TrackTurnoutDoubleSingleElement extends TrackSingleDriveTurnoutElement {
  override type: typeof ELEMENT_TYPES.TRACK_TURNOUT_DOUBLE_SINGLE = ELEMENT_TYPES.TRACK_TURNOUT_DOUBLE_SINGLE;
  override name: string = ELEMENT_TYPES.TRACK_TURNOUT_DOUBLE_SINGLE;

  override getConnections(): DoubleTurnoutConnections {
    return {
      aStraight: getDirectionXy(this.pos, this.rotation + 180),
      aDiv: getDirectionXy(this.pos, this.rotation + 225),
      bStraight: getDirectionXy(this.pos, this.rotation),
      bDiv: getDirectionXy(this.pos, this.rotation + 45),
    };
  }
  override getNextItemXy(): Point { const c = this.getConnections(); return this.isClosed ? c.bStraight : c.bDiv; }
  override getPrevItemXy(): Point { return this.getConnections().aStraight; }
  override getNeigbordsXy(): Point[] { return Object.values(this.getConnections()); }
  override getNeighborPointPairs(): NeighborPointPair[] {
    const c = this.getConnections();
    return [[c.aStraight, c.bStraight], [c.aDiv, c.bDiv]];
  }
  getAllowedRoutes() {
    const route = (from: DoubleTurnoutSide, to: DoubleTurnoutSide, closed: boolean) => ({
      from, to, turnoutStates: [{ address: this.turnoutAddress, closed }],
    });
    return [route("aStraight","bStraight",true), route("aDiv","bDiv",true),
      route("aStraight","bDiv",false), route("aDiv","bStraight",false)];
  }
  override drawTurnout(ctx: CanvasRenderingContext2D, closed: boolean): void {
    const c = this.getConnections();
    const point = (p: Point, inset = 0) => ({
      x: this.centerX + Math.sign(p.x-this.pos.x)*(this.width/2-inset),
      y: this.centerY + Math.sign(p.y-this.pos.y)*(this.height/2-inset),
    });
    const line = (a: Point, b: Point, inset = 0) => {
      const p=point(a,inset), q=point(b,inset);
      ctx.moveTo(p.x,p.y); ctx.lineTo(q.x,q.y);
    };
    const curve = (a: Point,b: Point,inset=0) => {
      const p=point(a,inset), q=point(b,inset);
      ctx.moveTo(p.x,p.y);
      ctx.bezierCurveTo(p.x+(this.centerX-p.x)*0.45,p.y+(this.centerY-p.y)*0.45,
        q.x+(this.centerX-q.x)*0.45,q.y+(this.centerY-q.y)*0.45,q.x,q.y);
    };
    ctx.beginPath(); ctx.strokeStyle=this.TrackPrimaryColor; ctx.lineWidth=this.TrackWidth7;
    line(c.aStraight,c.bStraight); line(c.aDiv,c.bDiv);
    if (!closed) { curve(c.aStraight,c.bDiv); curve(c.aDiv,c.bStraight); }
    ctx.stroke();
    ctx.beginPath(); ctx.strokeStyle=this.stateColor; ctx.lineWidth=this.TrackWidth3;
    const inset=this.width/5;
    if (closed) { line(c.aStraight,c.bStraight,inset); line(c.aDiv,c.bDiv,inset); }
    else { curve(c.aStraight,c.bDiv,inset); curve(c.aDiv,c.bStraight,inset); }
    ctx.stroke();
    ctx.beginPath(); ctx.lineWidth=1; ctx.strokeStyle="black";
    ctx.fillStyle=this.locked?this.turnoutLockedColor:this.turnoutUnLockedColor;
    ctx.arc(this.centerX,this.centerY,3,0,2*Math.PI); ctx.fill(); ctx.stroke();
  }
  override toJSON(): TrackTurnoutDoubleSingleElementDto {
    return {
      ...super.toJSON(),
      type: ELEMENT_TYPES.TRACK_TURNOUT_DOUBLE_SINGLE,
      address: this.address,
      length: this.length,
      turnoutAddress: this.turnoutAddress,
      turnoutClosedValue: this.turnoutClosedValue,
    };
  }
  static fromJSON(data: TrackTurnoutDoubleSingleElementDto): TrackTurnoutDoubleSingleElement {
    const element = new TrackTurnoutDoubleSingleElement(data.x, data.y);
    element.id = data.id;
    element.name = data.name;
    element.layerName = data.layerName;
    element.rotation = data.rotation;
    element.rotationStep = data.rotationStep;
    element.address = data.address;
    element.length = data.length;
    element.turnoutAddress = data.turnoutAddress ?? 0;
    element.outputMode = data.outputMode === "vpin" ? "vpin" : "accessory";
    element.turnoutClosedValue = data.turnoutClosedValue;
    element.bg = data.bg;
    element.fg = data.fg;
    element.readTurnoutConfiguration(data);
    return element;
  }
  override clone(): TrackTurnoutDoubleSingleElement {
    const copy = new TrackTurnoutDoubleSingleElement(this.x, this.y);
    copy.id = generateId();
    copy.rotation = this.rotation;
    copy.rotationStep = this.rotationStep;
    copy.selected = this.selected;
    copy.address = this.address;
    copy.length = this.length;
    copy.turnoutAddress = this.turnoutAddress;
    copy.outputMode = this.outputMode;
    copy.turnoutClosed = this.turnoutClosed;
    copy.turnoutClosedValue = this.turnoutClosedValue;
    copy.readTurnoutConfiguration(this);
    return copy;
  }
}
