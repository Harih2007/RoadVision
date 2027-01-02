import { createRoot } from "react-dom/client";
import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  ScanLine,
  Video,
  Upload,
  History,
  Settings2,
  ArrowUpRight,
  Camera,
  Play,
  Pause,
  Scan,
  Clock3,
  Monitor,
  FileVideo,
  Image as Pic,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  Trash2,
  Download,
  Search,
  X,
  ListChecks,
  Database,
  Square,
  Check,
  Crosshair,
  Repeat2,
  TriangleAlert,
  Activity,
  UserCircle,
  ArrowRight,
  Film,
  SlidersHorizontal,
  FolderOpen,
  FileText,
  Focus,
  Maximize,
  HardDrive,
  Info,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "./style.css";
import "./night.css";
import {
  consensus,
  format,
  percent,
  clock,
  type Run,
  type Read,
  type Track,
} from "./core";
import { auth, history, save, remove, download } from "./storage";
import { Pipeline, endpoint } from "./engine";
const nav = ["Studio", "Sessions", "Review", "Settings"];
const icons = [ScanLine, History, ListChecks, Settings2];
const stamp = (n: number) =>
  new Date(n).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const review = (t: Track) =>
  ["Review", "Unreadable"].includes(consensus(t).status);
const iconFor = (kind: string) =>
  kind === "Image" ? <Pic /> : kind === "Camera" ? <Video /> : <FileVideo />;
