// PDF originals are stored separately so editing a note never rewrites the file.
let pdfState=null,pdfModule;
async function pdfEngine(){
 const api=await (pdfModule??=import('./pdfjs/build/pdf.js'));
 api.GlobalWorkerOptions.workerSrc=new URL('./pdfjs/build/pdf.worker.js',location.href).href;
 return api;
}
async function loadPdf(bytes){
 const api=await pdfEngine();
 const task=api.getDocument({data:bytes,isEvalSupported:false,
  cMapUrl:new URL('./pdfjs/cmaps/',location.href).href,cMapPacked:true,
  standardFontDataUrl:new URL('./pdfjs/standard_fonts/',location.href).href});
 task.onPassword=update=>{
  const password=prompt('请输入 PDF 密码');
  if(password!==null)update(password);else update(new Error('已取消输入密码'));
 };
 return task.promise;
}
function pdfTransaction(stores,run){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(stores,'readwrite');
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('写入失败'));
  try{run(tx);}catch(e){tx.abort();reject(e);}
 });
}
function pdfBlob(id){
 return new Promise((resolve,reject)=>{
  const read=db.transaction('reading').objectStore('reading').get('pdf:'+id);
  read.onsuccess=()=>read.result?resolve(read.result):reject(Error('未找到 PDF 原件'));
  read.onerror=()=>reject(read.error);
 });
}
async function pdfBackup(id){
 const blob=await pdfBlob(id);
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
  reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
 });
}
function decodePdfBackup(data){
 return new Blob([Uint8Array.from(atob(data),ch=>ch.charCodeAt(0))],{type:'application/pdf'});
}
function validatePdfBackup(doc){
 if(doc.bookmarks!==undefined&&(!Array.isArray(doc.bookmarks)||doc.bookmarks.some(b=>!b||typeof b.id!=='string'||typeof b.title!=='string'||!Number.isInteger(b.page)||b.page<1||!Number.isInteger(b.depth)||b.depth<0)))throw Error('PDF 书签格式错误');
 if(typeof doc.pdfData!=='string'||!Array.isArray(doc.pdfNotes)||doc.pdfNotes.some(n=>
  !n||typeof n.id!=='string'||typeof n.word!=='string'||typeof n.note!=='string'||
  !Number.isInteger(n.page)||n.page<1||!Array.isArray(n.boxes)||!n.boxes.length||
  n.boxes.some(b=>!Array.isArray(b)||b.length!==4||!b.every(v=>Number.isFinite(v)&&v>=0&&v<=1))||
  (n.image&&!/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(n.image))))throw Error('PDF 备份不完整');
}
let preparedPdf;
async function importPdf(file){
 try{
  await storageReady;
  if(!db)throw Error('材料库暂不可用');
  const bytes=await file.arrayBuffer();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const fingerprint=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  const existing=(await library.list()).find(r=>r.isPdf&&r.fingerprint===fingerprint);
  if(existing)return await openVaultTab(existing.id);
  const pdf=await loadPdf(bytes);
  const id=newVaultId(),now=Date.now();
  const meta={id,fileId:id,isPdf:true,fingerprint,title:file.name,sourceName:file.name,
   markdown:false,language:$('language').value,importedAt:now,updatedAt:now,progress:0};
  await pdfTransaction(['reading','materials','catalog'],tx=>{
   tx.objectStore('reading').put(file.slice(0,file.size,'application/pdf'),'pdf:'+id);
   tx.objectStore('materials').add({...meta,text:'flow-pdf:'+id,pdfNotes:[],pdfPage:1});
   tx.objectStore('catalog').add(meta);
  });
  preparedPdf={id,pdf};
  await openVaultTab(id);
 }catch(e){alert('PDF 导入失败。'+e.message);}
 finally{if(preparedPdf){void preparedPdf.pdf.destroy();preparedPdf=null;}}
}
const pdfPane=document.createElement('section');pdfPane.id='pdf-pane';pdfPane.hidden=true;
$('reader').after(pdfPane);
const pdfBar=document.createElement('div');pdfBar.className='pdf-bar';
const pdfScroll=document.createElement('div');pdfScroll.className='pdf-scroll';
let pdfPage,pdfText,pdfCanvas,pdfMarks;
pdfPane.append(pdfBar,pdfScroll);
const pageField=document.createElement('input');pageField.type='number';pageField.min=1;pageField.setAttribute('aria-label','跳到 PDF 页码');
const pageTotal=document.createElement('span'),pdfInfo=document.createElement('small');
const previousPdf=toolButton('‹',()=>renderPdfPage(pdfState.page-1));
const nextPdf=toolButton('›',()=>renderPdfPage(pdfState.page+1));
previousPdf.title='上一页';nextPdf.title='下一页';
const textMode=toolButton('选词',()=>pdfMode(false)),areaMode=toolButton('区域画笔',()=>pdfMode(true));
const markPdf=toolButton('高亮 H',()=>capturePdfText());
markPdf.onmousedown=e=>e.preventDefault();
function zoomPdf(delta){
 const s=pdfState;if(!s?.ready)return;s.zoom=Math.max(.5,Math.min(3,s.zoom+delta));syncZoom();void layoutPdf(s);
}
pdfBar.append(previousPdf,pageField,pageTotal,nextPdf,textMode,areaMode,markPdf,pdfInfo);
pageField.onchange=()=>renderPdfPage(+pageField.value);
pageField.onkeydown=e=>{if(e.key==='Enter')pageField.blur();};
function leavePdf(){
 pdfScroll.querySelector('.pdf-flip')?.remove();pdfPage?.onpointercancel?.();
 if(pdfPane.classList.contains('wide-view'))toggleWide(pdfPane,false);
 zoomPopup.hidden=true;
 const s=pdfState;pdfState=null;reading=false;
 s.watch?.disconnect();clearTimeout(s.saveTimer);clearTimeout(s.resize);for(const slot of s.slots||[])releaseSlot(slot);void s.pdf?.destroy();pdfPane.hidden=true;
 document.body.classList.remove('pdf-mode','reading-mode');
 $('editor').hidden=false;pdfScroll.replaceChildren();
}
async function displayPdf(doc){
 if(document.body.classList.contains('wide-view'))void toggleWide(document.body,false);
 const s=pdfState={id:doc.id,page:doc.pdfPage||1,notes:(doc.pdfNotes||[]).filter(n=>!highlightExpired(n.deletedAt)),bookmarks:doc.bookmarks||[],zoom:1,serial:0,writing:Promise.resolve()};
 reading=true;editingSource=null;current=archivedText=$('input').value=doc.text;
 dirty=true;persist();observer?.disconnect();
 $('editor').hidden=$('reader').hidden=$('edit').hidden=$('document-outline').hidden=$('reading-tools').hidden=true;
 pdfPane.hidden=false;syncBookmarkPanel();drawBookmarks();syncZoom();document.body.classList.add('reading-mode','pdf-mode');rememberTab();
 pdfInfo.textContent='正在打开…';
 try{
  const pdf=preparedPdf?.id===doc.id?preparedPdf.pdf:await loadPdf(await (await pdfBlob(doc.id)).arrayBuffer());
  if(preparedPdf?.id===doc.id)preparedPdf=null;
  if(pdfState!==s){void pdf.destroy();return;}
  s.pdf=pdf;pageField.max=pdf.numPages;pageTotal.textContent='/ '+pdf.numPages;
  await layoutPdf(s);
 }catch(e){if(pdfState===s)pdfInfo.textContent='PDF 打开失败：'+e.message;}
}
function savePdfState(s){
 const pdfPage=s.page,pdfNotes=structuredClone(s.notes.filter(n=>!highlightExpired(n.deletedAt))),bookmarks=structuredClone(s.bookmarks);
 s.writing=s.writing.then(()=>pdfTransaction(['materials'],tx=>{
  const store=tx.objectStore('materials'),read=store.get(s.id);
  read.onsuccess=()=>{if(read.result)store.put({...read.result,pdfNotes,pdfPage,bookmarks});else tx.abort();};
 })).catch(()=>alert('PDF 笔记保存失败，请检查浏览器存储空间。'));
 return s.writing;
}
function releaseSlot(slot){
 slot.token++;slot.task?.cancel();slot.layer?.cancel();slot.task=slot.layer=slot.pending=null;
 slot.page.replaceChildren();slot.ready=false;
 if(slot.canvas)slot.canvas.width=1;
 slot.canvas=slot.text=slot.marks=null;
}
function activatePage(s,slot){
 if(pdfState!==s||!slot)return;
 const changed=s.page!==slot.num;
 s.page=slot.num;s.ready=slot.ready;
 pdfPage=slot.page;pdfCanvas=slot.canvas;pdfText=slot.text;pdfMarks=slot.marks;
 if(document.activeElement!==pageField)pageField.value=s.page;
 previousPdf.disabled=s.page===1;nextPdf.disabled=s.page===s.pdf.numPages;
 if(slot.ready){textMode.disabled=!slot.hasText;pdfMode(slot.area);}
 else pdfInfo.textContent=slot.error||'加载中…';
 if(changed){
  markBookmarkPage();
  clearTimeout(s.saveTimer);
  s.saveTimer=setTimeout(()=>{if(pdfState===s)void savePdfState(s);},300);
 }
}
async function layoutPdf(s){
 if(s!==pdfState||!s.pdf)return;
 const old=s.slots?.[s.page-1];
 const offset=old?(pdfScroll.scrollTop-old.page.offsetTop)/old.page.offsetHeight:0;
 s.watch?.disconnect();pdfPage?.onpointercancel?.();
 for(const slot of s.slots||[])releaseSlot(slot);
 pdfScroll.replaceChildren();s.slots=[];s.ready=false;
 const width=Math.min(1400,Math.max(300,pdfScroll.clientWidth-32))*s.zoom;
 s.width=pdfScroll.clientWidth;
 const frag=document.createDocumentFragment();
 for(let num=1;num<=s.pdf.numPages;num++){
  const page=document.createElement('div');page.className='pdf-page';page.dataset.page=num;
  page.style.width=width+'px';page.style.height=width*(s.ratios?.[num]||1.414)+'px';
  const slot={page,num,width,token:0,ready:false};
  s.slots.push(slot);frag.append(page);
 }
 pdfScroll.append(frag);
 s.watch=new IntersectionObserver(entries=>{
  for(const entry of entries){
   const slot=s.slots[+entry.target.dataset.page-1];
   if(pdfState!==s||slot?.page!==entry.target)continue;
   if(entry.isIntersecting)void drawSlot(s,slot);
   else if(slot.num!==s.page&&(slot.pending||slot.ready))releaseSlot(slot);
  }
 },{root:pdfScroll,rootMargin:'75% 0px'});
 for(const slot of s.slots)s.watch.observe(slot.page);
 await renderPdfPage(s.page,offset);
}
async function renderPdfPage(number,offset=0){
 const s=pdfState;if(!s?.slots?.length)return;
 pdfScroll.querySelector('.pdf-flip')?.remove();
 const slot=s.slots[Math.min(s.slots.length,Math.max(1,Math.floor(number)||1))-1];
 activatePage(s,slot);
 pdfScroll.scrollTop=slot.page.offsetTop-8;
 await drawSlot(s,slot);
 if(s!==pdfState||slot.page!==pdfPage)return;
 pdfScroll.scrollTop=slot.page.offsetTop+(offset?offset*slot.page.offsetHeight:-8);
 pageField.value=s.page;
}
function drawSlot(s,slot){
 if(slot.pending)return slot.pending;
 const token=++slot.token;
 const current=()=>pdfState===s&&slot.token===token;
 slot.pending=(async()=>{
  try{
   const page=await s.pdf.getPage(slot.num);
   if(!current())return;
   const scale=slot.width/page.getViewport({scale:1}).width;
   const viewport=page.getViewport({scale}),ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(10000000/(viewport.width*viewport.height)));
   (s.ratios??={})[slot.num]=viewport.height/slot.width;
   const container=slot.page;
   container.style.height=viewport.height+'px';container.style.setProperty('--scale-factor',scale);
   const canvas=slot.canvas=document.createElement('canvas'),text=slot.text=document.createElement('div'),marks=slot.marks=document.createElement('div');
   text.className='textLayer';marks.className='pdf-marks';container.replaceChildren(canvas,text,marks);
   canvas.width=Math.floor(viewport.width*ratio);canvas.height=Math.floor(viewport.height*ratio);
   slot.task=page.render({canvasContext:canvas.getContext('2d'),viewport,transform:[ratio,0,0,ratio,0,0]});
   await slot.task.promise;
   const content=await page.getTextContent().catch(()=>({items:[]}));
   if(!current())return;
   slot.hasText=content.items.some(t=>t.str?.trim());
   if(slot.hasText){
    const api=await pdfEngine();if(!current())return;
    slot.layer=new api.TextLayer({textContentSource:content,container:text,viewport});
    try{await slot.layer.render();}catch{slot.hasText=false;}
   }
   if(!current())return;
   slot.area=slot.area??!slot.hasText;slot.ready=true;
   container.classList.toggle('pdf-draw',slot.area);
   bindPdfPointers(s,slot);
   paintPdfNotes(slot);
   if(slot.num===s.page)activatePage(s,slot);
  }catch(e){
   if(current()){slot.error='本页加载失败：'+e.message;slot.page.textContent=slot.error;slot.pending=null;}
  }
 })();
 return slot.pending;
}
pdfScroll.addEventListener('scroll',()=>{
 const s=pdfState;if(!s?.slots?.length||s.frame)return;
 s.frame=requestAnimationFrame(()=>{
  s.frame=0;if(pdfState!==s||pdfDrag||!getSelection().isCollapsed)return;
  const point=pdfScroll.scrollTop+pdfScroll.clientHeight*.34;
  let lo=0,hi=s.slots.length-1;
  while(lo<hi){
   const mid=Math.ceil((lo+hi)/2);
   if(s.slots[mid].page.offsetTop<=point)lo=mid;else hi=mid-1;
  }
  if(pdfScroll.scrollTop+pdfScroll.clientHeight>=pdfScroll.scrollHeight-2)lo=s.slots.length-1;
  if(lo+1!==s.page){activatePage(s,s.slots[lo]);void drawSlot(s,s.slots[lo]);}
 });
});
new ResizeObserver(()=>{
 const s=pdfState;if(!s?.slots||!pdfScroll.clientWidth||s.width===pdfScroll.clientWidth)return;
 clearTimeout(s.resize);s.resize=setTimeout(()=>{if(pdfState===s&&s.width!==pdfScroll.clientWidth)void layoutPdf(s);},140);
}).observe(pdfScroll);
function pdfMode(area){
 if(!pdfState?.ready)return;
 pdfState.slots[pdfState.page-1].area=area;pdfState.area=area;pdfPage.classList.toggle('pdf-draw',area);
 textMode.setAttribute('aria-pressed',!area);areaMode.setAttribute('aria-pressed',area);
 markPdf.hidden=area;pdfInfo.textContent=area?'拖动框选图片':'选中文字后按 H';
}
function pdfBox(el,[x,y,w,h]){
 Object.assign(el.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
}
function paintPdfNotes(slot=pdfState.slots[pdfState.page-1]){
 if(!slot?.marks)return;
 const s=pdfState;slot.marks.replaceChildren();
 for(const note of s.notes.filter(n=>!n.deletedAt&&n.page===slot.num)){
  for(const box of note.boxes){
   const hit=toolButton('',()=>flipPdfNote(note,hit));
   hit.className='pdf-hit';hit.dataset.id=note.id;hit.title='单击翻牌 · 右键编辑';
   hit.setAttribute('aria-label',note.word);
   hit.oncontextmenu=e=>{e.preventDefault();editPdfNote(note);};
   pdfBox(hit,box);slot.marks.append(hit);
  }
 }
}
function flipPdfNote(note,hit){
 const prior=pdfScroll.querySelector('.pdf-flip');prior?.remove();
 if(prior?.dataset.id===note.id)return;
 const card=document.createElement('div');card.className='pdf-flip';card.dataset.id=note.id;
 const meaning=toolButton(note.note||'暂无笔记',()=>card.remove());

 card.append(meaning,toolButton('✎',()=>{card.remove();editPdfNote(note);}));
 pdfScroll.append(card);
 const b=hit.getBoundingClientRect(),r=pdfScroll.getBoundingClientRect();
 card.style.left=pdfScroll.scrollLeft+Math.max(5,Math.min(b.left-r.left,r.width-card.offsetWidth-16))+'px';
 card.style.top=pdfScroll.scrollTop+Math.max(0,(b.bottom+card.offsetHeight>r.bottom?b.top-card.offsetHeight:b.bottom)-r.top)+'px';
 setTimeout(()=>card.remove(),5000);
}
function pdfImage(note){
 const img=document.createElement('img');img.src=note.image;img.alt=note.word;img.className='pdf-thumb';return img;
}
function editPdfNote(note,fresh=false){
 const s=pdfState;
 pdfScroll.querySelector('.pdf-flip')?.remove();
 const dlg=document.createElement('dialog');dlg.className='highlight-note-editor pdf-note';
 const title=document.createElement('strong');title.textContent=note.word+' · 第 '+note.page+' 页';
 const area=document.createElement('textarea');area.value=note.note;area.placeholder='输入释义或笔记';
 const finish=toolButton('完成',async()=>{
  if(s!==pdfState)return;
  note.note=area.value.trim();if(fresh)s.notes.push(note);
  dlg.close();paintPdfNotes(s.slots[note.page-1]);await savePdfState(s);
 });
 dlg.append(title);if(note.image)dlg.append(pdfImage(note));dlg.append(area);
 if(!fresh)dlg.append(toolButton('删除高亮',()=>{

  note.deletedAt=Date.now();dlg.close();refreshPdfMarks();void savePdfState(s);
 }));
 dlg.append(toolButton('取消',()=>dlg.close()),finish);document.body.append(dlg);
 dlg.onclose=()=>dlg.remove();
 area.onkeydown=e=>{e.stopPropagation();if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();finish.click();}};
 dlg.showModal();area.focus();
}
const clampPdf=v=>Math.max(0,Math.min(1,v));
function capturePdfText(){
 if(!pdfState?.ready||pdfState.area)return;
 const sel=getSelection();
 if(!sel.rangeCount||!sel.toString().trim()||!pdfText.contains(sel.anchorNode)||!pdfText.contains(sel.focusNode)){
  pdfInfo.textContent='请先选中本页文字';return;
 }
 const word=sel.toString().trim(),r=pdfPage.getBoundingClientRect();
 const boxes=Array.from(sel.getRangeAt(0).getClientRects()).filter(b=>b.width>0&&b.height>0)
  .map(b=>[(b.left-r.left)/r.width,(b.top-r.top)/r.height,b.width/r.width,b.height/r.height].map(clampPdf));
 if(!boxes.length)return;
 sel.removeAllRanges();
 editPdfNote({id:newVaultId(),word,note:'',boxes,page:pdfState.page},true);
}
document.addEventListener('keydown',e=>{
 if(!pdfState||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.target.matches?.('input,textarea')||document.querySelector('dialog[open]'))return;
 if(e.key==='PageDown'||e.key==='PageUp'){e.preventDefault();void renderPdfPage(pdfState.page+(e.key==='PageDown'?1:-1));return;}
 if(e.key.toLowerCase()==='h'){e.preventDefault();capturePdfText();}
},true);
let pdfDrag;
function dragPoint(e){
 const r=pdfPage.getBoundingClientRect();
 return [clampPdf((e.clientX-r.left)/r.width),clampPdf((e.clientY-r.top)/r.height)];
}
function bindPdfPointers(s,slot){
 const pdfPage=slot.page;
 pdfPage.onpointerdown=e=>{
 activatePage(s,slot);
 if(!pdfState?.ready||!pdfState.area||e.button!==0||e.target.closest('button'))return;
 e.preventDefault();pdfPage.setPointerCapture(e.pointerId);
 const ghost=document.createElement('div');ghost.className='pdf-hit';pdfMarks.append(ghost);
 pdfDrag={start:dragPoint(e),ghost};
};
pdfPage.onpointermove=e=>{
 if(!pdfDrag)return;
 const [x,y]=dragPoint(e),[a,b]=pdfDrag.start;
 pdfDrag.box=[Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)];
 pdfBox(pdfDrag.ghost,pdfDrag.box);
};
pdfPage.onpointercancel=()=>{pdfDrag?.ghost.remove();pdfDrag=null;};
pdfPage.onpointerup=e=>{
 if(!pdfDrag)return;
 pdfPage.onpointermove(e);
 const box=pdfDrag.box;pdfPage.onpointercancel();
 const [x,y,w,h]=box.map((n,i)=>n*(i%2?pdfCanvas.height:pdfCanvas.width));
 if(w<4||h<4)return;
 const crop=document.createElement('canvas'),scale=Math.min(1,900/w,500/h);
 crop.width=Math.max(1,w*scale);crop.height=Math.max(1,h*scale);
 crop.getContext('2d').drawImage(pdfCanvas,x,y,w,h,0,0,crop.width,crop.height);
 editPdfNote({id:newVaultId(),word:'图片区域',image:crop.toDataURL(),page:pdfState.page,boxes:[box],note:''},true);
};
}
function appendPdfEntries(doc,container,all){
 for(const note of doc.pdfNotes.filter(n=>!highlightExpired(n.deletedAt)).sort((a,b)=>(b.deletedAt||0)-(a.deletedAt||0)||a.page-b.page||a.boxes[0][1]-b.boxes[0][1])){
  const row=document.createElement('div');row.className='dictionary-edit-row';row.dataset.material=doc.title;
  row.dataset.tags=JSON.stringify(materialTags(doc.id));
  const go=async()=>{
   dictionaryDialog.close();
   if(pdfState?.id!==doc.id)await openVaultTab(doc.id);
   if(pdfState?.id!==doc.id)return;
   await renderPdfPage(note.page);
   const hit=Array.from(pdfMarks.children).find(el=>el.dataset.id===note.id);
   hit?.scrollIntoView({block:'center',inline:'center'});
   hit?.animate([{outline:'3px solid #168467'},{outline:'3px solid transparent'}],{duration:2000});
   return pdfState.notes.find(n=>n.id===note.id);
  };
  const jump=toolButton('',go);jump.className='flow-dictionary-entry';
  const word=document.createElement('strong'),meaning=document.createElement('span'),source=document.createElement('small');
  word.textContent=note.word;meaning.textContent=note.note||'暂无释义';source.textContent=(all?doc.title+' · ':'')+'第 '+note.page+' 页';
  if(note.image){
   const image=pdfImage(note);image.tabIndex=0;image.title='点击放大';image.setAttribute('role','button');
   image.onclick=e=>{e.stopPropagation();previewPdfCrop(note);};
   image.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();image.click();}};
   word.append(image);
  }
  jump.append(word,meaning,source);
  if(note.deletedAt){
   row.classList.add('deleted-highlight');jump.title='已删除，保留 3 天';
   row.append(jump,toolButton('恢复',()=>restorePdfNote(doc.id,note.id)));
   container.append(row);continue;
  }
  row.append(jump,toolButton('✎',async()=>{const found=await go();if(found)editPdfNote(found);}));
  attachWordActions(row,{pdf:doc.id,id:note.id,word:note.word});
  container.append(row);
 }
}
function showPdfDictionary(){
 dictionaryList.replaceChildren();
 appendPdfEntries({id:pdfState.id,title:materialTitle,pdfNotes:pdfState.notes},dictionaryList,false);
 if(!dictionaryList.children.length)dictionaryList.textContent='当前 PDF 暂无高亮';
 refreshTagFilter(dictionaryFilter,dictionaryList);dictionaryDialog.showModal();
}

