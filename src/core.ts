export type Read = {
  box: number[];
  text: string;
  score: number;
  confidence: number;
};
export type Observation = Read & { time: number; crop: string; frame: string };
export type Track = {
  id: string;
  start: number;
  end: number;
  reads: Observation[];
  count: number;
  edit?: string;
  status?: string;
  events: string[];
};
export type Run = {
  id: string;
  source: string;
  date: number;
  duration: number;
  tracks: Track[];
  frames: number;
  kind: string;
};
export const percent = (n: number) => Math.round(n * 100) + "%";
export const clock = (t: number) =>
  Math.floor(t / 60)
    .toString()
    .padStart(2, "0") +
  ":" +
  (t % 60).toFixed(1).padStart(4, "0");
export const format = (s: string) =>
  /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(s)
    ? "BH pattern"
    : /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(s)
      ? "Regional pattern"
      : "Check format";
export function iou(a: number[], b: number[]) {
  const area = (x: number[]) => (x[2] - x[0]) * (x[3] - x[1]);
  const inter = [0, 1].reduce(
    (v, k) =>
      v * Math.max(0, Math.min(a[k + 2], b[k + 2]) - Math.max(a[k], b[k])),
    1,
  );
  return inter / (area(a) + area(b) - inter + 1e-9);
}
export function consensus(t: Track) {
  const ranks = new Map<string, number>();
  let sum = 0;
  for (const r of t.reads) {
    if (!r.text) continue;
    const weight = r.score * r.confidence;
    ranks.set(r.text, (ranks.get(r.text) || 0) + weight);
    sum += weight;
  }
  const votes = [...ranks]
    .sort((a, b) => b[1] - a[1])
    .map(([text, w]) => ({ text, share: w / sum }));
  const raw = votes[0]?.text || "";
  const best =
    t.reads
      .filter((r) => r.text === raw)
      .sort((a, b) => b.score * b.confidence - a.score * a.confidence)[0] ||
    t.reads[0];
  const text = t.edit || raw;
  const status =
    t.status ||
    (!raw
      ? "Unreadable"
      : format(raw) === "Check format" ||
          best.confidence < 0.87 ||
          best.score < 0.45 ||
          votes[0]?.share < 0.72 ||
          t.count === 1
        ? "Review"
        : "Matched");
  return { text, status, raw, votes, best };
}
export function track(
  tracks: Track[],
  reads: Observation[],
  time: number,
  cut = 0,
) {
  const used = new Set<string>();
  for (const r of [...reads].sort((a, b) => b.score - a.score)) {
    let hit: Track | undefined,
      top = 0.22;
    for (const t of tracks) {
      if (t.end < cut || used.has(t.id)) continue;
      const last = t.reads.at(-1)!;
      const same = !!r.text && last.text === r.text;
      let overlap = iou(r.box, last.box);
      if (time - t.end > (same && overlap > 0.6 ? 2.5 : 1.4)) continue;
      if (
        !same &&
        last.text &&
        r.text &&
        last.confidence > 0.7 &&
        r.confidence > 0.7
      ) {
        const diff = [...r.text].filter((c, i) => last.text[i] !== c).length;
        if (diff >= 4 && r.text.slice(0, 2) !== last.text.slice(0, 2)) continue;
      }
      if (same) overlap += 0.45;
      else if (t.reads.length >= 2 && Number.isFinite(t.reads.at(-2)?.time)) {
        const prev = t.reads.at(-2)!;
        const dt = Math.min(
          2,
          (time - t.end) / Math.max(0.01, t.end - prev.time),
        );
        const predicted = last.box.map((x, i) => x + (x - prev.box[i]) * dt);
        overlap = Math.max(overlap, iou(predicted, r.box));
      }
      if (overlap > top) {
        hit = t;
        top = overlap;
      }
    }
    if (!hit) {
      hit = {
        id: crypto.randomUUID(),
        start: time,
        end: time,
        reads: [],
        count: 0,
        events: [],
      };
      tracks.unshift(hit);
    }
    used.add(hit.id);
    hit.end = time;
    hit.count++;
    hit.reads.push(r);
    // Bound the replay window without throwing away the best observation.
    if (hit.reads.length > 16)
      hit.reads.splice(consensus(hit).best === hit.reads[0] ? 1 : 0, 1);
  }
  return tracks;
}

// An inset of the same plate can produce two intersecting partial boxes.
// Never concatenate guesses. Require a separate matching full observation.
export function suppressFragments(reads: Read[]) {
  const redundant = new Set<Read>();
  for (const whole of reads) {
    if (format(whole.text) === "Check format" || whole.confidence < 0.75)
      continue;
    const parts = reads.filter(
      (p) =>
        p !== whole &&
        p.text.length >= 4 &&
        p.text.length < whole.text.length &&
        format(p.text) === "Check format",
    );
    for (const left of parts)
      for (const right of parts) {
        if (
          left === right ||
          left.box[0] >= right.box[0] ||
          iou(left.box, right.box) < 0.15
        )
          continue;
        if (
          whole.text.startsWith(left.text) &&
          whole.text.endsWith(right.text) &&
          left.text.length + right.text.length > whole.text.length
        ) {
          redundant.add(left);
          redundant.add(right);
        }
      }
  }
  return reads.filter((r) => !redundant.has(r));
}
