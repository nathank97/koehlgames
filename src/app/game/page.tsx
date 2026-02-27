"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";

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
}

const SUPERPOWER_COLORS: Record<string, string> = {
  usa: "text-green-400",
  commonwealth: "text-purple-400",
  brazil: "text-orange-400",
  eu: "text-blue-400",
  russia: "text-red-400",
  china: "text-red-300",
  japan: "text-lime-400",
};

export default function GamePage() {
  const router = useRouter();
  const [game, setGame] = useState<GameView | null>(null);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const token = typeof window !== "undefined" ? localStorage.getItem("playerToken") : null;

  const fetchState = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/game/state", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        if (res.status === 401) {
          router.push("/");
          return;
        }
        throw new Error("Failed to load game");
      }
      const data = await res.json();
      setGame(data);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [token, router]);

  useEffect(() => {
    if (!token) {
      router.push("/");
      return;
    }
    fetchState();
    const interval = setInterval(fetchState, 3000);
    return () => clearInterval(interval);
  }, [token, router, fetchState]);

  async function doAction(body: Record<string, unknown>) {
    if (!token) return;
    setActionLoading(true);
    setError("");
    try {
      const res = await fetch("/api/game/action", {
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
      const res = await fetch("/api/game/start", {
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

  if (!game) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-zinc-500">Loading game...</p>
      </div>
    );
  }

  const me = game.players[game.yourPlayerId];
  const isHost = Object.keys(game.players)[0] === game.yourPlayerId;
  const isMyTurn = game.turnOrder[game.activePlayerIndex] === game.yourPlayerId;
  const myPendingDecisions = game.pendingDecisions.filter(
    (d) => !d.resolved && d.controllerPlayerId === game.yourPlayerId
  );

  // ── LOBBY VIEW ──
  if (game.phase === "lobby") {
    const inviteToken = typeof window !== "undefined" ? localStorage.getItem("inviteToken") : "";
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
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
    <div className="min-h-screen flex flex-col">
      {/* Top bar */}
      <header className="border-b border-zinc-800 px-4 py-2 flex items-center justify-between bg-zinc-900/50">
        <div className="flex items-center gap-4">
          <span className="text-amber-400 font-bold">2050</span>
          <span className="text-xs text-zinc-500">
            Turn {game.turn} &middot; {game.phase.toUpperCase()}
          </span>
          <span className="text-xs text-zinc-500">Deck: {game.deckRemaining} cards</span>
        </div>
        <div className="text-right text-xs">
          <span className={SUPERPOWER_COLORS[me?.superpower] || ""}>{me?.displayName}</span>
          {me?.cash !== undefined && (
            <span className="ml-3 text-emerald-400 font-bold">${me.cash}B</span>
          )}
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row gap-0">
        {/* Left panel: players + my resources */}
        <aside className="w-full lg:w-72 border-b lg:border-b-0 lg:border-r border-zinc-800 p-4 space-y-4 overflow-y-auto">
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
            {game.turnOrder.map((pid, i) => {
              const p = game.players[pid];
              const isActive = i === game.activePlayerIndex;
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
                    {p.armies}A/{p.navies}N &middot; {p.companies.length}C
                  </span>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center: actions + decisions */}
        <main className="flex-1 p-4 space-y-4 overflow-y-auto">
          {error && (
            <div className="bg-red-900/30 border border-red-700 rounded px-3 py-2 text-sm text-red-300">
              {error}
              <button onClick={() => setError("")} className="ml-2 text-red-500 hover:text-red-300">
                &times;
              </button>
            </div>
          )}

          {/* Turn indicator */}
          <div className="text-sm">
            {isMyTurn ? (
              <span className="text-amber-400 font-semibold">It&apos;s your turn!</span>
            ) : (
              <span className="text-zinc-500">
                Waiting for {game.players[game.turnOrder[game.activePlayerIndex]]?.displayName}...
              </span>
            )}
          </div>

          {/* Pending seize decisions */}
          {myPendingDecisions.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-amber-400">Pending Decisions</h3>
              {myPendingDecisions.map((d) => {
                const cd = game.cardDefs[d.cardId];
                return (
                  <div key={d.id} className="bg-zinc-900 border border-amber-500/30 rounded p-3 space-y-2">
                    <p className="text-sm">
                      <span className="text-zinc-200 font-medium">{cd?.name}</span> was discovered in your territory ({cd?.territory}).
                      Do you want to seize it?
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => doAction({ type: "SEIZE_DECISION", decisionId: d.id, seize: true })}
                        disabled={actionLoading}
                        className="rounded bg-emerald-600 hover:bg-emerald-500 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Seize
                      </button>
                      <button
                        onClick={() => doAction({ type: "SEIZE_DECISION", decisionId: d.id, seize: false })}
                        disabled={actionLoading}
                        className="rounded bg-zinc-700 hover:bg-zinc-600 px-3 py-1 text-xs font-semibold text-zinc-300 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Research panel */}
          {game.phase === "build" && isMyTurn && (
            <div className="bg-zinc-900 border border-zinc-700 rounded p-4 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-200">Research</h3>
              <p className="text-xs text-zinc-400">
                Flip the next card from the global deck for $200B. If it&apos;s a tech card, you unlock
                that technology. If it&apos;s a company, you acquire it (subject to seizure).
              </p>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => doAction({ type: "RESEARCH_FLIP" })}
                  disabled={actionLoading || (me?.cash ?? 0) < 200 || game.deckRemaining === 0}
                  className="rounded bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {actionLoading ? "..." : `Research ($200B)`}
                </button>
                {(me?.cash ?? 0) < 200 && (
                  <span className="text-xs text-red-400">Not enough cash</span>
                )}
              </div>
            </div>
          )}
        </main>

        {/* Right panel: event log */}
        <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-zinc-800 flex flex-col">
          <div className="px-4 py-2 border-b border-zinc-800">
            <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Event Log</h3>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-1 max-h-[60vh]">
            {[...game.events].reverse().map((e) => (
              <div key={e.id} className="text-xs leading-relaxed">
                <span className="text-zinc-600">[T{e.turn}]</span>{" "}
                <span className={eventColor(e.type)}>{e.message}</span>
              </div>
            ))}
            {game.events.length === 0 && (
              <p className="text-xs text-zinc-600">No events yet.</p>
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
    default:
      return "text-zinc-300";
  }
}