const pdfWide=toolButton('',()=>toggleWide(pdfPane));
const dictWide=toolButton('',()=>toggleWide(dictionaryDialog));
const mdWide=toolButton('',()=>toggleWide(document.body));
mdWide.id='markdown-wide';$('edit').after(mdWide);
const openPdfWords=toolButton('辞书',()=>dictionaryButton.click());
pdfBar.append(openPdfWords,pdfWide);dismiss.before(dictWide);
let wideOwner=null;
function setWide(el,on){
 el.classList.toggle('wide-view',on);
 const button=el===pdfPane?pdfWide:el===dictionaryDialog?dictWide:mdWide;
 button.classList.add('wide-icon');
 button.setAttribute('aria-label',on?'退出全屏':'全屏');
 button.setAttribute('aria-pressed',String(on));
 const path=on?'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6':'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6';
 button.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
}
for(const el of [document.body,pdfPane,dictionaryDialog])setWide(el,false);
async function toggleWide(el,on=!el.classList.contains('wide-view')){
 setWide(el,on);
 if(on&&!document.fullscreenElement&&document.documentElement.requestFullscreen){
  wideOwner=el;
  try{await document.documentElement.requestFullscreen();}
  catch{if(wideOwner===el)wideOwner=null;}
 }else if(!on&&wideOwner===el){
  wideOwner=null;
  if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});
 }
}
document.addEventListener('fullscreenchange',()=>{
 if(!document.fullscreenElement&&wideOwner){
  setWide(wideOwner,false);wideOwner=null;
 }
});
dictionaryDialog.addEventListener('close',()=>{if(dictionaryDialog.classList.contains('wide-view'))void toggleWide(dictionaryDialog,false);});
dictionaryDialog.addEventListener('cancel',e=>{
 if(dictionaryDialog.classList.contains('wide-view')){e.preventDefault();void toggleWide(dictionaryDialog,false);}
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&!document.fullscreenElement){
  for(const el of [pdfPane,document.body])if(el.classList.contains('wide-view'))void toggleWide(el,false);
 }
});
function previewPdfCrop(note){
 const viewer=document.createElement('dialog');viewer.className='pdf-image-preview';
 const bar=document.createElement('div');bar.className='history-heading';
 const label=document.createElement('strong');label.textContent='第 '+note.page+' 页';
 const close=toolButton('×',()=>viewer.close());close.setAttribute('aria-label','关闭图片预览');
 const img=pdfImage(note);img.onclick=()=>viewer.close();
 const description=document.createElement('div');description.textContent=note.note;
 bar.append(label,close);viewer.append(bar,img,description);
 viewer.onclick=e=>{if(e.target===viewer)viewer.close();};
 viewer.onclose=()=>viewer.remove();document.body.append(viewer);viewer.showModal();
}

