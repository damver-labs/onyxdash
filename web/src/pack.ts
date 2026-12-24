export const COLS = 12;

export type Box = { i: string; x: number; y: number; w: number; h: number };

// Schuift tegels in volgorde (boven naar beneden, links naar rechts) zo ver mogelijk omhoog,
// in de kolom waar je ze neerzette. Zo verspringt een tegel nooit naar een andere kolom
// als een buur meegroeit of krimpt. ponytail: geen horizontale gatenvuller; gaten naast smalle tegels blijven.
export function pack(items: Box[]): Box[] {
  const top = new Array(COLS).fill(0);
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x).map((it) => {
    const w = Math.min(COLS, it.w);
    const x = Math.max(0, Math.min(it.x, COLS - w));
    const y = Math.max(...top.slice(x, x + w));
    for (let c = x; c < x + w; c++) top[c] = y + it.h;
    return { ...it, x, w, y };
  });
}
