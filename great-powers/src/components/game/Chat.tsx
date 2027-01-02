"use client";
/** Diplomacy: one private line to every country, groups, and the General Assembly. Always plain about who will read it. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { POWER_INFO, type Power } from "@/lib/map/provinces";
import type { Conversation, Message, PlanMark } from "@/lib/game/types";
import { KIND_NAMES, describeProposal, type Proposal } from "@/lib/diplomacy/proposals";
import type { Order } from "@/lib/engine/types";
import { store, type ApiError } from "@/lib/client/api";
import type { GameHook } from "@/lib/client/useGame";
import { Flag } from "../map/Flag";
import { Icon, Sheet } from "../ui/bits";
import { Composer } from "./Composer";

/** An open proposal form: about a province, or as an answer to somebody else's proposal. */
export interface Compose { target?: string; counter?: Message }
export interface ChatProps { h: GameHook; conv: string | null; setConv: (c: string | null) => void; showPlan: (m: { title: string; marks?: PlanMark[]; orders?: { power: Power; order: Order }[] } | null) => void; copyIn: (o: Order[]) => void; canCopy: boolean; draftPlan: PlanMark[] | null; compose: Compose | null; setCompose: (c: Compose | null) => void }

export const convTitle = (c: Conversation, mine: Power[]) => (c.kind === "public" ? "General Assembly" : c.kind === "group" ? c.name || "Group" : POWER_INFO[c.members.find((m) => !mine.includes(m)) ?? c.members[0]].name);

export function Chat({ h, conv, setConv, showPlan, copyIn, canCopy, draftPlan, compose, setCompose }: ChatProps) {
  const { game, mine, convs, msgs, unread } = h, my = useMemo(() => mine?.powers ?? [], [mine]), [group, setGroup] = useState(false), [find, setFind] = useState("");
  const list = useMemo(() => { const last: Record<string, number> = {}; for (const m of msgs) last[m.conv] = m.id; const order = (c: Conversation) => (c.kind === "public" ? 0 : c.kind === "group" ? 1 : 2);
    return convs.filter((c) => !(c.kind === "private" && c.members.every((m) => my.includes(m)))).map((c) => ({ c, last: last[c.id] ?? 0 })).sort((a, b) => order(a.c) - order(b.c) || (unread[b.c.id] ? 1 : 0) - (unread[a.c.id] ? 1 : 0) || b.last - a.last).map((x) => x.c);
  }, [convs, msgs, my, unread]);
  const here = convs.find((c) => c.id === conv);
  if (!game || !mine) return null;
  if (!here) {
    const hits = find.trim().length > 1 ? msgs.filter((m) => m.text.toLowerCase().includes(find.trim().toLowerCase())).slice(-40).reverse() : null;
    return (
      <div className="chatlist">
        {!mine.canTalk && <p className="closed"><Icon n="lock" size={16} />Talks are closed {game.board?.phase === "movement" ? "while final orders are written" : "until the next season"}. You can still read.</p>}
        <label className="find"><Icon n="search" size={16} /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search your messages" aria-label="Search your messages" /></label>
        {hits ? <ul className="convs">{hits.length ? hits.map((m) => { const c = convs.find((x) => x.id === m.conv)!; return <li key={m.id}><button onClick={() => { setConv(c.id); setFind(""); }}><span className="who">{m.from && <Flag p={m.from} />}<b>{convTitle(c, my)}</b><time>{m.when}</time></span><span className="snip">{m.text}</span></button></li>; }) : <li className="none">Nothing found in the messages loaded so far.</li>}</ul>
          : <ul className="convs">{list.map((c) => { const last = [...msgs].reverse().find((m) => m.conv === c.id), other = c.members.find((m) => !my.includes(m)), seat = game.seats.find((s) => s.power === other), pair = my.length > 1 && c.kind === "private" ? c.members.find((m) => my.includes(m)) : null;
            return <li key={c.id} className={c.kind}><button onClick={() => setConv(c.id)}><span className="who">{c.kind === "private" && other ? <Flag p={other} size={26} /> : <span className="seal"><Icon n={c.kind === "public" ? "world" : "chat"} size={15} /></span>}<b>{convTitle(c, my)}</b>{c.kind === "private" && <i>{seat?.human && !seat.takeover ? seat.name : "Computer"}{pair ? `, as ${POWER_INFO[pair].name}` : ""}</i>}{c.muted && <Icon n="mute" size={14} />}{unread[c.id] > 0 && <em className="count">{unread[c.id]}</em>}</span><span className="snip">{last ? `${last.from && my.includes(last.from) ? "You: " : ""}${last.text}` : c.kind === "public" ? "Everybody in this match can read this" : "No messages yet"}</span></button></li>; })}</ul>}
        {my.length > 0 && mine.canTalk && game.status === "active" && <button className="btn ghost wide" onClick={() => setGroup(true)}><Icon n="plus" size={16} />New group</button>}
        {group && <NewGroup h={h} onClose={() => setGroup(false)} onMade={(c) => { setGroup(false); setConv(c); }} />}
      </div>
    );
  }
  return <Thread key={here.id} h={h} c={here} back={() => setConv(null)} {...{ showPlan, copyIn, canCopy, draftPlan, compose, setCompose }} />;
}

