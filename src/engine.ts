import { suppressFragments } from "./core";
import { track, type Read, type Run, type Observation } from "./core";
export const endpoint = (
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? location.origin : "")
).replace(/\/$/, "");
type State = {
  run: Run;
  boxes: Read[];
  phase: string;
  progress: number;
  ms: number;
  engine: string;
};
const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
function on(media: HTMLVideoElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      media.removeEventListener(event, ok);
      media.removeEventListener("error", fail);
      signal.removeEventListener("abort", fail);
    };
    const ok = () => {
      done();
      resolve();
    };
    const fail = () => {
      done();
      reject(
        Error("Could not decode media. Try an MP4 (H.264), WebM, or JPG."),
      );
    };
    const timer = setTimeout(fail, 15000);
    signal.addEventListener("abort", fail, { once: true });
    media.addEventListener(event, ok, { once: true });
    media.addEventListener("error", fail, { once: true });
  });
}
export class Pipeline {
  controller = new AbortController();
  worker?: Worker;
  stream?: MediaStream;
  stop() {
    this.controller.abort();
    this.worker?.terminate();
    this.stream?.getTracks().forEach((t) => t.stop());
  }
  async local(c: HTMLCanvasElement): Promise<Read[]> {
    const w = (this.worker ??= new Worker(
      new URL("./vision.worker.ts", import.meta.url),
      { type: "module" },
    ));
    const bitmap = await createImageBitmap(c);
    const signal = this.controller.signal;
    if (signal.aborted) {
      bitmap.close();
      throw Error("Cancelled");
    }
    return new Promise((resolve, reject) => {
      const abort = () => fail("Recognition interrupted.");
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
      };
      const fail = (msg: string) => {
        done();
        reject(Error(msg));
      };
      const timer = setTimeout(
        () => fail("Model loading timed out. Check your connection."),
        90000,
      );
      signal.addEventListener("abort", abort);
      w.onmessage = (e) => {
        if (e.data.error) {
          console.error(e.data.error);
          fail(
            "Vision model unavailable. Check your connection and update your browser.",
          );
        } else {
          done();
          resolve(e.data.results);
        }
      };
      w.onerror = () => fail("Could not load the recognition worker.");
      w.postMessage(bitmap, [bitmap]);
    });
  }
  facing = "environment";
  paused = false;
  async analyze(
    source: string,
    kind: string,
    url: string,
    video: HTMLVideoElement,
    display: HTMLCanvasElement,
    remote: boolean,
    update: (s: State) => void,
    finish: (run: Run) => void,
  ) {
    const signal = this.controller.signal;
    const run: Run = {
      source,
      kind,
      id: crypto.randomUUID(),
      date: Date.now(),
      tracks: [],
      frames: 0,
      duration: 0,
    };
    const live = kind === "Camera",
      still = kind === "Image";
    let engine = remote && endpoint ? "Server" : "Device";
    let ms = 0,
      time = 0;
    const report = (phase: string, boxes: Read[] = []) =>
      update({
        run: { ...run, tracks: [...run.tracks] },
        boxes,
        phase,
        engine,
        ms,
        progress: run.duration ? time / run.duration : 0,
      });
    report(live ? "Connecting camera" : "Opening media");
    let input: HTMLVideoElement | HTMLImageElement = video;
    if (live) {
      if (!navigator.mediaDevices?.getUserMedia)
        throw Error("Camera requires HTTPS or localhost.");
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: this.facing }, width: { ideal: 1280 } },
        audio: false,
      });
      if (signal.aborted) {
        this.stop();
        return;
      }
      video.srcObject = this.stream;
      await video.play();
    } else if (still) {
      input = new Image();
      input.src = url;
      await input.decode();
    } else {
      video.src = url;
      video.load();
      await on(video, "loadeddata", signal);
      if (!Number.isFinite(video.duration) || video.duration > 180)
        throw Error("Choose a clip up to 3 minutes.");
      run.duration = video.duration;
    }
    if (signal.aborted) return;
    const w = still ? input.width : video.videoWidth,
      h = still ? input.height : video.videoHeight;
    const scale = Math.min(1, 1600 / Math.max(w, h));
    if (!w || !h) throw Error("Media dimensions unavailable.");
    const c = canvas(w * scale, h * scale),
      ctx = c.getContext("2d")!;
    display.width = c.width;
    display.height = c.height;
    const out = display.getContext("2d")!;
    const start = performance.now();
    const thumbnail = canvas(16, 12).getContext("2d", {
      willReadFrequently: true,
    })!;
    let last: Uint8ClampedArray | undefined;
    let cut = 0;
    while (!signal.aborted) {
      if (this.paused) {
        await new Promise((done) => setTimeout(done, 100));
        continue;
      }
      if (live) {
        if (!this.stream?.active) throw Error("Camera disconnected.");
        time = (performance.now() - start) / 1000;
        run.duration = time;
        if (time > 300) break;
      } else if (time > 0) {
        video.currentTime = time;
        await on(video, "seeked", signal);
      }
      ctx.drawImage(input, 0, 0, c.width, c.height);
      if (!run.frames) {
        out.drawImage(c, 0, 0);
        report("Preparing models");
      }
      const before = performance.now();
      let reads: Read[];
      if (engine === "Server") {
        try {
          const blob = await new Promise<Blob | null>((resolve) =>
            c.toBlob(resolve, "image/jpeg", 0.94),
          );
          const res = await fetch(endpoint + "/api/process-frame", {
            method: "POST",
            body: blob,
            signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
          });
          if (!res.ok) throw Error();
          reads = await res.json();
        } catch {
          if (signal.aborted) return;
          engine = "Device fallback";
          reads = await this.local(c);
        }
      } else reads = await this.local(c);
      if (signal.aborted) return;
      ms = Math.round(performance.now() - before);
      reads = suppressFragments(reads);
      run.frames++;
      const frame = canvas(
        Math.min(640, c.width),
        (Math.min(640, c.width) * h) / w,
      );
      if (reads.length)
        frame.getContext("2d")!.drawImage(c, 0, 0, frame.width, frame.height);
      const evidence = reads.length ? frame.toDataURL("image/jpeg", 0.72) : "";
      const obs: Observation[] = reads.map((read) => {
        const [x, y, u, v] = read.box;
        const left = Math.max(0, x - (u - x) * 0.12),
          right = Math.min(1, u + (u - x) * 0.12);
        const crop = canvas(
          240,
          Math.min(155, (240 * (v - y) * h) / ((right - left) * w)),
        );
        crop
          .getContext("2d")!
          .drawImage(
            c,
            left * c.width,
            y * c.height,
            (right - left) * c.width,
            (v - y) * c.height,
            0,
            0,
            crop.width,
            crop.height,
          );
        return {
          ...read,
          time,
          frame: evidence,
          crop: crop.toDataURL("image/jpeg", 0.88),
        };
      });
      thumbnail.drawImage(c, 0, 0, 16, 12);
      const current = thumbnail.getImageData(0, 0, 16, 12).data;
      if (last) {
        let delta = 0;
        for (let i = 0; i < current.length; i += 4)
          delta += Math.abs(last[i + 1] - current[i + 1]);
        if (delta > 16 * 12 * 38) cut = time;
      }
      last = current;
      track(run.tracks, obs, time, cut);
      out.drawImage(c, 0, 0);
      report(live ? "Live" : "Analyzing", reads);
      if (still || run.tracks.length >= 50) break;
      if (!live) {
        time += Math.max(0.25, run.duration / 360);
        if (time >= run.duration - 0.001) break;
      } else
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(10, 125 - ms)),
        );
    }
    if (!signal.aborted) finish(run);
  }
}
