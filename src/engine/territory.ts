import type { GameState, SuperpowerId, TerritoryUnits } from "./types";
import { MAP_REGIONS } from "./mapData";

/**
 * Get all region IDs that belong to a superpower's home territory (land only).
 */
export function getHomeRegions(superpower: SuperpowerId): string[] {
  return Object.values(MAP_REGIONS)
    .filter((r) => r.type === "land" && r.superpower === superpower)
    .map((r) => r.id);
}

/**
 * Determine who controls a region based on unit presence.
 * Priority: player with units > default superpower owner > null
 */
export function getTerritoryController(state: GameState, regionId: string): string | null {
  // Check if any player has units there
  for (const pid of Object.keys(state.players)) {
    const playerTerritories = state.territories[pid];
    if (playerTerritories && playerTerritories[regionId]) {
      const units = playerTerritories[regionId];
      if (units.armies > 0 || units.navies > 0) {
        return pid;
      }
    }
  }

  // Fall back to superpower default
  const region = MAP_REGIONS[regionId];
  if (region && region.superpower && region.superpower !== "neutral") {
    for (const pid of Object.keys(state.players)) {
      if (state.players[pid].superpower === region.superpower) {
        return pid;
      }
    }
  }

  return null;
}

/**
 * Check if armies can cross a sea zone (requires friendly navy in that zone).
 */
export function canArmiesCrossSeaZone(
  state: GameState,
  playerId: string,
  seaZone: string
): boolean {
  const region = MAP_REGIONS[seaZone];
  if (!region || region.type !== "sea") return false;

  const playerTerritories = state.territories[playerId];
  if (!playerTerritories || !playerTerritories[seaZone]) return false;

  return playerTerritories[seaZone].navies > 0;
}

/**
 * Get valid move targets from a region for a player.
 * Armies: can move to adjacent land, or across sea zones if friendly navy present.
 * Navies: can move to adjacent sea zones.
 */
export function getValidMoveTargets(
  state: GameState,
  playerId: string,
  fromRegion: string,
  unitType: "army" | "navy"
): string[] {
  const region = MAP_REGIONS[fromRegion];
  if (!region) return [];

  const targets: string[] = [];

  if (unitType === "army") {
    // Armies must be on land
    if (region.type !== "land") return [];

    for (const adjId of region.adjacency) {
      const adj = MAP_REGIONS[adjId];
      if (!adj) continue;

      if (adj.type === "land") {
        // Direct land-to-land adjacency
        targets.push(adjId);
      } else if (adj.type === "sea") {
        // Can cross sea zone if friendly navy present
        if (canArmiesCrossSeaZone(state, playerId, adjId)) {
          // Add all land regions adjacent to this sea zone (except origin)
          for (const seaAdjId of adj.adjacency) {
            const seaAdj = MAP_REGIONS[seaAdjId];
            if (seaAdj && seaAdj.type === "land" && seaAdjId !== fromRegion) {
              targets.push(seaAdjId);
            }
          }
        }
      }
    }
  } else {
    // Navies must be on sea
    if (region.type !== "sea") return [];

    for (const adjId of region.adjacency) {
      const adj = MAP_REGIONS[adjId];
      if (adj && adj.type === "sea") {
        targets.push(adjId);
      }
    }
  }

  // Deduplicate
  return [...new Set(targets)];
}

/**
 * Get all valid move targets from a region (combined army + navy targets).
 */
export function getAllValidMoveTargets(
  state: GameState,
  playerId: string,
  fromRegion: string
): string[] {
  const region = MAP_REGIONS[fromRegion];
  if (!region) return [];

  const armyTargets = region.type === "land" ? getValidMoveTargets(state, playerId, fromRegion, "army") : [];
  const navyTargets = region.type === "sea" ? getValidMoveTargets(state, playerId, fromRegion, "navy") : [];

  return [...new Set([...armyTargets, ...navyTargets])];
}

/**
 * Recompute player.armies and player.navies totals from territory data.
 */
export function recomputeUnitTotals(state: GameState): void {
  for (const pid of Object.keys(state.players)) {
    let totalArmies = 0;
    let totalNavies = 0;
    const playerTerritories = state.territories[pid];
    if (playerTerritories) {
      for (const units of Object.values(playerTerritories)) {
        totalArmies += units.armies;
        totalNavies += units.navies;
      }
    }
    state.players[pid].armies = totalArmies;
    state.players[pid].navies = totalNavies;
  }
}

/**
 * Get units at a region for a player.
 */
export function getUnitsAt(state: GameState, playerId: string, regionId: string): TerritoryUnits {
  const playerTerritories = state.territories[playerId];
  if (!playerTerritories || !playerTerritories[regionId]) {
    return { armies: 0, navies: 0 };
  }
  return playerTerritories[regionId];
}

/**
 * Set units at a region for a player. Removes entry if both zero.
 */
export function setUnitsAt(
  state: GameState,
  playerId: string,
  regionId: string,
  armies: number,
  navies: number
): void {
  if (!state.territories[playerId]) {
    state.territories[playerId] = {};
  }
  if (armies <= 0 && navies <= 0) {
    delete state.territories[playerId][regionId];
  } else {
    state.territories[playerId][regionId] = { armies, navies };
  }
}
