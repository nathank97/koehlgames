import type { Power } from "@/lib/map/provinces";

/** Small flags of 1901, drawn simply. */
const F: Record<Power, React.ReactNode> = {
  england: <><rect width="24" height="16" fill="#21386e" /><path d="M0 0L24 16M24 0L0 16" stroke="#f4efe2" strokeWidth="3.4" /><path d="M0 0L24 16M24 0L0 16" stroke="#b3263a" strokeWidth="1.3" /><path d="M12 0V16M0 8H24" stroke="#f4efe2" strokeWidth="5" /><path d="M12 0V16M0 8H24" stroke="#b3263a" strokeWidth="2.9" /></>,
  france: <><rect width="8" height="16" fill="#26418f" /><rect x="8" width="8" height="16" fill="#f4efe2" /><rect x="16" width="8" height="16" fill="#b3263a" /></>,
  germany: <><rect width="24" height="5.4" fill="#17161a" /><rect y="5.3" width="24" height="5.4" fill="#f4efe2" /><rect y="10.6" width="24" height="5.4" fill="#b3263a" /></>,
  austria: <><rect width="24" height="5.4" fill="#b3263a" /><rect y="5.3" width="24" height="5.4" fill="#f4efe2" /><rect y="10.6" width="12" height="5.4" fill="#b3263a" /><rect x="12" y="10.6" width="12" height="5.4" fill="#3f7d4b" /></>,
  italy: <><rect width="8" height="16" fill="#2f7a45" /><rect x="8" width="8" height="16" fill="#f4efe2" /><rect x="16" width="8" height="16" fill="#b3263a" /><path d="M10.3 5.2H13.7V8.6Q13.7 10.6 12 11.4Q10.3 10.6 10.3 8.6z" fill="#b3263a" /><path d="M12 5.2V11M10.3 7.9H13.7" stroke="#f4efe2" strokeWidth=".9" /></>,
  russia: <><rect width="24" height="5.4" fill="#f4efe2" /><rect y="5.3" width="24" height="5.4" fill="#2a4a9a" /><rect y="10.6" width="24" height="5.4" fill="#b3263a" /></>,
  turkey: <><rect width="24" height="16" fill="#b3202f" /><circle cx="10" cy="8" r="4" fill="#f4efe2" /><circle cx="11.2" cy="8" r="3.2" fill="#b3202f" /><path d="M15.6 5.8L16.2 7.4 17.9 7.4 16.5 8.4 17 10.1 15.6 9.1 14.2 10.1 14.7 8.4 13.3 7.4 15 7.4z" fill="#f4efe2" /></>,
};
export function Flag({ p, size = 22 }: { p: Power; size?: number }) {
  return <svg className="flag" width={size} height={(size * 2) / 3} viewBox="0 0 24 16" aria-hidden="true">{F[p]}<rect x=".4" y=".4" width="23.2" height="15.2" fill="none" stroke="#000" strokeOpacity=".45" strokeWidth=".8" /></svg>;
}