// Dictionary actions use the original note IDs, including entries from other files.
const wordTools=document.createElement('div'),wordLabel=document.createElement('label');
wordTools.className='word-tools';
const wordAll=document.createElement('input');wordAll.type='checkbox';
wordLabel.append(wordAll,'全选');
const removeWords=toolButton('删除所选',()=>deleteWords(visibleWordChecks().filter(c=>c.checked)));
removeWords.disabled=true;
wordTools.append(wordLabel,removeWords);dictionaryList.before(wordTools);
let deletingWords=false;
function visibleWordChecks(){
 return [...dictionaryList.querySelectorAll('.dictionary-edit-row:not([hidden]) .word-check')];
}
function updateWordChecks(){
 const boxes=visibleWordChecks(),count=boxes.filter(c=>c.checked).length;
 wordAll.disabled=deletingWords||!boxes.length;
 wordAll.checked=!!count&&count===boxes.length;
 wordAll.indeterminate=count>0&&count<boxes.length;
 removeWords.disabled=!count||deletingWords;
 removeWords.textContent=count?'删除所选 ('+count+')':'删除所选';
}
function resetWordChecks(){
 for(const box of dictionaryList.querySelectorAll('.word-check'))box.checked=false;
 updateWordChecks();
}
wordAll.onchange=()=>{
 for(const box of visibleWordChecks())box.checked=wordAll.checked;
 updateWordChecks();
};
dictionaryDialog.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!e.target.matches('textarea,input:not([type=checkbox])')){
  e.preventDefault();wordAll.checked=true;wordAll.onchange();
 }
});
function attachWordActions(row,entry){
 const box=document.createElement('input');box.type='checkbox';box.className='word-check';
 box.setAttribute('aria-label','选择 '+entry.word);box.entry=entry;
 box.onchange=updateWordChecks;
 const del=toolButton('×',()=>deleteWords([box]));
 del.className='word-delete';del.setAttribute('aria-label','删除 '+entry.word);del.title='删除高亮和笔记';
 row.prepend(box);row.append(del);
}
function refreshPdfMarks(){
 pdfScroll.querySelector('.pdf-flip')?.remove();
 for(const slot of pdfState?.slots||[])if(slot.ready)paintPdfNotes(slot);
}
async function deleteWords(boxes){
 if(deletingWords||!boxes.length)return;
 deletingWords=true;updateWordChecks();
 const scroll=dictionaryList.scrollTop;
 const groups=new Map(),pdfGroups=new Map(),now=Date.now();
 try{
  for(const {entry} of boxes){
   const map=entry.pdf?pdfGroups:groups,id=entry.pdf||entry.key;
   if(!map.has(id))map.set(id,[]);
   map.get(id).push(entry);
  }
  for(const [key,entries] of groups){
   const prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
   const records=JSON.parse(localStorage.getItem(key)||'[]');
   const ids=new Set();
   for(const item of entries){
    if(item.lookup){
     const prev=prefs[item.lookup]||{};
     prefs[item.lookup]={...prev,removed:true,deletedAt:now,front:item.word,note:prev.note??item.note};
    }else if(item.id)ids.add(item.id);
   }
   for(const record of records)if(ids.has(record.id))record.deletedAt=now;
   if(ids.size)localStorage.setItem(key,JSON.stringify(records));
   if(entries.some(item=>item.lookup))localStorage.setItem(key+':highlights',JSON.stringify(prefs));
   if(!pdfState&&key===noteKey){
    noteRecords=records;redrawHighlightParagraphs();applyHighlightPreferences();
   }
  }
  if(pdfGroups.size){
   if(pdfState)await pdfState.writing;
   await pdfTransaction(['materials'],tx=>{
    const store=tx.objectStore('materials');
    for(const [id,entries] of pdfGroups){
     const ids=new Set(entries.map(e=>e.id));
     const read=store.get(id);
     read.onsuccess=()=>{
      const doc=read.result;if(!doc?.isPdf){tx.abort();return;}
      for(const n of doc.pdfNotes)if(ids.has(n.id))n.deletedAt=now;store.put(doc);
     };
    }
   });
   if(pdfGroups.has(pdfState?.id)){
    const ids=new Set(pdfGroups.get(pdfState.id).map(e=>e.id));
    for(const n of pdfState.notes)if(ids.has(n.id))n.deletedAt=now;refreshPdfMarks();
   }
  }
 }catch(e){status('部分笔记删除失败，请检查存储空间。');}
 finally{
  deletingWords=false;
  if(dictionaryDialog.open){
   await dictionaryButton.onclick();dictionaryList.scrollTop=scroll;
  }
  updateWordChecks();
 }
}

