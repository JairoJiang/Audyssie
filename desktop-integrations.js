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
if (document.documentElement.dataset.layout === 'desktop') {
  const root = document.documentElement;
  const tabs = document.querySelector('.study-tabs');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = 'study-expand';
  toggle.innerHTML = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 4v16M15 9h4m-4 3h4m-4 3h3"/></svg><span></span>';
  tabs.append(toggle);
  const locate = document.createElement('button');
  locate.type = 'button';
  locate.id = 'study-locate';
  locate.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></svg>定位字幕';
  locate.onclick = () => document.querySelector('#locate-subtitle, #youtube-locate-text').click();
  document.body.append(locate);
  let fallback = false;
  let previousY = 0;
  function updateStudyScreen() {
    const expanded = root.matches(':fullscreen') || fallback;
    const wasExpanded = root.classList.contains('study-expanded');
    root.classList.toggle('study-expanded', expanded);
    toggle.title = expanded ? '退出学习全屏' : '视频和字幕一起全屏';
    toggle.querySelector('span').textContent = expanded ? '退出全屏' : (document.getElementById('view-text')?'全屏':'学习全屏');
    if (expanded && !wasExpanded) {
      document.querySelector('#view-text, #text-mode').click();
      document.querySelector('.transcript-cue.active, .cue.active')?.scrollIntoView({block:'center'});
    } else if (wasExpanded && !expanded) {
      window.scrollTo(0, previousY);
    }
  }
  toggle.onclick = async () => {
    if (fallback) { fallback=false; updateStudyScreen(); return; }
    if (document.fullscreenElement === root) { await document.exitFullscreen(); return; }
    previousY = window.scrollY;
    const frame = document.querySelector('.youtube-frame');
    if (frame) {
      const {width, height} = frame.getBoundingClientRect();
      if (width && height) {
        root.style.setProperty('--yt-original-width', width + 'px');
        root.style.setProperty('--yt-original-ratio', width / height);
      }
    }
    try { await root.requestFullscreen(); }
    catch { fallback=true; updateStudyScreen(); }
  };
  document.addEventListener('fullscreenchange', updateStudyScreen);
  document.addEventListener('keydown', event => {
    if (fallback && event.key === 'Escape' && !document.fullscreenElement) {
      fallback=false; updateStudyScreen();
    }
  });
  updateStudyScreen();
}
