"use strict";
function subtitleTime(value) { return value.replace(',', '.').split(':').reduce((sum, part) => sum * 60 + Number(part), 0); }
function validateCues(value) {
 if (!Array.isArray(value)) return [];
 return value.filter(c => c && Number.isFinite(c.start) && c.start >= 0 && Number.isFinite(c.end) && c.end > c.start && typeof c.text === 'string').map(c => ({start:c.start,end:c.end,text:c.text,unhighlightedNotes:Array.isArray(c.unhighlightedNotes)?c.unhighlightedNotes.filter(n=>n&&typeof n.word==='string'&&typeof n.note==='string').map(n=>({word:n.word,note:n.note})):[],cards:Object.fromEntries(Object.entries(c.cards || {}).filter(([k,v])=>typeof v === 'string'))}));
}
function parseSubtitles(source) {
 const lines = source.replace(/\r/g,'').replace(/^\uFEFF/,'').split('\n'), cues=[];
 for (let i=0;i<lines.length;i++) {
  const match = lines[i].match(/^(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\s*-->\s*(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)/);
  if (match) { const text=[]; while(i+1<lines.length && lines[i+1].trim()) text.push(lines[++i]); cues.push({start:subtitleTime(match[1]),end:subtitleTime(match[2]),text:text.join('\n').replace(/<[^>]*>/g,'')}); continue; }
  const timed=lines[i].match(/^\s*(?:#{1,6}\s+)?\[?(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\]?(?:\s+(.*))?\s*$/);
  if(timed)cues.push({start:subtitleTime(timed[1]),end:0,text:timed[2] || ''});
  else if(cues.length)cues[cues.length-1].text+='\n'+lines[i];
 }
 cues.sort((a,b)=>a.start-b.start);
 cues.forEach((c,i)=>{if(!c.end)c.end=cues[i+1]?.start || c.start+5;});
 const result=validateCues(cues);
 if(!result.length)throw Error('未找到时间戳。请导入 SRT、VTT、MD，或以 0:03 标记段落时间的文本。');
 return result;
}

const $=id=>document.getElementById(id);let player,id='',cues=[],duration=0,active=-1;
function time(t){return `${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;}
function save(){if(!id)return;try{localStorage.setItem('my-listening:youtube:'+id,JSON.stringify({cues,position:player?.getCurrentTime?.()||0}));}catch{$('status').textContent='无法保存字幕，请保留原字幕文件。';}}
function jump(t){if(!player?.seekTo)return;player.seekTo(t,true);player.playVideo();}
function render(){ $('text').replaceChildren();if(!cues.length)$('text').textContent='导入 SRT、VTT 或带时间戳的 TXT，点击字幕播放对应句子。';for(const c of cues){const b=document.createElement('div');b.className='cue';const stamp=document.createElement('small');stamp.textContent=time(c.start);const words=document.createElement('div');renderStudyMarkdown(words,c,save);b.append(stamp,words);b.onclick=()=>{if(!studySelectionActive())jump(c.start);};$('text').append(b);}active=-1;}
function openVideo(){try{const u=new URL($('url').value);if(!['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(u.hostname))throw Error();const next=u.hostname==='youtu.be'?u.pathname.slice(1):u.searchParams.get('v')||u.pathname.split('/')[2];if(!/^[\w-]{11}$/.test(next))throw Error();save();id=next;cues=[];let position=0;try{const saved=JSON.parse(localStorage.getItem('my-listening:youtube:'+id)||'null');cues=validateCues(saved?.cues);position=Number.isFinite(saved?.position)?saved.position:0;}catch{}duration=0;$('timeline').replaceChildren();render();player.cueVideoById({videoId:id,startSeconds:position});$('status').textContent='';}catch{$('status').textContent='请输入有效的 YouTube 视频链接。';}}
window.onYouTubeIframeAPIReady=()=>{player=new YT.Player('player',{width:'100%',height:'390',playerVars:{playsinline:1,origin:location.origin},events:{onReady:openVideo,onError:event=>{$('status').textContent=`YouTube 播放失败（${event.data}），视频可能限制嵌入或当前网络不可用。`;},onStateChange:()=>save()}});};
$('open').onclick=()=>{if(player?.cueVideoById)openVideo();else $('status').textContent='YouTube 播放器尚未加载，请检查网络。';};
$('text-mode').onclick=()=>{$('text').hidden=false;$('timeline').hidden=true;};$('time-mode').onclick=()=>{$('text').hidden=true;$('timeline').hidden=false;};
$('import').onclick=()=>{if(id)$('file').click();};$('file').onchange=async e=>{const file=e.target.files[0],current=id;e.target.value='';if(!file)return;try{if(file.size>5*1024*1024)throw Error('字幕文件过大。');const result=parseSubtitles(await file.text());if(id!==current)return;cues=result;save();render();$('status').textContent='';}catch(error){$('status').textContent=error.message;}};
setInterval(()=>{if(!player?.getDuration)return;const d=player.getDuration();if(d&&d!==duration){duration=d;$('timeline').replaceChildren();for(let start=0;start<d;start+=60){const row=document.createElement('div');row.className='row';const label=document.createElement('div');label.textContent=`${time(start)} – ${time(Math.min(start+60,d))}`;const slider=document.createElement('input');slider.type='range';slider.min=start;slider.max=Math.min(start+60,d);slider.step=.01;slider.value=start;slider.setAttribute('aria-label',label.textContent);slider.onchange=()=>jump(Number(slider.value));row.append(label,slider);$('timeline').append(row);}}const t=player.getCurrentTime();const next=cues.findIndex(c=>t>=c.start&&t<c.end);if(next!==active){$('text').querySelectorAll('.cue').forEach((b,i)=>b.classList.toggle('active',i===next));active=next;}},300);
setInterval(save,3000);window.addEventListener('pagehide',save);
if(location.protocol==='file:')$('status').textContent='YouTube 页面请通过本地 HTTP 预览或 GitHub Pages 打开。';
const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';script.onerror=()=>{$('status').textContent='无法连接 YouTube，请检查网络。';};document.head.append(script);

installStudyTools({toolbar:document.querySelector('nav'),tabs:document.querySelector('nav'),cues:()=>cues,changed:()=>{save();render();},locate:(ci,wi)=>{$('text-mode').click();const row=$('text').querySelectorAll('.cue')[ci];const target=row?.querySelectorAll('.word-card')[wi]||row;target?.scrollIntoView({behavior:'smooth',block:'center'});target?.querySelector('button')?.focus({preventScroll:true});}});

installMarkdownSync({tabs:document.querySelector('nav'),key:()=>id,status:message=>$('status').textContent=message,cues:()=>cues,apply:value=>{cues=value;save();render();$('text-mode').click();}});
