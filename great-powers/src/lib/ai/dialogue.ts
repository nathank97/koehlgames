/** Lines for the computer countries. Each situation has several, and a country won't repeat one it used lately. */
import type { Memory } from "./memory";
import { hash } from "./search";

const LINES: Record<string, string[]> = {
  "ask-peace": [
    "{q}, I have no quarrel with you. Shall we agree to leave each other alone for now?",
    "Neither of us gains from a fight on our border, {q}. I propose we keep the peace.",
    "I would rather look elsewhere this year. Can I count on a quiet border with you, {q}?",
    "{q}, a simple offer: my armies stay out of your lands, yours stay out of mine.",
    "We could waste two years bouncing off each other. I suggest we don't.",
  ],
  "ask-alliance": [
    "{q}, {r} is the one in both our ways. Work with me and we can split what it holds.",
    "I think you and I should stand together against {r}. Are you interested?",
    "{r} can handle either of us alone, {q}. Not both. Join me.",
    "I have been looking at the map. An alliance against {r} suits us both. What do you say?",
  ],
  "ask-dmz": [
    "To keep things calm between us, let's both stay out of {p}.",
    "{p} worries me. If you leave it empty, so will I.",
    "I suggest nobody enters {p} for now. It would help me sleep.",
    "{q}, I will keep {p} clear if you agree to do the same.",
  ],
  "ask-support": [
    "I can take {t}, but not alone. Will you support me from {h}?",
    "{q}, lend me your unit in {h} this season. I want to move on {t}.",
    "One push and {t} falls. I need support from {h}. I won't forget it.",
    "If your unit in {h} supports me into {t}, I will owe you one.",
  ],
  "offer-support": [
    "You could have {t} this season. I will support you from {h} if you go for it.",
    "{q}, move from {f} to {t}. My unit in {h} will back you.",
    "I can support you into {t}. Shall we do it?",
    "My unit in {h} has nothing better to do. Want help into {t}?",
  ],
  "warn-leader": [
    "{r} already holds {n} centers. If we don't work together now, this is over.",
    "Have you counted {r}'s centers lately? {n}. We need to stop that.",
    "{q}, whatever lies between us can wait. {r} is running away with this.",
    "{r} is at {n} and growing. I am moving against it. I hope you are too.",
  ],
  "warn-attack": [
    "{r} has units next to {p}. I would guard it if I were you.",
    "Watch {r}. Those units near {p} aren't there for the view.",
    "A friendly word: {p} looks exposed to {r}.",
  ],
  "protest-attack": [
    "Your attack on {p} did not go unnoticed, {q}. Explain yourself.",
    "So that is how it will be. I saw what you did at {p}.",
    "You moved on {p}. Was that a mistake, or should I plan for war?",
    "I did nothing to deserve {p}. What do you want, {q}?",
  ],
  "protest-broken": [
    "We had an agreement, {q}. You broke it. I won't be as easy to talk to next time.",
    "You gave me your word and then moved on {p}. I need an explanation before we discuss anything else.",
    "I trusted you. That was last season.",
    "Your promises are worth very little, {q}. I am writing this down.",
  ],
  "thanks-support": [
    "That support was worth a great deal to me. Thank you, {q}.",
    "You kept your word. I will remember it.",
    "Well done. Let's do that again.",
  ],
  "accept-peace": ["Agreed. My units will leave you alone.", "You have my word. Let's both look elsewhere.", "That suits me. A quiet border it is.", "Good. I was hoping you would say that."],
  "accept-alliance": ["Agreed. Together, then. Tell me your plan for this season.", "You have an ally. {r} won't enjoy this.", "I accept. Let's not waste time.", "Done. Keep your side of it and I will keep mine."],
  "accept-dmz": ["Agreed. I will stay out of {p}.", "Fine by me. Nobody goes into {p}.", "{p} stays empty. You have my word."],
  "accept-support": ["I can do that. My unit in {h} will support you.", "Agreed. {h} supports you into {t}. Don't waste it.", "Consider it done.", "Yes. I expect the same when I ask."],
  "accept-offer": ["I will take that. I am moving to {t}, so please don't change your mind.", "Generous. I accept.", "Good. I will order the move to {t}. I need that support."],
  "accept-attack": ["I like it. I will give my orders as you wrote them.", "Agreed. We go together.", "Then we strike this season. Don't be late."],
  "accept-convoy": ["My fleet will carry you.", "Agreed. I will convoy your army to {t}."],
  "accept-split": ["That is a fair split. Agreed.", "I can live with that. You have a deal."],
  "open-draw": ["This war has no winner left in it. I vote for a draw.", "The borders have not moved in years. Let us all share it.", "I would rather share this than see one of us take it all. Who votes with me?"],
  "accept-draw": ["I would accept a draw.", "We have fought enough. I will vote for a draw.", "Yes. Let's share it before somebody takes it all."],
  "decline-trust": ["After what happened? No.", "You will have to earn that first, {q}.", "I don't trust you enough for that.", "Ask me again when you have kept a promise."],
  "decline-peace": ["I can't promise that right now.", "Not this year, {q}.", "I would be lying if I said yes.", "My plans don't allow for it. Sorry."],
  "decline-support": ["I need that unit where it is.", "I can't spare it this season.", "That would leave me open. No.", "It doesn't help me enough. Offer me something."],
  "decline-ally": ["{r} is a friend of mine. I won't do that.", "You are asking me to turn on {r}. No."],
  "decline-draw": ["A draw? I am doing rather well, thank you.", "Not yet. There is plenty to play for.", "No. Ask me again in a few years."],
  "decline-self": ["You want help attacking me? No."],
  "decline-split": ["You take a lot and leave me little. No.", "That split doesn't work for me."],
  "counter-peace": ["I can't do that, but I would agree to leave each other alone.", "Not that. But let's at least keep the peace between us."],
  "counter-alliance": ["I would do more than that. Let's work together against {r}.", "Why stop there? {r} is our real problem. Ally with me."],
  "counter-dmz": ["Let's start smaller. We both stay out of {p}, and see how it goes."],
  clarify: [
    "I don't follow. Could you put it more simply, or send it as a proposal?",
    "I am not sure what you are asking. Tell me which unit and which province, or use a proposal.",
    "You will have to be clearer. Who moves where?",
    "My translator is struggling with that one. Try the proposal button.",
  ],
  "clarify-support": ["I would consider helping, but which unit should go where?", "Support you into which province? Name it and I will look."],
  "clarify-impossible": ["I have nothing that can reach {t}.", "None of my units can help you at {t}."],
  greet: ["Good day, {q}.", "{q}. What can I do for you?", "Greetings. I assume you want something.", "Hello, {q}. The map looks interesting this season."],
  thanks: ["You're welcome.", "Remember it when I ask for something.", "Of course."],
  "plans-friend": ["Between us, my eyes are on {r}.", "I am looking toward {r}. You have nothing to fear from me.", "{r} next, if things go well. And you?"],
  "plans-vague": ["I am keeping my options open.", "You will see when the orders are read.", "Defending, mostly.", "I would rather hear yours first."],
  "trust-yes": ["Yes. We have an agreement and I intend to keep it.", "As long as you keep your side, {q}.", "Nothing has changed. We stand together."],
  "trust-no": ["We have no agreement that I know of.", "I don't think we ever settled anything. Do you want to?", "I am not with you or against you. Yet."],
  "threat-weak": ["Careful, {q}. Threats make me defend that border harder.", "Noted. I will put another unit there.", "You would regret it."],
  "threat-afraid": ["There is no need for that. What would it take to keep you away?", "Let's not be hasty. Can we agree on something?"],
  "accused-guilty": ["It was nothing personal. I saw a chance.", "I did what I had to. That is the game.", "You would have done the same."],
  "accused-innocent": ["I have kept my word to you. Look at the orders.", "You have the wrong country. Check the last season's orders.", "I don't know what you mean. I haven't attacked you."],
  "noted-move": ["Good to know. Thank you for telling me.", "Noted. I won't stand in your way there.", "I see. I will plan around it."],
  "noted-move-bad": ["I would rather you didn't go to {t}.", "{t}? That is rather close to me. I don't like it."],
  "noted-info": ["Interesting. I will watch {r}.", "I have noticed {r} too.", "Thank you. I will keep an eye on {r}."],
  "group-hello": ["I am listening.", "Good. Who starts?", "Let's keep this between us."],
  "no-more": ["I have said what I have to say this season.", "Let's see how the orders turn out first."],
};

export function say(m: Memory, key: string, vars: Record<string, string> = {}, salt = ""): string {
  const list = LINES[key] ?? LINES.clarify;
  const usable = list.map((l, i) => ({ l, id: `${key}${i}` })).filter((x) => !(x.l.match(/\{(\w)\}/g) ?? []).some((v) => !vars[v[1]]));
  const pool = usable.length ? usable : [{ l: list[0], id: `${key}0` }];
  const start = hash(key + salt + m.seed + m.said.length) % pool.length;
  let pick = pool[start];
  for (let i = 0; i < pool.length; i++) { const x = pool[(start + i) % pool.length]; if (!m.said.includes(x.id)) { pick = x; break; } }
  m.said = [pick.id, ...m.said.filter((x) => x !== pick.id)].slice(0, 24);
  return pick.l.replace(/\{(\w)\}/g, (_, v) => vars[v] ?? "").replace(/\s+/g, " ").trim();
}
