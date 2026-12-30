/**
 * A player's seat, kept in the browser. The tab in use reads it from sessionStorage, so two tabs can be two players.
 * A copy stays in localStorage, so the start page can offer the way back after the tab was closed.
 */
export interface SavedSeat { playerToken: string; gameId: string; playerId: string; inviteToken?: string; name: string; at: number }

const KEY = "2050-seats";
const FIELDS = ["playerToken", "gameId", "playerId", "inviteToken"] as const;

export function parseSeats(json: string | null): SavedSeat[] {
  try {
    const seats = JSON.parse(json || "[]");
    return Array.isArray(seats) ? seats.filter((s) => s && s.playerToken && s.gameId) : [];
  } catch {
    return [];
  }
}

export function readSeats(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; } // blocked in some private windows
}

function writeSeats(seats: SavedSeat[]) {
  try { localStorage.setItem(KEY, JSON.stringify(seats.slice(0, 5))); } catch { /* the open tab still works */ }
}

/** Sit down in this tab, and remember the seat for later. */
export function takeSeat(seat: SavedSeat) {
  for (const f of FIELDS) {
    if (seat[f]) sessionStorage.setItem(f, seat[f]);
    else sessionStorage.removeItem(f);
  }
  writeSeats([seat, ...parseSeats(readSeats()).filter((s) => s.playerToken !== seat.playerToken)]);
}

/** The server doesn't know this seat any more. */
export function dropSeat(playerToken: string) {
  for (const f of FIELDS) sessionStorage.removeItem(f);
  writeSeats(parseSeats(readSeats()).filter((s) => s.playerToken !== playerToken));
}
