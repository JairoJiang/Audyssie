// Material search and names are independent of the text hash and note IDs.
const historySearch=document.createElement('form');historySearch.className='history-search';
const searchInput=document.createElement('input');searchInput.type='search';searchInput.placeholder='搜索历史材料';searchInput.setAttribute('aria-label','搜索历史材料标题或正文');
const searchButton=document.createElement('button');searchButton.textContent='搜索';searchButton.type='submit';historySearch.append(searchInput,searchButton);
$('history-list').before(historySearch);
let historyGeneration=0;
async function showHistory(){
 const version=++historyGeneration;await storageReady;if(!library){$('history-list').textContent='本地存储不可用。';return;}
 try{
  const records=await library.list(),query=searchInput.value.trim().toLocaleLowerCase();
  const matches=[];
  for(const record of records){
   if(!query||record.title.toLocaleLowerCase().includes(query))matches.push(record);
   else {const material=await library.get(record.id);if(material.text?.toLocaleLowerCase().includes(query))matches.push(record);}
  }
  if(version!==historyGeneration)return;
  $('history-list').replaceChildren();
  if(!matches.length)$('history-list').textContent=query?'没有找到匹配材料。':'暂无历史材料。';
  for(const record of matches){
   const row=document.createElement('div');row.className='history-result';
   const open=document.createElement('button');open.className='history-item';
   const title=document.createElement('strong');title.textContent=record.title;
   const meta=document.createElement('small');meta.textContent=new Date(record.importedAt).toLocaleDateString();open.append(title,meta);
   open.onclick=async()=>{if(rendering)return;try{persist();const material=await library.get(record.id);if(!material.text)throw Error('材料不存在。');materialTitle=material.title;activeMaterial=material.id;archivedText=material.text;archivedLanguage=material.language;archivedMarkdown=material.markdown;$('input').value=material.text;$('language').value=material.language;$('markdown').checked=material.markdown;dirty=true;$('history-dialog').close();await start(material.progress||0);}catch(error){status(error.message||'材料打开失败。');}};
   const edit=document.createElement('button');edit.textContent='✎';edit.title='修改标题';edit.setAttribute('aria-label','修改标题：'+record.title);
   edit.onclick=()=>{
    const field=document.createElement('input');field.value=record.title;field.maxLength=200;field.setAttribute('aria-label','材料标题');
    const confirm=document.createElement('button'),cancel=document.createElement('button');confirm.textContent='保存';cancel.textContent='取消';
    row.replaceChildren(field,confirm,cancel);field.focus();field.select();
    const commit=async()=>{const value=field.value.trim();if(!value){field.setCustomValidity('请输入标题');field.reportValidity();return;}confirm.disabled=true;try{await library.rename(record.id,value);if(activeMaterial===record.id)materialTitle=value;await showHistory();}catch{confirm.disabled=false;status('标题保存失败，请重试。');}};
    confirm.onclick=commit;cancel.onclick=showHistory;field.oninput=()=>field.setCustomValidity('');field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void commit();}if(e.key==='Escape')void showHistory();};
   };
   row.append(open,edit);$('history-list').append(row);
  }
 }catch{if(version===historyGeneration)$('history-list').textContent='历史读取失败，请重试。';}
}
$('history-open').onclick=()=>{$('history-dialog').showModal();searchInput.value='';void showHistory();};
historySearch.onsubmit=e=>{e.preventDefault();void showHistory();};
let searchDelay;searchInput.oninput=()=>{clearTimeout(searchDelay);searchDelay=setTimeout(showHistory,180);};

