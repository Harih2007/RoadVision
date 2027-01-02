import { openDB } from "idb";
import { createClient } from "@supabase/supabase-js";
import type { Run } from "./core";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const auth = url && key ? createClient(url, key) : null;
const db = openDB("roadvision-studio", 1, {
  upgrade(db) {
    db.createObjectStore("runs", { keyPath: "id" });
  },
});
const bucket = auth?.storage.from("roadvision");
export async function save(run: Run, user?: string) {
  if (!user) return (await db).put("runs", run);
  const path = user + "/" + run.id + ".json";
  const { error } = await bucket!.upload(
    path,
    new Blob([JSON.stringify(run)], { type: "application/json" }),
    { upsert: true, cacheControl: "0" },
  );
  if (error) throw error;
  const result = await auth!
    .from("rv_sessions")
    .upsert({
      id: run.id,
      owner: user,
      created_at: new Date(run.date).toISOString(),
      count: run.tracks.length,
    });
  if (result.error) throw result.error;
}
export async function remove(id: string, user?: string) {
  if (!user) return (await db).delete("runs", id);
  const { error } = await bucket!.remove([user + "/" + id + ".json"]);
  if (error) throw error;
  const result = await auth!.from("rv_sessions").delete().eq("id", id);
  if (result.error) throw result.error;
}
export async function history(user?: string) {
  let runs: Run[] = [];
  if (!user) runs = await (await db).getAll("runs");
  else {
    const { data, error } = await auth!
      .from("rv_sessions")
      .select("id")
      .order("created_at", { ascending: false });
    if (error) throw error;
    for (const { id } of data) {
      const { data: blob, error } = await bucket!.download(
        user + "/" + id + ".json",
      );
      if (error) throw error;
      runs.push(JSON.parse(await blob.text()));
    }
  }
  return runs.sort((a, b) => b.date - a.date);
}
export function download(name: string, body: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
