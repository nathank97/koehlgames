"use client";
/** Builds a structured proposal. Only offers units and places that fit the current map. */
import { useMemo, useState } from "react";
import { PROVINCES, PROVINCE_IDS, CENTERS, POWER_INFO, provOf, type Power } from "@/lib/map/provinces";
import { canEnter, convoyReach, moveChoices, unitMap } from "@/lib/engine/legal";
import type { Board, Order } from "@/lib/engine/types";
import { KIND_NAMES, PROPOSAL_KINDS, describeProposal, seasonIndex, type Proposal, type ProposalKind } from "@/lib/diplomacy/proposals";
import { Go, Sheet } from "../ui/bits";

const byName = (a: string, b: string) => PROVINCES[a].name.localeCompare(PROVINCES[b].name);
export function Composer({ board, me, members, target: at, start, onClose, onSend }: { board: Board; me: Power; members: Power[]; target?: string; /** the proposal this one answers */ start?: Proposal; onClose: () => void; onSend: (p: Proposal) => Promise<string | null> }) {
  const first = start?.orders?.find((o) => "to" in o.order && o.order.to)?.order as { to?: string } | undefined, target = at ?? (first?.to ? provOf(first.to) : undefined);
  const others = members.filter((m) => m !== me), map = useMemo(() => unitMap(board.units), [board]), owner = target ? map[target]?.power ?? board.centers[target] : undefined;
  const [kind, setKind] = useState<ProposalKind>(start ? (start.kind === "support" ? "offer-support" : start.kind === "offer-support" ? "support" : start.kind) : target ? "support" : "peace"), [goal, setGoal] = useState(target ?? ""), [mover, setMover] = useState(""), [helpers, setHelpers] = useState<string[]>([]), [against, setAgainst] = useState<Power | "">(owner && !members.includes(owner) ? owner : ""), [places, setPlaces] = useState<string[]>(start?.provinces ?? []), [split, setSplit] = useState<Record<string, string[]>>((start?.split as Record<string, string[]>) ?? {}), [note, setNote] = useState(""), [err, setErr] = useState("");
  const war = kind === "support" || kind === "offer-support" || kind === "attack", U = (who: Power[]) => board.units.filter((u) => who.includes(u.power));
  const goers = kind === "support" ? [me] : kind === "offer-support" ? others : members, aiders = kind === "support" ? others : kind === "offer-support" ? [me] : members;
  const goals = PROVINCE_IDS.filter((p) => U(goers).some((u) => provOf(u.loc) === p || canEnter(u, p)) && U(aiders).some((u) => canEnter(u, p))).sort(byName);
  const movers = goal ? U(goers).filter((u) => provOf(u.loc) === goal || canEnter(u, goal) || (u.type === "A" && convoyReach(map, provOf(u.loc)).includes(goal))) : [], mv = movers.find((u) => provOf(u.loc) === mover) ?? movers[0], mid = mv && provOf(mv.loc);
  const aid = goal ? U(aiders).filter((u) => provOf(u.loc) !== mid && canEnter(u, goal)) : [], picked = aid.filter((u) => helpers.includes(provOf(u.loc))), use = picked.length ? picked : aid.slice(0, 1);
  // convoy
  const armies = U([me]).filter((u) => u.type === "A" && convoyReach(map, provOf(u.loc)).length), army = armies.find((u) => provOf(u.loc) === mover) ?? armies[0], shores = army ? convoyReach(map, provOf(army.loc)).sort(byName) : [], shore = shores.includes(goal) ? goal : shores[0];
  const build = (): Proposal | null => {
    const p: Proposal = { kind, season: seasonIndex(board), ...(note.trim() ? { note } : {}) };
    if (war) {
      if (!goal || !mv || !use.length) return null; const stays = mid === goal, to = stays ? undefined : moveChoices(map, mv).moves.find((s) => provOf(s) === goal) ?? goal;
      const orders: { power: Power; order: Order }[] = use.map((u) => ({ power: u.power, order: { type: "support", unit: provOf(u.loc), from: mid!, ...(stays ? {} : { to: goal }) } }));
      if (!stays) orders.push({ power: mv.power, order: { type: "move", unit: mid!, to: to! } }); return { ...p, orders, ...(kind === "attack" && against ? { against } : {}) };
    }
    if (kind === "convoy") { if (!army || !shore) return null; const a = provOf(army.loc), fleets = U(others).filter((u) => u.type === "F" && PROVINCES[provOf(u.loc)].type === "sea" && convoyReach(map, a, (f) => f.power !== undefined).includes(shore)); if (!fleets.length) return null; return { ...p, orders: [...fleets.slice(0, 3).map((f) => ({ power: f.power, order: { type: "convoy" as const, unit: provOf(f.loc), from: a, to: shore } })), { power: me, order: { type: "move", unit: a, to: shore } }] }; }
    if (kind === "dmz") return places.length ? { ...p, provinces: places } : null;
    if (kind === "territory") return Object.values(split).some((l) => l.length) ? { ...p, split: split as Proposal["split"] } : null;
    return against && kind === "alliance" ? { ...p, against } : p;
  };
  const ready = build(), third = (Object.keys(POWER_INFO) as Power[]).filter((p) => !members.includes(p) && board.units.some((u) => u.power === p));
  const pickUnit = (u: (typeof board.units)[number]) => `${POWER_INFO[u.power].adj} ${u.type === "A" ? "army" : "fleet"}, ${PROVINCES[provOf(u.loc)].name}`;
  return <Sheet title={start ? "Make a counteroffer" : "Make a proposal"} onClose={onClose}>
    <label className="field">What do you propose?<select value={kind} onChange={(e) => { setKind(e.target.value as ProposalKind); setErr(""); setHelpers([]); setMover(""); }}>{PROPOSAL_KINDS.map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}</select></label>
    {war && <><label className="field">Where?<select value={goal} onChange={(e) => { setGoal(e.target.value); setMover(""); setHelpers([]); }}><option value="">Pick a province</option>{goals.map((p) => <option key={p} value={p}>{PROVINCES[p].name}</option>)}</select></label>
      {goal && <><label className="field">Which unit goes in (or holds)?<select value={mid ?? ""} onChange={(e) => { setMover(e.target.value); setHelpers([]); }}>{movers.map((u) => <option key={u.loc} value={provOf(u.loc)}>{pickUnit(u)}{provOf(u.loc) === goal ? " (holding)" : ""}</option>)}</select></label>
        <fieldset className="field"><legend>Who supports it?</legend>{aid.length ? aid.map((u) => { const k = provOf(u.loc); return <label key={k} className="tick"><input type="checkbox" checked={use.includes(u)} onChange={(e) => { const cur = use.map((x) => provOf(x.loc)); setHelpers(e.target.checked ? [...cur, k] : cur.filter((x) => x !== k)); }} />{pickUnit(u)}</label>; }) : <p className="quiet">No unit here can support that.</p>}</fieldset></>}</>}
    {kind === "convoy" && (armies.length ? <><label className="field">Your army<select value={army ? provOf(army.loc) : ""} onChange={(e) => setMover(e.target.value)}>{armies.map((u) => <option key={u.loc} value={provOf(u.loc)}>{PROVINCES[provOf(u.loc)].name}</option>)}</select></label><label className="field">Take it to<select value={shore ?? ""} onChange={(e) => setGoal(e.target.value)}>{shores.map((p) => <option key={p} value={p}>{PROVINCES[p].name}</option>)}</select></label></> : <p className="quiet">None of your armies has a fleet near enough to carry it.</p>)}
    {kind === "dmz" && <Places label="Nobody enters" list={places} set={setPlaces} from={PROVINCE_IDS} />}
    {kind === "territory" && members.map((m) => <Places key={m} label={`${m === me ? "You get" : `${POWER_INFO[m].name} gets`}`} list={split[m] ?? []} set={(l) => setSplit({ ...split, [m]: l })} from={CENTERS} />)}
    {(kind === "alliance" || kind === "attack") && third.length > 0 && <label className="field">Against<select value={against} onChange={(e) => setAgainst(e.target.value as Power)}><option value="">{kind === "attack" ? "Nobody in particular" : "No one named"}</option>{third.map((p) => <option key={p} value={p}>{POWER_INFO[p].name}</option>)}</select></label>}
    <label className="field">Add a note<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
    {ready && <p className="preview">{describeProposal(ready, me, board.units)}</p>}
    <p className="quiet">Nobody is ever bound by an agreement. Orders stay secret, and yours to write.</p>{err && <p className="bad">{err}</p>}
    <Go disabled={!ready} run={async () => { const e = await onSend(ready!); if (e) setErr(e); }}>Send proposal</Go>
  </Sheet>;
}
function Places({ label, list, set, from }: { label: string; list: string[]; set: (l: string[]) => void; from: string[] }) {
  return <div className="field"><span>{label}</span><div className="chips">{list.map((p) => <button key={p} type="button" onClick={() => set(list.filter((x) => x !== p))} aria-label={`Remove ${PROVINCES[p].name}`}>{PROVINCES[p].name} ×</button>)}<select value="" aria-label={`Add a province: ${label}`} onChange={(e) => e.target.value && set([...list, e.target.value])}><option value="">Add</option>{[...from].filter((p) => !list.includes(p)).sort(byName).map((p) => <option key={p} value={p}>{PROVINCES[p].name}</option>)}</select></div></div>;
}