const dictionaryButton=document.createElement('button');dictionaryButton.id='flow-dictionary';dictionaryButton.title='辞书';dictionaryButton.setAttribute('aria-label','打开辞书');
dictionaryButton.innerHTML='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 5C8 3 5 3 2 4v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-3-1-6-1-10 1v15M5 8h4M5 12h4M15 8h4M15 12h4"/></svg>';
$('flip').closest('label').before(dictionaryButton);
const dictionaryDialog=document.createElement('dialog');dictionaryDialog.className='flow-dictionary-dialog';dictionaryDialog.setAttribute('aria-label','辞书');
const heading=document.createElement('div');heading.className='history-heading';const caption=document.createElement('strong');caption.textContent='辞书';const dismiss=document.createElement('button');dismiss.textContent='×';dismiss.setAttribute('aria-label','关闭辞书');dismiss.onclick=()=>dictionaryDialog.close();heading.append(caption,dismiss);
const dictionaryList=document.createElement('div');dictionaryList.className='flow-dictionary-list';dictionaryDialog.append(heading,dictionaryList);document.body.append(dictionaryDialog);
dictionaryButton.onclick=async()=>{
 if(!reading&&$('input').value.trim())await start();
 purgeDeletedHighlights();
 dictionaryList.replaceChildren();
 renderDeletedHighlights();
 const article=$('article');
 for(const target of article.querySelectorAll('.outline-row,.custom-note,mark')){
  if(target.tagName==='MARK'&&target.closest('.outline-row,.custom-note'))continue;
  if(target.classList.contains('highlight-removed'))continue;
  let front,back;
  if(target.matches('.outline-row')){front=target.querySelector('.outline-card').textContent;back=target.querySelector('.inline-note-editor').value;}
  else if(target.matches('.custom-note')){const record=noteRecords.find(r=>r.id===target.dataset.noteId);front=record?.expression||target.querySelector('.note-front').textContent;back=record?.note||'';}
  else {front=cleanHighlightText(target);back=readHighlightPreferences()[highlightKey(target)]?.note||'';}
  const row=document.createElement('button');row.className='flow-dictionary-entry';
  const word=document.createElement('strong'),meaning=document.createElement('span');word.textContent=front;meaning.textContent=back||'暂无释义';row.append(word,meaning);
  row.onclick=()=>{dictionaryDialog.close();target.scrollIntoView({behavior:'smooth',block:'center'});const focus=target.matches('.outline-row')?target.querySelector('.outline-card'):target;focus.focus?.({preventScroll:true});target.classList.add('dictionary-located');setTimeout(()=>target.classList.remove('dictionary-located'),1800);};
  const wrapper=document.createElement('div');wrapper.className='dictionary-edit-row';
  const edit=document.createElement('button');edit.className='dictionary-note-edit';edit.textContent='✎';edit.setAttribute('aria-label','修改背面：'+front);edit.title='修改背面';
  edit.onclick=()=>openHighlightNote(target,()=>{meaning.textContent=highlightNoteValue(target)||'暂无释义';});
  wrapper.append(row,edit);dictionaryList.append(wrapper);
 }
 if(!dictionaryList.children.length)dictionaryList.textContent='当前材料还没有高亮词或列表卡片。';dictionaryDialog.showModal();
};
// Dictionary words keep their existing preview; personal highlights stay in place.
function sizeInlineBacks(){
 for(const item of $('article').querySelectorAll('.word.flipped')){
  const paragraph=item.closest('.paragraph');if(!paragraph)continue;
  const bounds=paragraph.getBoundingClientRect(),own=item.getBoundingClientRect();
  item.style.setProperty('--back-left',(bounds.left-own.left)+'px');item.style.setProperty('--back-width',bounds.width+'px');
 }
}
new MutationObserver(sizeInlineBacks).observe($('article'),{subtree:true,attributes:true,attributeFilter:['class']});
window.addEventListener('resize',sizeInlineBacks);
// Per-material preferences keep text and source notes intact when removing a highlight.
function readHighlightPreferences(){try{return JSON.parse(localStorage.getItem(noteKey+':highlights')||'{}');}catch{return {};}}
function writeHighlightPreference(key,value){const records=readHighlightPreferences();records[key]={...records[key],...value};try{localStorage.setItem(noteKey+':highlights',JSON.stringify(records));return true;}catch{status('高亮设置保存失败，请重试。');return false;}}
function cleanHighlightText(target){const copy=target.cloneNode(true);copy.querySelectorAll('.meaning,.markdown-note-back').forEach(n=>n.remove());return copy.textContent;}
function highlightKey(target){
 if(target.matches('.outline-row'))return 'outline:'+Array.from($('article').querySelectorAll('.outline-row')).indexOf(target)+':'+target.querySelector('.outline-card').textContent;
 return 'mark:'+Array.from($('article').querySelectorAll('mark')).indexOf(target)+':'+cleanHighlightText(target);
}
function applyHighlightPreferences(){
 const records=readHighlightPreferences();
 for(const target of $('article').querySelectorAll('.outline-row,mark')){
  if(target.tagName==='MARK'&&target.closest('.outline-row,.custom-note'))continue;
  target.classList.toggle('highlight-removed',!!records[highlightKey(target)]?.removed);
  if(records[highlightKey(target)]?.removed){if(target.matches('.outline-row')){target.querySelector('.inline-card-back').hidden=true;const front=target.querySelector('.outline-card');front.style.visibility='';front.setAttribute('aria-expanded','false');}}
 }
}
function highlightNoteValue(target){
 if(target.matches('.outline-row'))return target.querySelector('.inline-note-editor').value;
 if(target.matches('.custom-note'))return noteRecords.find(r=>r.id===target.dataset.noteId)?.note||'';
 return readHighlightPreferences()[highlightKey(target)]?.note||'';
}
const highlightEditor=document.createElement('dialog');highlightEditor.className='highlight-note-editor';highlightEditor.setAttribute('aria-label','编辑背面笔记');
const highlightText=document.createElement('textarea');highlightText.setAttribute('aria-label','背面内容');
const noteActions=document.createElement('div');noteActions.className='highlight-note-actions';const cancelNote=document.createElement('button'),saveNote=document.createElement('button');cancelNote.textContent='取消';saveNote.textContent='完成';cancelNote.onclick=()=>highlightEditor.close();noteActions.append(cancelNote,saveNote);highlightEditor.append(highlightText,noteActions);document.body.append(highlightEditor);
let editingHighlight,afterHighlightSave;
function openHighlightNote(target,after){editingHighlight=target;afterHighlightSave=after;highlightText.value=highlightNoteValue(target);highlightEditor.showModal();highlightText.focus();}
saveNote.onclick=()=>{
 const target=editingHighlight;if(!target?.isConnected){highlightEditor.close();return;}
 if(target.matches('.outline-row')){const editor=target.querySelector('.inline-note-editor');editor.value=highlightText.value;editor.dispatchEvent(new Event('input',{bubbles:true}));}
 else if(target.matches('.custom-note')){const record=noteRecords.find(r=>r.id===target.dataset.noteId);if(!record)return;const previous=record.note;record.note=highlightText.value;if(!saveNotes()){record.note=previous;return;}target.querySelector('.note-back').textContent=record.note;}
 else if(!writeHighlightPreference(highlightKey(target),{note:highlightText.value}))return;
 highlightEditor.close();afterHighlightSave?.();
};
highlightText.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();saveNote.click();}};
const highlightMenu=document.createElement('div');highlightMenu.className='highlight-context-menu';highlightMenu.hidden=true;highlightMenu.setAttribute('role','menu');
const removeHighlight=document.createElement('button'),editHighlight=document.createElement('button');removeHighlight.textContent='删除高亮';editHighlight.textContent='笔记';for(const button of [removeHighlight,editHighlight])button.setAttribute('role','menuitem');highlightMenu.append(removeHighlight,editHighlight);document.body.append(highlightMenu);
let contextHighlight;
$('article').addEventListener('contextmenu',event=>{
 const target=event.target.closest('.custom-note,.outline-row,mark');
 if(!target||target.closest('.highlight-removed'))return;
 event.preventDefault();event.stopImmediatePropagation();contextHighlight=target.closest('.outline-row')||target;highlightMenu.hidden=false;
 highlightMenu.style.left=Math.max(8,Math.min(event.clientX,innerWidth-highlightMenu.offsetWidth-8))+'px';highlightMenu.style.top=Math.max(8,Math.min(event.clientY,innerHeight-highlightMenu.offsetHeight-8))+'px';removeHighlight.focus();
},true);
editHighlight.onclick=()=>{highlightMenu.hidden=true;openHighlightNote(contextHighlight);};
removeHighlight.onclick=()=>{
 highlightMenu.hidden=true;const target=contextHighlight;if(!target?.isConnected)return;
 if(target.matches('.custom-note')){const record=noteRecords.find(r=>r.id===target.dataset.noteId);if(!record)return;record.deletedAt=Date.now();if(!saveNotes()){delete record.deletedAt;return;}const paragraph=target.closest('.paragraph');if(paragraph)fillParagraph(paragraph,!!paragraph.dataset.active);}
 else if(writeHighlightPreference(highlightKey(target),{removed:true,deletedAt:Date.now(),front:target.matches('.outline-row')?target.querySelector('.outline-card').textContent:cleanHighlightText(target),note:highlightNoteValue(target)}))applyHighlightPreferences();
};
document.addEventListener('pointerdown',e=>{if(!highlightMenu.contains(e.target))highlightMenu.hidden=true;});
document.addEventListener('keydown',e=>{if(e.key==='Escape')highlightMenu.hidden=true;});window.addEventListener('scroll',()=>{highlightMenu.hidden=true;},true);
// Removed list highlights remain readable, but no longer flip or enter the dictionary.
$('article').addEventListener('click',e=>{if(e.target.closest('.highlight-removed')){e.stopImmediatePropagation();}},true);

