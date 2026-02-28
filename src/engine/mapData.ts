import type { MapRegion } from "./types";
import rawMap from "../../rules/map.json";

const regionMap: Record<string, MapRegion> = {};
const cardTerritoryMap: Record<string, MapRegion> = {};

for (const r of (rawMap as { regions: MapRegion[] }).regions) {
  regionMap[r.id] = r;
  if (r.cardTerritory) {
    cardTerritoryMap[r.cardTerritory] = r;
  }
}

export const MAP_REGIONS: Record<string, MapRegion> = regionMap;

export function getRegionByCardTerritory(territory: string): MapRegion | undefined {
  return cardTerritoryMap[territory];
}
