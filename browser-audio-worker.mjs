import {createFile} from './vendor/mp4box/dist/mp4box.all.mjs';
let file, samples, scale, makeDecoder;
async function init(input) {
 file=input;
 const mp4=createFile(false);let info, failure;
 mp4.onReady=value=>info=value;mp4.onError=e=>failure=String(e);
 let offset=0;
 while(!info && offset<file.size){
  const data=await file.slice(offset,Math.min(offset+262144,file.size)).arrayBuffer();data.fileStart=offset;
  const next=mp4.appendBuffer(data);
  if(failure)throw Error(failure);
  offset=next>offset?next:offset+data.byteLength;
 }
 const track=info?.audioTracks?.[0];
 if(!track || !/^(ac-3|ec-3)/.test(track.codec)){postMessage({type:'native'});return;}
 samples=mp4.getTrackSamplesInfo(track.id);scale=track.timescale;
 if(!samples?.length)throw Error('暂不支持此分段 MP4 音轨');
 // Apply MP4 edit-list offset where present.
 const edits=mp4.getTrackById(track.id)?.edts?.elst?.entries || [];
 let shift=0;
 for(const edit of edits){if(edit.media_time===-1)shift+=edit.segment_duration/info.timescale;else {shift-=edit.media_time/scale;break;}}
 samples=samples.map(s=>({...s,time:s.cts/scale+shift}));
 ({decoder:makeDecoder}=await import('./vendor/decode-eac3/decode-eac3.js'));
 postMessage({type:'ready'});
}
async function decode(time,id){
 let lo=0,hi=samples.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(samples[mid].time<=time)lo=mid+1;else hi=mid;}
 let first=Math.max(0,lo-1),last=first;
 while(last<samples.length && samples[last].time<time+4)last++;
 if(last===first){postMessage({type:'empty',id});return;}
 // Include one preceding frame to warm up the decoder after a seek.
 const warm=Math.max(0,first-1),dec=await makeDecoder();
 const chunks=[];let length=0,rate=0,channelCount=0;
 try{
  for(let i=warm;i<last;i++){
   const s=samples[i];const bytes=new Uint8Array(await file.slice(s.offset,s.offset+s.size).arrayBuffer());
   const out=dec.decode(bytes);
   if(i<first || !out?.channelData?.[0]?.length)continue;
   chunks.push(out.channelData);length+=out.channelData[0].length;rate=out.sampleRate;channelCount=out.channelData.length;
  }
  if(!length || dec.errors)throw Error('音轨解码失败');
 }finally{dec.free();}
 const channels=Array.from({length:channelCount},()=>new Float32Array(length));let pos=0;
 for(const chunk of chunks){chunk.forEach((c,i)=>channels[i].set(c,pos));pos+=chunk[0].length;}
 postMessage({type:'pcm',id,start:samples[first].time,rate,channels},channels.map(c=>c.buffer));
}
let queue=Promise.resolve();
onmessage=({data})=>{queue=queue.then(()=>data.type==='init'?init(data.file):decode(data.time,data.id)).catch(error=>postMessage({type:'error',message:error.message,id:data.id}));};
