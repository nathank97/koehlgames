// Strategic Reserves constants from rulebook v2.8

export const SALARIES = {
  perArmy: 10,
  perNavy: 10,
  perCompany: 50,
} as const;

export const BUILD_COSTS = {
  conventional: {
    cash: 300,
    resources: { mineral: 1, oil: 1, grain: 1 },
    produces: 3, // 3 armies and/or navies
  },
  icbm: {
    cash: 500,
    resources: { mineral: 1 },
    produces: 1,
    requiresTech: true,
  },
  abm: {
    cash: 1000,
    resources: { mineral: 2 },
    produces: 1,
    requiresTech: true,
  },
} as const;

export const STORAGE_MAX = 12;
export const FINANCIAL_MAX = 12;
export const FINANCIAL_MIN = 0;

// Interest table: index 0 = position 1, ... index 11 = position 12
// Values are in $100 BL (so 0.1 = $100B, 3.2 = $3200B)
// Stored as raw $B numbers to avoid floating point confusion
export const INTEREST_TABLE: readonly number[] = [
  100, 100, 200, 300, 400, 700, 800, 1200, 1400, 1800, 2400, 3200,
];

export const RESEARCH_COST_PER_FLIP = 200;
export const MAX_RESEARCH_PER_TURN = 3;

export const STARTING_CASH = 7000;
export const STARTING_ARMIES_NAVIES = 9;
export const STARTING_COMPANIES_STANDARD = 3;
export const STARTING_COMPANIES_FAST = 6;

export const MAX_PLAYERS = 8;

export const COMMODITY_START_PRICE = 500;
export const COMMODITY_PRICE_MIN = 100;
export const COMMODITY_PRICE_MAX = 1000;

export const NET_WORTH_VALUES = {
  company: 1200,
  companyBlockaded: 600,
  armyOrNavy: 200,
  icbm: 1000,
  abm: 2000,
} as const;

// Bond/loan unit = $1000 BL
export const BOND_LOAN_UNIT = 1000;

// Trade
export const MAX_TRADES_PER_PHASE = 3;
export const COMMODITY_PRICE_STEP = 100;

// Combat
export const COMBAT = {
  armyHitThreshold: 3,   // armies hit on 3+ (d6)
  navyHitThreshold: 4,   // navies hit on 4+ (d6)
  defenderBonusReduction: 1, // defender thresholds reduced by 1
  diceSides: 6,
} as const;
