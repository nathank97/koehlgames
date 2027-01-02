"use client";
/** The start page: games that need you first, then ways to start, join and get back in. */
import { useCallback, useEffect, useState } from "react";
import qrcode from "qrcode-generator";
import { POWERS, POWER_INFO, type Power } from "@/lib/map/provinces";
import { DEFAULT, cleanConfig, type Config } from "@/lib/game/config";
import type { GameCard } from "@/lib/game/types";
import { ApiError, BASE, countdown, get, post, store, useMe, useNow, usePrefs, type Me } from "@/lib/client/api";
import { Flag } from "../map/Flag";
import { Copy, Go, Icon, Seg, Sheet } from "../ui/bits";
import { Settings } from "../game/Panels";
import { MatchRules } from "../game/Rules";

type Open = null | "solo" | "create" | "join" | "devices" | "settings" | "enter";
const NEED: Record<GameCard["need"], string> = { action: "Action required", submitted: "Orders submitted", waiting: "Waiting for players", retreat: "Retreat required", build: "Builds available", over: "Game over", paused: "Paused", lobby: "In the lobby" };
const go = (id: string) => { location.href = `${BASE}/play#${id}`; };

export function Home() {
  const { me, setMe, error, reload } = useMe(), [games, setGames] = useState<GameCard[] | null>(null), [open, setOpen] = useState<Open>(null), [code, setCode] = useState(""), [link, setLink] = useState(""), [prefs, setPrefs] = usePrefs(), [old, setOld] = useState(false);
  const load = useCallback(() => get<{ games: GameCard[] }>("/api/games").then((r) => setGames(r.games), () => setGames((g) => g ?? [])), []);
  useEffect(() => { if (me) void load(); }, [me, load]);
  useEffect(() => { const f = () => { if (!document.hidden && me) void load(); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [me, load]);
  useEffect(() => { if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` }).catch(() => {}); }, []);
  // invite and device links keep their code behind the #, and it is wiped from the address at once
  useEffect(() => { const h = location.hash, j = h.match(/^#(?:join=|room-)([A-Za-z0-9-]+)/), d = h.match(/^#link=([A-Za-z0-9-]+)/); if (!j && !d) return; history.replaceState(null, "", location.pathname); if (j) { setCode(j[1].toUpperCase()); setOpen("join"); } if (d) { setLink(d[1]); setOpen("enter"); } }, []);
  const now = (games ?? []).filter((g) => g.need !== "over"), done = (games ?? []).filter((g) => g.need === "over");
  return <main className="home">
    <header className="hero"><p className="kick">Europe, spring 1901</p><h1>The Great Powers</h1><p className="lead">Negotiate alliances, command armies, and find out which of your friends you can trust.</p></header>
    {error?.setup && <p className="paper bad">{error.message}</p>}
    {error && !error.setup && <p className="paper bad">{error.message} <button className="btn small" onClick={() => void reload()}>Try again</button></p>}
    {me && now.length > 0 && <section aria-labelledby="mg"><h2 id="mg">My games</h2><ul className="cards">{now.map((g) => <Card key={g.id} g={g} />)}</ul></section>}
    <section className="start"><button className="paper choice" onClick={() => setOpen("solo")}><b>Play against the computer</b><span>You against six rivals that plan, bargain and break their word. No clock.</span></button>
      <button className="paper choice" onClick={() => setOpen("create")}><b>Create a multiplayer game</b><span>Two to seven people. One evening, or a few minutes a day for weeks.</span></button>
      <button className="paper choice" onClick={() => setOpen("join")}><b>Join a game</b><span>Use the room code or link you were sent.</span></button></section>
    <nav className="links"><a href={`${BASE}/learn`}>Learn to play</a><button onClick={() => setOpen("devices")}>{me ? "My devices" : "I've played before"}</button><button onClick={() => setOpen("settings")}>Settings</button>{done.length > 0 && <button onClick={() => setOld(!old)}>{old ? "Hide completed games" : `Completed games (${done.length})`}</button>}<a href="/">← All Koehl Games</a></nav>
    {old && <ul className="cards past">{done.map((g) => <Card key={g.id} g={g} hide={async () => { await post(`/api/games/${g.id}`, { type: "hide" }).catch(() => {}); void load(); }} />)}</ul>}
    {me && <p className="quiet who">Playing as {me.name}</p>}
    {open === "solo" && <Start solo me={me ?? null} setMe={setMe} onClose={() => setOpen(null)} />}{open === "create" && <Start me={me ?? null} setMe={setMe} onClose={() => setOpen(null)} />}
    {open === "join" && <Join code={code} me={me ?? null} setMe={setMe} onClose={() => setOpen(null)} />}
    {(open === "devices" || open === "enter") && <Devices me={me ?? null} setMe={(m) => { setMe(m); void load(); }} code={link} onClose={() => { setOpen(null); setLink(""); }} />}
    {open === "settings" && <Sheet title="Settings" onClose={() => setOpen(null)}>{me && <Rename me={me} setMe={setMe} />}<Settings prefs={prefs} set={setPrefs} /></Sheet>}
  </main>;
}

function Card({ g, hide }: { g: GameCard; hide?: () => void }) {
  const now = useNow(g.deadline ? 1000 : 60000), left = g.deadline ? g.deadline - now : null, urgent = ["action", "retreat", "build"].includes(g.need), won = g.ending && g.powers.some((p) => g.ending!.winners.includes(p));
  return <li className={`paper gcard ${urgent ? "urgent" : ""}`}><button onClick={() => go(g.id)}><span className="flags">{g.powers.length ? g.powers.map((p) => <Flag key={p} p={p} size={30} />) : <Icon n="flag" />}</span>
    <span className="mid"><b>{g.name}</b><i>{g.status === "lobby" ? `${g.people} player${g.people === 1 ? "" : "s"}, code ${g.code}` : `${g.powers.map((p) => POWER_INFO[p].name).join(", ") || "Watching"}. ${g.season}, ${g.centers} center${g.centers === 1 ? "" : "s"}`}</i><em className={`need ${g.need}`}>{g.need === "over" && g.ending ? (won ? (g.ending.reason === "draw" ? "Draw" : "Victory") : `${g.ending.winners.map((p) => POWER_INFO[p].name).join(", ")} won`) : g.final ? "Orders final" : g.need === "waiting" && g.solo ? "Ready for you" : NEED[g.need]}</em>{g.unread > 0 && <em className="need msg">{g.unread} new message{g.unread > 1 ? "s" : ""}</em>}</span>
    <span className="end">{left !== null && now ? <b>{countdown(left)}</b> : null}<span className="btn small">{g.need === "over" ? "Review" : "Resume"}</span></span></button>{hide && <button className="ic" onClick={hide} aria-label={`Remove ${g.name} from this list`}><Icon n="trash" size={16} /></button>}</li>;
}

/** Asks for a name the first time, in the same form, so nobody has to sign up before they can do anything. */
function useName(me: Me | null, setMe: (m: Me) => void) {
  const [name, setName] = useState(() => store.get<string>("name", ""));
  return { field: me ? null : <label className="field">Your name<input value={name} maxLength={24} autoComplete="nickname" onChange={(e) => setName(e.target.value)} placeholder="What the others will see" /></label>, ok: !!me || !!name.trim(), ensure: async () => { if (me) return; store.set("name", name); setMe((await post<{ me: Me }>("/api/me", { name })).me); } };
}
function Rename({ me, setMe }: { me: Me; setMe: (m: Me) => void }) { const [n, setN] = useState(me.name); return <div className="field"><span>Your name</span><div className="row"><input aria-label="Your name" value={n} maxLength={24} onChange={(e) => setN(e.target.value)} /><Go className="btn small" disabled={!n.trim() || n === me.name} run={async () => setMe((await post<{ me: Me }>("/api/me", { name: n })).me)}>Save</Go></div></div>; }

function Start({ solo, me, setMe, onClose }: { solo?: boolean; me: Me | null; setMe: (m: Me) => void; onClose: () => void }) {
  const [c, setC] = useState<Config>(() => cleanConfig(store.get<Partial<Config>>(solo ? "solo" : "create", {}), { ...DEFAULT })), [power, setPower] = useState<Power | "">(""), [name, setName] = useState(""), [err, setErr] = useState(""), who = useName(me, setMe);
  const begin = async () => { setErr(""); try { await who.ensure(); store.set(solo ? "solo" : "create", c); go((await post<{ id: string }>("/api/games", { solo: !!solo, name, config: c, ...(power ? { power } : {}) })).id); } catch (e) { setErr((e as ApiError).message); } };
  return <Sheet title={solo ? "Play against the computer" : "Create a multiplayer game"} onClose={onClose} wide={!solo}>{who.field}
    {solo ? <><div className="field"><span>Your country</span><div className="picks"><button type="button" aria-pressed={!power} onClick={() => setPower("")}>Surprise me</button>{POWERS.map((p) => <button key={p} type="button" aria-pressed={power === p} onClick={() => setPower(p)}><Flag p={p} />{POWER_INFO[p].name}</button>)}</div></div><MatchRules solo c={c} set={(x) => setC(cleanConfig({ ...c, ...x }, c))} /></>
      : <><label className="field">Name of the game<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Cousins at war" /></label><MatchRules c={c} set={(x) => setC(cleanConfig(x.speed === "custom" ? { ...c, ...x } : { ...x }, { ...c }))} /></>}
    {err && <p className="bad">{err}</p>}<div className="stick"><Go disabled={!who.ok} run={begin}>{solo ? "Start the campaign" : "Open the lobby"}</Go></div></Sheet>;
}
function Join({ code, me, setMe, onClose }: { code: string; me: Me | null; setMe: (m: Me) => void; onClose: () => void }) {
  const [c, setC] = useState(code), [err, setErr] = useState(""), who = useName(me, setMe);
  return <Sheet title="Join a game" onClose={onClose}>{who.field}<label className="field">Code<input className="code" value={c} maxLength={10} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setC(e.target.value.toUpperCase())} placeholder="ABC234" /></label>{err && <p className="bad">{err}</p>}<Go disabled={!who.ok || c.trim().length < 6} run={async () => { setErr(""); try { await who.ensure(); go((await post<{ id: string }>("/api/join", { code: c })).id); } catch (e) { setErr((e as ApiError).message); } }}>Join</Go></Sheet>;
}

interface Dev { id: string; label: string; seen: number; me: boolean }
function Devices({ me, setMe, code, onClose }: { me: Me | null; setMe: (m: Me | null) => void; code: string; onClose: () => void }) {
  const [list, setList] = useState<Dev[]>([]), [link, setLink] = useState<{ code: string; expires: number } | null>(null), [rec, setRec] = useState(""), [mode, setMode] = useState<"here" | "add">(me && !code ? "here" : "add"), [c, setC] = useState(code), [err, setErr] = useState(""), now = useNow();
  useEffect(() => { if (me) get<{ devices: Dev[] }>("/api/devices").then((r) => setList(r.devices), () => {}); }, [me]);
  const url = link ? `${location.origin}${BASE}#link=${link.code}` : "", fail = (e: ApiError) => setErr(e.message);
  const qr = (() => { if (!url) return ""; const q = qrcode(0, "M"); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); })();
  return <Sheet title="Play on any device" onClose={onClose}>
    {me && <Seg label="What do you want to do" value={mode} set={setMode} options={[["here", "Add another device"], ["add", "Enter a code here"]]} />}
    {mode === "add" ? <><p>{me ? "Entering a code switches this device to the player it belongs to." : "Use a link code from your other device, or the recovery code you saved."}</p>{me && code && <p className="bad">This device is playing as {me.name} now. Going on will switch it.</p>}<label className="field">Code<input className="code" value={c} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setC(e.target.value.toUpperCase())} /></label>{err && <p className="bad">{err}</p>}<Go disabled={c.replace(/[^A-Z0-9]/gi, "").length < 10} run={() => post<{ me: Me }>("/api/devices", { type: "redeem", code: c }).then((r) => { setMe(r.me); onClose(); }, fail)}>Get my games back</Go></>
      : <><section><h3>Phone to computer, or the other way</h3>{link && link.expires > now ? <div className="qr"><div dangerouslySetInnerHTML={{ __html: qr }} /><div><p>Scan this with your other device, or type the code there under &ldquo;I&apos;ve played before&rdquo;.</p><b className="code">{link.code}</b><p className="quiet">Works once, for {countdown(link.expires - now)}.</p><Copy text={url}>Copy link</Copy></div></div> : <Go run={() => post<{ code: string; expires: number }>("/api/devices", { type: "link" }).then(setLink, fail)}>Show a one-time code</Go>}</section>
        <section><h3>Recovery code</h3><p className="quiet">Keep this somewhere safe. It brings back all your games if you clear your browser or lose your phone. Anybody who has it can play as you.</p>{rec ? <><b className="code long">{rec}</b><div className="row"><Copy text={rec}>Copy</Copy></div><p className="quiet">This is the only time it is shown. Making a new one cancels this one.</p></> : <Go className="btn ghost" run={() => post<{ code: string }>("/api/devices", { type: "recovery" }).then((r) => setRec(r.code), fail)}>Make a recovery code</Go>}</section>
        <section><h3>Devices that can play as you</h3><ul className="devs">{list.map((d) => <li key={d.id}><span><b>{d.label}{d.me ? " (this one)" : ""}</b><i>Last used {new Date(d.seen).toLocaleDateString([], { month: "short", day: "numeric" })}</i></span><button className="btn small ghost" onClick={() => { if (d.me && !confirm("Sign this device out? You will need a code to get back in.")) return; post<{ devices: Dev[] }>("/api/devices", { type: "revoke", id: d.id }).then((r) => { setList(r.devices); if (d.me) { setMe(null); onClose(); } }, fail); }}>{d.me ? "Sign out" : "Remove"}</button></li>)}</ul></section>{err && <p className="bad">{err}</p>}</>}
  </Sheet>;
}
