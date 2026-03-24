"use client";

import { useState, useMemo, useRef, useCallback, useEffect } from "react";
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

interface Transform {
  scale: number;
  x: number;
  y: number;
}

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
  const [transform, setTransform] = useState<Transform>({ scale: 1, x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef({ startClientX: 0, startClientY: 0, startTx: 0, startTy: 0 });
  const hasDraggedRef = useRef(false);
  const touchRef = useRef<{
    x: number; y: number; tx: number; ty: number; dist?: number; scale?: number;
  } | null>(null);

  // Build controller map
  const controllerMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [pid, terrs] of Object.entries(territories)) {
      for (const [rid, units] of Object.entries(terrs)) {
        if (units.armies > 0 || units.navies > 0) map[rid] = pid;
      }
    }
    return map;
  }, [territories]);

  const getRegionUnits = (regionId: string) => {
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
      for (const p of Object.values(players)) {
        if (p.superpower === region.superpower) {
          return SUPERPOWER_COLORS[region.superpower] + "60";
        }
      }
    }
    return SUPERPOWER_COLORS.neutral;
  };

  const adjacencyLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number; key: string; isSea: boolean }[] = [];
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
        const adjRegion = regions[adjId];
        const isSea = region.type === "sea" || adjRegion?.type === "sea";
        lines.push({ x1: pos.x, y1: pos.y, x2: adjPos.x, y2: adjPos.y, key, isSea });
      }
    }
    return lines;
  }, []);

  const isClickable = (regionId: string): boolean => {
    if (!onRegionClick) return false;
    if (phase === "deployment") return homeRegions?.includes(regionId) ?? false;
    if (selectedRegion) return validTargets?.includes(regionId) ?? false;
    return true;
  };

  // ── Zoom helpers ───────────────────────────────────────────
  const getRect = () => svgRef.current?.getBoundingClientRect() ?? null;

  const clampTransform = (t: Transform): Transform => {
    return { ...t, scale: Math.max(0.4, Math.min(8, t.scale)) };
  };

  const zoomAtPoint = useCallback((factor: number, cx: number, cy: number) => {
    setTransform((prev) => {
      const newScale = Math.max(0.4, Math.min(8, prev.scale * factor));
      const newX = cx - (cx - prev.x) * (newScale / prev.scale);
      const newY = cy - (cy - prev.y) * (newScale / prev.scale);
      return clampTransform({ scale: newScale, x: newX, y: newY });
    });
  }, []);

  const zoomCenter = useCallback((factor: number) => {
    zoomAtPoint(factor, 575, 325);
  }, [zoomAtPoint]);

  const resetView = useCallback(() => {
    setTransform({ scale: 1, x: 0, y: 0 });
  }, []);

  // ── Wheel zoom ─────────────────────────────────────────────
  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const rect = getRect();
    if (!rect) return;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const cx = (e.clientX - rect.left) / rect.width * 1150;
    const cy = (e.clientY - rect.top) / rect.height * 650;
    zoomAtPoint(factor, cx, cy);
  }, [zoomAtPoint]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);

  // ── Mouse drag pan ─────────────────────────────────────────
  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    hasDraggedRef.current = false;
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startTx: transform.x,
      startTy: transform.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isDragging) return;
    const rect = getRect();
    if (!rect) return;
    const dx = (e.clientX - dragRef.current.startClientX) / rect.width * 1150;
    const dy = (e.clientY - dragRef.current.startClientY) / rect.height * 650;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasDraggedRef.current = true;
    setTransform((prev) => ({
      ...prev,
      x: dragRef.current.startTx + dx,
      y: dragRef.current.startTy + dy,
    }));
  };

  const handleMouseUp = () => setIsDragging(false);

  // ── Touch pan + pinch zoom ─────────────────────────────────
  const handleTouchStart = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 1) {
      touchRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        tx: transform.x,
        ty: transform.y,
      };
    } else if (e.touches.length === 2) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      touchRef.current = {
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        tx: transform.x,
        ty: transform.y,
        dist: Math.sqrt(dx * dx + dy * dy),
        scale: transform.scale,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = getRect();
    if (!rect || !touchRef.current) return;

    if (e.touches.length === 1 && touchRef.current.dist === undefined) {
      const dx = (e.touches[0].clientX - touchRef.current.x) / rect.width * 1150;
      const dy = (e.touches[0].clientY - touchRef.current.y) / rect.height * 650;
      setTransform((prev) => ({
        ...prev,
        x: touchRef.current!.tx + dx,
        y: touchRef.current!.ty + dy,
      }));
    } else if (e.touches.length === 2 && touchRef.current.dist !== undefined) {
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      const newDist = Math.sqrt(dx * dx + dy * dy);
      const factor = newDist / touchRef.current.dist;
      const newScale = Math.max(0.4, Math.min(8, touchRef.current.scale! * factor));

      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const cx = (midX - rect.left) / rect.width * 1150;
      const cy = (midY - rect.top) / rect.height * 650;

      const newX = cx - (cx - touchRef.current.tx) * (newScale / touchRef.current.scale!);
      const newY = cy - (cy - touchRef.current.ty) * (newScale / touchRef.current.scale!);
      setTransform(clampTransform({ scale: newScale, x: newX, y: newY }));
    }
  };

  const handleTouchEnd = () => { touchRef.current = null; };

  const showLabels = transform.scale >= 1.8;

  return (
    <div className="relative w-full h-full select-none">
      <svg
        ref={svgRef}
        viewBox="0 0 1150 650"
        className="w-full h-full"
        style={{ cursor: isDragging ? "grabbing" : "grab" }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Background */}
        <defs>
          <radialGradient id="bgGrad" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stopColor="#1c1c21" />
            <stop offset="100%" stopColor="#111114" />
          </radialGradient>
        </defs>
        <rect width="1150" height="650" fill="url(#bgGrad)" />

        <g transform={`translate(${transform.x},${transform.y}) scale(${transform.scale})`}>
          {/* Adjacency lines */}
          {adjacencyLines.map((line) => (
            <line
              key={line.key}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke={line.isSea ? "#1e3a5f" : "#2d2d35"}
              strokeWidth={line.isSea ? "0.4" : "0.6"}
              strokeDasharray={line.isSea ? "2,3" : undefined}
              opacity={line.isSea ? 0.5 : 0.7}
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
            const radius = isSea ? 7 : 10;
            const hasUnits = units.armies > 0 || units.navies > 0;

            return (
              <g
                key={rid}
                onClick={() => {
                  if (!hasDraggedRef.current && clickable) onRegionClick?.(rid);
                }}
                onMouseEnter={() => setHoveredRegion(rid)}
                onMouseLeave={() => setHoveredRegion(null)}
                style={{ cursor: clickable ? "pointer" : "default" }}
              >
                {/* Glow for selected */}
                {isSelected && (
                  <circle
                    cx={pos.x} cy={pos.y} r={radius + 7}
                    fill={color + "25"} stroke="none"
                  />
                )}
                {/* Selection ring */}
                {isSelected && (
                  <circle
                    cx={pos.x} cy={pos.y} r={radius + 4}
                    fill="none" stroke="#fbbf24" strokeWidth="2" opacity="0.95"
                  />
                )}
                {/* Valid target ring */}
                {isValidTarget && !isSelected && (
                  <circle
                    cx={pos.x} cy={pos.y} r={radius + 3}
                    fill="none" stroke="#fbbf24" strokeWidth="1"
                    strokeDasharray="3,2" opacity="0.7"
                  />
                )}
                {/* Hover ring */}
                {isHovered && !isSelected && (
                  <circle
                    cx={pos.x} cy={pos.y} r={radius + 2}
                    fill="none" stroke="#ffffff" strokeWidth="1" opacity="0.4"
                  />
                )}

                {/* Main circle */}
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={radius}
                  fill={isSea ? "#0f2744" : color}
                  stroke={isSea ? "#1e4a80" : (isHovered ? color : color + "80")}
                  strokeWidth={isSea ? 0.8 : (isHovered ? 1.5 : 0.8)}
                  strokeDasharray={isSea ? "2,2" : undefined}
                  opacity={isSea ? 0.55 : (isHovered ? 1 : 0.82)}
                />

                {/* Superpower home dot (if uncaptured home territory) */}
                {!isSea && !hasUnits && region.superpower && region.superpower !== "neutral" && (
                  <circle
                    cx={pos.x} cy={pos.y} r={2.5}
                    fill={SUPERPOWER_COLORS[region.superpower] || SUPERPOWER_COLORS.neutral}
                    opacity={0.5}
                  />
                )}

                {/* Unit count */}
                {units.armies > 0 && (
                  <text
                    x={pos.x}
                    y={units.navies > 0 ? pos.y - 2 : pos.y + 1}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#fff"
                    fontSize="7"
                    fontWeight="bold"
                    style={{ pointerEvents: "none" }}
                  >
                    {units.armies}
                  </text>
                )}
                {units.navies > 0 && (
                  <text
                    x={pos.x}
                    y={units.armies > 0 ? pos.y + 5 : pos.y + 1}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#93c5fd"
                    fontSize="6"
                    fontWeight="bold"
                    style={{ pointerEvents: "none" }}
                  >
                    {units.navies}N
                  </text>
                )}

                {/* Region name label (visible at high zoom) */}
                {showLabels && !isSea && (
                  <text
                    x={pos.x}
                    y={pos.y + radius + 8}
                    textAnchor="middle"
                    fill="#9ca3af"
                    fontSize={6}
                    style={{ pointerEvents: "none" }}
                  >
                    {region.displayName}
                  </text>
                )}
                {showLabels && isSea && (
                  <text
                    x={pos.x}
                    y={pos.y + radius + 7}
                    textAnchor="middle"
                    fill="#4b7cb8"
                    fontSize={4.5}
                    fontStyle="italic"
                    style={{ pointerEvents: "none" }}
                  >
                    {region.displayName}
                  </text>
                )}

                {/* Hover tooltip */}
                {isHovered && (
                  <g style={{ pointerEvents: "none" }}>
                    <rect
                      x={pos.x - 55}
                      y={pos.y - radius - 24}
                      width={110}
                      height={20}
                      rx={4}
                      fill="#09090b"
                      stroke="#3f3f46"
                      strokeWidth={0.5}
                      opacity={0.95}
                    />
                    <text
                      x={pos.x}
                      y={pos.y - radius - 11}
                      textAnchor="middle"
                      fill="#e4e4e7"
                      fontSize="7"
                    >
                      {region.displayName}
                      {hasUnits
                        ? ` · ${units.armies > 0 ? `${units.armies}A` : ""}${units.navies > 0 ? `${units.armies > 0 ? "/" : ""}${units.navies}N` : ""}`
                        : ""}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Zoom controls */}
      <div className="absolute bottom-3 right-3 flex flex-col gap-1">
        <button
          onClick={() => zoomCenter(1.3)}
          className="w-8 h-8 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-600 rounded text-zinc-200 text-lg leading-none flex items-center justify-center"
          title="Zoom in"
        >
          +
        </button>
        <button
          onClick={resetView}
          className="w-8 h-8 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-600 rounded text-zinc-400 text-xs leading-none flex items-center justify-center"
          title="Reset view"
        >
          ⌖
        </button>
        <button
          onClick={() => zoomCenter(1 / 1.3)}
          className="w-8 h-8 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-600 rounded text-zinc-200 text-lg leading-none flex items-center justify-center"
          title="Zoom out"
        >
          −
        </button>
      </div>

      {/* Zoom level indicator */}
      {transform.scale !== 1 && (
        <div className="absolute bottom-3 left-3 text-zinc-600 text-xs tabular-nums pointer-events-none">
          {Math.round(transform.scale * 100)}%
        </div>
      )}
    </div>
  );
}