function Dialog({
  children,
  close,
}: {
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <button className="icon close" onClick={close} aria-label="Close">
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}
function Account({ close }: { close: () => void }) {
  const [mode, set] = useState(
    sessionStorage.recover === "yes" ? "new" : "login",
  );
  const [email, emailSet] = useState(""),
    [password, pw] = useState(""),
    [msg, say] = useState(""),
    [busy, wait] = useState(false);
  const title =
    mode === "login"
      ? "Sign in"
      : mode === "signup"
        ? "Create account"
        : mode === "reset"
          ? "Send reset link"
          : "Update password";
  const next = (m: string) => {
    set(m);
    pw("");
    say("");
  };
  const redirectTo = location.origin + "/";
  async function submit(action: string) {
    if (!auth || busy) return;
    wait(true);
    say("");
    try {
      const details = { email: email.trim(), password };
      if (action === "google") {
        const settings = await fetch(
          import.meta.env.VITE_SUPABASE_URL.replace(/\/$/, "") +
            "/auth/v1/settings",
          { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } },
        );
        if (!(await settings.json()).external?.google)
          throw Error(
            "Google is not enabled for this workspace yet. Please use email.",
          );
        const result = await auth.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo },
        });
        if (result.error) throw result.error;
        return;
      }
      if (action === "reset") {
        const { error } = await auth.auth.resetPasswordForEmail(details.email, {
          redirectTo,
        });
        if (error) throw error;
        say("Check your inbox for a password reset link.");
        return;
      }
      if (action === "new") {
        const { error } = await auth.auth.updateUser({ password });
        if (error) throw error;
      } else {
        const { data, error } =
          action === "signup"
            ? await auth.auth.signUp({
                ...details,
                options: { emailRedirectTo: redirectTo },
              })
            : await auth.auth.signInWithPassword(details);
        if (error) throw error;
        if (!data.session) {
          next("login");
          say("Confirm your email, then sign in here.");
          return;
        }
      }
      close();
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog close={close}>
      <div className="account">
        <span className="eyebrow">RoadVision / Cloud</span>
        <h2>{title}</h2>
        {!auth ? (
          <p>Local mode. Connect Supabase to sync your sessions.</p>
        ) : (
          <>
            {["login", "signup"].includes(mode) && (
              <>
                <button
                  className="google"
                  disabled={busy}
                  onClick={() => submit("google")}
                >
                  <b>G</b>Continue with Google
                </button>
                <div className="divider">or use email</div>
              </>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit(mode);
              }}
            >
              {mode !== "new" && (
                <label>
                  Email
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => emailSet(e.target.value)}
                  />
                </label>
              )}
              {mode !== "reset" && (
                <label>
                  Password
                  <input
                    type="password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    minLength={mode === "login" ? 1 : 8}
                    placeholder={
                      mode === "login" ? "" : "At least 8 characters"
                    }
                    required
                    value={password}
                    onChange={(e) => pw(e.target.value)}
                  />
                </label>
              )}
              <button className="primary" disabled={busy}>
                {busy ? "Please wait…" : title}
              </button>
            </form>
            <p role="status">{msg}</p>
            <div className="row">
              <button
                className="text"
                disabled={busy}
                onClick={() => next(mode === "login" ? "signup" : "login")}
              >
                {mode === "login" ? "Create account" : "Back to sign in"}
              </button>
              {mode === "login" && (
                <button className="text" onClick={() => next("reset")}>
                  Forgot password?
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
function Boxes({ boxes }: { boxes: Read[] }) {
  return boxes.map(({ box: [x, y, u, v], text }, i) => (
    <div
      className="box"
      key={i}
      style={{
        left: x * 100 + "%",
        top: y * 100 + "%",
        width: (u - x) * 100 + "%",
        height: (v - y) * 100 + "%",
      }}
    >
      <b style={y < 0.15 ? { top: 0 } : { bottom: "100%" }}>
        {text || "Plate"}
      </b>
    </div>
  ));
}
function TrackButton({ item, select }: { item: Track; select: () => void }) {
  const { text, best, status } = consensus(item);
  return (
    <button className="read" onClick={select}>
      <img src={best.crop} alt="" />
      <span>
        <strong>{text || "Unreadable"}</strong>
        <small>
          {clock(item.start)} · {item.count}{" "}
          {item.count === 1 ? "read" : "reads"}
        </small>
      </span>
      <em className={review(item) ? "warn" : ""}>{status}</em>
      <ChevronRight />
    </button>
  );
}
function Inspector({
  item,
  close,
  change,
}: {
  item: Track;
  close: () => void;
  change: (item: Track) => void;
}) {
  const { text, status, votes, best } = consensus(item);
  const [value, setValue] = useState(text),
    [pos, seek] = useState(item.reads.indexOf(best)),
    [playing, play] = useState(false);
  const r = item.reads[pos] || best;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () => seek((n) => (n + 1) % item.reads.length),
      620,
    );
    return () => clearInterval(timer);
  }, [playing, item.reads.length]);
  function decide(next: string) {
    const corrected = next === "Confirmed" && value !== text;
    const event =
      new Date().toISOString() +
      " · " +
      (corrected
        ? "Corrected " + (text || "unreadable") + " → " + value
        : next);
    change({
      ...item,
      edit: corrected ? value : item.edit,
      status: corrected ? "Corrected" : next,
      events: [...item.events, event],
    });
  }
  return (
    <Dialog close={close}>
      <span className="eyebrow">Detection replay · {status}</span>
      <h2 className="mono">{text || "Unreadable"}</h2>
      <div className="details">
        <div>
          <div className="capture">
            <img src={r.frame} alt="Selected source frame" />
            <Boxes boxes={[r]} />
          </div>
          <div className="row playback">
            <button
              className="icon"
              disabled={item.reads.length < 2}
              onClick={() => play(!playing)}
              aria-label={playing ? "Pause replay" : "Play replay"}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <input
              aria-label="Observation"
              type="range"
              min={0}
              max={item.reads.length - 1}
              value={pos}
              onChange={(e) => {
                play(false);
                seek(+e.target.value);
              }}
            />
            <code>{clock(r.time)}</code>
          </div>
          <div className="strip">
            {item.reads.map((x, i) => (
              <button
                key={i}
                className={i === pos ? "picked" : ""}
                onClick={() => {
                  play(false);
                  seek(i);
                }}
              >
                <img src={x.crop} alt={x.text + " " + clock(x.time)} />
              </button>
            ))}
          </div>
          <p>
            {item.reads.length} retained of {item.count} observations
          </p>
        </div>
        <div className="votes">
          <h3>OCR consensus</h3>
          <p>
            Share of votes weighted by detection and OCR scores. Select a
            reading to see its frame.
          </p>
          {votes.length === 0 && <p>No readable text</p>}
          {votes.map(({ text, share }) => (
            <button
              key={text}
              onClick={() => {
                play(false);
                seek(item.reads.findIndex((x) => x.text === text));
              }}
            >
              <span>{text}</span>
              {percent(share)}
              <i style={{ width: percent(share) }} />
            </button>
          ))}
          <dl>
            <dt>Selected reading</dt>
            <dd>{r.text || "—"}</dd>
            <dt>Detector score</dt>
            <dd>{percent(r.score)}</dd>
            <dt>OCR score</dt>
            <dd>{percent(r.confidence)}</dd>
            <dt>Pattern</dt>
            <dd>{format(text)}</dd>
          </dl>
          <label>
            Review plate
            <input
              maxLength={14}
              value={value}
              onChange={(e) =>
                setValue(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
              }
            />
          </label>
          <div className="row">
            <button onClick={() => decide("Dismissed")}>Dismiss</button>
            <button
              className="primary"
              disabled={value.length < 4}
              onClick={() => decide("Confirmed")}
            >
              <Check /> {value === text ? "Confirm" : "Correct"}
            </button>
          </div>
          {item.events.map((e) => (
            <small key={e}>{e}</small>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
function exportRun(run: Run, type: string) {
  if (type === "Print") {
    window.print();
    return;
  }
  const rows = run.tracks.map((t) => {
    const { text, status, best, votes } = consensus(t);
    return {
      plate: text,
      status,
      firstSecond: t.start,
      lastSecond: t.end,
      observations: t.count,
      detector: best.score,
      ocr: best.confidence,
      votes,
      events: t.events,
    };
  });
  if (type === "JSON")
    download(
      "roadvision.json",
      JSON.stringify(rows, null, 2),
      "application/json",
    );
  else
    download(
      "roadvision.csv",
      [
        "plate,status,firstSecond,lastSecond,observations,detector,ocr",
        ...rows.map(({ votes, events, ...data }) =>
          Object.values(data).join(","),
        ),
      ].join("\n"),
      "text/csv",
    );
}
type Snapshot = Parameters<Parameters<Pipeline["analyze"]>[6]>[0];
function App() {
  const [sync, updateSync] = useState(""),
    [failed, retry] = useState<Run>();
  const [page, go] = useState(0),
    [runs, list] = useState<Run[]>([]),
    [session, setSession] = useState<Run>(),
    [state, snapshot] = useState<Snapshot>(),
    [selected, select] = useState<Track>(),
    [notice, msg] = useState(""),
    [account, login] = useState(false),
    [user, setUser] = useState<{ id: string; email?: string }>(),
    [search, query] = useState(""),
    [day, date] = useState(""),
    [remote, server] = useState(false),
    [ready, health] = useState(false),
    [retain, days] = useState(Number(localStorage.retention || 7)),
    [persist, keep] = useState(localStorage.persist !== "no"),
    [drag, dragging] = useState(false);
  const [front, flip] = useState(false),
    [paused, pause] = useState(false),
    [playback, showVideo] = useState("");
  const playingSource = useRef("");
  const camera = useRef<HTMLVideoElement>(null),
    display = useRef<HTMLCanvasElement>(null),
    upload = useRef<HTMLInputElement>(null),
    process = useRef<Pipeline | null>(null),
    url = useRef(""),
    pending = useRef(Promise.resolve()),
    owner = useRef<string | undefined>(undefined);
  const [sourceFilter, filter] = useState("");
  const busy = !!state;
  const run = state?.run || session;
  const tracks = run?.tracks || [];
  const pendingReads = runs.flatMap((r) =>
    r.tracks.filter(review).map((t) => ({ r, t })),
  );
  function clearReplay() {
    if (playback.startsWith("blob:")) URL.revokeObjectURL(playback);
    showVideo("");
    playingSource.current = "";
  }
  function stop() {
    pause(false);
    process.current?.stop();
    process.current = null;
    const v = camera.current;
    if (v) {
      v.pause();
      v.srcObject = null;
      v.removeAttribute("src");
      v.load();
    }
    if (url.current.startsWith("blob:")) URL.revokeObjectURL(url.current);
    url.current = "";
    snapshot(undefined);
  }
  useEffect(() => {
    const releaseCamera = () => {
      if (process.current?.stream) stop();
    };
    window.addEventListener("pagehide", releaseCamera);
    const authError = new URLSearchParams(location.hash.slice(1)).get(
      "error_description",
    );
    if (authError) msg(authError);
    const listener = auth?.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") {
        sessionStorage.recover = "yes";
        login(true);
      }
      if (s?.user.id !== owner.current) {
        stop();
        playingSource.current = "";
        list([]);
        setSession(undefined);
        select(undefined);
        owner.current = s?.user.id;
        updateSync("");
        retry(undefined);
      }
      setUser(s?.user);
    });

    return () => {
      window.removeEventListener("pagehide", releaseCamera);
      listener?.data.subscription.unsubscribe();
      stop();
    };
  }, []);
  useEffect(() => {
    let active = true;
    pending.current
      .then(() => history(user?.id))
      .then(async (all) => {
        if (!active) return;
        const valid = all.filter(
          (r) => Date.now() - r.date < retain * 86400000,
        );
        list(valid);
        for (const r of all)
          if (!valid.includes(r)) await remove(r.id, user?.id);
      })
      .catch(() =>
        msg("Could not open session history. Check storage access."),
      );
    return () => {
      active = false;
    };
  }, [user?.id, retain]);
  useEffect(() => {
    if (page !== 3 || !endpoint) return;
    const controller = new AbortController();
    fetch(endpoint + "/health", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
    })
      .then((r) => r.json())
      .then((x) => health(x.pipeline === "rv-1"))
      .catch(() => {
        if (!controller.signal.aborted) {
          health(false);
          server(false);
        }
      });
    return () => controller.abort();
  }, [page]);
  function store(r: Run, force = false) {
    setSession(r);
    if (!force && !persist && !runs.some((a) => a.id === r.id)) {
      updateSync("Unsaved");
      return;
    }
    updateSync("Saving…");
    pending.current = pending.current
      .then(async () => {
        if (owner.current !== user?.id) return;
        await save(r, user?.id);
        if (owner.current !== user?.id) return;
        list((items) =>
          [r, ...items.filter((x) => x.id !== r.id)].sort(
            (a, b) => b.date - a.date,
          ),
        );
        updateSync(user ? "Cloud saved" : "Saved locally");
        retry((prev) => (prev?.id === r.id ? undefined : prev));
      })
      .catch(() => {
        if (owner.current === user?.id) {
          updateSync("Save failed");
          retry(r);
        }
      });
  }
  function finish(r: Run) {
    if (["Video", "Sample"].includes(r.kind) && r.frames) {
      playingSource.current = r.id;
      showVideo(url.current);
      url.current = "";
    }
    stop();
    store(r);
    if (r.tracks.length >= 50)
      msg("Session stopped at 50 tracks. Start another to continue.");
  }
  async function start(kind: string, file?: File) {
    if (file && file.size > 250 * 1024 * 1024) {
      msg("Choose a file under 250 MB.");
      return;
    }
    if (busy) return;
    clearReplay();
    setSession(undefined);
    msg("");
    go(0);
    const pipe = new Pipeline();
    pipe.facing = front ? "user" : "environment";
    process.current = pipe;
    url.current = file ? URL.createObjectURL(file) : "/sample.mp4";
    try {
      await pipe.analyze(
        file?.name || (kind === "Camera" ? "Live camera" : "Sample sequence"),
        kind,
        url.current,
        camera.current!,
        display.current!,
        remote,
        (s) => {
          if (pipe === process.current) snapshot(s);
        },
        finish,
      );
    } catch (e) {
      if (pipe === process.current) {
        stop();
        msg(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access or upload a file."
            : (e as Error).message,
        );
      }
    }
  }
  function fileStart(f?: File) {
    if (f) start(f.type.startsWith("image/") ? "Image" : "Video", f);
  }
  function open(r: Run) {
    setSession(r);
    go(0);
    msg("");
    window.scrollTo(0, 0);
  }
  function erase(r: Run) {
    if (!confirm("Permanently delete this session and its evidence?")) return;
    pending.current = pending.current
      .then(async () => {
        await remove(r.id, user?.id);
        list((items) => items.filter((x) => x.id !== r.id));
        if (session?.id === r.id) {
          clearReplay();
          setSession(undefined);
        }
      })
      .catch(() => msg("Deletion failed. Try again."));
  }
  function matches(r: Run) {
    return (
      (!sourceFilter || r.kind === sourceFilter) &&
      (!day || new Date(r.date).toLocaleDateString("sv-SE") === day) &&
      [r.source, ...r.tracks.map((t) => consensus(t).text)]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    );
  }
  const best = tracks[0] && consensus(tracks[0]).best;
  const current = busy || session;
  const sessions = page === 0 ? runs.slice(0, 4) : runs.filter(matches);
  const studio = (
    <>
      <div className="headline">
        <div>
          <span className="eyebrow">Automatic number plate recognition</span>
          <h1>
            Vision studio<span>.</span>
          </h1>
          <p>Scan a plate, compare readings and review the evidence.</p>
        </div>
        <div className="row actions">
          {busy ? (
            <>
              {state.run.kind === "Video" || state.run.kind === "Sample" ? (
                <button
                  onClick={() => {
                    if (process.current) {
                      process.current.paused = !paused;
                      pause(!paused);
                    }
                  }}
                >
                  {paused ? <Play /> : <Pause />}
                  {paused ? "Resume" : "Pause"}
                </button>
              ) : null}
              <button
                className="primary"
                onClick={() => (state.run.frames ? finish(state.run) : stop())}
              >
                <Square />
                {!state.run.frames
                  ? "Cancel"
                  : persist
                    ? "Stop & save"
                    : "Stop"}
              </button>
            </>
          ) : (
            <>
              <button onClick={() => start("Camera")}>
                <Video />
                Live camera
              </button>
              <button
                className="primary"
                onClick={() => upload.current?.click()}
              >
                <Upload />
                Upload media
              </button>
            </>
          )}
        </div>
      </div>
      <div className="work">
        <article className="monitor">
          <div className="bar">
            <h3>
              <Focus /> {run?.source || "Source preview"}
            </h3>
            <span className={"mode " + (busy ? "on" : "")}>
              <i />
              {paused
                ? "Paused"
                : state?.phase || (session ? "Complete" : "Standby")}
            </span>
          </div>
          <div
            className={"screen " + (drag ? "drag" : "")}
            onDragOver={(e) => {
              e.preventDefault();
              dragging(true);
            }}
            onDragLeave={() => dragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              dragging(false);
              fileStart(e.dataTransfer.files[0]);
            }}
          >
            <video
              className="liveFeed"
              muted
              playsInline
              ref={camera}
              hidden={state?.run.kind !== "Camera"}
            />
            <div
              className={
                "capture " + (state?.run.kind === "Camera" ? "overlay" : "")
              }
              hidden={!busy}
            >
              <canvas ref={display} />
              {state && <Boxes boxes={state.boxes} />}
            </div>
            {!current ? (
              <div className="standby">
                <div className="hud">
                  PREVIEW <i /> SAMPLE REEL
                </div>
                <div className="reticle">
                  <i />
                  <i />
                  <i />
                  <i />
                  <Crosshair />
                </div>
                <div className="sample">
                  <div>
                    <span className="eyebrow">01 — 06 / 00:12</span>
                    <h2>Street sequence</h2>
                    <p>Explore six plates with frame-by-frame replay.</p>
                  </div>
                  <button onClick={() => start("Sample")}>
                    <Play fill="currentColor" />
                    Run sample
                  </button>
                </div>
              </div>
            ) : (
              !busy &&
              (playback && playingSource.current === session?.id ? (
                <video
                  className="sourceClip"
                  src={playback}
                  controls
                  playsInline
                  muted
                />
              ) : best ? (
                <button className="capture" onClick={() => select(tracks[0])}>
                  <img src={best.frame} alt="Last track" />
                  <Boxes boxes={[best]} />
                </button>
              ) : (
                <span>No plates detected</span>
              ))
            )}
            {state && !state.run.frames && (
              <div className="loading">
                <Activity />
                {state.phase}…
              </div>
            )}
          </div>
          {current && (
            <div className="timeline">
              <i style={{ width: percent(state ? state.progress : 1) }} />
              {tracks.map((t) => (
                <button
                  key={t.id}
                  aria-label={"Replay " + consensus(t).text}
                  disabled={busy}
                  onClick={() => {
                    const clip =
                      document.querySelector<HTMLVideoElement>(".sourceClip");
                    if (clip) {
                      clip.pause();
                      clip.currentTime = t.start;
                    } else select(t);
                  }}
                  style={{
                    left: percent(
                      Math.min(0.987, t.start / (run!.duration || 1)),
                    ),
                  }}
                />
              ))}
            </div>
          )}
          <div className="toolbar">
            {!current ? (
              <>
                <span>
                  <FolderOpen />
                  Drop an image or video here
                </span>
                <small>250 MB max · 3 min</small>
              </>
            ) : (
              <>
                <span>
                  <Film />
                  {run!.frames} frames · {clock(run!.duration)}
                </span>
                {state ? (
                  <span>
                    {state.engine} · {state.ms} ms
                  </span>
                ) : (
                  <button
                    className="text"
                    onClick={() => {
                      clearReplay();
                      setSession(undefined);
                      msg("");
                    }}
                  >
                    <Repeat2 />
                    New session
                  </button>
                )}
              </>
            )}
          </div>
        </article>
        <article className="results">
          <div className="bar">
            <h3>
              <ScanLine />
              Detections <b>{tracks.length}</b>
            </h3>
            {busy && <Activity />}
          </div>
          {tracks.length ? (
            <div className="reads">
              {tracks.map((t) => (
                <TrackButton
                  item={t}
                  key={t.id}
                  select={() =>
                    busy
                      ? msg("Stop the session to inspect individual frames.")
                      : select(t)
                  }
                />
              ))}
            </div>
          ) : (
            <div className="empty">
              <div className="emptyIcon">
                <Scan />
                <i />
                <i />
                <i />
              </div>
              <h3>
                {busy
                  ? "Looking for plates"
                  : session
                    ? "No plates found"
                    : "Awaiting input"}
              </h3>
              <p>
                {session
                  ? "Try a clearer frame or a closer crop."
                  : "Choose a source to begin. Select any detection to inspect the OCR votes."}
              </p>
            </div>
          )}
          {session && tracks.length ? (
            <div className="exports">
              {["CSV", "JSON", "Print"].map((type) => (
                <button
                  className="text"
                  key={type}
                  onClick={() => exportRun(session, type)}
                >
                  <Download />
                  {type === "Print" ? "Print / PDF" : type}
                </button>
              ))}
            </div>
          ) : (
            <div className="privacy">
              <ShieldCheck />
              {remote ? "Server inference enabled" : "Processed on this device"}
            </div>
          )}
        </article>
      </div>
    </>
  );
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          RoadVision
        </div>
        <small className="group">Workspace</small>
        <nav>
          {nav.map((label, i) => {
            const Icon = icons[i];
            return (
              <button
                key={label}
                disabled={busy && i !== 0}
                aria-current={page === i ? "page" : undefined}
                onClick={() => {
                  go(i);
                  query("");
                  date("");
                  filter("");
                  msg("");
                }}
              >
                <Icon />
                {label}
                {i === 2 && !!pendingReads.length && (
                  <b>{pendingReads.length}</b>
                )}
              </button>
            );
          })}
        </nav>

        <button
          className="identity"
          disabled={busy}
          onClick={() => (user ? go(3) : login(true))}
        >
          <UserCircle />
          <span>
            {user?.email || "Sign in"}
            <small>{user ? "Cloud account" : "Guest mode"}</small>
          </span>
          <ChevronRight />
        </button>
      </aside>
      <main>
        <header>
          <div className="breadcrumb">
            <span>{sync || "Workspace"}</span>
            <ChevronRight />
            {nav[page]}
          </div>
          <button
            disabled={busy}
            onClick={() => (user ? go(3) : login(true))}
            className="brand mobile"
          >
            <img src="/mark.svg" alt="" />
            RoadVision <UserCircle />
          </button>
          <span className="mobileSync">{sync}</span>
          <button className="text" disabled={busy} onClick={() => go(3)}>
            <span className="dot" />
            {remote ? "Server mode" : "On-device"}
            <ChevronDown />
          </button>
        </header>
        <section>
          {failed && (
            <div className="notice" role="alert">
              Couldn’t save {failed.source}.{" "}
              <button onClick={() => store(failed, true)}>Retry save</button>
            </div>
          )}
          {notice && (
            <div className="notice" role="alert">
              <Info />
              {notice}
              <button className="icon" onClick={() => msg("")}>
                <X />
              </button>
            </div>
          )}
          <input
            ref={upload}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp,video/*,.avi,.mov"
            onChange={(e) => {
              fileStart(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div hidden={page !== 0}>{studio}</div>
          {page > 0 && (
            <div className="headline">
              <div>
                <h1>
                  {["", "Session history", "Review queue", "Settings"][page]}
                </h1>
                <p>
                  {
                    [
                      "",
                      "Find and reopen previous analyses.",
                      "Check uncertain readings against their original frames.",
                      "Choose how footage is processed and saved.",
                    ][page]
                  }
                </p>
              </div>
            </div>
          )}
          {(page === 1 || page === 2) && (
            <div className="filters">
              <label>
                <Search />
                <input
                  aria-label="Search by file or plate"
                  placeholder="Search file or plate"
                  value={search}
                  onChange={(e) => query(e.target.value)}
                />
              </label>
              <select
                aria-label="Media source"
                value={sourceFilter}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">All sources</option>
                {["Image", "Video", "Camera", "Sample"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <input
                aria-label="Session date"
                type="date"
                value={day}
                onChange={(e) => date(e.target.value)}
              />
            </div>
          )}
          {page <= 1 && (
            <article className="log">
              <div className="bar">
                <h3>
                  <History />
                  {page ? "All sessions" : "Recent sessions"}
                </h3>
                {!page && (
                  <button
                    disabled={busy}
                    className="text"
                    onClick={() => go(1)}
                  >
                    View all <ArrowRight />
                  </button>
                )}
              </div>
              {!sessions.length ? (
                <div className="blank">
                  <Database />{" "}
                  {search || day
                    ? "No matching sessions"
                    : "Your completed scans will appear here"}
                </div>
              ) : (
                sessions.map((r) => (
                  <div className="entry" key={r.id}>
                    <button disabled={busy} onClick={() => open(r)}>
                      {iconFor(r.kind)}
                      <span>
                        {r.source}
                        <small>{stamp(r.date)}</small>
                      </span>
                      <small>{r.tracks.length} plates</small>
                      <small>{r.tracks.filter(review).length} to review</small>
                      <ChevronRight />
                    </button>
                    <button
                      disabled={busy}
                      className="icon"
                      aria-label={"Delete " + r.source}
                      onClick={() => erase(r)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                ))
              )}
            </article>
          )}
          {page === 2 && (
            <article>
              {pendingReads
                .filter(({ r }) => matches(r))
                .map(({ r, t }) => (
                  <TrackButton
                    key={t.id}
                    item={t}
                    select={() => {
                      open(r);
                      select(t);
                    }}
                  />
                ))}
              {!pendingReads.some(({ r }) => matches(r)) && (
                <div className="blank">
                  <Check />
                  No outstanding matches
                </div>
              )}
            </article>
          )}
          {page === 3 && (
            <article className="settings">
              <h3>
                <Camera />
                Live camera
              </h3>
              <label>
                <input
                  type="checkbox"
                  checked={front}
                  onChange={(e) => flip(e.target.checked)}
                />
                Prefer front camera
              </label>
              <p>
                Camera sessions stop after five minutes or 50 tracks. You can
                stop earlier to review detections.
              </p>
              <h3>
                <SlidersHorizontal />
                Inference
              </h3>
              <p>
                On-device recognition keeps frames in this browser. Server mode
                sends individual frames to the recognition API. If the server
                stops responding, analysis continues on this device.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={remote}
                  disabled={!ready}
                  onChange={(e) => server(e.target.checked)}
                />
                Use server{" "}
                {ready
                  ? ""
                  : endpoint
                    ? "(checking or offline)"
                    : "(not configured)"}
              </label>
              <h3>
                <HardDrive />
                Session storage
              </h3>
              <p>
                Saved sessions include cropped plates and sampled frames.
                Original videos are never saved. Use authorized footage only.
                Check readings manually before relying on them.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={persist}
                  onChange={(e) => {
                    keep(e.target.checked);
                    localStorage.persist = e.target.checked ? "yes" : "no";
                  }}
                />
                Save new sessions in{" "}
                {user ? "my private account" : "this browser"}
              </label>
              <label>
                Remove expired sessions on opening{" "}
                <select
                  value={retain}
                  onChange={(e) => {
                    if (confirm("Remove sessions older than this limit?")) {
                      days(+e.target.value);
                      localStorage.retention = e.target.value;
                      setSession(undefined);
                    }
                  }}
                >
                  {[1, 7, 30].map((n) => (
                    <option value={n} key={n}>
                      {n} days
                    </option>
                  ))}
                </select>
              </label>
              <h3>
                <UserCircle />
                Account
              </h3>
              <p>
                {user?.email ||
                  "Guest workspace · history stays in this browser."}
              </p>
              {user ? (
                <button
                  onClick={async () => {
                    await pending.current;
                    const result = await auth?.auth.signOut({ scope: "local" });
                    if (result?.error) msg(result.error.message);
                  }}
                >
                  Sign out
                </button>
              ) : (
                <button onClick={() => login(true)}>
                  {auth ? "Sign in" : "About local mode"}
                </button>
              )}
            </article>
          )}
          {session && (
            <div className="print">
              <h1>RoadVision · {session.source}</h1>
              {session.tracks.map((t) => {
                const c = consensus(t);
                return (
                  <p key={t.id}>
                    {clock(t.start)} — {c.text} · {c.status} · OCR{" "}
                    {percent(c.best.confidence)}
                  </p>
                );
              })}
            </div>
          )}
        </section>
      </main>
      {selected && session && (
        <Inspector
          item={selected}
          close={() => select(undefined)}
          change={(t) => {
            store({
              ...session,
              tracks: session.tracks.map((x) => (x.id === t.id ? t : x)),
            });
            select(undefined);
          }}
        />
      )}
      {account && (
        <Account
          close={() => {
            login(false);
            delete sessionStorage.recover;
          }}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
