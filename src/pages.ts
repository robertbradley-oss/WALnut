import type { CapturedPage, StoredRecord } from "./types";

export const pageName = (id: number) => `P${String(id).padStart(3, "0")}`;

// Preserve the numeric portion of generated keys. Only elide padding or
// the middle of the label. Record identity always uses the full string.
export function shortKey(key: string, limit = 23) {
  const generated = /^sample\/(\d{20})\/(\d{3})\/k{32}$/.exec(key);
  if (generated) {
    const generation = generated[1].replace(/^0+(?=\d)/, "");
    return `${limit < 18 ? "…" : "sample/…"}${generation}/${generated[2]}/k…`;
  }
  const condensed = key.replace(/([^0-9])\1{4,}/gu, "$1…");
  const chars = Array.from(condensed);
  if (chars.length <= limit) return condensed;
  const head = Math.ceil((limit - 1) * 0.55);
  return (
    chars.slice(0, head).join("") + "…" + chars.slice(head + 1 - limit).join("")
  );
}

export function indexRecords(pages?: CapturedPage[]) {
  const map = new Map<string, { page: number; record: StoredRecord }>();
  for (const page of pages ?? [])
    for (const record of page.records)
      map.set(record.key, { page: page.page_id, record });
  return map;
}

// Count bytes, not unequal hexadecimal digits. A missing image is a separate
// state and must never be compared as though it were a zero-filled page.
export function byteChanges(before: number[], after: number[]) {
  const blocks = Array<number>(Math.ceil(after.length / 256)).fill(0);
  let total = 0;
  for (let i = 0; i < after.length; i++)
    if (before[i] !== after[i]) {
      total++;
      blocks[Math.floor(i / 256)]++;
    }
  return { total, blocks };
}
