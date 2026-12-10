"use strict";

const themeStorageKey = document.documentElement.dataset.themeScope === "youtube"
  ? "my-listening:youtube:theme:v1"
  : "my-listening:theme:v1";
let listeningTheme = "light";
try {
  let savedTheme = localStorage.getItem(themeStorageKey);
  // Preserve the first appearance, then keep YouTube's preference independent.
  if (savedTheme === null && document.documentElement.dataset.themeScope === "youtube") {
    savedTheme = localStorage.getItem("my-listening:theme:v1") === "night" ? "night" : "light";
    localStorage.setItem(themeStorageKey, savedTheme);
  }
  if (savedTheme === "night") listeningTheme = "night";
} catch {}

function applyListeningTheme() {
  document.documentElement.dataset.theme = listeningTheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", listeningTheme === "night" ? "#101827" : "#fafbf9");
  const button = document.getElementById("theme-toggle");
  if (button) {
    button.setAttribute("aria-pressed", String(listeningTheme === "night"));
    button.textContent = listeningTheme === "night" ? "夜间模式 ✓" : "夜间模式";
  }
}
applyListeningTheme();

document.addEventListener("DOMContentLoaded", () => {
  applyListeningTheme();
  document.getElementById("theme-toggle").addEventListener("click", () => {
    listeningTheme = listeningTheme === "night" ? "light" : "night";
    applyListeningTheme();
    try { localStorage.setItem(themeStorageKey, listeningTheme); } catch {}
  });
  const header = document.querySelector(".topbar");
  const updateHeaderHeight = () => document.documentElement.style.setProperty("--topbar-height", `${header.getBoundingClientRect().height}px`);
  updateHeaderHeight();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(updateHeaderHeight).observe(header);
  window.addEventListener("resize", updateHeaderHeight);
});