async function restorePdfNote(id,noteId){
 try{
  if(pdfState?.id===id)await pdfState.writing;
  let restored=false;
  await pdfTransaction(['materials'],tx=>{
   const store=tx.objectStore('materials'),get=store.get(id);
   get.onsuccess=()=>{
    const doc=get.result,note=doc?.pdfNotes?.find(n=>n.id===noteId);
    if(!note||highlightExpired(note.deletedAt))return;
    delete note.deletedAt;store.put(doc);restored=true;
   };
  });
  if(restored&&pdfState?.id===id){
   const note=pdfState.notes.find(n=>n.id===noteId);
   if(note)delete note.deletedAt;
   refreshPdfMarks();
  }
  await dictionaryButton.onclick();
 }catch{status('恢复失败，请重试。');}
}
async function purgePdfNotes(){
 if(!library)return;
 const ids=(await library.list(true)).filter(d=>d.isPdf).map(d=>d.id);
 if(!ids.length)return;
 await pdfTransaction(['materials'],tx=>{
  const store=tx.objectStore('materials');
  for(const id of ids){
   const get=store.get(id);
   get.onsuccess=()=>{
    const doc=get.result;
    if(!doc?.pdfNotes?.some(n=>highlightExpired(n.deletedAt)))return;
    doc.pdfNotes=doc.pdfNotes.filter(n=>!highlightExpired(n.deletedAt));store.put(doc);
   };
  }
 });
 if(pdfState)pdfState.notes=pdfState.notes.filter(n=>!highlightExpired(n.deletedAt));
}
const cleanPdfNotes=()=>purgePdfNotes().catch(()=>status('过期笔记清理失败，下次打开时重试。'));
storageReady.then(cleanPdfNotes);setInterval(cleanPdfNotes,3600000);

