"use strict";
let transcriptCues = [];
function subtitleTime(value) { return value.replace(',', '.').split(':').reduce((sum, part) => sum * 60 + Number(part), 0); }
function validateCues(value) {
 if (!Array.isArray(value)) return [];
 return value.filter(c => c && Number.isFinite(c.start) && c.start >= 0 && Number.isFinite(c.end) && c.end > c.start && typeof c.text === 'string').map(c => ({start:c.start,end:c.end,text:c.text,untimed:!!c.untimed,unhighlightedNotes:Array.isArray(c.unhighlightedNotes)?c.unhighlightedNotes.filter(n=>n&&typeof n.word==='string'&&typeof n.note==='string').map(n=>({word:n.word,note:n.note})):[],cards:Object.fromEntries(Object.entries(c.cards || {}).filter(([k,v])=>typeof v === 'string'))}));
}
function parseSubtitles(source) {
 const lines = source.replace(/\r/g,'').replace(/^\uFEFF/,'').split('\n'), cues=[];
 for (let i=0;i<lines.length;i++) {
  const match = lines[i].match(/^(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\s*-->\s*(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)/);
  if (match) { const text=[]; while(i+1<lines.length && lines[i+1].trim()) text.push(lines[++i]); cues.push({start:subtitleTime(match[1]),end:subtitleTime(match[2]),text:text.join('\n').replace(/<[^>]*>/g,'')}); continue; }
  const timed=lines[i].replace(/\*\*(\d{1,3}:\d{2}(?::\d{2})?)\*\*/g,'$1').match(/^\s*(?:#{1,6}\s+)?\[?(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\]?(?:\s+(.*))?\s*$/);
  if(timed)cues.push({start:subtitleTime(timed[1]),end:0,text:timed[2] || ''});
  else if(cues.length)cues[cues.length-1].text+='\n'+lines[i];
 }
 cues.sort((a,b)=>a.start-b.start);
 cues.forEach((c,i)=>{if(!c.end)c.end=cues[i+1]?.start || c.start+5;});
 const result=validateCues(cues);
 if(!result.length){if(!source.trim())throw Error('文件内容为空。');return [{start:0,end:1,text:source,untimed:true,cards:{}}];}
 return result;
}
function setStudyView(text) {
 element('timeline').hidden=text; element('transcript').hidden=!text;
 element('view-text').setAttribute('aria-pressed',String(text));element('view-timeline').setAttribute('aria-pressed',String(!text));
 if(!text)renderMarks();
}
function renderTranscript() {
 const host=element('transcript');host.replaceChildren();
 if(!transcriptCues.length){host.textContent='导入带时间戳的字幕后，点击文字播放对应片段。';return;}
 for(const cue of transcriptCues){const button=document.createElement('div');button.className='transcript-cue';const time=document.createElement('small');time.textContent=cue.untimed?'无时间轴':formatTime(cue.start);const text=document.createElement('div');renderStudyMarkdown(text,cue,()=>saveMarks());button.append(time,text);button.addEventListener('click',()=>{if(cue.untimed || studySelectionActive() || !ready)return;if(cue.start>audio.duration){element('subtitle-status').textContent='字幕时间超出材料长度，请检查是否对应同一视频。';return;}seek(cue.start);audio.play().catch(()=>announce('请点击播放继续。',true));});host.append(button);}
 highlightTranscript();
}
function highlightTranscript(){element('transcript').querySelectorAll('.transcript-cue').forEach((button,i)=>{const c=transcriptCues[i];button.classList.toggle('current-cue',!c.untimed&&audio.currentTime>=c.start&&audio.currentTime<c.end);});}
element('view-text').addEventListener('click',()=>setStudyView(true));element('view-timeline').addEventListener('click',()=>setStudyView(false));
element('import-text').addEventListener('click',()=>{if(!ready){element('subtitle-status').textContent='请先导入对应的音频或视频。';return;}element('subtitle-file').click();});
element('subtitle-file').addEventListener('change',async event=>{const file=event.target.files[0];event.target.value='';if(!file)return;const key=storageKey;try{if(file.size>5*1024*1024)throw Error('字幕文件请小于 5 MB。');const cues=parseSubtitles(await file.text());if(key!==storageKey||!ready)return;transcriptCues=cues;saveMarks();renderTranscript();setStudyView(true);element('subtitle-status').textContent='';}catch(error){element('subtitle-status').textContent=error.message;}});
audio.addEventListener('timeupdate',highlightTranscript);

installStudyTools({toolbar:document.querySelector('.playback-info'),tabs:document.querySelector('.study-tabs'),cues:()=>transcriptCues,changed:()=>{saveMarks();renderTranscript();},locate:(ci,wi)=>{setStudyView(true);const row=element('transcript').querySelectorAll('.transcript-cue')[ci];const target=row?.querySelectorAll('.word-card')[wi]||row;target?.scrollIntoView({behavior:'smooth',block:'center'});target?.querySelector('button')?.focus({preventScroll:true});}});

installMarkdownSync({tabs:document.querySelector('.study-tabs'),key:()=>storageKey,status:message=>element('subtitle-status').textContent=message,cues:()=>transcriptCues,apply:value=>{transcriptCues=value;saveMarks();renderTranscript();setStudyView(true);}});

function nearestSubtitleIndex(cues, time) {
 let best=-1, distance=Infinity;
 cues.forEach((cue,index)=>{if(cue.untimed)return;const delta=Math.abs(cue.start-time);if(delta<distance){best=index;distance=delta;}});
 return best;
}
element('locate-subtitle').addEventListener('click',()=>{
 const now=audio.currentTime || 0;
 const activeIndex=mainStudyDesktop ? transcriptCues.findIndex(c=>!c.untimed && c.start<=now && now<c.end) : -1;
 const index=activeIndex>=0 ? activeIndex : nearestSubtitleIndex(transcriptCues,now);
 if(index<0){announce('请先导入带时间点的字幕。',true);return;}
 setStudyView(true);
 const row=element('transcript').querySelectorAll('.transcript-cue')[index];
 row?.scrollIntoView({behavior:'smooth',block:'center'});
 row?.classList.remove('located-cue');
 requestAnimationFrame(()=>row?.classList.add('located-cue'));
});

if(mainStudyDesktop){
 element('import').textContent='导入材料';
 element('view-text').textContent='字幕';
 element('view-text').addEventListener('click',()=>element('view-text').blur());
 const help=document.createElement('p');
 help.textContent='Enter 定位字幕 · 选中文字后按 H 高亮并写笔记 · 笔记中 Enter 完成，Shift + Enter 换行';
 element('shortcut-fields').before(help);
 const markerEditor=element('note-text');
 markerEditor.style.resize='none';
 markerEditor.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229){
   event.preventDefault();event.stopPropagation();element('note-save').click();
  }
 });
 document.addEventListener('keydown',event=>{
  if(event.isComposing||event.keyCode===229||event.altKey||event.metaKey||event.shiftKey||
     document.querySelector('dialog[open],#menu[open]')||event.target.closest('textarea,input:not([type=range]),select,[contenteditable],summary,[role=menu]'))return;
  if(!event.ctrlKey&&event.key.toLowerCase()==='h'){
   const selection=getSelection();
   if(!selection.rangeCount||selection.isCollapsed)return;
   let node=selection.getRangeAt(0).startContainer;
   while(node&&!selectionHandlers.has(node))node=node.parentNode;
   if(node&&selectionHandlers.get(node)(true)){event.preventDefault();event.stopImmediatePropagation();}
  }else if(!event.ctrlKey&&event.key==='Enter'&&document.fullscreenElement!==videoStage&&
           !event.target.closest('.word-card,.range-band,#notes-page,#note-detail-window,.topbar button:not(#view-text):focus-visible')&&ready){
   event.preventDefault();event.stopImmediatePropagation();
   if(!event.repeat)element('locate-subtitle').click();
  }
 },true);
}
