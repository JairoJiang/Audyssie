"use strict";

function validRanges(value) {
  return Array.isArray(value) ? value.filter((r) => r && Number.isFinite(r.start) && Number.isFinite(r.end) && r.start >= 0 && r.end > r.start).map(({ start, end }) => ({ start, end })) : [];
}

function navigationMarks() {
  return [...new Set([...marks, ...(draftMark === null ? [] : [draftMark])])].sort((a, b) => a - b);
}

function placeDraft(time) {
  if (!ready) return;
  draftMark = marks.some((mark) => Math.abs(mark - time) < tolerance) ? null : time;
  checkpoint();
  renderMarks();
}

function promoteDraft() {
  if (!ready || draftMark === null) return;
  const time = draftMark;
  draftMark = null;
  if (!marks.some((mark) => Math.abs(mark - time) < tolerance)) marks.push(time);
  marks.sort((a, b) => a - b);
  selectedMark = time;
  saveMarks();
  renderMarks();
}

function rangeAt(time) {
  // For overlapping intervals, choose the shortest interval containing the playhead.
  return ranges.filter((r) => time >= r.start - .01 && time <= r.end + .01).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0];
}

function setRangeBoundary(end) {
  if (!ready || document.documentElement.dataset.layout !== "desktop") return;
  if (!end) { rangeStart = audio.currentTime; announce(`时间段起点 ${formatTime(rangeStart)}`); return; }
  if (rangeStart === null || audio.currentTime <= rangeStart) { announce("请先按 1 设置起点，再在更晚的位置按 2。", true); return; }
  const range = { start: rangeStart, end: audio.currentTime };
  if (!ranges.some((r) => r.start === range.start && r.end === range.end)) ranges.push(range);
  rangeStart = null;
  saveMarks();
  renderMarks();
  announce(`已标记 ${formatTime(range.start)} 至 ${formatTime(range.end)}`);
}

function jumpRange(end) {
  if (!ready || document.documentElement.dataset.layout !== "desktop") return;
  const range = rangeAt(audio.currentTime);
  if (!range) return;
  seek(end ? range.end : range.start);
  if (!end) audio.play().catch(() => announce("请点击播放继续。", true));
}

function openRangeNote(range) {
  if (document.documentElement.dataset.layout !== "desktop") return;
  selectedRanges = new Set([rangeKey(range)]);
  refreshRangeSelection();
  openNote(range.start);
  element("note-title").textContent = `${formatTime(range.start)} – ${formatTime(range.end)}`;
}

function renderRangeBands(host, start, end) {
  host.querySelectorAll(".range-bands").forEach((node) => node.remove());
  if (document.documentElement.dataset.layout !== "desktop") return;
  const bands = document.createElement("div");
  bands.className = "range-bands";
  ranges.forEach((range, index) => {
    const left = Math.max(start, range.start), right = Math.min(end, range.end);
    if (right <= left) return;
    const band = document.createElement("button");
    band.className = "range-band";
    band.dataset.rangeKey = rangeKey(range);
    band.classList.toggle("selected-range", selectedRanges.has(rangeKey(range)));
    band.setAttribute("aria-pressed", String(selectedRanges.has(rangeKey(range))));
    band.addEventListener("click", (event) => {
      if (Date.now() < suppressRangeClickUntil) return;
      const key = rangeKey(range);
      if (event.ctrlKey || event.metaKey || event.shiftKey) {
        if (selectedRanges.has(key)) selectedRanges.delete(key); else selectedRanges.add(key);
      } else selectedRanges = new Set([key]);
      refreshRangeSelection();
    });
    band.style.left = `${(left - start) / (end - start) * 100}%`;
    band.style.width = `${(right - left) / (end - start) * 100}%`;
    band.style.backgroundColor = ["#9b8bd4", "#68b8c6", "#d9a460"][index % 3];
    band.title = `${formatTime(range.start)} – ${formatTime(range.end)} · 双击笔记`;
    band.setAttribute("aria-label", band.title);
    band.addEventListener("dblclick", () => openRangeNote(range));
    band.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); openRangeNote(range); } });
    bands.append(band);
  });
  host.append(bands);
}

element("promote-draft").addEventListener("click", promoteDraft);
element("fullscreen-promote").addEventListener("click", promoteDraft);


let selectedRanges = new Set();
let suppressRangeClickUntil = 0;
function rangeKey(range) { return `${range.start}:${range.end}`; }
function refreshRangeSelection() {
  document.querySelectorAll('.range-band').forEach((band) => {
    const selected = selectedRanges.has(band.dataset.rangeKey);
    band.classList.toggle('selected-range', selected);
    band.setAttribute('aria-pressed', String(selected));
  });
}
function deleteSelectedRanges() {
  if (!ready || document.documentElement.dataset.layout !== 'desktop' || !selectedRanges.size) return false;
  const before = ranges.length;
  ranges = ranges.filter((range) => !selectedRanges.has(rangeKey(range)));
  selectedRanges.clear();
  saveMarks();
  renderMarks();
  announce(`已删除 ${before - ranges.length} 个时间段，笔记仍保留在历史笔记中。`);
  return true;
}
function intersects(a, b) {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

// Start a marquee in timeline whitespace; controls keep their existing drag actions.
for (const host of [element('timeline'), element('fullscreen-controls')]) {
  let drag = null;
  const finish = (cancelled = false) => {
    if (!drag) return;
    if (cancelled) selectedRanges = drag.original;
    if (drag.moved) suppressRangeClickUntil = Date.now() + 100;
    drag.box.remove();
    const pointerId = drag.id;
    drag = null;
    if (host.hasPointerCapture(pointerId)) host.releasePointerCapture(pointerId);
    host.classList.remove('range-selecting');
    refreshRangeSelection();
  };
  host.addEventListener('pointerdown', (event) => {
    if (!ready || document.documentElement.dataset.layout !== 'desktop' || event.button !== 0 || event.target.closest('button, input, select, textarea, dialog')) return;
    const box = document.createElement('div');
    box.className = 'range-marquee';
    (document.fullscreenElement || document.body).append(box);
    const original = new Set(selectedRanges);
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey) selectedRanges.clear();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, box, original, base: new Set(selectedRanges), moved: false };
    host.setPointerCapture(event.pointerId);
    host.classList.add('range-selecting');
    refreshRangeSelection();
    event.preventDefault();
  });
  host.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const rect = { left: Math.min(drag.x, event.clientX), right: Math.max(drag.x, event.clientX), top: Math.min(drag.y, event.clientY), bottom: Math.max(drag.y, event.clientY) };
    if (rect.right - rect.left + rect.bottom - rect.top > 4) drag.moved = true;
    Object.assign(drag.box.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.right - rect.left}px`, height: `${rect.bottom - rect.top}px` });
    selectedRanges = new Set(drag.base);
    host.querySelectorAll('.range-band').forEach((band) => {
      if (intersects(rect, band.getBoundingClientRect())) selectedRanges.add(band.dataset.rangeKey);
    });
    refreshRangeSelection();
  });
  host.addEventListener('pointerup', () => finish());
  host.addEventListener('pointercancel', () => finish(true));
  host.addEventListener('lostpointercapture', () => { if (drag) finish(true); });
}
