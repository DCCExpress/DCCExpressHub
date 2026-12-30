import type { MovementRouteRef } from "./movement";

export type Direction =
  | "forward"
  | "reverse";

export interface TurnoutInfo {
  address: number;
  closed: boolean;
}

export interface SensorInfo {
  address: number;
  active: boolean;
}

export interface AccessoryInfo {
  address: number;
  active: boolean;
}

export type FunctionBinding = {
  id: number;
  name: string;
};

export type LocoFunction = {
  id: string;
  number: number;
  name: string;
  bindingId?: number | null;
  icon: string;
  momentary: boolean;
  showOnLocoCard?: boolean;
  iconTintMode?: "original" | "tint";
  iconColor?: string;
  startupActive?: boolean;
  active?: boolean;
};

export type LocoTrainType =
  | "passenger"
  | "freight"
  | "mixed"
  | "maintenance"
  | "other";

export type LocoOccupancyDetectionPosition =
  | "forward"
  | "reverse"
  | "both";

export type LocoActionHook =
  | "beforeStart"
  | "afterStart"
  | "beforeStop"
  | "afterStop";

export type LocoAction =
  | {
      id: string;
      type: "setFunction";
      functionNumber: number;
      active: boolean;
    }
  | {
      id: string;
      type: "momentaryFunction";
      functionNumber: number;
      ms: number;
    }
  | {
      id: string;
      type: "playAudio";
      fileName: string;
    }
  | {
      id: string;
      type: "wait";
      ms: number;
    };

export type LocoActionHooks =
  Partial<Record<LocoActionHook, LocoAction[]>>;


export type LocoCounterSettings = {
  maxScaleSpeedKmh: number;
};

export type BlockActionHook =
  | "onTrainEnter"
  | "onTrainLeave";

export type BlockAction =
  | {
      id: string;
      type: "playAudio";
      fileName: string;
    }
  | {
      id: string;
      type: "wait";
      ms: number;
    };

export type BlockActionHooks =
  Partial<Record<BlockActionHook, BlockAction[]>>;

export type LocoCalibrationResult = {
  speedStep: number;
  direction:
    | "outbound"
    | "return";
  elapsedMs: number;
  millimetersPerSecond: number;
};

export type LocoCalibrationProfile = {
  routeRef: MovementRouteRef;
  routeLabel: string;
  routeLengthMm: number;
  maxSpeed: number;
  speedStep: number;
  updatedAt: string;
  results: LocoCalibrationResult[];
};

export type LocoPrecisionBrakingProfile = {
  /** Operator accepted the latest completed calibration. */
  validated?: boolean;
  /** Physical distance between start-OFF and destination-ON sensor reference points. */
  sensorDistanceMm?: number;
  routeRef?: MovementRouteRef;
  updatedAt?: string;
  trials?: Array<{
    dccStep: number;
    direction: Direction;
    approachMillimetersPerSecond: number;
    targetDistanceMm: number;
    actualDistanceMm: number;
    measuredAt: string;
    commandedRampSeconds?: number | null;
    isBaseline?: boolean | null;
    measuredLeadingWagonsMm?: number | null;
    verifiedCoastMmS?: number | null;
  }>;
};

export type LocoDecoderProfile = {
  /** Last successful service-track reads, indexed by DCC CV number. */
  cvValues: Record<string, number>;
  readAt?: string;
  source: "service";
  /** A read failure must never be interpreted as a CV value of zero. */
};

export type Loco = {
  id: string;
  name: string;
  notes?: string;
  address: number;
  /** Whether this locomotive is currently on the layout. Legacy entries default to active. */
  active?: boolean;
  maxSpeed: number;
  /** Stored low-speed preset (DCC step); not yet used by automation. */
  minimumSpeed?: number;
  /** Stored medium-speed preset (DCC step); not yet used by automation. */
  mediumSpeed?: number;
  /** DCC step for automated movements and precision braking trials. */
  cruisingSpeed?: number;
  invert: boolean;
  image?: string;
  length: number;
  locomotiveLengthMm?: number;
  wagonsLengthMm?: number;
  wagonIds?: string[];
  trainConsistMode?: "pull" | "push";
  trainType?: LocoTrainType;
  occupancyDetectionPosition?: LocoOccupancyDetectionPosition;
  /** Detector reference measured from train's physical forward end, in mm. */
  trainDetectionOffsetMm?: number;
  /** Reserved clearance beyond the inferred train envelope, in mm. */
  trainClearanceMarginMm?: number;
  /** True only when the complete consist remains electrically detectable to its last vehicle. */
  entireTrainDetectable?: boolean;
  lastRunAt?: string;
  odometerKm?: number;
  operatingHours?: number;
  counterSettings?: Partial<LocoCounterSettings>;
  functions: LocoFunction[];
  actions?: LocoActionHooks;
  calibration?: LocoCalibrationProfile;
  precisionBraking?: LocoPrecisionBrakingProfile;
  decoderProfile?: LocoDecoderProfile;
};

export type ReservationOwnerType =
  | "task"
  | "client"
  | "system";

export type LocoReservation = {
  locoAddress: number;
  ownerId: string;
  ownerType: ReservationOwnerType;
  ownerName?: string;
  reason?: string;
  reservedAt: number;
};

export type LocoState = {
  address: number;
  speed: number;
  speedSteps?: 14 | 28 | 128 | null;
  direction: Direction;
  lastRunAt?: string;
  orientationReversed?: boolean;

  /**
   * F0..F28 bitmask.
   * F0 = bit 0, F28 = bit 28.
   * Use unsigned JS bit operations (>>>).
   */
  functionsMask: number;

  reservation?: LocoReservation;
};

export type BlockState = {
  closureReason?: string;
  closureSensor?: number;
  closureName?: string;
  blockId: string;
  locoId: string | null;
  locoAddress?: number;
};

export type CommandCenterType =
  | "z21"
  | "dcc-ex-tcp"
  | "dcc-ex-serial"
  | "simulator";

export interface ICommandCenter {
  name?: string;
  type: CommandCenterType;
  z21: {
    host?: string;
    port?: number;
  };
  dccexTcp: {
    host?: string;
    port?: number;
    init?: string;
  };
  dccexSerial: {
    serialPort?: string;
    baudRate?: number;
    init?: string;
  };
  autoConnect?: boolean;
}

export interface PowerInfo {
  trackVoltageOn: boolean;
  emergencyStop: boolean;
  shortCircuit: boolean;
  current: number;
}
