import * as ort from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { iou, format, type Read } from "./core";
ort.env.wasm.wasmPaths = { wasm };
ort.env.wasm.numThreads = 1;
const surface = (w: number, h: number) =>
  new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
const ctx = surface(640, 640),
  crop = surface(320, 48);
let detector: ort.InferenceSession, ocr: ort.InferenceSession, dict: string[];
async function init() {
  if (!detector)
    detector = await ort.InferenceSession.create("/models/detector.onnx");
  if (!ocr) ocr = await ort.InferenceSession.create("/models/rec.onnx");
  if (!dict)
    dict = [
      "",
      ...(await (await fetch("/models/dict.txt")).text())
        .trimEnd()
        .split(/\r?\n/),
      " ",
    ];
}
// Fit the top and bottom of a reflective plate to a quadrilateral.
// Keep the unmodified OCR candidate when the geometry isn't convincing.
function straighten(im: ImageBitmap, b: number[]) {
  const [x, y, u, v] = b;
  const width = 256,
    height = 128,
    s = surface(width, height);
  s.drawImage(
    im,
    x * im.width,
    y * im.height,
    (u - x) * im.width,
    (v - y) * im.height,
    0,
    0,
    width,
    height,
  );
  const pix = s.getImageData(0, 0, width, height).data;
  const points = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  const scores = [-Infinity, -Infinity, -Infinity, -Infinity];
  let count = 0;
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const k = (j * width + i) * 4;
      if (Math.min(pix[k], pix[k + 1], pix[k + 2]) < 165) continue;
      count++;
      const vals = [-i - j, i - j, i + j, j - i];
      for (let p = 0; p < 4; p++)
        if (vals[p] > scores[p]) {
          scores[p] = vals[p];
          points[p] = [i, j];
        }
    }
  const [a, c, d, e] = points;
  if (
    count < width * height * 0.16 ||
    c[0] - a[0] < 140 ||
    d[0] - e[0] < 140 ||
    e[1] - a[1] < 38 ||
    d[1] - c[1] < 38
  )
    return;
  const out = s.createImageData(256, 64);
  for (let j = 0; j < 64; j++)
    for (let i = 0; i < 256; i++) {
      const q = i / 255,
        t = j / 63;
      const at = (k: number) =>
        Math.round(
          (1 - t) * ((1 - q) * a[k] + q * c[k]) +
            t * ((1 - q) * e[k] + q * d[k]),
        );
      const p = 4 * (at(1) * 256 + at(0)),
        target = 4 * (j * 256 + i);
      for (let k = 0; k < 3; k++)
        out.data[target + k] = (pix[p + k] - 110) * 1.2 + 110;
      out.data[target + 3] = 255;
    }
  s.putImageData(out, 0, 0);
  return s.canvas;
}
async function recognize(
  im: ImageBitmap | OffscreenCanvas,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const width = Math.max(32, Math.min(320, Math.round((48 * w) / h)));
  crop.drawImage(im, x, y, w, h, 0, 0, width, 48);
  const data = crop.getImageData(0, 0, width, 48).data;
  const input = new Float32Array(3 * 48 * 320);
  for (let j = 0; j < 48; j++)
    for (let i = 0; i < width; i++)
      for (let k = 0; k < 3; k++)
        input[k * 15360 + j * 320 + i] =
          data[(j * width + i) * 4 + 2 - k] / 127.5 - 1;
  const row = (
    await ocr.run({ x: new ort.Tensor("float32", input, [1, 3, 48, 320]) })
  )[ocr.outputNames[0]].data as Float32Array;
  let text = "",
    prev = 0,
    sum = 0;
  for (let n = 0; n < row.length; n += dict.length) {
    let max = 0;
    for (let k = 1; k < dict.length; k++)
      if (row[n + k] > row[n + max]) max = k;
    const c = dict[max].toUpperCase();
    if (max !== prev && /^[A-Z0-9]$/.test(c)) {
      text += c;
      sum += row[n + max];
    }
    prev = max;
  }
  return { text, confidence: sum / Math.max(1, text.length) };
}
async function read(im: ImageBitmap, box: number[]) {
  const [x, y, u, v] = box,
    w = im.width,
    h = im.height;
  const results: { text: string; confidence: number }[] = [];
  for (const margin of [0.12, 0]) {
    const a = Math.max(0, x - (u - x) * margin) * w,
      b = Math.min(1, u + (u - x) * margin) * w;
    const height = (v - y) * h;
    if (((u - x) * w) / height < 1.85 && height > 24) {
      const l = await recognize(im, a, y * h, b - a, height * 0.53);
      const r = await recognize(
        im,
        a,
        y * h + height * 0.47,
        b - a,
        height * 0.53,
      );
      results.push({
        text: l.text + r.text,
        confidence: (l.confidence + r.confidence) / 2,
      });
    } else results.push(await recognize(im, a, y * h, b - a, height));
    if (
      results[0].confidence > 0.93 &&
      format(results[0].text) !== "Check format"
    )
      break;
  }
  if (
    ((u - x) * w) / ((v - y) * h) > 1.45 &&
    results.every(
      (r) => format(r.text) === "Check format" || r.confidence < 0.92,
    )
  ) {
    const fixed = straighten(im, box);
    if (fixed) results.push(await recognize(fixed, 0, 0, 256, 64));
  }
  const rank = (r: (typeof results)[number]) =>
    r.confidence + (format(r.text) !== "Check format" ? 0.24 : 0);
  return results.sort((a, b) => rank(b) - rank(a))[0];
}
async function infer(im: ImageBitmap) {
  await init();
  const s = 640 / Math.max(im.width, im.height),
    w = Math.round(im.width * s),
    h = Math.round(im.height * s),
    x = Math.floor((640 - w) / 2),
    y = Math.floor((640 - h) / 2);
  ctx.fillStyle = "#727272";
  ctx.fillRect(0, 0, 640, 640);
  ctx.drawImage(im, x, y, w, h);
  const pixels = ctx.getImageData(0, 0, 640, 640).data;
  const size = 640 * 640,
    data = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) {
    data[i] = pixels[4 * i] / 255;
    data[i + size] = pixels[4 * i + 1] / 255;
    data[i + 2 * size] = pixels[4 * i + 2] / 255;
  }
  const out = (
    await detector.run({
      images: new ort.Tensor("float32", data, [1, 3, 640, 640]),
    })
  )[detector.outputNames[0]].data as Float32Array;
  const n = out.length / 5,
    boxes = [];
  for (let i = 0; i < n; i++) {
    const score = out[i + n * 4];
    if (score < 0.3) continue;
    const a = out[i] - x,
      b = out[i + n] - y,
      c = out[i + 2 * n] / 2,
      d = out[i + 3 * n] / 2;
    const box = [(a - c) / w, (b - d) / h, (a + c) / w, (b + d) / h].map((k) =>
      Math.min(1, Math.max(k, 0)),
    );
    if (
      (box[2] - box[0]) * im.width >= 20 &&
      ((box[2] - box[0]) * im.width) / ((box[3] - box[1]) * im.height) < 7.2 &&
      (box[3] - box[1]) * im.height >= 8
    )
      boxes.push({ score, box });
  }
  const results: Read[] = [];
  for (const r of boxes.sort((a, b) => b.score - a.score)) {
    if (results.some((item) => iou(item.box, r.box) > 0.43)) continue;
    results.push({ ...r, ...(await read(im, r.box)) });
    if (results.length === 8) break;
  }
  return results.filter((r) => r.text || r.score >= 0.6);
}
self.onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
  try {
    self.postMessage({ results: await infer(data) });
  } catch (err) {
    self.postMessage({ error: String(err) });
  } finally {
    data.close();
  }
};
