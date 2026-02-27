// ── Superpowers ──────────────────────────────────────────────
export type SuperpowerId =
  | "usa"
  | "commonwealth"
  | "brazil"
  | "eu"
  | "russia"
  | "china"
  | "japan";

export const SUPERPOWER_IDS: SuperpowerId[] = [
  "usa",
  "commonwealth",
  "brazil",
  "eu",
  "russia",
  "china",
  "japan",
];

export type SuperpowerOrNeutral = SuperpowerId | "neutral";

// ── Resources ───────────────────────────────────────────────
export type ResourceType = "mineral" | "oil" | "grain";

// ── Cards ───────────────────────────────────────────────────
export type TechType = "ABM" | "ICBM";

export interface TechCard {
  id: string;
  type: "tech";
  techType: TechType;
  name: string;
  description?: string;
}

export interface CompanyCard {
  id: string;
  type: "company";
  name: string;
  resourceType: ResourceType;
  territory: string;
  geographicalRegion: string;
  superpower: SuperpowerOrNeutral;
  production: Partial<Record<ResourceType, number>>;
}

export type ResearchCard = TechCard | CompanyCard;

// ── Turn / Phase ────────────────────────────────────────────
export type Phase =
  | "lobby"
  | "salaries"
  | "trade"
  | "combat"
  | "redeploy"
  | "build";

export const PHASE_ORDER: Phase[] = [
  "salaries",
  "trade",
  "combat",
  "redeploy",
  "build",
];

// ── Player State ────────────────────────────────────────────
export interface StorageTracks {
  mineral: number;
  oil: number;
  grain: number;
  abm: number;
  icbm: number;
}

export interface FinancialTracks {
  bonds: number; // 0–12
  loans: number; // 0–12
}

export interface PlayerState {
  playerId: string;
  displayName: string;
  superpower: SuperpowerId;
  cash: number; // private — never sent to other players
  storage: StorageTracks;
  finance: FinancialTracks;
  companies: string[]; // owned company card IDs (open)
  closedCompanies: string[]; // owned but closed (no salary/prod)
  hasAbmTech: boolean;
  hasIcbmTech: boolean;
  armies: number; // total on board (simplified until map added)
  navies: number;
  alive: boolean;
}

// ── Pending Decisions ───────────────────────────────────────
export interface SeizeDecision {
  id: string;
  cardId: string;
  controllerPlayerId: string; // who gets to decide
  resolved: boolean;
  seized?: boolean;
}

// ── Events (append-only log) ────────────────────────────────
export interface GameEvent {
  id: number;
  turn: number;
  phase: Phase;
  type: string;
  actorId?: string;
  message: string;
  data?: Record<string, unknown>;
  timestamp: number;
}

// ── Research Deck State ─────────────────────────────────────
export interface DeckState {
  drawPile: string[]; // card IDs, top = index 0
  dealt: string[]; // card IDs dealt to players at setup
}

// ── Game State ──────────────────────────────────────────────
export interface GameState {
  gameId: string;
  turn: number;
  phase: Phase;
  activePlayerIndex: number; // index into turnOrder
  turnOrder: string[]; // player IDs for this turn
  players: Record<string, PlayerState>;
  deck: DeckState;
  cards: Record<string, ResearchCard>; // all card definitions by ID
  pendingDecisions: SeizeDecision[];
  events: GameEvent[];
  rngSeed: number;
  rngCounter: number;
  createdAt: number;
  variant: "standard" | "fast";
  maxPlayers: number;
}

// ── Actions ─────────────────────────────────────────────────
export interface ResearchFlipAction {
  type: "RESEARCH_FLIP";
  playerId: string;
}

export interface SeizeDecisionAction {
  type: "SEIZE_DECISION";
  playerId: string;
  decisionId: string;
  seize: boolean;
}

export interface StartGameAction {
  type: "START_GAME";
  playerId: string; // host
}

export type GameAction =
  | ResearchFlipAction
  | SeizeDecisionAction
  | StartGameAction;

// ── Validation Result ───────────────────────────────────────
export interface ValidationError {
  code: string;
  ruleId: string;
  message: string;
  details?: Record<string, unknown>;
}

export type ValidationResult =
  | { ok: true }
  | { ok: false; error: ValidationError };

// ── Apply Result ────────────────────────────────────────────
export interface ApplyResult {
  newState: GameState;
  events: GameEvent[];
}

// ── Sanitized state (what a specific player sees) ───────────
export interface SanitizedPlayerState {
  playerId: string;
  displayName: string;
  superpower: SuperpowerId;
  cash?: number; // only included for the requesting player
  storage: StorageTracks;
  finance: FinancialTracks;
  companies: string[];
  closedCompanies: string[];
  hasAbmTech: boolean;
  hasIcbmTech: boolean;
  armies: number;
  navies: number;
  alive: boolean;
}

export interface SanitizedGameState {
  gameId: string;
  turn: number;
  phase: Phase;
  activePlayerIndex: number;
  turnOrder: string[];
  players: Record<string, SanitizedPlayerState>;
  deckRemaining: number; // just the count
  pendingDecisions: SeizeDecision[];
  events: GameEvent[];
  variant: "standard" | "fast";
  maxPlayers: number;
}

// ── Lobby ───────────────────────────────────────────────────
export interface LobbySlot {
  playerId: string;
  displayName: string;
  superpower?: SuperpowerId;
  ready: boolean;
}

export interface LobbyState {
  gameId: string;
  hostId: string;
  slots: LobbySlot[];
  maxPlayers: number;
  variant: "standard" | "fast";
  inviteToken: string;
  createdAt: number;
}
