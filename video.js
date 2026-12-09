"use strict";

const videoStage = element("video-stage");
const noteHome = element("note-dialog").parentNode;

function resetVideoView() {
  if (document.fullscreenElement === videoStage) document.exitFullscreen().catch(() => {});
  videoStage.hidden = true;
  document.documentElement.classList.remove("has-video");
}

audio.addEventListener("loadedmetadata", () => {
  const hasVideo = audio.videoWidth > 0 && audio.videoHeight > 0;
  videoStage.hidden = !hasVideo;
  document.documentElement.classList.toggle("has-video", hasVideo);
  renderVideoMarks();
  updateVideoProgress();
  if (ready) renderMarks();
});

function updateVideoProgress() {
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  element("fullscreen-progress").max = String(duration);
  if (!element("fullscreen-progress").dataset.scrubbing) element("fullscreen-progress").value = String(audio.currentTime || 0);
  element("fullscreen-time").textContent = `${formatTime(audio.currentTime)} / ${formatTime(duration)}`;
}

function renderVideoMarks() {
  const track = element("fullscreen-markers");
  track.replaceChildren();
  if (!ready || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
  renderRangeBands(element("fullscreen-controls"), 0, audio.duration);
  navigationMarks().forEach((time) => {
    const fraction = time / audio.duration;
    const marker = document.createElement("button");
    marker.className = "fullscreen-marker";
    marker.classList.toggle("draft-marker", time === draftMark && !marks.includes(time));
    marker.textContent = "⚑";
    marker.style.left = `calc(16px + (100% - 32px) * ${fraction})`;
    marker.style.top = "0px";
    marker.setAttribute("aria-label", `${formatTime(time)}，查看笔记`);
    marker.title = formatTime(time);
    marker.addEventListener("click", () => {
      selectedMark = time;
      seek(time);
      updateSelection();
      if (marks.includes(time)) openNote(time);
    });
    track.append(marker);
  });
  track.style.height = "32px";
}

for (const id of ["video-play", "fullscreen-play"]) element(id).addEventListener("click", () => element("play").click());
element("fullscreen-add").addEventListener("click", () => element("add").click());

element("video-fullscreen").addEventListener("click", async () => {
  try {
    if (!videoStage.requestFullscreen) throw new Error("unsupported");
    await videoStage.requestFullscreen();
  } catch { announce("浏览器未能进入全屏，请使用支持网页全屏的桌面浏览器。", true); }
});
element("fullscreen-exit").addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
});
document.addEventListener("fullscreenchange", () => {
  const fullscreen = document.fullscreenElement === videoStage;
  const dialog = element("note-dialog");
  if (!dialog.open) (fullscreen ? videoStage : noteHome).append(dialog);
  renderVideoMarks();
  if (fullscreen) element("fullscreen-play").focus();
  else if (ready) renderMarks();
});
element("note-dialog").addEventListener("close", () => {
  if (document.fullscreenElement !== videoStage) noteHome.append(element("note-dialog"));
  else element("fullscreen-play").focus();
});
for (const name of ["play", "pause", "ended", "emptied"]) audio.addEventListener(name, () => {
  for (const id of ["video-play", "fullscreen-play"]) {
    element(id).textContent = audio.paused ? "▶" : "Ⅱ";
    element(id).setAttribute("aria-label", audio.paused ? "播放" : "暂停");
  }
});
// Media errors are handled by app.js without automatic reload.
audio.addEventListener("loadstart", () => { element("fullscreen-message").textContent = ""; });
window.addEventListener("resize", () => { if (document.fullscreenElement === videoStage) renderVideoMarks(); });


 element("fullscreen-progress").addEventListener("dblclick", () => { const range = rangeAt(audio.currentTime); if (range) openRangeNote(range); });
let videoClickTimer;
audio.addEventListener("click", (event) => {
  if (!ready) return;
  clearTimeout(videoClickTimer);
  if (event.detail > 1) return;
  videoClickTimer = setTimeout(() => { if (ready) element("play").click(); }, 350);
});
audio.addEventListener("dblclick", (event) => {
  event.preventDefault();
  clearTimeout(videoClickTimer);
  if (!ready || document.documentElement.dataset.layout !== "desktop") return;
  if (document.fullscreenElement === videoStage) document.exitFullscreen().catch(() => announce("未能退出全屏，请点击退出按钮。", true));
  else element("video-fullscreen").click();
});
audio.addEventListener("loadstart", () => clearTimeout(videoClickTimer));
document.addEventListener("fullscreenchange", () => clearTimeout(videoClickTimer));


const playbackSpeeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
function changeFullscreenSpeed(direction, cycle = false) {
  if (!ready) return;
  if (element("fine-speed").getAttribute("aria-pressed") === "true") { audio.playbackRate = Math.max(.5, Math.min(2, Math.round((audio.playbackRate + direction * .1) * 100) / 100)); syncFullscreenSpeed(); checkpoint(); return; }
  const index = playbackSpeeds.indexOf(audio.playbackRate);
  const current = index < 0 ? 2 : index;
  const next = cycle ? (current + 1) % playbackSpeeds.length : Math.max(0, Math.min(playbackSpeeds.length - 1, current + direction));
  audio.playbackRate = playbackSpeeds[next];
  element("speed").value = String(audio.playbackRate);
  syncFullscreenSpeed();
  checkpoint();
}
function syncFullscreenSpeed() {
  const rate = audio.playbackRate || 1;
  element("fullscreen-speed").textContent = `${rate}×`;
  element("fullscreen-speed").setAttribute("aria-label", `当前 ${rate} 倍速，点击选择`);
  if (![...element("speed").options].some(option => Number(option.value) === rate)) element("speed").add(new Option(`${rate}×`, String(rate)));
  element("speed").value = String(rate);
  element("fullscreen-speed-options").querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(Number(button.dataset.rate) === rate)));
}
function closeFullscreenSpeed(focus = false) {
  element("fullscreen-speed-options").hidden = true;
  element("fullscreen-speed").setAttribute("aria-expanded", "false");
  if (focus) element("fullscreen-speed").focus({ preventScroll: true });
}
for (const rate of playbackSpeeds) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = `${rate}×`;
  button.dataset.rate = String(rate);
  button.addEventListener("click", () => {
    if (!ready) return;
    audio.playbackRate = rate;
    syncFullscreenSpeed();
    checkpoint();
    closeFullscreenSpeed(true);
  });
  element("fullscreen-speed-options").append(button);
}
element("fullscreen-speed").addEventListener("click", () => {
  if (!ready) return;
  const open = element("fullscreen-speed-options").hidden;
  element("fullscreen-speed-options").hidden = !open;
  element("fullscreen-speed").setAttribute("aria-expanded", String(open));
  if (open) element("fullscreen-speed-options").querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".fullscreen-speed-picker")) closeFullscreenSpeed();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !element("fullscreen-speed-options").hidden) {
    event.preventDefault();
    closeFullscreenSpeed(true);
  }
});
document.addEventListener("fullscreenchange", () => closeFullscreenSpeed());
audio.addEventListener("loadstart", () => closeFullscreenSpeed());
audio.addEventListener("ratechange", syncFullscreenSpeed);
audio.addEventListener("loadedmetadata", syncFullscreenSpeed);
syncFullscreenSpeed();
