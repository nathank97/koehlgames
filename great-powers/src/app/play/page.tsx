"use client";
import { useEffect, useState } from "react";
import { Play } from "@/components/game/Play";
import { BASE } from "@/lib/client/api";

/** The match id sits behind the # so it never reaches a server log. */
export default function Page() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { const f = () => setId(location.hash.slice(1).replace(/[^\w-]/g, "") || ""); f(); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const home = () => { location.assign(BASE); };
  if (id === null) return null;
  if (!id) { home(); return null; }
  return <Play key={id} id={id} home={home} open={(x) => { location.assign(`#${x}`); }} />;
}
