import fs from 'node:fs';
import assert from 'node:assert/strict';
globalThis.onmessage=null;let resolve,reject;
globalThis.postMessage=d=>d.type==='error'?reject(Error(d.message)):resolve(d);
await import('./browser-audio-worker.mjs');
function request(data){return new Promise((yes,no)=>{resolve=yes;reject=no;onmessage({data});});}
function localFile(path){const fd=fs.openSync(path,'r');return {size:fs.fstatSync(fd).size,slice(a,b){return {async arrayBuffer(){const data=Buffer.alloc(b-a);const n=fs.readSync(fd,data,0,data.length,a);return data.buffer.slice(data.byteOffset,data.byteOffset+n);}}},close(){fs.closeSync(fd);}};}
const native=localFile('../Cardcaptor Sakura 18-web-aac.mp4');assert.equal((await request({type:'init',file:native})).type,'native');native.close();
const file=localFile('D:/@电影/魔卡少女樱/Cardcaptor Sakura 18 [BD 960x720]-muxed.mp4');assert.equal((await request({type:'init',file})).type,'ready');
for(const time of [60,600,30]){
 const began=performance.now(),data=await request({type:'decode',time,id:1});assert.equal(data.type,'pcm');assert(Math.abs(data.start-time)<.05);assert(data.channels[0].length>data.rate*3);
 let energy=0;for(const c of data.channels)for(const v of c){assert(Number.isFinite(v));energy+=v*v;}assert(energy>0);
 console.log({time,rate:data.rate,channels:data.channels.length,seconds:data.channels[0].length/data.rate,decodeMs:Math.round(performance.now()-began)});
}
file.close();console.log('PASS');