function NewGroup({ h, onClose, onMade }: { h: GameHook; onClose: () => void; onMade: (c: string) => void }) {
  const my = h.mine!.powers, [name, setName] = useState(""), [who, setWho] = useState<Power[]>([]), [err, setErr] = useState("");
  return <Sheet title="New group" onClose={onClose}><p className="quiet">Only the countries you pick will know this group exists. To change who is in it, make a new one. That keeps what was said before private.</p>
    <div className="picks">{h.game!.seats.filter((s) => !my.includes(s.power) && (s.human || s.level)).map((s) => <button key={s.power} type="button" aria-pressed={who.includes(s.power)} onClick={() => setWho(who.includes(s.power) ? who.filter((x) => x !== s.power) : [...who, s.power])}><Flag p={s.power} />{POWER_INFO[s.power].name}</button>)}</div>
    <label className="field">Group name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Optional" /></label>{err && <p className="bad">{err}</p>}
    <button className="btn" disabled={who.length < 2} onClick={async () => { try { onMade((await h.act<{ conv: string }>({ type: "group", members: who, name })).conv); } catch (e) { setErr((e as ApiError).message); } }}>Create group</button></Sheet>;
}

function Thread({ h, c, back, showPlan, copyIn, canCopy, draftPlan, compose, setCompose }: Omit<ChatProps, "conv" | "setConv"> & { c: Conversation; back: () => void }) {
  const { game, mine, unread } = h, my = mine!.powers, msgs = useMemo(() => h.msgs.filter((m) => m.conv === c.id), [h.msgs, c.id]), key = `draft:${c.id}`;
  const [text, setText] = useState(() => store.get<string>(key, "")), [reply, setReply] = useState<Message | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [more, setMore] = useState(true), end = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), area = useRef<HTMLTextAreaElement>(null);
  const others = c.members.filter((m) => !my.includes(m)), as = c.members.find((m) => my.includes(m)), pub = c.kind === "public", last = msgs[msgs.length - 1]?.id ?? 0, title = convTitle(c, my), n = unread[c.id];
  useLayoutEffect(() => { const b = box.current; if (b && b.scrollHeight - b.scrollTop - b.clientHeight < 260) end.current?.scrollIntoView({ block: "end" }); }, [last]);
  useLayoutEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, []);
  useEffect(() => { if (last && n) h.markRead(c.id, last); }, [last, n, c.id, h]);
  const type = (t: string) => { setText(t); store.set(key, t || undefined); setErr(""); };
  const send = async (extra: Record<string, unknown> = {}) => {
    if (busy) return; setBusy(true); setErr("");
    try { await h.act({ type: "say", conv: c.id, as, text, replyTo: reply?.id, ...extra }); type(""); setReply(null); setTimeout(() => end.current?.scrollIntoView({ block: "end" }), 30); } catch (e) { setErr((e as ApiError).message); } finally { setBusy(false); area.current?.focus({ preventScroll: true }); }
  };
  const color = pub ? "#8a2f1d" : others.length === 1 ? POWER_INFO[others[0]].color : "#5c4a23", ink = pub || others.length > 1 ? "#fff" : POWER_INFO[others[0]].ink;
  return (
    <div className="thread">
      <header style={{ background: color, color: ink }}><button className="ic" onClick={back} aria-label="All conversations"><Icon n="back" /></button>{others.length === 1 ? <Flag p={others[0]} size={26} /> : <Icon n={pub ? "world" : "chat"} size={18} />}<b>{title}</b>
        <button className="ic" aria-label={c.muted ? "Unmute" : "Mute"} title={c.muted ? "Unmute" : "Mute"} onClick={() => h.act({ type: "mute", conv: c.id, muted: !c.muted })}><Icon n={c.muted ? "mute" : "bell"} size={17} /></button></header>
      {c.kind === "group" && <p className="members">{c.members.map((m) => <span key={m}><Flag p={m} size={16} />{my.includes(m) ? "You" : POWER_INFO[m].name}</span>)}</p>}
      <div className="log" ref={box} aria-live="polite">
        {msgs.length >= 40 && more && <button className="btn ghost small" onClick={async () => { const k = await h.older(c.id, msgs[0].id); if (k < 50) setMore(false); }}>Earlier messages</button>}
        {!msgs.length && <p className="empty">{pub ? "Speak to all of Europe. Everybody in this match can read what you write here." : `Nobody but ${others.map((o) => POWER_INFO[o].name).join(", ")} and you can read this. Not the host either.`}</p>}
        {msgs.map((m, mi) => { const own = !!m.from && my.includes(m.from), head = m.when !== msgs[mi - 1]?.when ? m.when : null, src = m.replyTo ? msgs.find((x) => x.id === m.replyTo) : null;
          return <div key={m.id}>{head && <p className="era"><span>{head}</span></p>}
            <article className={own ? "own" : ""} style={{ "--c": m.from ? POWER_INFO[m.from].color : "#777" } as React.CSSProperties}>
              {!own && m.from && (pub || c.kind === "group") && <h4><Flag p={m.from} size={16} />{POWER_INFO[m.from].name}</h4>}
              {src && <blockquote>{src.text.slice(0, 120)}</blockquote>}
              {!(m.proposal && m.text === describeProposal(m.proposal, m.from!, game!.board?.units ?? [])) && <p>{m.text}</p>}
              {m.proposal && <Deal m={m} h={h} own={own} showPlan={showPlan} copyIn={copyIn} canCopy={canCopy} counter={() => setCompose({ counter: m })} />}
              {m.plan && <button className="btn small" onClick={() => showPlan({ title: `${m.from ? POWER_INFO[m.from].name : ""}'s plan`, marks: m.plan })}><Icon n="eye" size={15} />See it on the map</button>}
              <footer><time title={new Date(m.at).toLocaleString()}>{new Date(m.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>{mine!.canTalk && <button onClick={() => { setReply(m); area.current?.focus(); }} aria-label="Reply"><Icon n="reply" size={14} /></button>}</footer>
            </article></div>; })}
        <div ref={end} />
      </div>
      {mine!.canTalk ? <div className="compose">
        <p className="to" style={{ background: color, color: ink }}>{pub ? "To everybody in the match" : `To ${others.map((o) => POWER_INFO[o].name).join(", ")} only`}{my.length > 1 && as && <span>, as {POWER_INFO[as].name}</span>}</p>
        {reply && <p className="replying"><span>{reply.text.slice(0, 80)}</span><button className="ic" onClick={() => setReply(null)} aria-label="Don't reply"><Icon n="close" size={14} /></button></p>}
        <div className="line"><textarea ref={area} rows={1} value={text} maxLength={1000} placeholder={pub ? "Say it to everybody" : `Write to ${title}`} aria-label={`Message to ${title}`} onChange={(e) => { type(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(120, e.target.scrollHeight) + "px"; }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); if (text.trim()) void send(); } }} />
          <button className="ic send" disabled={busy || !text.trim()} onClick={() => void send()} aria-label="Send"><Icon n="send" /></button></div>
        <div className="extras">{game!.status === "active" && <button className="btn ghost small" onClick={() => setCompose({})}><Icon n="deal" size={15} />Make a proposal</button>}{draftPlan?.length ? <button className="btn ghost small" onClick={() => void send({ plan: draftPlan })}><Icon n="pen" size={15} />Share my plan</button> : null}</div>
        {err && <p className="bad">{err}</p>}
      </div> : <p className="closed"><Icon n="lock" size={16} />Talks are closed {game!.board?.phase === "movement" ? "while final orders are written" : game!.status === "over" ? "here" : "until the next season"}.</p>}
      {compose && game!.board && as && <Composer board={game!.board} me={as} members={c.members} target={compose.target} start={compose.counter?.proposal} onClose={() => setCompose(null)} onSend={async (p: Proposal) => { try { await h.act({ type: "say", conv: c.id, as, text, proposal: p, ...(compose.counter ? { replyTo: compose.counter.id } : {}) }); if (compose.counter) await h.act({ type: "answer", id: compose.counter.id, answer: "countered" }).catch(() => {}); type(""); setCompose(null); return null; } catch (e) { return (e as ApiError).message; } }} />}
    </div>
  );
}

