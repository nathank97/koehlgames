import type { ResearchCard } from "./types";
import rawCards from "../../research_cards.json";

const cardMap: Record<string, ResearchCard> = {};
for (const c of (rawCards as { cards: ResearchCard[] }).cards) {
  cardMap[c.id] = c;
}

export const ALL_CARDS: Record<string, ResearchCard> = cardMap;
export const ALL_CARD_IDS: string[] = Object.keys(cardMap);
