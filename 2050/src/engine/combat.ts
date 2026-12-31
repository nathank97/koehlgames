import type { CombatResult } from "./types";
import { COMBAT } from "./constants";
import { mulberry32 } from "./prng";

/**
 * Resolve combat between attacker and defender.
 * Uses deterministic PRNG, each unit rolls 1d6.
 * Attacker: armies hit on 3+, navies hit on 4+.
 * Defender: armies hit on 2+, navies hit on 3+ (threshold reduced by 1).
 * Hits remove opponent units simultaneously (armies first, then navies).
 * Returns combat result and new RNG counter.
 */
export function resolveCombat(
  seed: number,
  counter: number,
  attackerId: string,
  defenderId: string,
  region: string,
  atkArmies: number,
  atkNavies: number,
  defArmies: number,
  defNavies: number
): { result: CombatResult; counter: number } {
  let c = counter;
  const attackerRolls: number[] = [];
  const defenderRolls: number[] = [];

  // Roll for attacker
  let attackerHits = 0;
  for (let i = 0; i < atkArmies; i++) {
    const r = mulberry32(seed, c);
    c = r.counter;
    const roll = Math.floor(r.value * COMBAT.diceSides) + 1;
    attackerRolls.push(roll);
    if (roll >= COMBAT.armyHitThreshold) attackerHits++;
  }
  for (let i = 0; i < atkNavies; i++) {
    const r = mulberry32(seed, c);
    c = r.counter;
    const roll = Math.floor(r.value * COMBAT.diceSides) + 1;
    attackerRolls.push(roll);
    if (roll >= COMBAT.navyHitThreshold) attackerHits++;
  }

  // Roll for defender (reduced thresholds)
  let defenderHits = 0;
  const defArmyThreshold = COMBAT.armyHitThreshold - COMBAT.defenderBonusReduction;
  const defNavyThreshold = COMBAT.navyHitThreshold - COMBAT.defenderBonusReduction;
  for (let i = 0; i < defArmies; i++) {
    const r = mulberry32(seed, c);
    c = r.counter;
    const roll = Math.floor(r.value * COMBAT.diceSides) + 1;
    defenderRolls.push(roll);
    if (roll >= defArmyThreshold) defenderHits++;
  }
  for (let i = 0; i < defNavies; i++) {
    const r = mulberry32(seed, c);
    c = r.counter;
    const roll = Math.floor(r.value * COMBAT.diceSides) + 1;
    defenderRolls.push(roll);
    if (roll >= defNavyThreshold) defenderHits++;
  }

  // Apply losses simultaneously — armies absorb hits first, then navies
  const defLostArmies = Math.min(defArmies, attackerHits);
  const defLostNavies = Math.min(defNavies, Math.max(0, attackerHits - defArmies));

  const atkLostArmies = Math.min(atkArmies, defenderHits);
  const atkLostNavies = Math.min(atkNavies, Math.max(0, defenderHits - atkArmies));

  const remainingDefArmies = defArmies - defLostArmies;
  const remainingDefNavies = defNavies - defLostNavies;

  // Attacker wins if defender has no units left
  const attackerWins = remainingDefArmies <= 0 && remainingDefNavies <= 0;

  return {
    result: {
      attackerId,
      defenderId,
      region,
      attackerArmies: atkArmies,
      attackerNavies: atkNavies,
      defenderArmies: defArmies,
      defenderNavies: defNavies,
      attackerLosses: { armies: atkLostArmies, navies: atkLostNavies },
      defenderLosses: { armies: defLostArmies, navies: defLostNavies },
      attackerWins,
      rolls: { attacker: attackerRolls, defender: defenderRolls },
    },
    counter: c,
  };
}
