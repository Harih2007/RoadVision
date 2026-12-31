// Scoped to the video analysis page. Results and timestamps belong to one clip.
(() => {
  const track = document.getElementById("timelineTrack"),
    markers = document.getElementById("timelineMarkers");
  const cacheKey = "roadvision_last_results_" + getActiveCameraId();
  const flag = (r) =>
    !!r.violation &&
    !["none", "none (legal)", "legal"].includes(
      String(r.violation).toLowerCase(),
    );
  const pct = (r) =>
    Math.round(r.confidence <= 1 ? r.confidence * 100 : r.confidence);
  const fmt = (t) =>
    Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
  const safe = (v) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  let results = [],
    previous = false;
  const mode = document.createElement("select");
  mode.setAttribute("aria-label", "Filter results by status");
  mode.innerHTML =
    '<option value="all">All plates</option><option value="flags">Flagged only</option><option value="low">Confidence below 85%</option>';
  const tools = document.createElement("div");
  tools.className = "clip-tools";
  tools.innerHTML =
    '<input type="search" placeholder="Search plates or flags" aria-label="Search plates or flags"><button class="rv-action">Export JSON ↓</button>';
  tools.insertBefore(mode, tools.lastElementChild);
  const search = tools.firstElementChild;
  resultsGrid.before(tools);
  function matching() {
    const term = search.value.trim().toLowerCase();
    return results.filter(
      (r) =>
        (mode.value === "all" ||
          (mode.value === "flags" ? flag(r) : pct(r) < 85)) &&
        [r.detected_plate, r.correct_plate, r.violation]
          .join(" ")
          .toLowerCase()
          .includes(term),
    );
  }
  tools.lastElementChild.onclick = () => {
    const data = matching().map(
      ({ plate_image, vehicle_info, ...record }) => record,
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    a.download = "RoadVision-" + getActiveCameraId() + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  function clearBoundingBoxes() {
    document.querySelectorAll(".bbox-dynamic").forEach((el) => el.remove());
    violationBbox.hidden = true;
  }
  function clearClip() {
    results = [];
    markers.replaceChildren();
    clearBoundingBoxes();
    tools.hidden = true;
    document.getElementById("timelineCurrent").textContent = "0:00";
    document.getElementById("timelineProgress").style.width = "0%";
    document.getElementById("timelinePlayhead").style.left = "0%";
  }
  function updateFrame() {
    if (!uploadedFile || !videoPlayer.videoWidth || previous) return;
    const t = videoPlayer.currentTime,
      w = videoPlayer.clientWidth,
      h = videoPlayer.clientHeight;
    const scale = Math.min(
      w / videoPlayer.videoWidth,
      h / videoPlayer.videoHeight,
    );
    const width = videoPlayer.videoWidth * scale,
      height = videoPlayer.videoHeight * scale;
    for (const box of document.querySelectorAll(".bbox-dynamic")) {
      const r = results[+box.dataset.idx];
      box.hidden = !r || Math.abs(r.time_seconds - t) > 0.2;
      if (box.hidden) continue;
      const [x, y, bw, bh] = r.bbox;
      Object.assign(box.style, {
        left: (w - width) / 2 + (x * width) / r.frame_width + "px",
        top: (h - height) / 2 + (y * height) / r.frame_height + "px",
        width: (bw * width) / r.frame_width + "px",
        height: (bh * height) / r.frame_height + "px",
      });
    }
    for (const marker of markers.children)
      marker.classList.toggle("active", Math.abs(+marker.dataset.t - t) < 0.2);
  }
  function seek(r) {
    videoPlayer.pause();
    videoPlayer.currentTime = r.time_seconds;
    videoPreview.scrollIntoView({
      block: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  function drawTimeline() {
    markers.replaceChildren();
    clearBoundingBoxes();
    if (previous || !uploadedFile || !videoPlayer.duration) return;
    results.forEach((r, i) => {
      if (!Number.isFinite(r.time_seconds)) return;
      const marker = document.createElement("button");
      marker.className = "timeline-marker";
      marker.dataset.t = r.time_seconds;
      marker.style.left =
        Math.min(100, (100 * r.time_seconds) / videoPlayer.duration) + "%";
      marker.title = r.detected_plate + " at " + fmt(r.time_seconds);
      marker.onclick = (e) => {
        e.stopPropagation();
        seek(r);
      };
      markers.append(marker);
      if (r.bbox?.length === 4 && r.frame_width && r.frame_height) {
        const box = document.createElement("div");
        box.dataset.idx = i;
        box.className = "bbox-dynamic";
        box.hidden = true;
        const label = document.createElement("span");
        label.textContent = r.detected_plate;
        box.append(label);
        videoPlayer.parentElement.append(box);
      }
    });
    updateFrame();
  }
  new ResizeObserver(updateFrame).observe(videoPlayer);
  videoPlayer.addEventListener("loadedmetadata", () => {
    document.getElementById("timelineDuration").textContent = fmt(
      videoPlayer.duration,
    );
    drawTimeline();
  });
  videoPlayer.addEventListener("timeupdate", () => {
    if (!videoPlayer.duration) return;
    const pos = (videoPlayer.currentTime / videoPlayer.duration) * 100 + "%";
    document.getElementById("timelineProgress").style.width = pos;
    document.getElementById("timelinePlayhead").style.left = pos;
    document.getElementById("timelineCurrent").textContent = fmt(
      videoPlayer.currentTime,
    );
    updateFrame();
  });
  videoPlayer.addEventListener("seeked", updateFrame);
  track.onclick = (e) => {
    if (videoPlayer.duration)
      videoPlayer.currentTime =
        Math.min(
          1,
          Math.max(
            0,
            (e.clientX - track.getBoundingClientRect().left) /
              track.clientWidth,
          ),
        ) * videoPlayer.duration;
  };
  function displayResults(data, restored = false) {
    previous = restored;
    results = data;
    search.value = "";
    mode.value = "all";
    tools.hidden = false;
    detectionResults.style.display = "block";
    resultsCount.className = "badge";
    if (!previous)
      for (const r of results)
        if (flag(r) && r.plate_image)
          saveEvidence(r, r.plate_image).catch(() => {});
    renderRows();
    drawTimeline();
  }
  function renderRows() {
    const rows = matching();
    resultsCount.textContent =
      (previous ? "Previous clip · " : "") +
      rows.length +
      " shown · " +
      rows.filter(flag).length +
      " flagged";
    resultsGrid.replaceChildren();
    tools.lastElementChild.disabled = !rows.length;
    if (!rows.length)
      resultsGrid.textContent = "No results match these filters.";
    for (const r of rows) {
      const card = document.createElement("article");
      card.className = "clip-row";
      const crop = /^data:image\/(jpeg|png|webp);base64,/.test(
        r.plate_image || "",
      )
        ? r.plate_image
        : "";
      const status = flag(r) ? r.violation : "No flag";
      card.innerHTML = `<div class="clip-thumb"></div><div><small>Plate</small><strong>${safe(r.detected_plate || "Unreadable")}</strong></div>
 <div><small>Review</small><span class="${flag(r) ? "rv-warn" : ""}">${safe(status)}</span>${r.correct_plate ? "<small>Suggested · " + safe(r.correct_plate) + "</small>" : ""}</div>
 <div><small>Confidence</small><strong>${pct(r)}%</strong><meter min="0" max="100" value="${pct(r)}"></meter></div><div class="clip-buttons"></div>`;
      function action(label, fn) {
        const b = document.createElement("button");
        b.className = "rv-action";
        b.textContent = label;
        b.onclick = fn;
        card.lastElementChild.append(b);
      }
      if (!previous && Number.isFinite(r.time_seconds))
        action("▶ " + fmt(r.time_seconds), () => seek(r));
      if (crop) {
        const img = new Image();
        img.alt = "Plate crop";
        img.src = crop;
        card.firstElementChild.append(img);
        action("Evidence ↗", () =>
          openEvidenceModal(
            crop,
            safe(r.detected_plate),
            safe(r.correct_plate || "— (No correction needed)"),
            safe(status),
            pct(r),
          ),
        );
      } else card.firstElementChild.textContent = "No crop";
      if (r.id)
        action("Delete", async (e) => {
          if (!confirm("Delete this record from camera history?")) return;
          const b = e.currentTarget;
          b.disabled = true;
          try {
            await RoadVisionAPI.Detection.delete(r.id);
            results = results.filter((x) => x !== r);
            try {
              sessionStorage.setItem(cacheKey, JSON.stringify(results));
            } catch {}
            if (results.length) {
              renderRows();
              drawTimeline();
            } else {
              clearClip();
              resultsGrid.textContent = "All results removed.";
              resultsCount.textContent = "0 records";
            }
            updateDashboardStats(true);
          } catch {
            b.disabled = false;
            b.textContent = "Retry delete";
          }
        });
      resultsGrid.append(card);
    }
  }
  mode.onchange = search.oninput = renderRows;
  Object.assign(window, { clearClip, clearBoundingBoxes, displayResults });
  try {
    const data = JSON.parse(sessionStorage.getItem(cacheKey));
    if (data?.length) displayResults(data, true);
  } catch {}
})();
