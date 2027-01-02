# RoadVision

[Open the recognition studio](https://road-vision-ten.vercel.app)

RoadVision reads registration plates in images, browser-decodable videos and camera streams. Start with **Run sample** to analyze a 12-second montage of the six existing example images. The montage is a functional check, not a real traffic benchmark.

## Using the studio

- Upload a JPG, PNG, WebP or video supported by the browser. MP4 with H.264 is a good first choice. Video analysis samples up to approximately 360 frames per clip. Maximum file size is 250 MB and maximum duration is three minutes.
- Allow camera permission over HTTPS or localhost. Select a preferred facing direction in Settings. Camera sessions stop at five minutes or 50 tracks. The preview runs separately from inference. Slow devices may show delayed boxes or miss fast vehicles.
- Stop a session to inspect a track. Select thumbnails, replay retained frames, or click a candidate to see where it came from. The timeline seeks the original clip while it remains available. Reopened sessions contain sampled evidence only.
- Review uncertain readings manually. **Matched** indicates agreement in the model outputs. It does not validate the plate or identify a vehicle owner. Scores are model outputs, not calibrated probabilities. The format check covers common regional and BH patterns. Other patterns go to review.
- Use Sessions to search names or plate text, filter by date or source, and delete evidence. Reports export as CSV, JSON or print to PDF. Use only authorized footage and handle exported data privately.

## Local setup

Use Node 22.18 or newer. Run `npm ci`, `npm test`, then `npm run dev`. Build with `npm run build`. Production serves only the Vite output in dist. The legacy static dashboard and backend-python tree are retained for historical reference. Do not serve the repository root as a static site.

The browser downloads the ONNX models and WebAssembly runtime on first use. Use a modern browser supporting Workers, OffscreenCanvas and WebAssembly. Browser inference does not require cloud keys. Guest sessions use IndexedDB. Disable saving in Settings for temporary sessions. Expiration is checked on opening history and on changes to the retention setting. Clearing site data removes guest history.

## Recognition

The dedicated YOLO plate detector was exported from backend-python/models/license_plate_detector.pt to ONNX at 640 pixels. The OCR model is [English PP-OCRv5 mobile](https://github.com/PaddlePaddle/PaddleOCR) with [ONNX weights and character dictionary](https://huggingface.co/monkt/paddleocr-onnx/tree/main/languages/english). Review upstream licenses before redistributing models.

The worker removes overlapping boxes, compares different crop margins, splits likely two-line plates and attempts geometric correction on difficult crops. The tracker considers box overlap, predicted motion, text similarity, time and scene changes. Each track retains up to 16 observations. Candidate weights sum detection score times OCR score across retained observations. A correction keeps the original votes and records a timestamped event. This history is editable application data, not an immutable forensic record.

## Optional API

The same-origin production API uses api/index.py on Vercel. Docker and [Railway](https://roadvision-production-c04fb60b.up.railway.app/health) use server/api.py. Set VITE_API_URL to the Railway origin to use it instead of same-origin processing when rebuilding the frontend. Vercel and Docker pin ONNX Runtime separately for deployment size. The model files are bundled, with no startup downloads. Inference is stateless. Video decoding and tracking stay in the browser. Select server processing in Settings to send individual JPEG frames. The browser falls back to local inference on service failure.

- Start the API using `docker compose up --build`. Set `VITE_API_URL=http://127.0.0.1:8000` for a local Vite development build. Configure ORIGINS as a comma-separated list of exact trusted frontend origins.
- GET /health reports readiness after the model warmup. POST /api/process-frame accepts a raw JPEG, PNG or WebP body up to 4 MB and 8 megapixels. Coordinates are normalized left, top, right, bottom. The process has bounded concurrency and a shared request cap. Put a gateway with per-user limits in front of any high-volume deployment.
- For Python tests install server/requirements.txt and httpx in a clean environment, then run `python -m unittest server.test_api`. The regression tests use two bundled plates. Evaluate separately on representative authorized footage covering night, glare, occlusion, angle, local plate formats and motion before operational use.

## Optional cloud accounts

Create a Supabase project and run supabase.sql once. Configure the site URL and allowed authentication redirects, then supply VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY at build time. Only use the public browser key. Enable VITE_GOOGLE_AUTH=true only after configuring the Google provider. Signed-in users save session metadata in Postgres and evidence JSON in their private Storage folder under row-level security policies. Data is isolated from guest history. Expiration is client-triggered. Use scheduled server-side cleanup if you require hard deletion deadlines. Verify isolation with two accounts before production use.