const WORD = { open: "Waiting for an answer", accepted: "Agreed", declined: "Turned down", countered: "Answered with another offer", expired: "Too late now" };
function Deal({ m, h, own, showPlan, copyIn, canCopy, counter }: { m: Message; h: GameHook; own: boolean; counter: () => void } & Pick<ChatProps, "showPlan" | "copyIn" | "canCopy">) {
  const p = m.proposal!, my = h.mine!.powers, [err, setErr] = useState(""), units = h.game!.board?.units ?? [], mineToGive = (p.orders ?? []).filter((o) => my.includes(o.power)).map((o) => o.order), answered = Object.entries(m.answers ?? {}), me = answered.find(([w]) => my.includes(w as Power));
  const say = async (answer: string) => { try { await h.act({ type: "answer", id: m.id, answer }); } catch (e) { setErr((e as ApiError).message); } };
  return <div className={`deal ${m.status}`}><h5><Icon n="deal" size={15} />{KIND_NAMES[p.kind]}</h5><p>{describeProposal(p, m.from!, units)}</p>{p.note && <p className="quiet">{p.note}</p>}
    <p className="state">{WORD[m.status ?? "open"]}{answered.length > 1 && `: ${answered.map(([w, a]) => `${POWER_INFO[w as Power].name} ${a}`).join(", ")}`}</p>
    <div className="row">{(p.orders?.length || p.provinces?.length) ? <button className="btn small ghost" onClick={() => showPlan({ title: KIND_NAMES[p.kind], orders: p.orders, marks: p.provinces?.map((x) => ({ from: x, kind: "defend" as const })) })}><Icon n="eye" size={15} />Show on map</button> : null}
      {!own && m.status === "open" && !me && h.mine!.canTalk && <><button className="btn small" onClick={() => void say("accepted")}>Accept</button><button className="btn small ghost" onClick={() => void say("declined")}>Decline</button><button className="btn small ghost" onClick={counter}>Counter</button></>}
      {canCopy && mineToGive.length > 0 && (own || m.status === "accepted") && m.status !== "declined" && m.status !== "expired" && <button className="btn small ghost" onClick={() => copyIn(mineToGive)}><Icon n="orders" size={15} />Put in my orders</button>}</div>{err && <p className="bad">{err}</p>}</div>;
}
