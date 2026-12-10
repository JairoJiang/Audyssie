"use strict";

const element = (id) => document.getElementById(id);
const audio = element("audio");
let timelineRows = [];
let selectedMark = null;
let marks = [];
let ranges = [];
let rangeStart = null;
let draftMark = null;
let notes = {};
let deletedNotes = [];
const noteRetention = 15 * 24 * 60 * 60 * 1000;
let editingMark = null;
let storageKey = "";
let objectURL = "";
let ready = false;
let loadVersion = 0;
let pendingSession = null;
let lastCheckpoint = 0;
const tolerance = 0.15;
const markerLaneHeight = 16;
const floatingMarkers = document.documentElement.dataset.layout === "mobile";
const visibleMarkerLanes = 1;

function formatTime(seconds) {
  const total = Math.floor(Number.isFinite(seconds) ? seconds : 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${String(minutes).padStart(2, "0")}:${remainder}`;
}

function announce(message, visible = false) {
  element("status").textContent = message;
  element("status").className = visible ? "notice" : "sr-only";
}

element("import").addEventListener("click", () => {
  element("file").click();
  element("menu").open = false;
});
document.addEventListener("click", (event) => {
  if (!element("menu").contains(event.target)) element("menu").open = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && element("menu").open) {
    element("menu").open = false;
    element("menu").querySelector("summary").focus();
  }
});
if (typeof ResizeObserver !== "undefined") {
  new ResizeObserver(([entry]) => {
    document.documentElement.style.setProperty("--dock-height", `${entry.target.getBoundingClientRect().height}px`);
  }).observe(document.querySelector(".player-dock"));
}

function setReady(value) {
  ready = value;
  for (const id of ["play", "add", "previous", "next", "quick-previous", "quick-next"]) element(id).disabled = !value;
  element("delete-mark").disabled = !value;
  element("video-play").disabled = !value;
  element("video-fullscreen").disabled = !value;
}

function saveMarks() {
  const session = currentSession();
  if (typeof persistSession === "function") persistSession(storageKey, session);
  try {
    localStorage.setItem(storageKey, JSON.stringify(session));
    element("storage").className = "sr-only";
    element("storage").textContent = "标记和笔记已保存在此浏览器。";
    return true;
  } catch {
    element("storage").className = "notice";
    element("storage").textContent = "浏览器无法保存标记；本次仍可使用，关闭页面后可能丢失。";
    return false;
  }
}

function restoreMarks() {
  marks = [];
  transcriptCues = [];
  ranges = [];
  selectedRanges.clear();
  rangeStart = null;
  draftMark = null;
  notes = {};
  deletedNotes = [];
  element("storage").className = "sr-only";
  try {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(storageKey) || "null"); } catch {}
    const saved = (pendingSession?.updatedAt || 0) > (local?.updatedAt || 0) ? pendingSession : (local || pendingSession || []);
    const savedMarks = Array.isArray(saved) ? saved : saved?.marks;
    if (Array.isArray(savedMarks)) marks = [...new Set(savedMarks.filter((time) => typeof time === "number" && Number.isFinite(time) && time >= 0 && time <= audio.duration))].sort((first, second) => first - second);
    Object.entries(saved?.notes || {}).forEach(([time, content]) => {
      if (Number.isFinite(Number(time)) && Number(time) >= 0 && typeof content === "string") notes[time] = content;
    });
    ranges = validRanges(saved?.ranges).filter((range) => range.end <= audio.duration);
    draftMark = Number.isFinite(saved?.draftMark) && saved.draftMark >= 0 && saved.draftMark <= audio.duration ? saved.draftMark : null;
    transcriptCues = validateCues(saved?.transcriptCues);
    deletedNotes = cleanDeletedNotes(saved?.deletedNotes);
    const position = Number.isFinite(saved.position) ? saved.position : 0;
    pendingResumePosition = Math.max(0, Math.min(position, audio.duration));
    resumeSavedPosition();
    if (Number.isFinite(saved.rate) && saved.rate >= .5 && saved.rate <= 2) {
      if (![...element("speed").options].some(option => Number(option.value) === saved.rate)) element("speed").add(new Option(`${saved.rate}×`, String(saved.rate)));
      element("speed").value = String(saved.rate);
      audio.playbackRate = saved.rate;
    }
    element("row-length").value = "120";
    element("storage").textContent = "已恢复播放进度、标记和笔记。";
  } catch {
    element("storage").className = "notice";
    element("storage").textContent = "无法读取已保存标记，本次可以重新添加。";
  }
  renderMarks();
  pendingSession = null;
  renderTranscript();
}

function currentSession() {
  return { transcriptCues: transcriptCues.map(cue => ({...cue})), ranges: ranges.map((range) => ({ ...range })), draftMark, marks: [...marks], notes: { ...notes }, deletedNotes: deletedNotes.map((note) => ({ ...note })), position: pendingResumePosition ?? (audio.currentTime || 0), rate: Number(element("speed").value), rowLength: Number(element("row-length").value), updatedAt: Date.now() };
}

function cleanDeletedNotes(entries) {
  return Array.isArray(entries) ? entries.filter((note) => typeof note?.id === "string" && typeof note.content === "string" && Number.isFinite(note.time) && note.time >= 0 && Number.isFinite(note.deletedAt) && Date.now() - note.deletedAt < noteRetention) : [];
}

function archiveNote(time) {
  if (!notes[time]) return;
  deletedNotes.push({ id: crypto.randomUUID(), time: Number(time), content: notes[time], deletedAt: Date.now() });
  delete notes[time];
}

function checkpoint() {
  if (!ready || !storageKey) return;
  const session = currentSession();
  try { localStorage.setItem(storageKey, JSON.stringify(session)); } catch {}
  if (typeof persistSession === "function") persistSession(storageKey, session);
}

let queuedSeek = null;
let pendingResumePosition = null;
function resumeSavedPosition() {
  // Metadata alone does not mean the decoder has a frame available for seeking.
  if (pendingResumePosition === null || audio.readyState < 2 || audio.error) return;
  const position = pendingResumePosition;
  pendingResumePosition = null;
  if (Math.abs(position - audio.currentTime) > .01) seek(position);
}
function seek(time) {
  if (!ready || !Number.isFinite(time) || !Number.isFinite(audio.duration)) return;
  const target = Math.min(audio.duration, Math.max(0, time));
  // A user seek supersedes any saved-position restore. Let the media element
  // cancel its previous seek, as the native controls do, instead of replaying
  // stale targets from canplay and seeked callbacks.
  pendingResumePosition = null;
  queuedSeek = null;
  if (Math.abs(target - audio.currentTime) <= .01) return;
  try { audio.currentTime = target; updateProgress(); }
  catch { announce("暂时无法跳转，请等待媒体读取完成后重试。", true); }
}

for (const name of ["loadeddata", "canplay"]) audio.addEventListener(name, resumeSavedPosition);

function renderMarks() {
  if (typeof renderVideoMarks === "function") renderVideoMarks();
  const scrollX = window.scrollX, scrollY = window.scrollY;
  const timeline = element("timeline");
  const oldHeight = timeline.getBoundingClientRect().height;
  timeline.style.minHeight = `${oldHeight}px`;
  const fragment = document.createDocumentFragment();
  timelineRows = [];
  element("empty").hidden = ready;
  element("count").textContent = `${marks.length} 个标记`;
  updateSelection();
  if (!ready) { timeline.replaceChildren(); timeline.style.minHeight = ""; return; }
  const span = Number(element("row-length").value);
  const rowCount = Math.ceil(audio.duration / span);
  const trackWidth = Math.max(1, timeline.clientWidth - 44);
  for (let index = 0; index < rowCount; index += 1) {
    const start = index * span;
    const end = Math.min(start + span, audio.duration);
    const row = document.createElement("div");
    row.className = "timeline-row";
    const labels = document.createElement("div");
    labels.className = "times";
    const from = document.createElement("span");
    const to = document.createElement("span");
    from.textContent = formatTime(start);
    to.textContent = formatTime(end);
    labels.append(from, to);
    const markers = document.createElement("div");
    markers.className = "marker-track";
    const markerViewport = document.createElement("div");
    markerViewport.className = "marker-viewport";
    markerViewport.setAttribute("aria-label", `第 ${index + 1} 行标记${floatingMarkers ? "" : "，密集时可上下滚动"}`);
    markerViewport.append(markers);
    const bridges = document.createElement("div");
    bridges.className = "marker-bridges";
    bridges.setAttribute("aria-hidden", "true");
    const bridgeEntries = [];
    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "segment";
    slider.min = String(start);
    slider.max = String(end);
    slider.step = "0.01";
    slider.setAttribute("aria-label", `第 ${index + 1} 行，${formatTime(start)} 至 ${formatTime(end)}`);
    slider.addEventListener("input", () => seek(Number(slider.value)));
    slider.addEventListener("change", () => placeDraft(Number(slider.value)));
    slider.addEventListener("click", () => { if (draftMark !== Number(slider.value)) placeDraft(Number(slider.value)); });
    slider.addEventListener("dblclick", () => { const range = rangeAt(audio.currentTime); if (range) openRangeNote(range); });
    row.append(labels, markerViewport, bridges, slider);
    fragment.append(row);
    renderRangeBands(row, start, end);
    const laneEnds = [];
    navigationMarks().filter((time) => time >= start && (time < end || (index === rowCount - 1 && time === end))).forEach((time) => {
      const position = (time - start) / (end - start);
      const pixel = position * trackWidth;
      let lane = laneEnds.findIndex((last) => pixel - last >= 44);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = pixel;
      const bridge = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      bridge.setAttribute("class", "marker-bridge");
      bridge.setAttribute("aria-hidden", "true");
      const shape = document.createElementNS("http://www.w3.org/2000/svg", "text");
      shape.setAttribute("class", "marker-car");
      shape.textContent = "🚗";
      bridge.append(shape);
      bridge.dataset.time = String(time);
      bridge.classList.toggle("draft-marker", time === draftMark && !marks.includes(time));
      bridge.style.left = `${position * 100}%`;
      bridges.append(bridge);
      bridgeEntries.push({ bridge, shape, lane });
      const marker = document.createElement("button");
      marker.className = "marker";
      marker.textContent = "🚗";
      marker.classList.toggle("draft-marker", time === draftMark && !marks.includes(time));
      marker.style.left = `${position * 100}%`;
      marker.style.bottom = `${Math.min(lane, 1) * markerLaneHeight}px`;
      marker.dataset.time = String(time);
      marker.setAttribute("aria-label", `跳转并打开 ${formatTime(time)} 的笔记`);
      marker.title = `${formatTime(time)} · ${time === draftMark ? "临时定位" : notes[time] ? "查看笔记" : "添加笔记"}`;
      marker.addEventListener("click", () => {
        selectedMark = time;
        seek(time);
        updateSelection();
        if (marks.includes(time)) openNote(time);
      });
      markers.append(marker);
    });
    markers.style.height = `${visibleMarkerLanes * markerLaneHeight}px`;
    if (!floatingMarkers && laneEnds.length > visibleMarkerLanes) {
      markerViewport.tabIndex = 0;
      markerViewport.title = "此处有密集标记，可在标记区域上下滚动查看";
    }
    markerViewport.scrollTop = markerViewport.scrollHeight;
    const updateBridges = () => {
      const viewportHeight = markerViewport.clientHeight;
      const bottom = viewportHeight + slider.offsetHeight / 2;
      bridgeEntries.forEach(({ bridge, shape, lane }) => {
        const top = markers.offsetHeight - (lane * markerLaneHeight + markerLaneHeight / 2 + 4.5) - markerViewport.scrollTop;
        bridge.style.display = top >= viewportHeight ? "none" : "block";
        bridge.style.top = `${-viewportHeight}px`;
        bridge.style.height = `${bottom + 2}px`;
        bridge.setAttribute("viewBox", `0 0 20 ${bottom + 2}`);
        shape.setAttribute("x", "0");
        shape.setAttribute("y", String(top + 14));
      });
    };
    markerViewport.addEventListener("scroll", updateBridges, { passive: true });
    timelineRows.push({ row, slider, start, end, updateBridges, markerViewport });
  }
  timeline.replaceChildren(fragment);
  timeline.style.minHeight = "";
  timelineRows.forEach(({ updateBridges, markerViewport }) => { markerViewport.scrollTop = markerViewport.scrollHeight; updateBridges(); });
  window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
  updateSelection();
  updateProgress();
  if (typeof refreshNotePresence === "function") refreshNotePresence();
}

function updateSelection() {
  element("promote-draft").disabled = !ready || draftMark === null;
  element("fullscreen-promote").disabled = !ready || draftMark === null;
  if (!marks.includes(selectedMark)) selectedMark = null;
  element("delete-mark").disabled = !ready;
  element("selection").textContent = selectedMark === null ? "点击红色小汽车可跳转并打开笔记。" : `已跳转到 ${formatTime(selectedMark)} 的标记。`;
  element("timeline").querySelectorAll(".marker").forEach((marker) => {
    marker.setAttribute("aria-pressed", String(Number(marker.dataset.time) === selectedMark));
  });
  element("timeline").querySelectorAll(".marker-bridge").forEach((part) => {
    part.classList.toggle("selected", Number(part.dataset.time) === selectedMark);
  });
}

function updateProgress() {
  if (typeof updateVideoProgress === "function") updateVideoProgress();
  element("current").textContent = formatTime(audio.currentTime);
  timelineRows.forEach(({ row, slider, start, end }, index) => {
    const time = audio.currentTime || 0;
    slider.value = String(Math.min(end, Math.max(start, time)));
    slider.style.setProperty("--played", `${(Number(slider.value) - start) / (end - start) * 100}%`);
    slider.setAttribute("aria-valuetext", formatTime(Number(slider.value)));
    row.classList.toggle("active", time >= start && time < end);
  });
}

function jumpMark(direction, steps = 1) {
  if (!ready) return;
  const time = audio.currentTime;
  const candidates = direction < 0
    ? navigationMarks().slice().reverse().filter((mark) => mark < time - tolerance)
    : navigationMarks().filter((mark) => mark > time + tolerance);
  const target = candidates[steps - 1];
  if (target === undefined) announce(direction < 0 ? "前面没有更多标记了。" : "后面没有更多标记了。");
  else { seek(target); announce(`已跳转到 ${formatTime(target)}。`); }
}

element("file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  importMaterial(file);
  event.target.value = "";
});

function loadMaterial(file, key, session = null) {
  checkpoint();
  loadVersion += 1;
  queuedSeek = null;
  pendingResumePosition = null;
  audio.pause();
  setReady(false);
  if (typeof resetVideoView === "function") resetVideoView();
  const previousURL = objectURL;
  marks = [];
  transcriptCues = [];
  ranges = [];
  selectedRanges.clear();
  rangeStart = null;
  draftMark = null;
  notes = {};
  deletedNotes = [];
  editingMark = null;
  if (element("note-dialog").open) element("note-dialog").close();
  renderMarks();
  element("current").textContent = "00:00";
  element("duration").textContent = "00:00";
  element("filename").textContent = file.name;
  renderTranscript();
  element("subtitle-status").textContent = "";
  storageKey = key;
  element("replace-media").disabled = false;
  pendingSession = session;
  objectURL = URL.createObjectURL(file);
  audio.src = objectURL;
  audio.load();
  if (typeof browserAudio !== "undefined") browserAudio.open(file);
  if (previousURL) URL.revokeObjectURL(previousURL);
  announce("正在读取媒体…");
}

audio.addEventListener("loadedmetadata", () => {
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
    announce("无法读取媒体时长，请尝试其他音频或视频格式。", true);
    return;
  }
  setReady(true);
  audio.playbackRate = Number(element("speed").value);
  element("duration").textContent = formatTime(audio.duration);
  restoreMarks();
  checkpoint();
  announce(marks.length ? `已恢复 ${marks.length} 个标记，点击播放开始。` : "准备好了，点击播放开始。");
});
audio.addEventListener("error", () => {
  if (!audio.getAttribute("src") || !audio.error) return;
  // Do not reload a failing decoder into the same saved seek position.
  // Keep the material/session available for retry and expose the actual error.
  queuedSeek = null;
  setReady(false);
  renderMarks();
  console.error("Audyssie media error", { code: audio.error.code, message: audio.error.message, readyState: audio.readyState, position: audio.currentTime });
  const message = `浏览器未能完成媒体读取（错误 ${audio.error.code}）。标记和笔记已保留。${audio.error.message ? ` ${audio.error.message}` : ""}`;
  element("fullscreen-message").textContent = message;
  announce(message, true);
});
audio.addEventListener("timeupdate", updateProgress);
audio.addEventListener("timeupdate", () => {
  if (Date.now() - lastCheckpoint >= 1000) { lastCheckpoint = Date.now(); checkpoint(); }
});
for (const name of ["pause", "seeked", "ratechange", "ended"]) audio.addEventListener(name, checkpoint);
document.addEventListener("visibilitychange", () => { if (document.hidden) checkpoint(); });
window.addEventListener("pagehide", checkpoint);
for (const name of ["play", "pause", "ended", "emptied"]) audio.addEventListener(name, () => {
  element("play-shape").setAttribute("d", audio.paused ? "M9 6 30 16 9 26z" : "M7 6h6v20H7zM19 6h6v20h-6z");
  element("play").setAttribute("aria-label", audio.paused ? "播放" : "暂停");
});
element("play").addEventListener("click", async () => {
  if (!ready) return;
  if (!audio.paused) { audio.pause(); return; }
  const version = loadVersion;
  try { await audio.play(); if (version === loadVersion) announce("正在播放。"); }
  catch { if (version === loadVersion) announce("播放未能开始，请再点一次播放，或尝试其他音频。", true); }
});
element("speed").addEventListener("change", () => { audio.playbackRate = Number(element("speed").value); });
element("row-length").addEventListener("change", () => { renderMarks(); checkpoint(); });
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(renderMarks, 150);
});
function deleteMark(direction) {
  if (!ready) return;
  const time = direction < 0
    ? marks.slice().reverse().find((mark) => mark <= audio.currentTime)
    : marks.find((mark) => mark > audio.currentTime);
  if (time === undefined) {
    announce(direction < 0 ? "当前位置及之前没有标记。" : "播放位置之后没有标记。");
    return;
  }
  marks = marks.filter((mark) => mark !== time);
  if (selectedMark === time) selectedMark = null;
  saveMarks();
  renderMarks();
  announce(`已删除 ${formatTime(time)} 的标记。`);
}
element("delete-mark").addEventListener("click", () => deleteMark(-1));
element("add").addEventListener("click", () => {
  if (!ready) return;
  const time = audio.currentTime;
  if (marks.some((mark) => Math.abs(mark - time) < tolerance)) { announce("这个位置已经有标记了。"); return; }
  if (draftMark !== null && Math.abs(draftMark - time) < tolerance) draftMark = null;
  marks.push(time);
  selectedMark = time;
  marks.sort((first, second) => first - second);
  saveMarks();
  renderMarks();
  announce(`已添加 ${formatTime(time)} 的标记。`);
});
element("previous").addEventListener("click", () => jumpMark(-1));
element("next").addEventListener("click", () => jumpMark(1));
element("quick-previous").addEventListener("click", () => jumpMark(-1, 2));
element("quick-next").addEventListener("click", () => jumpMark(1, 2));

function openNote(time) {
  audio.pause();
  editingMark = time;
  element("note-title").textContent = `${formatTime(time)} · 笔记`;
  element("note-text").value = notes[time] || "";
  element("note-message").textContent = "";
  element("note-dialog").showModal();
  element("note-text").focus({ preventScroll: true });
}

element("note-save").addEventListener("click", () => {
  if (editingMark === null || !ready) return;
  const content = element("note-text").value;
  if (content) notes[editingMark] = content;
  else archiveNote(editingMark);
  if (saveMarks()) {
    element("note-dialog").close();
    renderMarks();
    element("play").focus({ preventScroll: true });
  } else {
    element("note-message").textContent = "笔记暂存在本次页面，但无法保存到浏览器。请复制备份，或再次尝试保存。";
  }
});
element("note-close").addEventListener("click", () => element("note-dialog").close());
element("note-dialog").addEventListener("close", () => {
  editingMark = null;
  element("play").focus({ preventScroll: true });
});