async function migrateHighlightNotes(text){
 const oldKey=noteKey,preferences=readHighlightPreferences(),records=noteRecords.slice();
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 const nextKey='flow-notes-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 try{localStorage.setItem(nextKey+':highlights',JSON.stringify(preferences));localStorage.setItem(nextKey,JSON.stringify(records));if(current===text&&noteKey===oldKey)noteKey=nextKey;}catch{status('笔记关联保存失败，请保留原文。');}
}
const highlightRetentionMs=2*24*60*60*1000;
function highlightExpired(deletedAt,now=Date.now()){return Number.isFinite(deletedAt)&&now-deletedAt>=highlightRetentionMs;}
function purgeDeletedHighlights(){
 // Expiry is checked at startup/open and periodically while the page is running.
 try{
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith('flow-notes-'))continue;
   const value=JSON.parse(localStorage.getItem(key)||'null');let changed=false;
   if(key.endsWith(':highlights')&&value&&!Array.isArray(value)){
    for(const [id,record] of Object.entries(value))if(highlightExpired(record?.deletedAt)){value[id]={removed:true};changed=true;}
    if(changed)localStorage.setItem(key,JSON.stringify(value));
   }else if(Array.isArray(value)){
    const kept=value.filter(r=>!highlightExpired(r.deletedAt));if(kept.length!==value.length)localStorage.setItem(key,JSON.stringify(kept));
   }
  }
  noteRecords=noteRecords.filter(r=>!highlightExpired(r.deletedAt));
 }catch{status('已删除高亮清理失败，请检查本地存储空间。');}
}
function redrawHighlightParagraphs(){for(const paragraph of $('article').querySelectorAll('.paragraph'))fillParagraph(paragraph,!!paragraph.dataset.active);}
function renderDeletedHighlights(){
 const preferences=readHighlightPreferences();
 const entries=[...noteRecords.filter(r=>r.deletedAt).map(r=>({kind:'custom',id:r.id,front:r.expression,note:r.note,deletedAt:r.deletedAt})),...Object.entries(preferences).filter(([,r])=>r.removed&&r.deletedAt).map(([id,r])=>({...r,id,kind:'source'}))].sort((a,b)=>b.deletedAt-a.deletedAt);
 for(const entry of entries){
  const row=document.createElement('div');row.className='dictionary-edit-row deleted-highlight';
  const body=document.createElement('button');body.className='flow-dictionary-entry';const front=document.createElement('strong'),back=document.createElement('span');front.textContent=entry.front;back.textContent=entry.note||'暂无释义';body.append(front,back);body.title='已删除，保留两天';
  body.onclick=()=>{const dialog=document.createElement('dialog');dialog.className='highlight-note-editor';const text=document.createElement('div'),close=document.createElement('button');text.style.whiteSpace='pre-wrap';text.textContent=entry.note||'暂无释义';close.textContent='关闭';close.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.append(text,close);document.body.append(dialog);dialog.showModal();};
  const restore=document.createElement('button');restore.textContent='恢复';restore.setAttribute('aria-label','恢复高亮：'+entry.front);
  restore.onclick=()=>{
   if(highlightExpired(entry.deletedAt)){purgeDeletedHighlights();void dictionaryButton.onclick();return;}
   if(entry.kind==='custom'){
    const record=noteRecords.find(r=>r.id===entry.id);if(!record)return;
    if(noteRecords.some(r=>!r.deletedAt&&r.index===record.index&&r.context===record.context&&r.start<record.end&&r.end>record.start)){status('该位置已有新高亮，请先处理重叠标记再恢复。');return;}
    const removed=record.deletedAt;delete record.deletedAt;if(!saveNotes()){record.deletedAt=removed;return;}redrawHighlightParagraphs();
   }else {if(!writeHighlightPreference(entry.id,{removed:false,deletedAt:null}))return;applyHighlightPreferences();}
   void dictionaryButton.onclick();
  };
  row.append(body,restore);dictionaryList.append(row);
 }
}
purgeDeletedHighlights();
setInterval(()=>{purgeDeletedHighlights();if(dictionaryDialog.open&&!highlightEditor.open)void dictionaryButton.onclick();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)purgeDeletedHighlights();});
// Markdown ==highlights== have their own saved note, rather than flipping a nested word.
const markdownFlipTimers=new WeakMap();
$('article').addEventListener('click',event=>{
 const mark=event.target.closest('mark');if(!mark||mark.closest('.outline-row,.custom-note,.highlight-removed')||getSelection().toString())return;
 event.stopImmediatePropagation();
 let back=mark.querySelector('.markdown-note-back');if(!back){back=document.createElement('span');back.className='markdown-note-back';mark.append(back);}
 back.textContent=highlightNoteValue(mark)||'暂无笔记';
 clearTimeout(markdownFlipTimers.get(mark));mark.classList.toggle('markdown-note-open');sizeInlineBacks();
 if(mark.classList.contains('markdown-note-open'))markdownFlipTimers.set(mark,setTimeout(()=>mark.classList.remove('markdown-note-open'),5000));
},true);
