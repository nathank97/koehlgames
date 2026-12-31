"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import MapView from "./MapView";
import mapData from "../../../rules/map.json";
import { dropSeat } from "@/lib/seat";

interface CardDef {
  name: string;
  type: string;
  resourceType?: string;
  territory?: string;
  superpower?: string;
}

interface PlayerView {
  playerId: string;
  displayName: string;
  superpower: string;
  cash?: number;
  storage: { mineral: number; oil: number; grain: number; abm: number; icbm: number };
  finance: { bonds: number; loans: number };
  companies: string[];
  closedCompanies: string[];
  hasAbmTech: boolean;
  hasIcbmTech: boolean;
  armies: number;
  navies: number;
  alive: boolean;
}

interface GameEvent {
  id: number;
  turn: number;
  phase: string;
  type: string;
  actorId?: string;
  message: string;
  timestamp: number;
}

interface PendingDecision {
  id: string;
  cardId: string;
  controllerPlayerId: string;
  resolved: boolean;
  seized?: boolean;
}

interface MarketPrices {
  mineral: number;
  oil: number;
  grain: number;
}

interface TerritoryUnits {
  armies: number;
  navies: number;
}

interface GameView {
  gameId: string;
  turn: number;
  phase: string;
  activePlayerIndex: number;
  turnOrder: string[];
  players: Record<string, PlayerView>;
  deckRemaining: number;
  pendingDecisions: PendingDecision[];
  events: GameEvent[];
  variant: string;
  maxPlayers: number;
  cardDefs: Record<string, CardDef>;
  yourPlayerId: string;
  market: { prices: MarketPrices };
  phaseActed: string[];
  phaseOrder: string[];
  phaseActiveIndex: number;
  territories: Record<string, Record<string, TerritoryUnits>>;
  deploymentRemaining?: Record<string, number>;
}

interface MapRegionData {
  id: string;
  displayName: string;
  type: "land" | "sea";
  superpower?: string;
  adjacency: string[];
}

const MAP_REGIONS: Record<string, MapRegionData> = {};
for (const r of (mapData as { regions: MapRegionData[] }).regions) {
  MAP_REGIONS[r.id] = r;
}

function getHomeRegions(superpower: string): string[] {
  return Object.values(MAP_REGIONS)
    .filter((r) => r.type === "land" && r.superpower === superpower)
    .map((r) => r.id);
}

const PHASE_LABELS: Record<string, string> = {
  deployment: "DEPLOY",
  salaries: "SALARIES",
  trade: "TRADE",
  combat: "COMBAT",
  redeploy: "REDEPLOY",
  build: "BUILD",
};

const ALL_PHASES = ["salaries", "trade", "combat", "redeploy", "build"];
const ALL_PHASES_WITH_DEPLOY = ["deployment", "salaries", "trade", "combat", "redeploy", "build"];

const SUPERPOWER_COLORS: Record<string, string> = {
  usa: "text-green-400",
  commonwealth: "text-purple-400",
  brazil: "text-orange-400",
  eu: "text-blue-400",
  russia: "text-red-400",
  china: "text-red-300",
  japan: "text-lime-400",
};

const LOAD_ERROR = "Can't reach the game right now. Still trying.";
const IDLE = 10 * 60 * 1000;

function PausedNote({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p className="fixed inset-x-0 top-0 z-50 bg-amber-500 py-2 text-center text-sm font-semibold text-zinc-950">
      Paused. Tap or move the mouse to see new moves.
    </p>
  );
}

