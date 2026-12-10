/* Native video remains the clock. Only AC-3/E-AC-3 audio uses local WASM. */
const browserAudio = (() => {
 let worker, context, gain, active=false, generation=0, pending=false, end=0;
 let sources=[], previousMuted=false, pcmCache=null, buffering=false;
 function stop(){for(const s of sources){try{s.stop();}catch{}}sources=[];end=0;generation++;pending=false;}
 function tick(){
  if(!active || !context || audio.paused || audio.seeking || audio.ended || buffering || context.state!=='running')return;
  gain.gain.value=previousMuted ? 0 : audio.volume;
  if(end<audio.currentTime+.1 && end>0){stop();}
  if(!pending && end<audio.currentTime+5){
   pending=true;worker.postMessage({type:'decode',time:Math.max(end,audio.currentTime),id:generation});
  }
 }
 function playPCM(data){
  if(data.id!==generation)return;
  pending=false;
  if(audio.paused || audio.seeking || context.state!=='running'){pcmCache=data;return;}
  const buffer=context.createBuffer(data.channels.length,data.channels[0].length,data.rate);
  data.channels.forEach((c,i)=>buffer.copyToChannel(c,i));
  const start=Math.max(data.start,audio.currentTime,end),offset=start-data.start;
  if(offset>=buffer.duration)return;
  const source=context.createBufferSource();source.buffer=buffer;source.playbackRate.value=audio.playbackRate;source.connect(gain);
  source.start(context.currentTime+Math.max(0,(start-audio.currentTime)/audio.playbackRate),offset);
  sources.push(source);source.onended=()=>{sources=sources.filter(s=>s!==source);};
  end=data.start+buffer.duration;tick();
 }
 async function resume(){if(!active)return;await context.resume();if(pcmCache){const data=pcmCache;pcmCache=null;data.id=generation;playPCM(data);}tick();}
 audio.addEventListener('waiting',()=>{buffering=true;});
 audio.addEventListener('playing',()=>{buffering=false;});
 for(const name of ['pause','seeking','ratechange','waiting'])audio.addEventListener(name,()=>{stop();pcmCache=null;});
 for(const name of ['playing','seeked','ratechange'])audio.addEventListener(name,()=>resume().catch(()=>{}));
 // Resume Web Audio in the user's activation, including keyboard playback.
 for(const name of ['pointerdown','keydown'])document.addEventListener(name,()=>{if(worker){context ||= new AudioContext();context.resume().catch(()=>{});}},{capture:true});
 setInterval(tick,100);
 return {open(file){
  worker?.terminate();stop();pcmCache=null;
  if(active)audio.muted=previousMuted;
  active=false;buffering=false;
  if(!/\.(mp4|m4v|mov)$/i.test(file.name))return;
  worker=new Worker('browser-audio-worker.mjs',{type:'module'});
  const current=worker;
  worker.onmessage=({data})=>{
   if(current!==worker)return;
   if(data.type==='native'){worker.terminate();worker=null;return;}
   if(data.type==='ready'){
    context ||= new AudioContext();if(!gain){gain=context.createGain();gain.connect(context.destination);}
    previousMuted=audio.muted;audio.muted=true;active=true;
    resume().catch(()=>{});
   }else if(data.type==='pcm')playPCM(data);
   else if(data.type==='empty')pending=false;
   else if(data.type==='error'){stop();worker.terminate();worker=null;if(active)audio.muted=previousMuted;active=false;libraryWarning('网页音轨解码失败：'+data.message);}
  };
  worker.onerror=()=>{stop();worker.terminate();worker=null;if(active)audio.muted=previousMuted;active=false;libraryWarning('网页解码器未能加载。请用本机启动入口或 HTTPS 网页打开。');};
  worker.postMessage({type:'init',file});
 }};
})();
