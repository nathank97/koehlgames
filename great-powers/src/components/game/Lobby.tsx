"use client";
import { useState } from "react";
import { POWER_INFO } from "@/lib/map/provinces";
import { VARIANTS } from "@/lib/engine/variants";
import { speedText } from "@/lib/game/config";
import { BASE, type ApiError } from "@/lib/client/api";
import type { GameHook } from "@/lib/client/useGame";
import { Flag } from "../map/Flag";
import { Copy, Go, Icon } from "../ui/bits";
import { MatchRules } from "./Rules";

export function Lobby({ h, leave }: { h: GameHook; leave: () => void }) {
  const g = h.game!, me = g.members.find((m) => m.me)!, v = VARIANTS[g.config.variant], [err, setErr] = useState(""), [edit, setEdit] = useState(false), host = g.iAmHost;
  const go = (b: Record<string, unknown>) => h.act(b).then(() => setErr(""), (e: ApiError) => setErr(e.message));
  const link = typeof window === "undefined" ? "" : `${location.origin}${BASE}#join=${g.code}`, pick = g.config.assign !== "random", others = g.members.filter((m) => !m.ready && !m.host), exact = g.config.variant !== "standard";
  const canStart = host && !others.length && (!exact || g.members.length === v.players);
  return <div className="page lobby"><header className="top"><button className="ic" onClick={leave} aria-label="Back to the menu"><Icon n="back" /></button><h1>{g.name}</h1></header>
    <section className="paper invite"><div><span className="quiet">Room code</span><b className="code big">{g.code}</b></div><div className="row"><Copy text={link}>Copy invite link</Copy>{typeof navigator !== "undefined" && "share" in navigator && <button className="btn ghost" onClick={() => navigator.share({ title: "The Great Powers", text: `Join my game. Room code ${g.code}`, url: link }).catch(() => {})}><Icon n="send" size={16} />Send it</button>}</div></section>
    <section className="paper"><h2>Players <span className="quiet">{g.members.length} of {v.players}</span></h2>
      <ul className="people">{g.members.map((m) => <li key={m.id}><span className={`ready ${m.ready || m.host ? "yes" : ""}`}><Icon n={m.ready || m.host ? "check" : "minus"} size={15} /></span><b>{m.name}{m.me ? " (you)" : ""}</b><i>{m.host ? "Host" : m.ready ? "Ready" : "Not ready"}</i>
        {pick && m.want !== null && <span className="wants">{v.groups[m.want]?.map((p) => <Flag key={p} p={p} />)}{v.groups[m.want]?.map((p) => POWER_INFO[p].name).join(", ")}</span>}
        {host && g.config.assign === "host" && <select aria-label={`Country for ${m.name}`} value={m.want ?? ""} onChange={(e) => go({ type: "assign", player: m.id, want: e.target.value === "" ? null : Number(e.target.value) })}><option value="">Random</option>{v.groups.map((x, i) => <option key={i} value={i}>{x.map((p) => POWER_INFO[p].name).join(", ")}</option>)}</select>}
        {host && !m.me && <button className="ic" onClick={() => go({ type: "kick", player: m.id })} aria-label={`Remove ${m.name}`}><Icon n="close" size={16} /></button>}</li>)}</ul>
      {!exact && g.members.length < 7 && <p className="quiet">{7 - g.members.length} {g.members.length === 6 ? "country" : "countries"} will be run by computers.</p>}{exact && g.members.length !== v.players && <p className="quiet">This arrangement needs exactly {v.players} players.</p>}
      {g.config.assign === "choose" && <div className="picks">{v.groups.map((x, i) => { const by = g.members.find((m) => m.want === i); return <button key={i} aria-pressed={me.want === i} disabled={!!by && !by.me} onClick={() => go({ type: "want", want: me.want === i ? null : i })}>{x.map((p) => <Flag key={p} p={p} />)}{x.map((p) => POWER_INFO[p].name).join(", ")}{by && !by.me ? `, ${by.name}` : ""}</button>; })}</div>}
      <div className="row">{host ? <Go className="btn" disabled={!canStart} run={() => go({ type: "start" })}>Start the game</Go> : <Go className={me.ready ? "btn ghost" : "btn"} run={() => go({ type: "ready", ready: !me.ready })}>{me.ready ? "Not ready after all" : "I'm ready"}</Go>}<button className="btn ghost" onClick={async () => { await go({ type: "leave" }); leave(); }}>Leave</button></div>
      {host && others.length > 0 && <p className="quiet">Waiting for {others.map((m) => m.name).join(", ")} to be ready.</p>}{err && <p className="bad">{err}</p>}</section>
    <section className="paper"><div className="rowhead"><h2>Rules for this match</h2>{host && <button className="btn ghost small" onClick={() => setEdit(!edit)}>{edit ? "Done" : "Change"}</button>}</div>
      {edit && host ? <MatchRules c={g.config} set={(x) => go({ type: "settings", config: { ...g.config, ...x, ...(x.speed && x.speed !== "custom" ? {} : {}) } })} /> : <dl><dt>Countries</dt><dd>{v.name}</dd><dt>Clock</dt><dd>{speedText(g.config)}{g.config.weekends ? ", weekends off" : ""}</dd><dt>Countries go</dt><dd>{{ random: "at random", choose: "to whoever picks them", host: "where the host decides" }[g.config.assign]}</dd><dt>Computers</dt><dd>{g.config.ai}</dd><dt>Ends</dt><dd>at {v.target} centers{g.config.endYear ? `, or after Fall ${g.config.endYear}` : ""}{g.config.matchHours ? `, or after ${g.config.matchHours < 48 ? `${g.config.matchHours} hours` : `${Math.round(g.config.matchHours / 24)} days`}` : ""}</dd><dt>Missed turn</dt><dd>{g.config.missed === "draft" ? "saved draft is used" : "units hold"}{g.config.takeover ? `, computer steps in after ${g.config.takeover}` : ""}</dd>{(g.config.combined || g.config.talkAlways || g.config.ghosts) && <><dt>House rules</dt><dd>{[g.config.combined && "talk and orders in one window", g.config.talkAlways && "talk at any time", g.config.ghosts && "beaten players may talk"].filter(Boolean).join(", ")}</dd></>}</dl>}</section>
  </div>;
}
