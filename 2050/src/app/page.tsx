"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { parseSeats, readSeats, takeSeat } from "@/lib/seat";

const noChanges = () => () => {};

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [joinGameId, setJoinGameId] = useState("");
  const [joinInvite, setJoinInvite] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"create" | "join">("create");
  const savedSeats = useSyncExternalStore(noChanges, readSeats, () => null);
  const seats = useMemo(() => parseSeats(savedSeats), [savedSeats]);

  async function handleCreate() {
    if (!name.trim()) return setError("Enter your name");
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/2050/api/lobby/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      takeSeat({ ...data, name: name.trim(), at: Date.now() });
      router.push("/game");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDevStart() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/2050/api/dev/quickstart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name.trim() || "Dev Player" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      takeSeat({ ...data, name: name.trim() || "Dev Player", at: Date.now() });
      router.push("/game");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin() {
    if (!name.trim()) return setError("Enter your name");
    if (!joinGameId.trim() || !joinInvite.trim()) return setError("Enter game ID and invite token");
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/2050/api/lobby/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId: joinGameId.trim(),
          inviteToken: joinInvite.trim(),
          displayName: name.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      takeSeat({ ...data, name: name.trim(), at: Date.now() });
      router.push("/game");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-4xl font-bold tracking-tight text-amber-400">2050</h1>
          <p className="mt-1 text-sm text-zinc-500">Supremacy Online</p>
        </div>

        {seats.map((seat) => (
          <button
            key={seat.playerToken}
            onClick={() => {
              takeSeat(seat);
              router.push("/game");
            }}
            className="w-full rounded border border-amber-500 text-amber-400 hover:bg-amber-500/10 py-2.5 text-sm font-medium transition-colors"
          >
            Back to my game as {seat.name} ({new Date(seat.at).toLocaleDateString()})
          </button>
        ))}

        {/* Tabs */}
        <div className="flex border-b border-zinc-800">
          <button
            onClick={() => setTab("create")}
            className={`flex-1 py-2 text-sm font-medium border-b-2 transition-colors ${
              tab === "create"
                ? "border-amber-400 text-amber-400"
                : "border-transparent text-zinc-500 hover:text-zinc-300"
            }`}
          >
            Create Game
          </button>
          <button
            onClick={() => setTab("join")}
            className={`flex-1 py-2 text-sm font-medium border-b-2 transition-colors ${
              tab === "join"
                ? "border-amber-400 text-amber-400"
                : "border-transparent text-zinc-500 hover:text-zinc-300"
            }`}
          >
            Join Game
          </button>
        </div>

        {/* Name */}
        <div>
          <label className="block text-xs text-zinc-400 mb-1">Your Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter display name"
            className="w-full rounded bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
          />
        </div>

        {tab === "join" && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Game ID</label>
              <input
                value={joinGameId}
                onChange={(e) => setJoinGameId(e.target.value)}
                placeholder="Paste game ID"
                className="w-full rounded bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Invite Token</label>
              <input
                value={joinInvite}
                onChange={(e) => setJoinInvite(e.target.value)}
                placeholder="Paste invite token"
                className="w-full rounded bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
        )}

        {error && <p className="text-red-400 text-sm">{error}</p>}

        <button
          onClick={tab === "create" ? handleCreate : handleJoin}
          disabled={loading}
          className="w-full rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold py-2.5 text-sm transition-colors disabled:opacity-50"
        >
          {loading ? "..." : tab === "create" ? "Create Game" : "Join Game"}
        </button>

        {process.env.NODE_ENV === "development" && (
          <button
            onClick={handleDevStart}
            disabled={loading}
            className="w-full rounded bg-zinc-700 hover:bg-zinc-600 border border-zinc-600 text-zinc-300 font-medium py-2 text-xs transition-colors disabled:opacity-50"
          >
            {loading ? "..." : "⚡ Dev: Solo Game (vs Bot)"}
          </button>
        )}

        {/* The hub is outside this app, so this is a plain link and not a Next.js <Link>. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="block text-center text-xs text-zinc-500 hover:text-zinc-300">← All Koehl Games</a>
      </div>
    </div>
  );
}
