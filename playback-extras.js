"use strict";
element("fine-speed").addEventListener("click", () => { const button = element("fine-speed"); button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true")); });
let sleepDeadline = 0;
function updateSleep() {
  if (sleepDeadline && Date.now() >= sleepDeadline) { sleepDeadline = 0; audio.pause(); checkpoint(); }
  element("sleep-label").textContent = sleepDeadline ? `定时关闭：剩余 ${Math.ceil((sleepDeadline - Date.now()) / 60000)} 分钟` : "定时关闭：未开启";
}
element("sleep-plus").addEventListener("click", () => { sleepDeadline = Math.max(Date.now(), sleepDeadline) + 300000; updateSleep(); });
element("sleep-minus").addEventListener("click", () => { sleepDeadline = sleepDeadline - Date.now() <= 300000 ? 0 : sleepDeadline - 300000; updateSleep(); });
element("sleep-cancel").addEventListener("click", () => { sleepDeadline = 0; updateSleep(); });
setInterval(updateSleep, 1000);
document.addEventListener("visibilitychange", updateSleep);
audio.addEventListener("timeupdate", updateSleep);
const preview = document.createElement("div"); preview.id = "seek-preview"; preview.hidden = true;
const picture = document.createElement("canvas"); picture.width = 240; picture.height = 135;
const caption = document.createElement("div"); preview.append(picture, caption); videoStage.append(preview);
const decoder = document.createElement("video"); decoder.muted = true; decoder.preload = "auto"; decoder.playsInline = true;
let hoverTime = null, previewTimer;
function requestPreview() { if (hoverTime === null || decoder.readyState < 2 || decoder.seeking || decoder.error) return; if (Math.abs(decoder.currentTime - hoverTime) > .05) decoder.currentTime = hoverTime; else drawPreview(); }
function drawPreview() { if (hoverTime === null) return; if (Math.abs(decoder.currentTime - hoverTime) > .1) { requestPreview(); return; } try { picture.getContext("2d").drawImage(decoder, 0, 0, 240, 135); picture.hidden = false; } catch {} }
decoder.addEventListener("loadeddata", requestPreview); decoder.addEventListener("seeked", drawPreview);
decoder.addEventListener("error", () => { picture.hidden = true; });
function hidePreview() { hoverTime = null; clearTimeout(previewTimer); preview.hidden = true; }
element("fullscreen-progress").addEventListener("pointermove", event => {
 if (!ready || document.fullscreenElement !== videoStage || event.pointerType !== "mouse") return;
 const rect = event.currentTarget.getBoundingClientRect(); hoverTime = Math.max(0, Math.min(audio.duration - .01, progressAtPointer(event.currentTarget, event.clientX)));
 caption.textContent = formatTime(hoverTime); picture.hidden = true; preview.hidden = false;
 preview.style.left = `${Math.max(0, Math.min(videoStage.clientWidth - 250, event.clientX - 125))}px`;
 preview.style.bottom = `${videoStage.getBoundingClientRect().bottom - rect.top + 8}px`;
 if (decoder.getAttribute("src") !== audio.src) { decoder.src = audio.src; decoder.load(); }
 clearTimeout(previewTimer); previewTimer = setTimeout(requestPreview, 100);
});
element("fullscreen-progress").addEventListener("pointerleave", hidePreview);
function releasePreview() { hidePreview(); decoder.removeAttribute("src"); decoder.load(); }
audio.addEventListener("loadstart", releasePreview);
document.addEventListener("fullscreenchange", releasePreview);

function progressAtPointer(control, x) {
 const rect = control.getBoundingClientRect();
 return Math.max(0, Math.min(audio.duration, (x - rect.left) / rect.width * audio.duration));
}
for (const id of ["overall-progress", "fullscreen-progress"]) {
 const control = element(id);
 let dragging = false;
 control.addEventListener("pointerdown", event => {
   if (!ready || event.button !== 0) return;
   event.preventDefault(); dragging = true; control.dataset.scrubbing = "true";
   control.setPointerCapture(event.pointerId);
   control.value = String(progressAtPointer(control, event.clientX));
   paintOverallProgress();
 });
 control.addEventListener("pointermove", event => { if (dragging) { control.value = String(progressAtPointer(control, event.clientX)); paintOverallProgress(); } });
 control.addEventListener("pointerup", event => {
   if (!dragging) return;
   const target = progressAtPointer(control, event.clientX);
   dragging = false; delete control.dataset.scrubbing;
   if (control.hasPointerCapture(event.pointerId)) control.releasePointerCapture(event.pointerId);
   releasePreview(); seek(target); placeDraft(target); checkpoint();
 });
 control.addEventListener("pointercancel", () => { dragging = false; delete control.dataset.scrubbing; updateProgress(); updateOverallProgress(); });
 control.addEventListener("change", () => { if (!dragging) { releasePreview(); seek(Number(control.value)); placeDraft(Number(control.value)); } });
}
function paintOverallProgress() {
 const control = element("overall-progress");
 const duration = Number(control.max);
 const percent = duration > 0 ? Math.max(0, Math.min(100, Number(control.value) / duration * 100)) : 0;
 control.style.setProperty("--overall-played", `${percent}%`);
}
function updateOverallProgress() {
 const control = element("overall-progress");
 control.disabled = !ready;
 control.max = String(Number.isFinite(audio.duration) ? audio.duration : 0);
 if (!control.dataset.scrubbing) control.value = String(audio.currentTime || 0);
 paintOverallProgress();
}
for (const event of ["timeupdate", "loadedmetadata", "seeked", "emptied"]) audio.addEventListener(event, updateOverallProgress);
element("locate-progress").addEventListener("click", () => {
 if (!ready) return;
 const entry = timelineRows.find(({start,end}) => audio.currentTime >= start && audio.currentTime < end) || timelineRows[timelineRows.length - 1];
 entry?.row.scrollIntoView({behavior:"smooth", block:"center"});
});
audio.addEventListener("seeking", releasePreview);
updateOverallProgress();

element("overall-progress").addEventListener("input", paintOverallProgress);
