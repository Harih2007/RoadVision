document.querySelectorAll(".role-card").forEach((card) => {
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      card.click();
    }
  });
});
(() => {
  const page =
      location.pathname.split("/").pop().replace(".html", "") || "index",
    body = document.querySelector(".main-content");
  if (!body) return;
  const names = {
    index: "Overview",
    monitoring: "Live monitoring",
    detections: "Flagged plates",
    history: "Detection history",
    "review-queue": "Review queue",
    "audit-log": "Audit log",
    "camera-profile": "Camera profile",
  };
  const mast = document.createElement("div");
  mast.className = "rv-head";
  mast.innerHTML =
    '<div><small>TRAFFIC ANALYSIS</small><h1></h1></div><button id="statusRV" title="Refresh service status">Checking service</button>';
  mast.querySelector("h1").textContent = names[page] || "RoadVision";
  body.prepend(mast);
  const status = mast.querySelector("button");
  async function check() {
    status.disabled = true;
    try {
      const res = await fetch(RoadVisionConfig.API_BASE_URL + "/health", {
        signal: AbortSignal.timeout(4500),
        cache: "no-store",
      });
      if (!res.ok || (await res.json()).status !== "ok") throw Error();
      status.textContent = "API connected";
      status.dataset.on = "yes";
    } catch {
      status.textContent = "Offline · Retry";
      status.dataset.on = "no";
    } finally {
      status.disabled = false;
    }
  }
  status.onclick = check;
  check();
  window.addEventListener("online", check);
  window.addEventListener("rv-unavailable", () => {
    status.textContent = "Data unavailable · Retry";
    status.dataset.on = "no";
    status.onclick = () => location.reload();
  });
  const upload = document.getElementById("uploadZone");
  if (!upload) return;
  const feed = document.createElement("section");
  feed.className = "rv-recent";
  feed.innerHTML =
    '<div class="rv-recent-top"><h2>Recent detections</h2><a href="history.html">View history ↗</a></div><div class="rv-list" role="status">Loading camera history…</div>';
  body.append(feed);
  const list = feed.lastElementChild;
  async function refresh() {
    try {
      const rows = await RoadVisionAPI.Detection.getAll(false, 5);
      list.replaceChildren();
      if (!rows.length)
        list.innerHTML =
          '<div class="rv-empty"><strong>No detections yet</strong><span>Upload a video or use live monitoring to start this camera’s history.</span><a href="monitoring.html">Open live monitoring ↗</a></div>';
      for (const row of rows) {
        const card = document.createElement("a");
        card.href = "history.html";
        const date = new Date(row.timestamp);
        const confidence = Number(row.confidence);
        const fields = [
          row.detected_plate || "Unreadable",
          row.violation || "No flag",
          Number.isFinite(confidence)
            ? Math.round(confidence <= 1 ? confidence * 100 : confidence) +
              "% confidence"
            : "—",
          Number.isFinite(date.getTime())
            ? date.toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })
            : "—",
          "↗",
        ];
        for (const value of fields) {
          const cell = document.createElement("span");
          cell.textContent = value;
          card.append(cell);
        }
        if (row.violation) card.classList.add("rv-flagged");
        list.append(card);
      }
    } catch {
      list.textContent = "Camera history unavailable. ";
      const retry = document.createElement("button");
      retry.className = "rv-action";
      retry.textContent = "Retry";
      retry.onclick = refresh;
      list.append(retry);
    }
  }
  window.addEventListener("rv-refresh", refresh);
  refresh();
  upload.tabIndex = 0;
  upload.role = "button";
  upload.setAttribute("aria-label", "Choose video");
  upload.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      upload.click();
    }
  };
  const track = document.getElementById("timelineTrack"),
    player = document.getElementById("videoPlayer");
  if (track && player) {
    track.tabIndex = 0;
    track.role = "slider";
    track.setAttribute("aria-label", "Video position in seconds");
    player.addEventListener("timeupdate", () => {
      track.setAttribute("aria-valuenow", Math.round(player.currentTime));
      track.setAttribute("aria-valuemax", Math.round(player.duration));
    });
    track.onkeydown = (e) => {
      if (["ArrowLeft", "ArrowRight"].includes(e.key) && player.duration) {
        e.preventDefault();
        player.currentTime += e.key === "ArrowRight" ? 1 : -1;
      }
    };
  }
})();
