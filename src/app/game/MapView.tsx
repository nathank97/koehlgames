"use client";

import { useState, useMemo } from "react";
import mapLayout from "../../../rules/map_layout.json";
import mapData from "../../../rules/map.json";

interface TerritoryUnits {
  armies: number;
  navies: number;
}

interface MapRegion {
  id: string;
  displayName: string;
  type: "land" | "sea";
  superpower?: string;
  adjacency: string[];
}

interface MapViewProps {
  territories: Record<string, Record<string, TerritoryUnits>>;
  players: Record<string, { superpower: string; displayName: string }>;
  phase: string;
  yourPlayerId: string;
  deploymentRemaining?: Record<string, number>;
  homeRegions?: string[];
  onRegionClick?: (regionId: string) => void;
  selectedRegion?: string | null;
  validTargets?: string[];
}

const SUPERPOWER_COLORS: Record<string, string> = {
  usa: "#22c55e",
  commonwealth: "#a855f7",
  brazil: "#f97316",
  eu: "#3b82f6",
  russia: "#ef4444",
  china: "#fca5a5",
  japan: "#84cc16",
  neutral: "#71717a",
};

const regions: Record<string, MapRegion> = {};
for (const r of (mapData as { regions: MapRegion[] }).regions) {
  regions[r.id] = r;
}

const layout = mapLayout.regions as Record<string, { x: number; y: number }>;

export default function MapView({
  territories,
  players,
  phase,
  yourPlayerId,
  deploymentRemaining,
  homeRegions,
  onRegionClick,
  selectedRegion,
  validTargets,
}: MapViewProps) {
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);

  // Build controller map: regionId -> playerId
  const controllerMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [pid, terrs] of Object.entries(territories)) {
      for (const [rid, units] of Object.entries(terrs)) {
        if (units.armies > 0 || units.navies > 0) {
          map[rid] = pid;
        }
      }
    }
    return map;
  }, [territories]);

  // Get total units at a region across all players
  const getRegionUnits = (regionId: string): { armies: number; navies: number; owner: string | null } => {
    for (const [pid, terrs] of Object.entries(territories)) {
      if (terrs[regionId] && (terrs[regionId].armies > 0 || terrs[regionId].navies > 0)) {
        return { ...terrs[regionId], owner: pid };
      }
    }
    return { armies: 0, navies: 0, owner: null };
  };

  const getRegionColor = (regionId: string): string => {
    const controllerId = controllerMap[regionId];
    if (controllerId && players[controllerId]) {
      return SUPERPOWER_COLORS[players[controllerId].superpower] || SUPERPOWER_COLORS.neutral;
    }
    const region = regions[regionId];
    if (region?.superpower && region.superpower !== "neutral") {
      // Check if a player owns this superpower
      for (const p of Object.values(players)) {
        if (p.superpower === region.superpower) {
          return SUPERPOWER_COLORS[region.superpower] + "60"; // dim version
        }
      }
    }
    return SUPERPOWER_COLORS.neutral;
  };

  // Adjacency lines
  const adjacencyLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number; key: string }[] = [];
    const seen = new Set<string>();

    for (const [rid, region] of Object.entries(regions)) {
      const pos = layout[rid];
      if (!pos) continue;

      for (const adjId of region.adjacency) {
        const adjPos = layout[adjId];
        if (!adjPos) continue;

        const key = [rid, adjId].sort().join("-");
        if (seen.has(key)) continue;
        seen.add(key);

        lines.push({ x1: pos.x, y1: pos.y, x2: adjPos.x, y2: adjPos.y, key });
      }
    }

    return lines;
  }, []);

  const isClickable = (regionId: string): boolean => {
    if (!onRegionClick) return false;
    if (phase === "deployment") {
      return homeRegions?.includes(regionId) ?? false;
    }
    if (selectedRegion) {
      return validTargets?.includes(regionId) ?? false;
    }
    return true;
  };

  return (
    <svg
      viewBox="0 0 1150 650"
      className="w-full h-full"
      style={{ minHeight: "300px" }}
    >
      <rect width="1150" height="650" fill="#18181b" />

      {/* Adjacency lines */}
      {adjacencyLines.map((line) => (
        <line
          key={line.key}
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          stroke="#27272a"
          strokeWidth="0.5"
        />
      ))}

      {/* Region nodes */}
      {Object.entries(layout).map(([rid, pos]) => {
        const region = regions[rid];
        if (!region) return null;

        const isSea = region.type === "sea";
        const units = getRegionUnits(rid);
        const color = getRegionColor(rid);
        const isSelected = selectedRegion === rid;
        const isValidTarget = validTargets?.includes(rid);
        const isHovered = hoveredRegion === rid;
        const clickable = isClickable(rid);
        const radius = isSea ? 8 : 11;

        return (
          <g
            key={rid}
            onClick={() => clickable && onRegionClick?.(rid)}
            onMouseEnter={() => setHoveredRegion(rid)}
            onMouseLeave={() => setHoveredRegion(null)}
            style={{ cursor: clickable ? "pointer" : "default" }}
          >
            {/* Selection ring */}
            {isSelected && (
              <circle cx={pos.x} cy={pos.y} r={radius + 4} fill="none" stroke="#fbbf24" strokeWidth="2" opacity="0.9" />
            )}
            {/* Valid target ring */}
            {isValidTarget && !isSelected && (
              <circle cx={pos.x} cy={pos.y} r={radius + 3} fill="none" stroke="#fbbf24" strokeWidth="1" strokeDasharray="3,2" opacity="0.6" />
            )}

            {/* Main circle */}
            <circle
              cx={pos.x}
              cy={pos.y}
              r={radius}
              fill={isSea ? "#1e3a5f" : color}
              stroke={isHovered ? "#fff" : isSea ? "#2563eb40" : color}
              strokeWidth={isHovered ? 2 : isSea ? 1 : 0.5}
              strokeDasharray={isSea ? "2,2" : undefined}
              opacity={isSea ? 0.6 : 0.85}
            />

            {/* Unit count label */}
            {units.armies > 0 && (
              <text
                x={pos.x}
                y={pos.y + 1}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#fff"
                fontSize="8"
                fontWeight="bold"
                style={{ pointerEvents: "none" }}
              >
                {units.armies}
              </text>
            )}
            {units.navies > 0 && (
              <text
                x={pos.x}
                y={pos.y + 1}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#93c5fd"
                fontSize="8"
                fontWeight="bold"
                style={{ pointerEvents: "none" }}
              >
                {units.navies}N
              </text>
            )}

            {/* Hover tooltip */}
            {isHovered && (
              <g>
                <rect
                  x={pos.x - 50}
                  y={pos.y - radius - 22}
                  width={100}
                  height={18}
                  rx={3}
                  fill="#000"
                  opacity="0.85"
                />
                <text
                  x={pos.x}
                  y={pos.y - radius - 10}
                  textAnchor="middle"
                  fill="#e4e4e7"
                  fontSize="7"
                  style={{ pointerEvents: "none" }}
                >
                  {region.displayName}
                  {units.armies > 0 ? ` (${units.armies}A` : ""}
                  {units.navies > 0 ? `${units.armies > 0 ? "/" : " ("}${units.navies}N` : ""}
                  {(units.armies > 0 || units.navies > 0) ? ")" : ""}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