export default function GamePage() {
  const router = useRouter();
  const [game, setGame] = useState<GameView | null>(null);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [moveArmies, setMoveArmies] = useState(1);
  const [moveNavies, setMoveNavies] = useState(0);
  const [panelOpen, setPanelOpen] = useState(true);
  const [leftOpen, setLeftOpen] = useState(false);

  const token = typeof window !== "undefined" ? sessionStorage.getItem("playerToken") : null;

  const version = useRef(0); // of the game on screen; the server only sends a newer one
  const [paused, setPaused] = useState(false);

  const fetchState = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/2050/api/game/state?v=${version.current}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) {
        if (res.status === 401) {
          dropSeat(token);
          router.push("/");
          return;
        }
        throw new Error();
      }
      const data = await res.json();
      setError((e) => (e === LOAD_ERROR ? "" : e));
      if (data.unchanged || data.version < version.current) return;
      version.current = data.version;
      setGame(data);
    } catch {
      setError(LOAD_ERROR);
    }
  }, [token, router]);

  useEffect(() => {
    if (!token) {
      router.push("/");
      return;
    }
    // A hidden tab, or one nobody has touched for a while, stops asking, so the free database can sleep.
    let touched = Date.now();
    const asleep = () => document.hidden || Date.now() - touched > IDLE;
    const look = () => {
      touched = Date.now();
      setPaused(false);
      fetchState();
    };
    const onTouch = () => {
      if (asleep()) look();
      else touched = Date.now();
    };
    const onVisible = () => {
      if (!document.hidden) look();
    };
    look();
    const interval = setInterval(() => {
      if (asleep()) setPaused(true);
      else fetchState();
    }, 3000);
    const touches = ["pointerdown", "pointermove", "touchstart", "keydown", "wheel"];
    touches.forEach((t) => addEventListener(t, onTouch, { capture: true, passive: true }));
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      touches.forEach((t) => removeEventListener(t, onTouch, { capture: true }));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, router, fetchState]);

  async function doAction(body: Record<string, unknown>) {
    if (!token) return;
    setActionLoading(true);
    setError("");
    try {
      const res = await fetch("/2050/api/game/action", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || data.error || "Action failed");
      await fetchState();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleStartGame() {
    if (!token) return;
    setActionLoading(true);
    setError("");
    try {
      const res = await fetch("/2050/api/game/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || data.error || "Failed to start");
      await fetchState();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActionLoading(false);
    }
  }

  const me = game?.players[game.yourPlayerId] ?? null;
  const isHost = game ? Object.keys(game.players)[0] === game.yourPlayerId : false;
  const isSequentialPhase = game?.phase === "trade" || game?.phase === "build" || game?.phase === "combat" || game?.phase === "redeploy";
  const activePlayerId = game
    ? isSequentialPhase
      ? game.phaseOrder[game.phaseActiveIndex]
      : game.turnOrder[game.activePlayerIndex]
    : null;
  const isMyTurn = game
    ? isSequentialPhase
      ? game.phaseOrder[game.phaseActiveIndex] === game.yourPlayerId
      : true
    : false;
  const iHaveActedThisPhase = game?.phaseActed?.includes(game.yourPlayerId) ?? false;
  const myPendingDecisions = game
    ? game.pendingDecisions.filter(
        (d) => !d.resolved && d.controllerPlayerId === game.yourPlayerId
      )
    : [];

  const myHomeRegions = useMemo(() => {
    if (!me) return [];
    return getHomeRegions(me.superpower);
  }, [me?.superpower]);

  // Compute valid targets for selected region
  const validTargets = useMemo(() => {
    if (!selectedRegion || !game || !me) return [];
    const phase = game.phase;
    const pid = game.yourPlayerId;

    if (phase === "combat" || phase === "redeploy") {
      const region = MAP_REGIONS[selectedRegion];
      if (!region) return [];

      const targets: string[] = [];
      // For armies on land: adjacent land + sea crossing
      if (region.type === "land") {
        for (const adjId of region.adjacency) {
          const adj = MAP_REGIONS[adjId];
          if (!adj) continue;
          if (adj.type === "land") {
            targets.push(adjId);
          } else if (adj.type === "sea") {
            // Check if we have navy in this sea zone
            const navyUnits = game.territories[pid]?.[adjId];
            if (navyUnits && navyUnits.navies > 0) {
              for (const seaAdjId of adj.adjacency) {
                const seaAdj = MAP_REGIONS[seaAdjId];
                if (seaAdj && seaAdj.type === "land" && seaAdjId !== selectedRegion) {
                  targets.push(seaAdjId);
                }
              }
            }
          }
        }
      } else {
        // Navies on sea: adjacent sea zones
        for (const adjId of region.adjacency) {
          const adj = MAP_REGIONS[adjId];
          if (adj && adj.type === "sea") targets.push(adjId);
        }
      }

      if (phase === "redeploy") {
        // Filter: no enemies at target
        return [...new Set(targets)].filter((t) => {
          for (const p of Object.keys(game.players)) {
            if (p === pid) continue;
            const eu = game.territories[p]?.[t];
            if (eu && (eu.armies > 0 || eu.navies > 0)) return false;
          }
          return true;
        });
      }

      return [...new Set(targets)];
    }

    return [];
  }, [selectedRegion, game, me]);

  // Handle map region click
  const handleRegionClick = useCallback((regionId: string) => {
    if (!game || !me) return;

    if (game.phase === "deployment") {
      // Place one army
      doAction({ type: "PLACE_UNIT", regionId });
      return;
    }

    if ((game.phase === "combat" || game.phase === "redeploy") && isMyTurn) {
      if (!selectedRegion) {
        // Select source region (must have our units)
        const ourUnits = game.territories[game.yourPlayerId]?.[regionId];
        if (ourUnits && (ourUnits.armies > 0 || ourUnits.navies > 0)) {
          setSelectedRegion(regionId);
          setMoveArmies(Math.min(1, ourUnits.armies));
          setMoveNavies(0);
        }
      } else if (regionId === selectedRegion) {
        // Deselect
        setSelectedRegion(null);
      } else if (validTargets.includes(regionId)) {
        // Execute move
        const actionType = game.phase === "combat" ? "MOVE_UNITS" : "REDEPLOY_UNITS";
        doAction({
          type: actionType,
          fromRegion: selectedRegion,
          toRegion: regionId,
          armies: moveArmies,
          navies: moveNavies,
        });
        setSelectedRegion(null);
      } else {
        // Select different source
        const ourUnits = game.territories[game.yourPlayerId]?.[regionId];
        if (ourUnits && (ourUnits.armies > 0 || ourUnits.navies > 0)) {
          setSelectedRegion(regionId);
          setMoveArmies(Math.min(1, ourUnits.armies));
          setMoveNavies(0);
        } else {
          setSelectedRegion(null);
        }
      }
    }
  }, [game, me, selectedRegion, validTargets, isMyTurn, moveArmies, moveNavies, doAction]);

  if (!game || !me) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-zinc-500">{error || "Loading game..."}</p>
      </div>
    );
  }

  // ── LOBBY VIEW ──
  if (game.phase === "lobby") {
    const inviteToken = typeof window !== "undefined" ? sessionStorage.getItem("inviteToken") : "";
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <PausedNote show={paused} />
        <div className="w-full max-w-lg space-y-6">
          <div className="text-center">
            <h1 className="text-3xl font-bold text-amber-400">Game Lobby</h1>
            <p className="text-sm text-zinc-500 mt-1">
              {Object.keys(game.players).length} / {game.maxPlayers} players
            </p>
          </div>

          {/* Invite info */}
          {isHost && inviteToken && (
            <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-2">
              <p className="text-xs text-zinc-400">Share these with friends to join:</p>
              <div className="text-xs">
                <span className="text-zinc-500">Game ID: </span>
                <code className="text-amber-300 select-all">{game.gameId}</code>
              </div>
              <div className="text-xs">
                <span className="text-zinc-500">Invite: </span>
                <code className="text-amber-300 select-all break-all">{inviteToken}</code>
              </div>
            </div>
          )}

          {/* Player list */}
          <div className="space-y-2">
            {Object.values(game.players).map((p) => (
              <div
                key={p.playerId}
                className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded px-4 py-2"
              >
                <span className={`text-sm font-medium ${SUPERPOWER_COLORS[p.superpower] || "text-zinc-300"}`}>
                  {p.displayName}
                </span>
                <span className="text-xs text-zinc-500">
                  {p.superpower || "unassigned"}
                  {p.playerId === Object.keys(game.players)[0] && " (host)"}
                </span>
              </div>
            ))}
          </div>

          {error && <p className="text-red-400 text-sm">{error}</p>}

          {isHost && Object.keys(game.players).length >= 2 && (
            <button
              onClick={handleStartGame}
              disabled={actionLoading}
              className="w-full rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold py-2.5 text-sm transition-colors disabled:opacity-50"
            >
              {actionLoading ? "Starting..." : "Start Game"}
            </button>
          )}
          {isHost && Object.keys(game.players).length < 2 && (
            <p className="text-center text-sm text-zinc-500">Waiting for at least 1 more player...</p>
          )}
          {!isHost && <p className="text-center text-sm text-zinc-500">Waiting for host to start...</p>}
        </div>
      </div>
    );
  }

  // ── GAME VIEW ──
  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <PausedNote show={paused} />
      {/* Top bar */}
      <header className="flex-shrink-0 border-b border-zinc-800 px-3 py-1.5 bg-zinc-900/80 flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          {/* Left panel toggle */}
          <button
            onClick={() => setLeftOpen((v) => !v)}
            className="text-zinc-500 hover:text-zinc-300 text-xs border border-zinc-700 rounded px-1.5 py-0.5"
            title="Toggle player panel"
          >
            ☰
          </button>
          <span className="text-amber-400 font-bold text-sm">2050</span>
          <span className="text-xs text-zinc-500">T{game.turn}</span>
          <span className="text-xs text-zinc-500">Deck: {game.deckRemaining}</span>
        </div>
        {/* Phase breadcrumb */}
        <div className="flex items-center gap-0.5 text-xs flex-1">
          {(game.phase === "deployment" ? ALL_PHASES_WITH_DEPLOY : ALL_PHASES).map((p, i) => (
            <span key={p} className="flex items-center gap-0.5">
              {i > 0 && <span className="text-zinc-700">›</span>}
              <span
                className={
                  p === game.phase
                    ? "text-amber-400 font-bold bg-amber-400/10 px-1 py-0.5 rounded"
                    : "text-zinc-600"
                }
              >
                {PHASE_LABELS[p]}
              </span>
            </span>
          ))}
        </div>
        <div className="text-xs text-right">
          <span className={SUPERPOWER_COLORS[me?.superpower] || ""}>{me?.displayName}</span>
          {me?.cash !== undefined && (
            <span className="ml-2 text-emerald-400 font-bold">${me.cash}B</span>
          )}
        </div>
      </header>

      <div className="flex-1 flex flex-row min-h-0">
        {/* Left panel: players + my resources (collapsible) */}
        <aside
          className={`flex-shrink-0 border-r border-zinc-800 overflow-y-auto transition-all duration-200 ${
            leftOpen ? "w-60 p-3 space-y-3" : "w-0 p-0 overflow-hidden"
          }`}
        >
          {/* My storage */}
          {me && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Strategic Reserves</h3>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <Stat label="Mineral" value={me.storage.mineral} max={12} color="text-slate-300" />
                <Stat label="Oil" value={me.storage.oil} max={12} color="text-yellow-300" />
                <Stat label="Grain" value={me.storage.grain} max={12} color="text-green-300" />
              </div>
              <div className="grid grid-cols-2 gap-2 text-center text-xs">
                <Stat label="ABM" value={me.storage.abm} max={12} color="text-cyan-300" />
                <Stat label="ICBM" value={me.storage.icbm} max={12} color="text-rose-300" />
              </div>
              <div className="grid grid-cols-2 gap-2 text-center text-xs">
                <Stat label="Armies" value={me.armies} color="text-zinc-300" />
                <Stat label="Navies" value={me.navies} color="text-blue-300" />
              </div>
              <div className="grid grid-cols-2 gap-2 text-center text-xs">
                <Stat label="Bonds" value={me.finance.bonds} max={12} color="text-emerald-300" />
                <Stat label="Loans" value={me.finance.loans} max={12} color="text-red-300" />
              </div>
              <div className="text-xs text-zinc-500">
                Tech: {me.hasAbmTech ? "ABM " : ""}{me.hasIcbmTech ? "ICBM" : ""}{!me.hasAbmTech && !me.hasIcbmTech ? "None" : ""}
              </div>
            </div>
          )}

          {/* My companies */}
          {me && me.companies.length > 0 && (
            <div className="space-y-1">
              <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Companies</h3>
              {me.companies.map((cid) => {
                const cd = game.cardDefs[cid];
                return (
                  <div key={cid} className="text-xs bg-zinc-900 rounded px-2 py-1 flex justify-between">
                    <span className="text-zinc-200">{cd?.name || cid}</span>
                    <span className="text-zinc-500">{cd?.resourceType}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Other players */}
          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Players</h3>
            {(isSequentialPhase ? game.phaseOrder : game.turnOrder).map((pid, i) => {
              const p = game.players[pid];
              const isActive = isSequentialPhase
                ? i === game.phaseActiveIndex
                : i === game.activePlayerIndex;
              const hasActed = game.phaseActed?.includes(pid);
              return (
                <div
                  key={pid}
                  className={`text-xs rounded px-2 py-1.5 flex items-center justify-between ${
                    isActive ? "bg-amber-400/10 border border-amber-400/30" : "bg-zinc-900"
                  }`}
                >
                  <span className={`font-medium ${SUPERPOWER_COLORS[p.superpower] || ""}`}>
                    {p.displayName}
                    {pid === game.yourPlayerId && " (you)"}
                  </span>
                  <span className="text-zinc-500">
                    {hasActed && <span className="text-emerald-500 mr-1">&#10003;</span>}
                    {p.armies}A/{p.navies}N &middot; {p.companies.length}C
                  </span>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center: map + collapsible bottom panel */}
        <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Map — fills all available space */}
          <div className="flex-1 min-h-0">
            <MapView
              territories={game.territories || {}}
              players={Object.fromEntries(
                Object.entries(game.players).map(([pid, p]) => [pid, { superpower: p.superpower, displayName: p.displayName }])
              )}
              phase={game.phase}
              yourPlayerId={game.yourPlayerId}
              deploymentRemaining={game.deploymentRemaining}
              homeRegions={myHomeRegions}
              onRegionClick={handleRegionClick}
              selectedRegion={selectedRegion}
              validTargets={validTargets}
            />
          </div>

          {/* Collapsible bottom action panel */}
          <div className="flex-shrink-0 border-t border-zinc-800 bg-zinc-950">
            {/* Toggle bar */}
            <button
              className="w-full flex items-center justify-between px-4 py-1.5 hover:bg-zinc-900 transition-colors"
              onClick={() => setPanelOpen((v) => !v)}
            >
              <div className="flex items-center gap-3 text-xs">
                <span className="text-zinc-400 font-medium uppercase tracking-wider">
                  {PHASE_LABELS[game.phase] || game.phase}
                </span>
                <span className="text-zinc-600">
                  {game.phase === "deployment" ? (
                    `${game.deploymentRemaining?.[game.yourPlayerId] ?? 0} armies remaining`
                  ) : game.phase === "salaries" ? (
                    iHaveActedThisPhase ? "✓ Done" : "Action required"
                  ) : isMyTurn ? (
                    <span className="text-amber-400">Your turn</span>
                  ) : (
                    `Waiting for ${activePlayerId ? game.players[activePlayerId]?.displayName : "others"}`
                  )}
                </span>
              </div>
              <span className="text-zinc-600 text-xs">{panelOpen ? "▼" : "▲"}</span>
            </button>

            {/* Panel content */}
            {panelOpen && (
              <div className="overflow-y-auto max-h-64 p-3 space-y-3">
                {error && (
                  <div className="bg-red-900/30 border border-red-700 rounded px-3 py-2 text-sm text-red-300 flex items-center justify-between">
                    <span>{error}</span>
                    <button onClick={() => setError("")} className="text-red-500 hover:text-red-300 ml-2">&times;</button>
                  </div>
                )}

                {/* Move unit controls */}
                {selectedRegion && (game.phase === "combat" || game.phase === "redeploy") && isMyTurn && (
                  <MoveControlPanel
                    selectedRegion={selectedRegion}
                    units={game.territories[game.yourPlayerId]?.[selectedRegion]}
                    moveArmies={moveArmies}
                    moveNavies={moveNavies}
                    setMoveArmies={setMoveArmies}
                    setMoveNavies={setMoveNavies}
                    onDeselect={() => setSelectedRegion(null)}
                  />
                )}

                {/* Pending seize decisions */}
                {myPendingDecisions.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-amber-400">Pending Decisions</h3>
                    {myPendingDecisions.map((d) => {
                      const cd = game.cardDefs[d.cardId];
                      return (
                        <div key={d.id} className="bg-zinc-900 border border-amber-500/30 rounded p-3 space-y-2">
                          <p className="text-xs">
                            <span className="text-zinc-200 font-medium">{cd?.name}</span> discovered in your territory ({cd?.territory}). Seize it?
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={() => doAction({ type: "SEIZE_DECISION", decisionId: d.id, seize: true })}
                              disabled={actionLoading}
                              className="rounded bg-emerald-600 hover:bg-emerald-500 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                            >Seize</button>
                            <button
                              onClick={() => doAction({ type: "SEIZE_DECISION", decisionId: d.id, seize: false })}
                              disabled={actionLoading}
                              className="rounded bg-zinc-700 hover:bg-zinc-600 px-3 py-1 text-xs font-semibold text-zinc-300 disabled:opacity-50"
                            >Decline</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {game.phase === "deployment" && me && <DeploymentPanel game={game} me={me} />}
                {game.phase === "combat" && me && <CombatPanel isMyTurn={isMyTurn} actionLoading={actionLoading} doAction={doAction} />}
                {game.phase === "redeploy" && me && <RedeployPanel isMyTurn={isMyTurn} actionLoading={actionLoading} doAction={doAction} />}
                <SalariesPanel game={game} me={me} iHaveActed={iHaveActedThisPhase} actionLoading={actionLoading} doAction={doAction} />
                <TradePanel game={game} me={me} isMyTurn={isMyTurn} actionLoading={actionLoading} doAction={doAction} />
                <BuildPanel game={game} me={me} isMyTurn={isMyTurn} actionLoading={actionLoading} doAction={doAction} />
              </div>
            )}
          </div>
        </main>

        {/* Right panel: event log */}
        <aside className="flex-shrink-0 w-56 border-l border-zinc-800 flex flex-col min-h-0">
          <div className="px-3 py-1.5 border-b border-zinc-800 flex-shrink-0">
            <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Log</h3>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {[...game.events].reverse().map((e) => (
              <div key={e.id} className="text-xs leading-relaxed">
                <span className="text-zinc-700">[T{e.turn}]</span>{" "}
                <span className={eventColor(e.type)}>{e.message}</span>
              </div>
            ))}
            {game.events.length === 0 && (
              <p className="text-xs text-zinc-700">No events yet.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Stat({ label, value, max, color }: { label: string; value: number; max?: number; color: string }) {
  return (
    <div className="bg-zinc-900 rounded p-1.5">
      <div className={`text-base font-bold ${color}`}>{value}</div>
      <div className="text-zinc-500">
        {label}
        {max !== undefined && <span className="text-zinc-700">/{max}</span>}
      </div>
    </div>
  );
}

// ─── Salaries Panel ─────────────────────────────────────
function SalariesPanel({
  game,
  me,
  iHaveActed,
  actionLoading,
  doAction,
}: {
  game: GameView;
  me: PlayerView;
  iHaveActed: boolean;
  actionLoading: boolean;
  doAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [closeCompanies, setCloseCompanies] = useState<string[]>([]);
  const [disbandArmies, setDisbandArmies] = useState(0);
  const [disbandNavies, setDisbandNavies] = useState(0);

  if (game.phase !== "salaries" || !me || iHaveActed) return null;

  const openCompanies = me.companies.filter((c) => !closeCompanies.includes(c));
  const companySalary = openCompanies.length * 50;
  const armySalary = (me.armies - disbandArmies) * 10;
  const navySalary = (me.navies - disbandNavies) * 10;
  const loanInterest = me.finance.loans > 0 ? [100, 100, 200, 300, 400, 700, 800, 1200, 1400, 1800, 2400, 3200][me.finance.loans - 1] : 0;
  const bondInterest = me.finance.bonds > 0 ? [100, 100, 200, 300, 400, 700, 800, 1200, 1400, 1800, 2400, 3200][me.finance.bonds - 1] : 0;
  const totalCost = companySalary + armySalary + navySalary + loanInterest;
  const netCost = totalCost - bondInterest;

  return (
    <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-3">
      <h3 className="text-sm font-semibold text-zinc-200">Pay Salaries</h3>

      {/* Cost breakdown */}
      <div className="text-xs space-y-1 text-zinc-400">
        <div className="flex justify-between">
          <span>{openCompanies.length} companies x $50B</span>
          <span className="text-zinc-300">${companySalary}B</span>
        </div>
        <div className="flex justify-between">
          <span>{me.armies - disbandArmies} armies x $10B</span>
          <span className="text-zinc-300">${armySalary}B</span>
        </div>
        <div className="flex justify-between">
          <span>{me.navies - disbandNavies} navies x $10B</span>
          <span className="text-zinc-300">${navySalary}B</span>
        </div>
        {loanInterest > 0 && (
          <div className="flex justify-between text-red-400">
            <span>Loan interest ({me.finance.loans} units)</span>
            <span>${loanInterest}B</span>
          </div>
        )}
        {bondInterest > 0 && (
          <div className="flex justify-between text-emerald-400">
            <span>Bond income ({me.finance.bonds} units)</span>
            <span>+${bondInterest}B</span>
          </div>
        )}
        <div className="flex justify-between border-t border-zinc-700 pt-1 font-semibold text-zinc-200">
          <span>Net cost</span>
          <span className={netCost > 0 ? "text-red-400" : "text-emerald-400"}>${netCost}B</span>
        </div>
      </div>

      {/* Close companies */}
      {me.companies.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-zinc-500">Close companies (skip salary, no production):</p>
          {me.companies.map((cid) => {
            const cd = game.cardDefs[cid];
            const isClosing = closeCompanies.includes(cid);
            return (
              <label key={cid} className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={isClosing}
                  onChange={() =>
                    setCloseCompanies((prev) =>
                      isClosing ? prev.filter((c) => c !== cid) : [...prev, cid]
                    )
                  }
                  className="rounded"
                />
                <span className={isClosing ? "text-zinc-600 line-through" : "text-zinc-300"}>
                  {cd?.name || cid}
                </span>
              </label>
            );
          })}
        </div>
      )}

      {/* Disband units */}
      {(me.armies > 0 || me.navies > 0) && (
        <div className="flex gap-4 text-xs">
          {me.armies > 0 && (
            <label className="flex items-center gap-1">
              <span className="text-zinc-500">Disband armies:</span>
              <input
                type="number"
                min={0}
                max={me.armies}
                value={disbandArmies}
                onChange={(e) => setDisbandArmies(Math.max(0, Math.min(me.armies, parseInt(e.target.value) || 0)))}
                className="w-14 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5 text-center text-zinc-200"
              />
            </label>
          )}
          {me.navies > 0 && (
            <label className="flex items-center gap-1">
              <span className="text-zinc-500">Disband navies:</span>
              <input
                type="number"
                min={0}
                max={me.navies}
                value={disbandNavies}
                onChange={(e) => setDisbandNavies(Math.max(0, Math.min(me.navies, parseInt(e.target.value) || 0)))}
                className="w-14 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5 text-center text-zinc-200"
              />
            </label>
          )}
        </div>
      )}

      <button
        onClick={() =>
          doAction({
            type: "PAY_SALARIES",
            closeCompanies: closeCompanies.length > 0 ? closeCompanies : undefined,
            disbandArmies: disbandArmies > 0 ? disbandArmies : undefined,
            disbandNavies: disbandNavies > 0 ? disbandNavies : undefined,
          })
        }
        disabled={actionLoading}
        className="rounded bg-amber-600 hover:bg-amber-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {actionLoading ? "..." : `Pay Salaries ($${netCost}B)`}
      </button>
    </div>
  );
}

// ─── Trade Panel ────────────────────────────────────────
function TradePanel({
  game,
  me,
  isMyTurn,
  actionLoading,
  doAction,
}: {
  game: GameView;
  me: PlayerView;
  isMyTurn: boolean;
  actionLoading: boolean;
  doAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [resource, setResource] = useState<string>("mineral");
  const [direction, setDirection] = useState<string>("buy");
  const [quantity, setQuantity] = useState(1);

  if (game.phase !== "trade" || !me) return null;

  const prices = game.market?.prices || { mineral: 500, oil: 500, grain: 500 };

  return (
    <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-3">
      <h3 className="text-sm font-semibold text-zinc-200">Commodity Market</h3>

      {/* Market prices */}
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        {(["mineral", "oil", "grain"] as const).map((r) => (
          <div key={r} className="bg-zinc-800 rounded p-2">
            <div className="text-zinc-500 uppercase text-[10px]">{r}</div>
            <div className="text-lg font-bold text-zinc-200">${prices[r]}B</div>
          </div>
        ))}
      </div>

      {isMyTurn && (
        <>
          {/* Trade controls */}
          <div className="flex flex-wrap gap-2 items-center text-xs">
            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              className="bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-zinc-200"
            >
              <option value="buy">Buy</option>
              <option value="sell">Sell</option>
            </select>

            <input
              type="number"
              min={1}
              max={12}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-14 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-1 text-center text-zinc-200"
            />

            <select
              value={resource}
              onChange={(e) => setResource(e.target.value)}
              className="bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-zinc-200"
            >
              <option value="mineral">Mineral</option>
              <option value="oil">Oil</option>
              <option value="grain">Grain</option>
            </select>

            <span className="text-zinc-500">
              = ${prices[resource as keyof typeof prices] * quantity}B
            </span>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() =>
                doAction({ type: "MARKET_TRADE", resource, direction, quantity })
              }
              disabled={actionLoading}
              className="rounded bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {actionLoading ? "..." : "Execute Trade"}
            </button>
            <button
              onClick={() => doAction({ type: "ADVANCE_PHASE" })}
              disabled={actionLoading}
              className="rounded bg-zinc-700 hover:bg-zinc-600 px-4 py-2 text-sm font-semibold text-zinc-300 disabled:opacity-50"
            >
              Done Trading
            </button>
          </div>
        </>
      )}

      {!isMyTurn && (
        <p className="text-xs text-zinc-500">Waiting for the active player to trade...</p>
      )}
    </div>
  );
}

// ─── Build Panel ────────────────────────────────────────
function BuildPanel({
  game,
  me,
  isMyTurn,
  actionLoading,
  doAction,
}: {
  game: GameView;
  me: PlayerView;
  isMyTurn: boolean;
  actionLoading: boolean;
  doAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [convArmies, setConvArmies] = useState(3);
  const [loanUnits, setLoanUnits] = useState(1);
  const [repayUnits, setRepayUnits] = useState(1);

  if (game.phase !== "build" || !me) return null;

  const convNavies = 3 - convArmies;

  return (
    <div className="space-y-3">
      {isMyTurn && (
        <>
          {/* Build options */}
          <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-200">Build Units</h3>

            {/* Conventional */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300">Conventional ($300B, 1 each mineral/oil/grain)</span>
                <span className="text-zinc-500">Produces 3 units</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label className="flex items-center gap-1">
                  <span className="text-zinc-500">Armies:</span>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    value={convArmies}
                    onChange={(e) => setConvArmies(Math.max(0, Math.min(3, parseInt(e.target.value) || 0)))}
                    className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5 text-center text-zinc-200"
                  />
                </label>
                <span className="text-zinc-600">+</span>
                <span className="text-zinc-400">{convNavies} navies</span>
                <button
                  onClick={() =>
                    doAction({
                      type: "BUILD_UNITS",
                      builds: [{ type: "conventional", armies: convArmies, navies: convNavies }],
                    })
                  }
                  disabled={
                    actionLoading ||
                    (me.cash ?? 0) < 300 ||
                    me.storage.mineral < 1 ||
                    me.storage.oil < 1 ||
                    me.storage.grain < 1
                  }
                  className="ml-auto rounded bg-emerald-600 hover:bg-emerald-500 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Build
                </button>
              </div>
            </div>

            {/* ICBM */}
            <div className="flex items-center justify-between text-xs">
              <span className={me.hasIcbmTech ? "text-zinc-300" : "text-zinc-600"}>
                ICBM ($500B, 1 mineral) {!me.hasIcbmTech && "- Requires ICBM Tech"}
              </span>
              <button
                onClick={() => doAction({ type: "BUILD_UNITS", builds: [{ type: "icbm" }] })}
                disabled={actionLoading || !me.hasIcbmTech || (me.cash ?? 0) < 500 || me.storage.mineral < 1}
                className="rounded bg-rose-600 hover:bg-rose-500 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Build ICBM
              </button>
            </div>

            {/* ABM */}
            <div className="flex items-center justify-between text-xs">
              <span className={me.hasAbmTech ? "text-zinc-300" : "text-zinc-600"}>
                ABM ($1000B, 2 mineral) {!me.hasAbmTech && "- Requires ABM Tech"}
              </span>
              <button
                onClick={() => doAction({ type: "BUILD_UNITS", builds: [{ type: "abm" }] })}
                disabled={actionLoading || !me.hasAbmTech || (me.cash ?? 0) < 1000 || me.storage.mineral < 2}
                className="rounded bg-cyan-600 hover:bg-cyan-500 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Build ABM
              </button>
            </div>
          </div>

          {/* Loans */}
          <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-200">Loans</h3>
            <div className="flex flex-wrap gap-2 items-center text-xs">
              <label className="flex items-center gap-1">
                <span className="text-zinc-500">Units:</span>
                <input
                  type="number"
                  min={1}
                  max={12 - me.finance.loans}
                  value={loanUnits}
                  onChange={(e) => setLoanUnits(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5 text-center text-zinc-200"
                />
              </label>
              <span className="text-zinc-500">($1000B each)</span>
              <button
                onClick={() => doAction({ type: "TAKE_LOAN", units: loanUnits })}
                disabled={actionLoading || me.finance.loans + loanUnits > 12}
                className="rounded bg-yellow-600 hover:bg-yellow-500 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Take Loan (+${loanUnits * 1000}B)
              </button>
            </div>
            {me.finance.loans > 0 && (
              <div className="flex flex-wrap gap-2 items-center text-xs">
                <label className="flex items-center gap-1">
                  <span className="text-zinc-500">Repay:</span>
                  <input
                    type="number"
                    min={1}
                    max={me.finance.loans}
                    value={repayUnits}
                    onChange={(e) => setRepayUnits(Math.max(1, Math.min(me.finance.loans, parseInt(e.target.value) || 1)))}
                    className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1 py-0.5 text-center text-zinc-200"
                  />
                </label>
                <button
                  onClick={() => doAction({ type: "REPAY_LOAN", units: repayUnits })}
                  disabled={actionLoading || (me.cash ?? 0) < repayUnits * 1000}
                  className="rounded bg-zinc-600 hover:bg-zinc-500 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Repay Loan (-${repayUnits * 1000}B)
                </button>
              </div>
            )}
          </div>

          {/* Research */}
          <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-200">Research</h3>
            <p className="text-xs text-zinc-400">
              Flip the next card from the global deck for $200B. If it&apos;s a tech card, you unlock
              that technology. If it&apos;s a company, you acquire it (subject to seizure).
            </p>
            <div className="flex items-center gap-3">
              <button
                onClick={() => doAction({ type: "RESEARCH_FLIP" })}
                disabled={actionLoading || (me.cash ?? 0) < 200 || game.deckRemaining === 0}
                className="rounded bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {actionLoading ? "..." : "Research ($200B)"}
              </button>
              {(me.cash ?? 0) < 200 && (
                <span className="text-xs text-red-400">Not enough cash</span>
              )}
            </div>
          </div>

          {/* Done building */}
          <button
            onClick={() => doAction({ type: "ADVANCE_PHASE" })}
            disabled={actionLoading}
            className="rounded bg-zinc-700 hover:bg-zinc-600 px-4 py-2 text-sm font-semibold text-zinc-300 disabled:opacity-50"
          >
            Done Building
          </button>
        </>
      )}

      {!isMyTurn && (
        <div className="bg-zinc-900 border border-zinc-700 rounded p-4">
          <p className="text-xs text-zinc-500">Waiting for the active player to build...</p>
        </div>
      )}
    </div>
  );
}

// ─── Deployment Panel ────────────────────────────────────
function DeploymentPanel({
  game,
  me,
}: {
  game: GameView;
  me: PlayerView;
}) {
  const remaining = game.deploymentRemaining?.[game.yourPlayerId] || 0;

  return (
    <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-2">
      <h3 className="text-sm font-semibold text-zinc-200">Deploy Armies</h3>
      <p className="text-xs text-zinc-400">
        Click on your home territories on the map to place armies one at a time.
      </p>
      <div className="text-lg font-bold text-amber-400">
        {remaining} armies remaining
      </div>
      {remaining === 0 && (
        <p className="text-xs text-emerald-400">All deployed! Waiting for other players...</p>
      )}
    </div>
  );
}

// ─── Combat Panel ────────────────────────────────────────
function CombatPanel({
  isMyTurn,
  actionLoading,
  doAction,
}: {
  isMyTurn: boolean;
  actionLoading: boolean;
  doAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-2">
      <h3 className="text-sm font-semibold text-zinc-200">Combat Phase</h3>
      {isMyTurn ? (
        <>
          <p className="text-xs text-zinc-400">
            Click a region with your units, then click an adjacent region to move/attack.
            Armies hit on 3+, navies hit on 4+. Defenders get a +1 bonus.
          </p>
          <button
            onClick={() => doAction({ type: "ADVANCE_PHASE" })}
            disabled={actionLoading}
            className="rounded bg-zinc-700 hover:bg-zinc-600 px-4 py-2 text-sm font-semibold text-zinc-300 disabled:opacity-50"
          >
            Done Moving
          </button>
        </>
      ) : (
        <p className="text-xs text-zinc-500">Waiting for the active player to move...</p>
      )}
    </div>
  );
}

// ─── Redeploy Panel ──────────────────────────────────────
function RedeployPanel({
  isMyTurn,
  actionLoading,
  doAction,
}: {
  isMyTurn: boolean;
  actionLoading: boolean;
  doAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-2">
      <h3 className="text-sm font-semibold text-zinc-200">Redeploy Phase</h3>
      {isMyTurn ? (
        <>
          <p className="text-xs text-zinc-400">
            Move units between your own adjacent territories (no combat). Click source, then target.
          </p>
          <button
            onClick={() => doAction({ type: "ADVANCE_PHASE" })}
            disabled={actionLoading}
            className="rounded bg-zinc-700 hover:bg-zinc-600 px-4 py-2 text-sm font-semibold text-zinc-300 disabled:opacity-50"
          >
            Done Redeploying
          </button>
        </>
      ) : (
        <p className="text-xs text-zinc-500">Waiting for the active player to redeploy...</p>
      )}
    </div>
  );
}

// ─── Move Control Panel ──────────────────────────────────
function MoveControlPanel({
  selectedRegion,
  units,
  moveArmies,
  moveNavies,
  setMoveArmies,
  setMoveNavies,
  onDeselect,
}: {
  selectedRegion: string;
  units?: TerritoryUnits;
  moveArmies: number;
  moveNavies: number;
  setMoveArmies: (n: number) => void;
  setMoveNavies: (n: number) => void;
  onDeselect: () => void;
}) {
  const region = MAP_REGIONS[selectedRegion];
  const maxArmies = units?.armies || 0;
  const maxNavies = units?.navies || 0;

  return (
    <div className="bg-zinc-900 border border-amber-500/30 rounded p-3 space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-amber-400">
          Moving from: {region?.displayName || selectedRegion}
        </h3>
        <button
          onClick={onDeselect}
          className="text-xs text-zinc-500 hover:text-zinc-300"
        >
          Cancel
        </button>
      </div>
      <div className="flex gap-4 text-xs items-center">
        {maxArmies > 0 && (
          <label className="flex items-center gap-1">
            <span className="text-zinc-500">Armies:</span>
            <input
              type="number"
              min={0}
              max={maxArmies}
              value={moveArmies}
              onChange={(e) => setMoveArmies(Math.max(0, Math.min(maxArmies, parseInt(e.target.value) || 0)))}
              className="w-14 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5 text-center text-zinc-200"
            />
            <span className="text-zinc-600">/ {maxArmies}</span>
          </label>
        )}
        {maxNavies > 0 && (
          <label className="flex items-center gap-1">
            <span className="text-zinc-500">Navies:</span>
            <input
              type="number"
              min={0}
              max={maxNavies}
              value={moveNavies}
              onChange={(e) => setMoveNavies(Math.max(0, Math.min(maxNavies, parseInt(e.target.value) || 0)))}
              className="w-14 bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5 text-center text-zinc-200"
            />
            <span className="text-zinc-600">/ {maxNavies}</span>
          </label>
        )}
      </div>
      <p className="text-xs text-zinc-500">Click a highlighted target region to move.</p>
    </div>
  );
}

function eventColor(type: string): string {
  switch (type) {
    case "RESEARCH_TECH":
      return "text-cyan-400";
    case "RESEARCH_COMPANY":
      return "text-amber-300";
    case "COMPANY_ACQUIRED":
      return "text-emerald-400";
    case "COMPANY_SEIZED":
      return "text-red-400";
    case "SEIZE_DECLINED":
      return "text-zinc-400";
    case "SEIZE_PENDING":
      return "text-yellow-400";
    case "GAME_STARTED":
      return "text-amber-400 font-semibold";
    case "CARDS_DEALT":
      return "text-zinc-400";
    case "SALARIES_PAID":
      return "text-orange-300";
    case "PRODUCTION":
      return "text-green-400";
    case "BANKRUPTCY":
      return "text-red-500 font-bold";
    case "MARKET_BUY":
      return "text-blue-300";
    case "MARKET_SELL":
      return "text-purple-300";
    case "BUILD_CONVENTIONAL":
    case "BUILD_ICBM":
    case "BUILD_ABM":
      return "text-emerald-300";
    case "PHASE_STARTED":
      return "text-amber-300";
    case "PHASE_SKIPPED":
      return "text-zinc-600";
    case "NEW_TURN":
      return "text-amber-400 font-bold";
    case "LOAN_TAKEN":
    case "LOAN_REPAID":
      return "text-yellow-300";
    case "COMPANY_CLOSED":
      return "text-zinc-500";
    case "UNITS_DISBANDED":
      return "text-zinc-500";
    case "PLAYER_DONE":
      return "text-zinc-600";
    case "UNIT_PLACED":
    case "DEPLOYMENT_COMPLETE":
      return "text-cyan-300";
    case "COMBAT_RESOLVED":
      return "text-red-400 font-semibold";
    case "UNITS_MOVED":
      return "text-blue-300";
    case "UNITS_REDEPLOYED":
      return "text-violet-300";
    default:
      return "text-zinc-300";
  }
}
