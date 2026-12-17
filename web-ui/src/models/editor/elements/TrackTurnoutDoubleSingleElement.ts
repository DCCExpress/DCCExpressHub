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
  getActiveConnectionPairs(closed = this.isClosed): NeighborPointPair[] {
    const c = this.getConnections();
    return closed
      ? [[c.aStraight, c.bStraight], [c.aDiv, c.bDiv]]
      : [[c.aStraight, c.bDiv], [c.aDiv, c.bStraight]];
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
    const curve = (a: Point, b: Point, inset = 0, bend = 0.34) => {
      const p = point(a), q = point(b);
      const u = { x: p.x + (this.centerX - p.x) * bend, y: p.y + (this.centerY - p.y) * bend };
      const v = { x: q.x + (this.centerX - q.x) * bend, y: q.y + (this.centerY - q.y) * bend };
      // Trim the cubic for the state indicator instead of scaling it.
      const t0 = inset / this.width, t1 = 1 - t0;
      const at = (t: number) => {
        const m = 1 - t;
        return {
          x: m*m*m*p.x + 3*m*m*t*u.x + 3*m*t*t*v.x + t*t*t*q.x,
          y: m*m*m*p.y + 3*m*m*t*u.y + 3*m*t*t*v.y + t*t*t*q.y,
        };
      };
      const tangent = (t: number) => {
        const m = 1 - t;
        return {
          x: 3*(m*m*(u.x-p.x) + 2*m*t*(v.x-u.x) + t*t*(q.x-v.x)),
          y: 3*(m*m*(u.y-p.y) + 2*m*t*(v.y-u.y) + t*t*(q.y-v.y)),
        };
      };
      const first = at(t0), last = at(t1);
      const d0 = tangent(t0), d1 = tangent(t1), span = (t1 - t0) / 3;
      ctx.moveTo(first.x, first.y);
      ctx.bezierCurveTo(first.x + d0.x*span, first.y + d0.y*span,
        last.x - d1.x*span, last.y - d1.y*span, last.x, last.y);
    };
    ctx.beginPath();
    ctx.strokeStyle=this.TrackPrimaryColor;
    ctx.lineWidth= this.TrackWidth7;
    line(c.aStraight,c.bStraight); line(c.aDiv,c.bDiv);
    ctx.stroke();
    if (!closed) {
      ctx.beginPath();
      ctx.lineWidth = (this.TrackWidth7 + this.TrackWidth3) / 2;
      // A flatter black curve gives the inner rail a larger apparent radius.
      curve(c.aStraight,c.bDiv,0,0.34);
      curve(c.aDiv,c.bStraight,0,0.34);
      ctx.stroke();
    }
    ctx.lineWidth = this.TrackWidth3;
    const inset = this.width / 5;
    for (const [index, [from, to]] of this.getActiveConnectionPairs(closed).entries()) {
      ctx.beginPath();
      ctx.strokeStyle = this.getStateColor(this.routeConnectionIndices.includes(index));
      if (closed) {
        line(from, to, inset);
      } else {
        curve(from, to, inset);
      }
      ctx.stroke();
    }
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
