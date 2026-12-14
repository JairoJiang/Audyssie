"use strict";
// New integrations are desktop-only; leave the mobile menu unchanged.
if (document.documentElement.dataset.layout === "desktop") {
  const historyButton = document.getElementById('library-open');
  if (historyButton) document.querySelector('.study-tabs')?.append(historyButton);
  const menu = document.querySelector("#menu .menu-panel");
  if (menu) {
    const link = document.createElement("a");
    link.className = "flow-reader-entry";
    link.href = "flow-reader/index.html";
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Flow Reader";
    link.style.cssText = "display:block;padding:12px 8px;color:inherit;text-decoration:none;border-radius:8px";
    link.addEventListener("click", () => { document.getElementById("menu").open = false; });
    const youtube = menu.querySelector(".youtube-entry");
    if (youtube) youtube.after(link); else menu.append(link);
  }
}
