import { Point } from "../../../domain/Rect";
import { TrackSingleDriveTurnoutElement } from "./TrackSingleDriveTurnoutElement";
export abstract class TrackTurnoutElement extends TrackSingleDriveTurnoutElement {
  abstract getConnections(): {
    entry: Point;
    straight: Point;
    div: Point;
  };
}
