/** The standard seven-country game and the official arrangements for two to six players (rulebook page 16). */
import type { Power } from "../map/provinces";

export type VariantId = "standard" | "six" | "five" | "four" | "three" | "two";
export interface Variant {
  id: VariantId;
  name: string;
  players: number;
  /** Countries each player runs. */
  groups: Power[][];
  /** Countries nobody runs: their units hold, don't support, and are removed if driven out. */
  idle: Power[];
  startYear: number;
  /** Centers needed to win, counted per country or per player. */
  target: number;
  countBy: "country" | "player";
  about: string;
}

export const VARIANTS: Record<VariantId, Variant> = {
  standard: {
    id: "standard", name: "Seven countries", players: 7, idle: [], startYear: 1901, target: 18, countBy: "country",
    groups: [["england"], ["france"], ["germany"], ["austria"], ["italy"], ["russia"], ["turkey"]],
    about: "The full game. Computers run the countries nobody picked.",
  },
  six: {
    id: "six", name: "Six players", players: 6, idle: ["italy"], startYear: 1901, target: 18, countBy: "country",
    groups: [["england"], ["france"], ["germany"], ["austria"], ["russia"], ["turkey"]],
    about: "Nobody plays Italy. Its units hold where they stand, anyone may support them, and they are removed if driven out.",
  },
  five: {
    id: "five", name: "Five players", players: 5, idle: ["italy", "germany"], startYear: 1901, target: 18, countBy: "country",
    groups: [["england"], ["france"], ["austria"], ["russia"], ["turkey"]],
    about: "Nobody plays Italy or Germany. Their units hold where they stand.",
  },
  four: {
    id: "four", name: "Four players", players: 4, idle: [], startYear: 1901, target: 18, countBy: "country",
    groups: [["england"], ["austria", "france"], ["germany", "turkey"], ["italy", "russia"]],
    about: "One player has England. The others run pairs: Austria and France, Germany and Turkey, Italy and Russia.",
  },
  three: {
    id: "three", name: "Three players", players: 3, idle: [], startYear: 1901, target: 18, countBy: "country",
    groups: [["england", "germany", "austria"], ["russia", "italy"], ["france", "turkey"]],
    about: "England, Germany and Austria against Russia and Italy against France and Turkey.",
  },
  two: {
    id: "two", name: "Two players, 1914", players: 2, idle: ["italy"], startYear: 1914, target: 24, countBy: "player",
    groups: [["england", "france", "russia"], ["austria", "germany", "turkey"]],
    about: "England, France and Russia against Austria, Germany and Turkey. Italy is closed until a coin toss late in 1914 decides which side it joins. First side to 24 centers wins.",
  },
};
