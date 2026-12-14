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
 // Only inspect the movie metadata. Skip media payloads even on large files.
 async function needsDecoder(file){
  for(let pos=0;pos+8<=file.size;){
   const header=new DataView(await file.slice(pos,pos+16).arrayBuffer());
   let size=header.getUint32(0), start=8;
   if(size===1){size=Number(header.getBigUint64(8));start=16;}
   if(!size)size=file.size-pos;
   if(size<start || pos+size>file.size)return false;
   if(header.getUint32(4)===0x6d6f6f76){
    const end=pos+size;
    for(let i=pos+start;i<end;i+=262144){
     const chunk=await file.slice(i,Math.min(i+262147,end)).arrayBuffer();
     if(/ac-3|ec-3/.test(new TextDecoder('latin1').decode(chunk)))return true;
    }
    return false;
   }
   pos+=size;
  }
  return false;
 }
 let opened=0;
 return {async open(file){
  const request=++opened;
  worker?.terminate();worker=null;stop();pcmCache=null;
  if(active)audio.muted=previousMuted;
  active=false;buffering=false;
  if(!/\.(mp4|m4v|mov)$/i.test(file.name))return;
  try {
   if(!await needsDecoder(file) || request!==opened)return;
   worker=new Worker('browser-audio-worker.mjs',{type:'module'});
  } catch(error) {
   if(request===opened)libraryWarning('无法读取兼容音轨：'+error.message);
   return;
  }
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
  worker.onerror=()=>{if(current!==worker)return;stop();worker.terminate();worker=null;if(active)audio.muted=previousMuted;active=false;libraryWarning('AC-3 音轨解码器加载失败，请检查本机服务和 vendor 目录。');};
  worker.postMessage({type:'init',file});
 }};
})();
