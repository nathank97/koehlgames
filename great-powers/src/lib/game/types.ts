/** What the server sends to a player's browser. Only that player's own secrets are ever in here. */
import type { Power } from "../map/provinces";
import type { AnyOrder, Board, BuildOrder, Order, Report, RetreatOrder } from "../engine/types";
import type { Ending } from "../engine/game";
import type { Proposal, ProposalStatus } from "../diplomacy/proposals";
import type { Difficulty } from "../ai/search";
import type { Config } from "./config";

export type GameStatus = "lobby" | "active" | "over";
export interface SeatInfo { power: Power; name: string; human: boolean; player?: string; me?: boolean; level?: Difficulty; personality?: string; final?: boolean; submitted?: boolean; acting?: boolean; missed?: number; takeover?: boolean }
export interface LobbyMember { id: string; name: string; me: boolean; host: boolean; ready: boolean; want: number | null }
/** Everything all players in the match may see. */
export interface PublicGame {
  id: string; code: string; name: string; status: GameStatus; version: number; config: Config;
  hostName: string; iAmHost: boolean;
  members: LobbyMember[];
  board: Board | null; phaseNo: number; stage: "talk" | "orders" | "retreats" | "builds" | null;
  phaseStart: number | null; deadline: number | null; endsAt: number | null;
  paused: { until: number | null } | null;
  seats: SeatInfo[];
  votes: { kind: string; yes: string[]; need: number }[];
  ending: (Ending & { at: number }) | null;
  next: string | null;
  messagesSent?: Partial<Record<Power, number>>;
  lastReport: number;
}
export interface PowerOrders { draft: AnyOrder[]; submitted: AnyOrder[] | null; final: boolean }
export interface Conversation { id: string; kind: "public" | "private" | "group"; name: string | null; members: Power[]; read: number; muted: boolean }
export interface PlanMark { from: string; to?: string; kind: "move" | "support" | "defend" | "convoy" | "note"; note?: string; power?: Power }
export interface Plan { id: string; name: string; marks: PlanMark[] }
export interface Message { id: number; rev: number; conv: string; from: Power | null; text: string; replyTo: number | null; when: string; at: number; proposal?: Proposal; status?: ProposalStatus; answers?: Partial<Record<Power, "accepted" | "declined" | "countered">>; plan?: PlanMark[] }
export interface Sync {
  now: number;
  game?: PublicGame;
  mine?: { powers: Power[]; orders: Partial<Record<Power, PowerOrders>>; rev: string; votes: Record<string, boolean>; plans: Plan[]; canTalk: boolean; replaceCode?: string };
  convs?: Conversation[];
  msgs?: Message[];
  rev: number;
}
export interface GameCard {
  id: string; name: string; code: string; status: GameStatus; powers: Power[]; season: string; phase: string; centers: number; deadline: number | null; unread: number;
  need: "action" | "submitted" | "waiting" | "retreat" | "build" | "over" | "paused" | "lobby"; final: boolean; ending: Ending | null; solo: boolean; updated: number; people: number;
}
export type { AnyOrder, Board, BuildOrder, Order, Report, RetreatOrder };
