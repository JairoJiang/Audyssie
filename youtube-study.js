"use strict";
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

const $=id=>document.getElementById(id);let player,id='',cues=[],duration=0,active=-1;
let youtubeMarks=[];
function time(t){return `${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;}
function save(){if(!id)return;try{localStorage.setItem('my-listening:youtube:'+id,JSON.stringify({cues,marks:youtubeMarks,position:player?.getCurrentTime?.()||0}));}catch{$('status').textContent='无法保存字幕，请保留原字幕文件。';}}
function jump(t){if(!player?.seekTo)return;player.seekTo(t,true);player.playVideo();}
function render(){ $('text').replaceChildren();if(!cues.length)$('text').textContent='导入 SRT、VTT 或带时间戳的 TXT，点击字幕播放对应句子。';for(const c of cues){const b=document.createElement('div');b.className='cue';const stamp=document.createElement('small');stamp.textContent=c.untimed?'无时间轴':time(c.start);const words=document.createElement('div');renderStudyMarkdown(words,c,save);b.append(stamp,words);b.onclick=()=>{if(!c.untimed&&!studySelectionActive())jump(c.start);};$('text').append(b);}active=-1;}
function parseVideoLink(){const u=new URL($('url').value);if(!/^https?:$/.test(u.protocol)||!['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(u.hostname))throw Error();const next=u.hostname==='youtu.be'?u.pathname.slice(1):u.searchParams.get('v')||u.pathname.split('/')[2];if(!/^[\w-]{11}$/.test(next))throw Error();return {u,next};}
function openVideo(){try{const {u,next}=parseVideoLink();save();id=next;cues=[];youtubeMarks=[];let position=0;try{const saved=JSON.parse(localStorage.getItem('my-listening:youtube:'+id)||'null');cues=validateCues(saved?.cues);youtubeMarks=Array.isArray(saved?.marks)?[...new Set(saved.marks.filter(t=>Number.isFinite(t)&&t>=0))].sort((a,b)=>a-b):[];position=Number.isFinite(saved?.position)?saved.position:0;}catch{}duration=0;$('timeline').replaceChildren();render();player.cueVideoById({videoId:id,startSeconds:position});rememberVideo(id,u.href);$('status').textContent='';$('menu').open=false;}catch{$('status').textContent='请输入有效的 YouTube 视频链接。';}}
window.onYouTubeIframeAPIReady=()=>{player=new YT.Player('player',{width:'100%',height:'390',playerVars:{playsinline:1,origin:location.origin},events:{onReady:openVideo,onError:event=>{$('status').textContent=`YouTube 播放失败（${event.data}），视频可能限制嵌入或当前网络不可用。`;},onStateChange:()=>save()}});};
$('open').onclick=()=>{if(player?.cueVideoById)openVideo();else $('status').textContent='YouTube 播放器尚未加载，请检查网络。';};
$('text-mode').onclick=()=>{$('text').hidden=false;$('timeline').hidden=true;};$('time-mode').onclick=()=>{$('text').hidden=true;$('timeline').hidden=false;};
$('import').onclick=()=>{if(id)$('file').click();};$('file').onchange=async e=>{const file=e.target.files[0],current=id;e.target.value='';if(!file)return;try{if(file.size>5*1024*1024)throw Error('字幕文件过大。');const result=parseSubtitles(await file.text());if(id!==current)return;cues=result;save();render();$('status').textContent='';}catch(error){$('status').textContent=error.message;}};
setInterval(()=>{if(!player?.getDuration)return;const d=player.getDuration();if(d&&d!==duration){duration=d;$('timeline').replaceChildren();for(let start=0;start<d;start+=120){const row=document.createElement('div');row.className='row';const label=document.createElement('div');label.textContent=`${time(start)} – ${time(Math.min(start+120,d))}`;const slider=document.createElement('input');slider.type='range';slider.min=start;slider.max=Math.min(start+120,d);slider.step=.01;slider.value=start;slider.setAttribute('aria-label',label.textContent);slider.onchange=()=>jump(Number(slider.value));row.append(label,slider);$('timeline').append(row);}}const t=player.getCurrentTime();const next=cues.findIndex(c=>!c.untimed&&t>=c.start&&t<c.end);if(next!==active){$('text').querySelectorAll('.cue').forEach((b,i)=>b.classList.toggle('active',i===next));active=next;}},300);
setInterval(save,3000);window.addEventListener('pagehide',save);
if(location.protocol==='file:')$('status').textContent='YouTube 页面请通过本地 HTTP 预览或 GitHub Pages 打开。';
const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';script.onerror=()=>{$('status').textContent='无法连接 YouTube，请检查网络。';};document.head.append(script);

installStudyTools({toolbar:document.querySelector('.playback-info'),tabs:document.querySelector('nav'),cues:()=>cues,changed:()=>{save();render();},locate:(ci,wi)=>{$('text-mode').click();const row=$('text').querySelectorAll('.cue')[ci];const target=row?.querySelectorAll('.word-card')[wi]||row;target?.scrollIntoView({behavior:'smooth',block:'center'});target?.querySelector('button')?.focus({preventScroll:true});}});

installMarkdownSync({tabs:document.querySelector('nav'),key:()=>id,status:message=>$('status').textContent=message,cues:()=>cues,apply:value=>{cues=value;save();render();$('text-mode').click();}});

const suppliedLink=new URLSearchParams(location.search).get('video');if(suppliedLink)$('url').value=suppliedLink;
$('download-video').onclick=async()=>{
 if(!id){$('status').textContent='请先载入视频。';return;}
 if(location.origin!=='http://127.0.0.1:8765'){window.open('http://127.0.0.1:8765/youtube-study.html?video='+encodeURIComponent('https://www.youtube.com/watch?v='+id),'_blank','noopener');$('status').textContent='请先运行本机“启动 Audyssie.cmd”，再在本机页面点击下载。';return;}
 const button=$('download-video');button.disabled=true;
 try{const response=await fetch('/api/download',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});const job=await response.json();if(!response.ok)throw Error(job.error);$('status').textContent='正在下载并合并音视频…';
 const poll=async()=>{try{const r=await fetch('/api/job?id='+encodeURIComponent(job.id));const result=await r.json();if(result.state==='running'){setTimeout(poll,1500);return;}button.disabled=false;$('status').textContent=result.state==='done'?'已保存到本机 Audyssie-downloads 文件夹，可在本地材料中导入。':result.error;}catch{button.disabled=false;$('status').textContent='本机服务连接中断，请检查终端。';}};poll();
 }catch(error){button.disabled=false;$('status').textContent=error.message;}
};

for(const [button,text] of [['text-mode',true],['time-mode',false]])$(button).addEventListener('click',()=>{
 $('text-mode').setAttribute('aria-pressed',String(text));$('time-mode').setAttribute('aria-pressed',String(!text));
});
$('youtube-play').onclick=()=>{if(!player?.getPlayerState)return;if(player.getPlayerState()===1)player.pauseVideo();else player.playVideo();};
$('youtube-speed').onchange=()=>player?.setPlaybackRate?.(Number($('youtube-speed').value));
$('youtube-locate-text').onclick=()=>{
 const now=player?.getCurrentTime?.()||0;let best=-1,distance=Infinity;
 cues.forEach((cue,i)=>{const delta=Math.abs(cue.start-now);if(!cue.untimed&&delta<distance){distance=delta;best=i;}});
 if(document.documentElement.classList.contains('study-expanded')){
  const current=cues.findIndex(c=>!c.untimed && c.start<=now && now<c.end);
  if(current>=0)best=current;
 }
 if(best<0){$('status').textContent='请先导入带时间点的字幕。';return;}
 $('text-mode').click();const row=$('text').children[best];
 row?.scrollIntoView({behavior:'smooth',block:'center'});
 row?.classList.remove('located-cue');
 requestAnimationFrame(()=>row?.classList.add('located-cue'));
};
$('youtube-locate-time').onclick=()=>{$('time-mode').click();const index=Math.floor((player?.getCurrentTime?.()||0)/120);const rows=$('timeline').children;rows[Math.min(index,rows.length-1)]?.scrollIntoView({behavior:'smooth',block:'center'});};
setInterval(()=>{
 if(!player?.getCurrentTime)return;
 const current=player.getCurrentTime()||0;
 $('youtube-time').textContent=time(current)+' / '+time(player.getDuration()||0);
 const playing=player.getPlayerState()===1;$('youtube-play-shape').setAttribute('d',playing?'M7 6h6v20H7zM19 6h6v20h-6z':'M9 6 30 16 9 26z');$('youtube-play').setAttribute('aria-label',playing?'暂停':'播放');
 const title=player.getVideoData?.()?.title;if(title)document.title=title+' · Audyssie';
 const rate=player.getPlaybackRate?.();if(rate)$('youtube-speed').value=String(rate);
 for(const slider of $('timeline').querySelectorAll('input'))if(document.activeElement!==slider)slider.value=Math.max(Number(slider.min),Math.min(Number(slider.max),current));
},300);

function renderYoutubeCars(){
 document.querySelectorAll('.youtube-car').forEach(el=>el.remove());
 for(const t of youtubeMarks){
  const row=$('timeline').children[Math.min(Math.floor(t/120),$('timeline').children.length-1)];if(!row)continue;
  const range=row.querySelector('input'),car=document.createElement('button');car.className='youtube-car';car.textContent='🚗';car.title=time(t);car.setAttribute('aria-label','跳转到 '+time(t));
  car.style.left=`calc(12px + (100% - 24px) * ${(t-Number(range.min))/(Number(range.max)-Number(range.min))})`;car.onclick=()=>jump(t);row.append(car);
 }
}
function jumpYoutubeMark(direction,count){const t=player?.getCurrentTime?.()||0;const candidates=youtubeMarks.filter(m=>direction<0?m<t-.1:m>t+.1);if(direction<0)candidates.reverse();if(candidates.length)jump(candidates[Math.min(count-1,candidates.length-1)]);}
for(const [key,direction,count] of [['previous',-1,1],['quick-previous',-1,2],['next',1,1],['quick-next',1,2]])$('youtube-'+key).onclick=()=>jumpYoutubeMark(direction,count);
$('youtube-add').onclick=()=>{if(!duration)return;const t=Math.round(player.getCurrentTime()*100)/100;if(!youtubeMarks.includes(t))youtubeMarks.push(t);youtubeMarks.sort((a,b)=>a-b);save();renderYoutubeCars();};
$('youtube-delete-mark').onclick=()=>{const t=player.getCurrentTime();const previous=youtubeMarks.filter(m=>m<=t+.1).pop();youtubeMarks=youtubeMarks.filter(m=>m!==previous);save();renderYoutubeCars();};
$('youtube-overall').oninput=()=>{if(duration)jump(Number($('youtube-overall').value));};
let renderedMarkSignature='';
setInterval(()=>{
 const d=player?.getDuration?.()||0,t=player?.getCurrentTime?.()||0;
 for(const button of document.querySelectorAll('.transport button'))button.disabled=!d;
 const bar=$('youtube-overall');bar.disabled=!d;bar.max=d;if(document.activeElement!==bar)bar.value=t;bar.style.setProperty('--played',`${d?t/d*100:0}%`);
 const signature=id+':'+duration+':'+youtubeMarks.join(',');if(signature!==renderedMarkSignature){renderedMarkSignature=signature;renderYoutubeCars();}
},300);

const linkKey='audyssie:youtube-links:v1';
let links=[];
try {
 const records=JSON.parse(localStorage.getItem(linkKey)||'[]');
 if(Array.isArray(records))links=records.filter(r=>r && /^[\w-]{11}$/.test(r.id));
 for(const key of Object.keys(localStorage)){
  const old=key.match(/^my-listening:youtube:([\w-]{11})$/);
  if(old&&!links.some(r=>r.id===old[1]))links.push({id:old[1],url:'https://www.youtube.com/watch?v='+old[1]});
 }
} catch {}
if(!suppliedLink && links.length)$('url').value=links[0].url;
function rememberVideo(video,url,name){
 const previous=links.find(r=>r.id===video);
 links=[{id:video,url,name:name??previous?.name??'',saved:name!==undefined||!!previous?.saved},...links.filter(r=>r.id!==video)];
 try{localStorage.setItem(linkKey,JSON.stringify(links));}
 catch{$('status').textContent='链接未能保存到浏览器。';return false;}
 return true;
}
function renderLinks(){
 const panel=$('full-video-url');
 panel.replaceChildren();
 const line=document.createElement('div');
 line.textContent=$('url').value;
 panel.append(line);
 function button(label,action){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;return b;
 }
 function rename(video,url){
  const name=prompt('备注视频名称',links.find(r=>r.id===video)?.name||'');
  if(name===null)return;
  if(rememberVideo(video,url,name.trim())){renderLinks();$('url').focus();}
 }
 panel.append(button('保存当前链接',()=>{
  try{const {next,u}=parseVideoLink();rename(next,u.href);}
  catch{$('status').textContent='请输入有效的 YouTube 视频链接。';}
 }));
 for(const saved of [true,false]){
  const items=links.filter(r=>!!r.saved===saved);
  if(!items.length)continue;
  const title=document.createElement('strong');title.textContent=saved?'已保存':'最近打开';panel.append(title);
  for(const r of items){
   const row=document.createElement('div');row.className='link-row';
   const choose=button(r.name||r.url,()=>{$('url').value=r.url;$('open').click();$('open').focus();});
   choose.title=r.url;
   row.append(choose,button('备注',()=>rename(r.id,r.url)));panel.append(row);
  }
 }
}
function showFullVideoUrl(){ renderLinks(); }
$('url').addEventListener('focus',showFullVideoUrl);
$('url').addEventListener('input',showFullVideoUrl);
$('url').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();$('open').click();$('url').blur();}else if(event.key==='Escape')$('url').blur();});
showFullVideoUrl();