function pdfIcon(label,content,action){
 const btn=toolButton('',action);
 btn.title=label;btn.setAttribute('aria-label',label);btn.className='wide-icon';
 btn.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+content+'</svg>';
 return btn;
}
const zoomGroup=document.createElement('div'),zoomPopup=document.createElement('div');
zoomGroup.className='pdf-zoom';zoomPopup.className='pdf-zoom-popup';zoomPopup.hidden=true;
const lens=pdfIcon('缩放','<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>',()=>{
 zoomPopup.hidden=!zoomPopup.hidden;syncZoom();
});
const zoomRange=document.createElement('input');zoomRange.type='range';zoomRange.min=50;zoomRange.max=300;zoomRange.step=5;zoomRange.setAttribute('aria-label','缩放比例');
const zoomValue=toolButton('100%',()=>zoomPdf(1-pdfState.zoom));
zoomValue.title='恢复 100%';
function syncZoom(){
 zoomRange.value=Math.round(100*(pdfState?.zoom||1));zoomValue.textContent=zoomRange.value+'%';
 lens.setAttribute('aria-expanded',String(!zoomPopup.hidden));
}
zoomRange.oninput=()=>{zoomValue.textContent=zoomRange.value+'%';};
zoomRange.onchange=()=>zoomPdf(zoomRange.value/100-pdfState.zoom);
zoomPopup.append(toolButton('−',()=>zoomPdf(-.25)),zoomRange,toolButton('＋',()=>zoomPdf(.25)),zoomValue);
zoomGroup.append(lens,zoomPopup);nextPdf.after(zoomGroup);
document.addEventListener('pointerdown',e=>{if(!zoomGroup.contains(e.target)){zoomPopup.hidden=true;lens.setAttribute('aria-expanded','false');}});
const pdfBody=document.createElement('div'),bookPanel=document.createElement('aside'),bookList=document.createElement('div');
pdfBody.className='pdf-body';bookPanel.className='pdf-bookmarks';bookPanel.setAttribute('aria-label','PDF 书签');
pdfPane.append(pdfBody);pdfBody.append(bookPanel,pdfScroll);
let bookmarksOpen=localStorage.getItem('flow-pdf-bookmarks-open')==='yes';
const sideToggle=pdfIcon('切换书签栏','<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M7 6.5v11"/>',()=>{
 bookmarksOpen=!bookmarksOpen;syncBookmarkPanel();
});
const addBookmark=pdfIcon('添加当前页书签','<path d="M17 12v9l-6-4-6 4V3h8m5 0v7m-3.5-3.5h7"/>',()=>{
 const s=pdfState;if(!s?.ready)return;
 bookmarksOpen=true;syncBookmarkPanel();
 const item={id:newVaultId(),page:s.page,title:'第 '+s.page+' 页',depth:0};
 s.bookmarks.push(item);s.bookmarks.sort((a,b)=>a.page-b.page);
 drawBookmarks(item.id,true);void savePdfState(s);
});
pdfBar.prepend(sideToggle,addBookmark);
const bookTitle=document.createElement('strong');bookTitle.textContent='书签';
bookPanel.append(bookTitle,bookList);
function syncBookmarkPanel(){
 bookPanel.hidden=!bookmarksOpen;sideToggle.setAttribute('aria-expanded',String(bookmarksOpen));
 localStorage.setItem('flow-pdf-bookmarks-open',bookmarksOpen?'yes':'no');
}
function markBookmarkPage(){
 for(const line of bookList.children)line.classList.toggle('current',Number(line.dataset.page)===pdfState.page);
}
function drawBookmarks(focusId,edit=false){
 const s=pdfState;bookList.replaceChildren();
 if(!s.bookmarks.length)bookList.textContent='点击上方书签图标添加当前页';
 for(const item of s.bookmarks){
  const line=document.createElement('div');line.className='pdf-book-line';line.dataset.page=item.page;
  const name=toolButton(item.title,()=>renderPdfPage(item.page));
  name.title=item.title+' · Tab 缩进，Shift + Tab 减少缩进';
  const number=document.createElement('small');number.textContent=item.page;
  function indent(e){
   if(e.key!=='Tab')return;
   e.preventDefault();item.depth=Math.max(0,item.depth+(e.shiftKey?-1:1));
   line.style.paddingLeft=Math.min(120,item.depth*15)+'px';void savePdfState(s);
  }
  line.style.paddingLeft=Math.min(120,item.depth*15)+'px';
  function rename(){
   if(!line.contains(name))return;
   const field=document.createElement('input');field.value=item.title;field.setAttribute('aria-label','书签名称');
   name.replaceWith(field);field.focus();field.select();
   field.onkeydown=e=>{
    if(e.isComposing)return;
    indent(e);
    if(e.key==='Escape')field.value=item.title;
    if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();field.blur();name.focus();}
   };
   field.onblur=()=>{
    item.title=field.value.trim()||item.title;name.textContent=item.title;name.title=item.title+' · Tab 缩进，Shift + Tab 减少缩进';
    field.replaceWith(name);if(pdfState===s)void savePdfState(s);
   };
  }
  name.ondblclick=rename;name.onkeydown=e=>{indent(e);if(e.key==='F2'){e.preventDefault();rename();}};
  const pencil=toolButton('✎',rename);pencil.title='重命名书签';
  const remove=toolButton('×',()=>{s.bookmarks=s.bookmarks.filter(b=>b.id!==item.id);drawBookmarks();void savePdfState(s);});remove.title='删除书签';
  line.append(name,number,pencil,remove);bookList.append(line);
  if(item.id===focusId){line.scrollIntoView({block:'nearest'});if(edit)rename();else name.focus();}
 }
 markBookmarkPage();
}
