import type { Power } from "../map/provinces";

export type UnitType = "A" | "F";
/** loc is a province id, with a coast for fleets on a split coast: "par", "stp/sc". */
export interface Unit { power: Power; type: UnitType; loc: string }

/** `unit`, `from` are province ids. `to` may carry a coast for fleets. */
export type Order =
  | { type: "hold"; unit: string }
  | { type: "move"; unit: string; to: string; viaConvoy?: boolean }
  | { type: "support"; unit: string; from: string; to?: string }
  | { type: "convoy"; unit: string; from: string; to: string };

export type RetreatOrder = { type: "retreat"; unit: string; to: string } | { type: "disband"; unit: string };
export type BuildOrder = { type: "build"; unitType: UnitType; loc: string } | { type: "remove"; unit: string } | { type: "waive" };
export type AnyOrder = Order | RetreatOrder | BuildOrder;

export type Season = "spring" | "fall";
export type Phase = "movement" | "retreats" | "builds" | "over";

export interface Dislodged { unit: Unit; from: string; options: string[] }

export interface Board {
  year: number;
  season: Season;
  phase: Phase;
  units: Unit[];
  /** Who owns each supply center. Missing = nobody yet. */
  centers: Record<string, Power>;
  dislodged: Dislodged[];
  /** Two-player game only: who Italy joined after the coin toss. */
  italyJoined?: number;
}

export type OutcomeCode =
  | "moved" | "bounced" | "blocked" | "own-unit" | "no-convoy" | "convoy-failed"
  | "held" | "dislodged"
  | "supported" | "cut" | "unmatched"
  | "convoyed" | "idle-convoy"
  | "illegal"
  | "retreated" | "disbanded" | "retreat-clash"
  | "built" | "removed" | "waived";

/** What happened to one order, with the numbers behind it. */
export interface Outcome {
  power: Power;
  unit: Unit | null;
  order: AnyOrder;
  ok: boolean;
  code: OutcomeCode;
  /** The attack's strength, and what it had to beat. */
  strength?: number;
  against?: number;
  /** Provinces or units that caused the result. */
  by?: string[];
  /** The unit was also driven out of its province, from here. */
  dislodgedFrom?: string;
  /** Used the sea route. */
  convoy?: boolean;
  /** No orders were given for this unit. */
  missing?: boolean;
  /** Why an order was not legal, in plain words. */
  note?: string;
}

export interface Report {
  year: number;
  season: Season | "winter";
  phase: "movement" | "retreats" | "builds";
  before: Unit[];
  after: Unit[];
  centersBefore: Record<string, Power>;
  centersAfter: Record<string, Power>;
  outcomes: Outcome[];
  dislodged: Dislodged[];
  standoffs: string[];
  captured: { center: string; from?: Power; to: Power }[];
  eliminated: Power[];
}
