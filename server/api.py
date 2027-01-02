import re, os, io, asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from time import monotonic
from collections import deque
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
import onnxruntime as ort
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.concurrency import run_in_threadpool

ROOT = Path(__file__).resolve().parents[1] / "public/models"
alphabet = [""] + (ROOT / "dict.txt").read_text("utf-8").splitlines() + [" "]


def recognize(im):
    w, h = im.size
    width = max(32, min(320, round(w / h * 48)))
    arr = np.zeros((1, 3, 48, 320), np.float32)
    arr[0, :, :, :width] = (
        np.asarray(im.resize((width, 48), Image.Resampling.BILINEAR))[
            :, :, ::-1
        ].transpose(2, 0, 1)
        / 127.5
        - 1
    )
    out = reader.run(None, {"x": arr})[0][0]
    prev = 0
    values = []
    text = ""
    for row in out:
        k = row.argmax()
        c = alphabet[k].upper()
        if k != prev and c.isascii() and c.isalnum():
            text += c
            values.append(float(row[k]))
        prev = k
    return text, sum(values) / max(1, len(values))


def rectify(im):
    rgb = im.resize((256, 128))
    y, x = np.where(np.min(np.asarray(rgb), axis=2) >= 165)
    if len(x) < 256 * 128 * 0.16:
        return
    coords = np.array(
        [[x[np.argmax(a)], y[np.argmax(a)]] for a in (-x - y, x - y, x + y, y - x)]
    )
    a, b, c, d = coords
    if min(b[0] - a[0], c[0] - d[0]) < 140 or min(c[1] - b[1], d[1] - a[1]) < 38:
        return
    quad = tuple(coords[[0, 3, 2, 1]].flatten().tolist())
    return rgb.transform(
        (256, 64), Image.Transform.QUAD, quad, Image.Resampling.BILINEAR
    ).point(lambda p: (p - 110) * 1.2 + 110)


def read(im):
    w, h = im.size
    if w / h < 1.85 and h > 24:
        a, s = recognize(im.crop((0, 0, w, round(h * 0.53))))
        b, t = recognize(im.crop((0, round(h * 0.47), w, h)))
        if a and b:
            return a + b, (s + t) / 2
    return recognize(im)


def session(name):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = int(os.getenv("ORT_THREADS", "2"))
    opts.inter_op_num_threads = 1
    return ort.InferenceSession(
        str(ROOT / (name + ".onnx")), opts, providers=["CPUExecutionProvider"]
    )


def iou(a, b):
    w = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    h = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    area = lambda x: (x[2] - x[0]) * (x[3] - x[1])
    return w * h / (area(a) + area(b) - w * h + 1e-6)


def infer(im, threshold=0.3):
    w, h = im.size
    scale = 640 / max(w, h)
    sw, sh = max(1, round(w * scale)), max(1, round(h * scale))
    dx, dy = (640 - sw) // 2, (640 - sh) // 2
    padded = Image.new("RGB", (640, 640), (114, 114, 114))
    padded.paste(im.resize((sw, sh), Image.Resampling.BILINEAR), (dx, dy))
    x = np.asarray(padded, dtype=np.float32).transpose(2, 0, 1)[None] / 255
    pred = detector.run(None, {"images": x})[0][0].T
    boxes = []
    for cx, cy, bw, bh, score in sorted(
        pred[pred[:, 4] >= threshold], key=lambda a: -a[4]
    ):
        b = [
            float(x)
            for x in np.clip(
                [
                    (cx - bw / 2 - dx) / sw,
                    (cy - bh / 2 - dy) / sh,
                    (cx + bw / 2 - dx) / sw,
                    (cy + bh / 2 - dy) / sh,
                ],
                0,
                1,
            )
        ]
        if (
            (b[2] - b[0]) * w < 20
            or (b[3] - b[1]) * h < 8
            or (b[2] - b[0]) * w / ((b[3] - b[1]) * h) > 7.2
            or any(iou(b, other[0]) > 0.43 for other in boxes)
        ):
            continue
        boxes.append((b, float(score)))
        if len(boxes) == 8:
            break
    results = []
    for b, score in boxes:
        x, y, u, v = b
        crops = []
        for margin in [0.12, 0]:
            a, c = (u - x) * margin, 0
            crop = im.crop(
                (
                    max(0, round((x - a) * w)),
                    max(0, round((y - c) * h)),
                    min(w, round((u + a) * w)),
                    min(h, round((v + c) * h)),
                )
            )
            crops.append(read(crop))
        if (u - x) * w / ((v - y) * h) > 1.45:
            fixed = rectify(crop)
            if fixed is not None:
                crops.append(recognize(fixed))
        text, confidence = max(
            crops,
            key=lambda p: (
                p[1]
                + 0.24
                * bool(
                    re.fullmatch(
                        r"[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2}", p[0]
                    )
                )
            ),
        )
        results.append(dict(box=b, score=score, text=text, confidence=confidence))
    return [r for r in results if r["text"] or r["score"] >= 0.6]


def load_models():
    global detector, reader
    detector, reader = session("detector"), session("rec")
    infer(Image.new("RGB", (640, 480)))
    recognize(Image.new("RGB", (128, 32)))


@asynccontextmanager
async def lifespan(app):
    if "reader" not in globals():
        load_models()
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv(
        "ORIGINS",
        "https://road-vision-ten.vercel.app,http://localhost:5173,http://127.0.0.1:4173",
    ).split(","),
    allow_methods=["POST", "GET"],
    allow_headers=["Content-Type"],
)
gate = asyncio.Semaphore(2)
recent = deque()


@app.get("/api/index")
@app.get("/health")
def health():
    return {"status": "ready", "pipeline": "rv-1"}


def decode(data):
    try:
        with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as im:
            if im.width * im.height > 8000000:
                raise HTTPException(413, "Frame too large")
            return infer(ImageOps.exif_transpose(im).convert("RGB"))
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError, ValueError):
        raise HTTPException(400, "Invalid frame")


@app.post("/api/index")
@app.post("/api/process-frame")
async def process(request: Request):
    now = monotonic()
    while recent and recent[0] < now - 60:
        recent.popleft()
    if len(recent) >= 600 or gate.locked():
        raise HTTPException(429, "Busy")
    recent.append(now)
    async with gate:
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > 4000000:
                raise HTTPException(413, "Frame too large")
            data.extend(chunk)
        return await run_in_threadpool(decode, data)
