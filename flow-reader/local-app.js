(()=>{
function tokenize(text, language='en') {
  const pattern=language==='fr'?/([\p{Script=Latin}\p{M}]+(?:-[\p{Script=Latin}\p{M}]+)*)/gu:/([\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*)/gu;
  return text.split(pattern).filter(Boolean).map(value=>({value,word:/^[\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*$/u.test(value)}));
}
function chineseMeaning(value) {
  if(!value)return null;
  const meanings=value.replaceAll('\\n','；').split(/[\n；;]/).map(part=>part
    .replace(/\[[^\]]*\]/g,'')
    .replace(/\b(?:n|v|vt|vi|adj|adv|a|ad|prep|pron|conj|interj|art|aux|num|pl|sing)\./gi,'')
    .replace(/\([^)]*[A-Za-z][^)]*\)|（[^）]*[A-Za-z][^）]*）/g,'')
    .replace(/[\p{Script=Latin}\p{M}]+(?:['’-][\p{Script=Latin}\p{M}]+)*\.?/gu,'')
    .replace(/^[\s\d.,，:：、()（）\-]+|[\s.,，:：、()（）\-]+$/g,'').trim())
    .filter(part=>/\p{Script=Han}/u.test(part));
  return [...new Set(meanings)].join('；')||null;
}
function lookup(dictionary, word, language='en', forms={}) {
  const key = word.normalize('NFC').toLowerCase().replaceAll('’', "'");
  if (Object.hasOwn(dictionary, key)) return dictionary[key];
  if (language==='en' && key.endsWith("'s") && Object.hasOwn(dictionary,key.slice(0,-2))) return dictionary[key.slice(0,-2)];
  if(language==='es'||language==='fr'){
    const candidates=Object.hasOwn(forms,key)?[...forms[key]]:[];
    if(key.endsWith('s'))candidates.push(key.slice(0,-1));
    if(language==='es'&&key.endsWith('es'))candidates.push(key.slice(0,-2));
    const meanings=[...new Set(candidates.filter(candidate=>Object.hasOwn(dictionary,candidate)).map(candidate=>dictionary[candidate]))];
    if(meanings.length)return meanings.join('；');
  }
  return null;
}
class Flips {
  constructor(restore, schedule = (callback,delay)=>globalThis.setTimeout(callback,delay), cancel = timer=>globalThis.clearTimeout(timer)) {this.items = new Map(); this.restore = restore; this.schedule = schedule; this.cancel = cancel;}
  toggle(key, show) {if(this.items.has(key)){this.clear(key);return;} show();this.items.set(key,this.schedule(()=>this.clear(key),5000));}
  clear(key) {if(!this.items.has(key))return;this.cancel(this.items.get(key));this.items.delete(key);this.restore(key);}
  reset() {for(const key of this.items.keys())this.clear(key);}
}

function markdownBlocks(text) {
  const blocks=[];let fence=null;
  for(const line of text.replace(/\r\n?/g,'\n').split('\n')) {
    const marker=line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if(marker){if(!fence){fence=marker[1];blocks.push({tag:'pre',text:''});}else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length)fence=null;else blocks.at(-1).text+=line+'\n';continue;}
    if(fence){blocks.at(-1).text+=line+'\n';continue;}
    const heading=line.match(/^ {0,3}(#{1,6})\s+(.*)$/);
    if(heading){blocks.push({tag:'h'+heading[1].length,text:heading[2].replace(/\s+#+\s*$/,'')});continue;}
    if(/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)){blocks.push({tag:'hr',text:''});continue;}
    const quote=line.match(/^\s*>\s?(.*)$/);
    const list=line.match(/^\s*(?:[-+*]|\d+[.)])\s+(.*)$/);
    blocks.push({tag:quote?'blockquote':'div',text:quote?quote[1]:list?'• '+list[1]:line||'\n'});
  }
  return blocks;
}
function inlineMarkdown(text) {
  return text.split(/(`[^`]+`|==[^=\n]+==|!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\([^)]*\)|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_)/g).filter(Boolean).map(part=>{
    if(part.startsWith('==')&&part.endsWith('=='))return {tag:'mark',text:part.slice(2,-2)};
    if(part.startsWith('`')&&part.endsWith('`'))return {tag:'code',text:part.slice(1,-1)};
    if(/^!?\[/.test(part)&&part.includes(']('))return {tag:'span',text:part.slice(part.indexOf('[')+1,part.indexOf(']('))};
    if(/^(\*\*|__)/.test(part))return {tag:'strong',text:part.slice(2,-2)};
    if(/^[*_]/.test(part)&&part.length>2)return {tag:'em',text:part.slice(1,-1)};
    return {tag:'span',text:part};
  });
}

function outlineBlocks(text){
 const lines=text.replace(/\r\n?/g,'\n').split('\n'),blocks=[];let plain=[];
 const flush=()=>{if(plain.length){blocks.push(...markdownBlocks(plain.join('\n')));plain=[];}};
 let fence=false;
 for(let index=0;index<lines.length;index++){
   const line=lines[index];if(/^\s*(```|~~~)/.test(line))fence=!fence;
   const match=!fence&&line.match(/^[-+*]\s+(.+)$/);
   if(!match){plain.push(line);continue;}
   const children=[];let end=index+1;
   while(end<lines.length&&(/^[ \t\u00a0]+\S?/.test(lines[end])||(!lines[end].trim()&&/^[ \t\u00a0]+/.test(lines[end+1]||'')))){children.push(lines[end].replace(/^[ \t\u00a0]+/,'').replace(/^[-+*]\s+/,''));end++;}
   flush();blocks.push({tag:'div',text:match[1],back:children.join('\n'),sourceStart:index,sourceEnd:end});index=end-1;
 }
 flush();return blocks;
}

function historyStore(db){
  function transaction(names,mode,operation){return new Promise((resolve,reject)=>{const tx=db.transaction(names,mode);let result;operation(tx,value=>{result=value;});tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('storage aborted'));});}
  return {
    async save(material){
      const bytes=new TextEncoder().encode(JSON.stringify([material.text,material.language,material.markdown]));
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      const id=material.id||Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
      return transaction(['materials','catalog'],'readwrite',(tx,done)=>{
        const catalog=tx.objectStore('catalog'),get=catalog.get(id);
        get.onsuccess=()=>{const previous=get.result;if(previous?.trashedAt){tx.abort();return;}const meta={id,fileId:previous?.fileId||material.fileId,sourceName:previous?.sourceName||material.sourceName,title:previous?.customTitle||material.title||previous?.title||material.text.trim().split('\n')[0].slice(0,70)||'未命名材料',customTitle:previous?.customTitle,language:material.language,markdown:material.markdown,updatedAt:Date.now(),importedAt:previous?.importedAt||Date.now(),progress:previous?.progress||0};tx.objectStore('materials').put({...material,id});catalog.put(meta);done(meta);};
      });
    },
    linkFiles(links){return transaction(['catalog'],'readwrite',tx=>{
      const store=tx.objectStore('catalog');
      for(const [id,fileId] of links){
        const read=store.get(id);
        read.onsuccess=()=>{if(read.result&&!read.result.fileId)store.put({...read.result,fileId});};
      }
    });},
    rename(id,title){return transaction(['catalog','materials'],'readwrite',(tx,done)=>{
      const catalog=tx.objectStore('catalog'),request=catalog.get(id);
      request.onsuccess=()=>{if(!request.result){tx.abort();return;}catalog.put({...request.result,title,customTitle:title,updatedAt:Date.now()});
        const materials=tx.objectStore('materials'),body=materials.get(id);body.onsuccess=()=>{if(body.result)materials.put({...body.result,title});done(title);};};
    });},
    setTrash(ids,stamp,cutoff){
      return transaction(['catalog','reading'],'readwrite',tx=>{
        const catalog=tx.objectStore('catalog');
        for(const id of ids){
          const read=catalog.get(id);
          read.onsuccess=()=>{
            const item=read.result;
            if(!item||(stamp?item.trashedAt:(!item.trashedAt||item.trashedAt<=cutoff))){tx.abort();return;}
            if(stamp)item.trashedAt=stamp;else delete item.trashedAt;
            catalog.put(item);
          };
        }
        if(stamp){
          const store=tx.objectStore('reading'),latest=store.get('latest');
          latest.onsuccess=()=>{if(ids.has(latest.result?.vaultId))store.delete('latest');};
        }
      });
    },
    purgeTrash(cutoff){
      return transaction(['catalog','materials','reading'],'readwrite',(tx,done)=>{
        const catalog=tx.objectStore('catalog'),materials=tx.objectStore('materials');
        const read=catalog.getAll();
        read.onsuccess=()=>{
          const ids=new Set(read.result.filter(r=>r.trashedAt&&r.trashedAt<=cutoff).map(r=>r.id));
          if(!ids.size)return;
          const bodies=materials.getAll();
          bodies.onsuccess=()=>{
            const protectedText=new Set(),removed=new Set();
            for(const doc of bodies.result)(ids.has(doc.id)?removed:protectedText).add(doc.text);
            for(const id of ids){catalog.delete(id);materials.delete(id);tx.objectStore('reading').delete('pdf:'+id);}
            done({ids,texts:[...removed].filter(t=>!protectedText.has(t))});
          };
          const store=tx.objectStore('reading'),latest=store.get('latest');
          latest.onsuccess=()=>{if(ids.has(latest.result?.vaultId))store.delete('latest');};
        };
      });
    },
    list(all=false){return transaction(['catalog'],'readonly',(tx,done)=>{const request=tx.objectStore('catalog').getAll();request.onsuccess=()=>done(request.result.filter(r=>all||!r.trashedAt).sort((left,right)=>right.updatedAt-left.updatedAt));});},
    get(id){return transaction(['materials','catalog'],'readonly',(tx,done)=>{let material,meta;const body=tx.objectStore('materials').get(id),record=tx.objectStore('catalog').get(id);body.onsuccess=()=>{material=body.result;done({...material,...meta});};record.onsuccess=()=>{meta=record.result;done({...material,...meta});};});},
    position(id,progress){return transaction(['catalog'],'readwrite',tx=>{const catalog=tx.objectStore('catalog'),request=catalog.get(id);request.onsuccess=()=>{if(request.result)catalog.put({...request.result,progress,updatedAt:Date.now()});};});}
  };
}

let noteRecords=[],noteKey='',noteParagraphs=new WeakMap();
async function prepareNotes(text){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  noteKey='flow-notes-'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
  try{noteRecords=JSON.parse(localStorage.getItem(noteKey)||'[]');}catch{noteRecords=[];}
  noteParagraphs=new WeakMap();
}
function saveNotes(){try{localStorage.setItem(noteKey,JSON.stringify(noteRecords));return true;}catch{alert('笔记保存失败，请保留笔记副本。');return false;}}
function decorateNotes(paragraph){
  const index=Number(paragraph.dataset.noteIndex),text=paragraph.textContent;
  noteParagraphs.set(paragraph,text);
  const records=noteRecords.filter(record=>!record.deletedAt&&record.index===index&&record.context===text).sort((left,right)=>right.start-left.start);
  if(!records.length)return;
  for(const button of paragraph.querySelectorAll('.word'))button.replaceWith(document.createTextNode(button.dataset.word));
  for(const record of records){
    const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);let offset=0,node,startNode,endNode,startOffset,endOffset;
    while(node=walker.nextNode()){const end=offset+node.length;if(startNode===undefined&&record.start>=offset&&record.start<end){startNode=node;startOffset=record.start-offset;}if(record.end>offset&&record.end<=end){endNode=node;endOffset=record.end-offset;break;}offset=end;}
    if(!startNode||!endNode)continue;
    const range=document.createRange();range.setStart(startNode,startOffset);range.setEnd(endNode,endOffset);
    const mark=document.createElement('span');mark.className='custom-note';mark.tabIndex=0;mark.setAttribute('role','button');mark.dataset.noteId=record.id;mark.title='点击翻牌；双击编辑笔记';
    const front=document.createElement('span');front.className='note-front';front.append(range.extractContents());mark.append(front);range.insertNode(mark);
    const back=document.createElement('span');back.className='note-back';back.contentEditable='false';back.dataset.placeholder='空白笔记';back.textContent=record.note;mark.append(back);
    const close=document.createElement('button');close.type='button';close.className='note-return';close.textContent='返回正面';close.onclick=event=>{event.stopPropagation();mark.classList.remove('note-open');};mark.append(close);
  }
}
function initNotes(){
 const article=document.getElementById('article'),dialog=document.getElementById('note-dialog');let pending;
 function edit(record){pending=record;document.getElementById('note-expression').textContent=record.expression;document.getElementById('note-body').value=record.note;document.getElementById('note-delete').hidden=!noteRecords.some(item=>item.id===record.id);dialog.showModal();}
 document.getElementById('note-add').onmousedown=event=>event.preventDefault();
 document.getElementById('note-add').onclick=()=>{
   const selection=getSelection();if(!selection.rangeCount||selection.isCollapsed){alert('请先在正文中选中要标注的短语。');return;}
   const range=selection.getRangeAt(0),element=node=>node.nodeType===1?node:node.parentElement;
   const paragraph=element(range.startContainer).closest('.paragraph');
   if(!paragraph||!article.contains(paragraph)||paragraph!==element(range.endContainer).closest('.paragraph')||paragraph.querySelector('.flipped,.note-open')){alert('请在同一段内选择短语，并先恢复已翻开的内容。');return;}
   const prefix=document.createRange();prefix.selectNodeContents(paragraph);prefix.setEnd(range.startContainer,range.startOffset);
   const prefixContent=prefix.cloneContents();for(const back of prefixContent.querySelectorAll('.note-back,.note-return'))back.remove();
   const start=prefixContent.textContent.length,end=start+range.toString().length,index=Number(paragraph.dataset.noteIndex);
   if(noteRecords.some(record=>!record.deletedAt&&record.index===index&&start<record.end&&end>record.start)){alert('该位置已有标注，双击标注可编辑。');return;}
   noteRecords.push({id:crypto.randomUUID(),index,start,end,expression:range.toString(),context:noteParagraphs.get(paragraph)||paragraph.textContent,note:''});if(saveNotes()){selection.removeAllRanges();redraw();openHighlightNote(article.querySelector(".custom-note[data-note-id="+CSS.escape(noteRecords.at(-1).id)+"]"));}
 };
 function redraw(){redrawHighlightParagraphs();}
 document.getElementById('note-save').onclick=()=>{pending.note=document.getElementById('note-body').value;const previous=noteRecords.findIndex(record=>record.id===pending.id);if(previous<0)noteRecords.push(pending);else noteRecords[previous]=pending;if(saveNotes()){dialog.close();redraw();}};
 document.getElementById('note-delete').onclick=()=>{const record=noteRecords.find(record=>record.id===pending.id);if(record)record.deletedAt=Date.now();if(saveNotes()){dialog.close();redraw();}};
 document.getElementById('note-close').onclick=()=>dialog.close();
 document.getElementById('note-highlight').onchange=event=>article.classList.toggle('notes-highlight',event.target.checked);
 document.getElementById('note-blank').onchange=event=>article.classList.toggle('notes-blank',event.target.checked);
 article.classList.add('notes-highlight');

 const noteTimers=new WeakMap();
 function toggleNote(mark){clearTimeout(noteTimers.get(mark));mark.classList.toggle('note-open');if(mark.classList.contains('note-open'))noteTimers.set(mark,setTimeout(()=>mark.classList.remove('note-open'),5000));}
 article.addEventListener('click',event=>{if(event.target.closest('.note-return'))return;const mark=event.target.closest('.custom-note');if(mark&&!getSelection().toString()){if(event.detail<2)toggleNote(mark);}});
 article.addEventListener('dblclick',event=>{if(event.target.closest('.note-return'))return;const mark=event.target.closest('.custom-note');if(mark){clearTimeout(noteTimers.get(mark));mark.classList.remove("note-open");edit({...noteRecords.find(record=>record.id===mark.dataset.noteId)});}});
 const popup=document.createElement('div');popup.id='selection-actions';popup.hidden=true;popup.setAttribute('role','toolbar');popup.setAttribute('aria-label','选中文字操作');
 const add=document.createElement('button'),remove=document.createElement('button');add.textContent='高亮';remove.textContent='取消标注短语';popup.append(add,remove);document.body.append(popup);let selectedRange;
 popup.onmousedown=event=>event.preventDefault();
 function selectedMarks(){return selectedRange?[...article.querySelectorAll('.custom-note')].filter(mark=>selectedRange.intersectsNode(mark)):[];}
 function showSelection(){const selection=getSelection();popup.hidden=true;selectedRange=undefined;if(!selection.rangeCount||selection.isCollapsed||!selection.toString().trim())return;const range=selection.getRangeAt(0);const element=node=>node.nodeType===1?node:node.parentElement;const start=element(range.startContainer),end=element(range.endContainer);if(!article.contains(start)||!article.contains(end)||start.closest('textarea,[contenteditable=true],.note-back,.outline-row'))return;const paragraph=start.closest('.paragraph');if(!paragraph||paragraph!==end.closest('.paragraph'))return;selectedRange=range.cloneRange();const marks=selectedMarks();add.disabled=marks.length>0;remove.disabled=!marks.length;const bounds=range.getBoundingClientRect();popup.hidden=false;popup.style.left=Math.max(8,Math.min(bounds.left,innerWidth-popup.offsetWidth-8))+'px';popup.style.top=Math.max(document.querySelector('header').getBoundingClientRect().bottom+4,Math.min(bounds.bottom+6,innerHeight-popup.offsetHeight-8))+'px';}
 let selectionTimer;document.addEventListener('selectionchange',()=>{clearTimeout(selectionTimer);selectionTimer=setTimeout(showSelection,100);});
 add.onclick=()=>{if(!selectedRange)return;const selection=getSelection();selection.removeAllRanges();selection.addRange(selectedRange);document.getElementById('note-add').click();popup.hidden=true;};
 remove.onclick=()=>{const ids=new Set(selectedMarks().map(mark=>mark.dataset.noteId));for(const record of noteRecords)if(ids.has(record.id))record.deletedAt=Date.now();if(saveNotes()){getSelection().removeAllRanges();redraw();}popup.hidden=true;};
 document.addEventListener('keydown',event=>{if(event.key==='Escape')popup.hidden=true;});window.addEventListener('scroll',()=>{popup.hidden=true;},{passive:true});
 article.addEventListener('keydown',event=>{if(event.target.matches('.custom-note')&&['Enter',' '].includes(event.key)){event.preventDefault();toggleNote(event.target);}});
}

function renderInline(target,text){target.replaceChildren();for(const part of inlineMarkdown(text)){const element=document.createElement(part.tag);element.textContent=part.text;target.append(element);}}
function updateToc(){
 const panel=document.getElementById('document-outline'),list=document.getElementById('toc-list');list.replaceChildren();panel.hidden=document.getElementById('reader').hidden;
 const headings=document.querySelectorAll('#article h1,#article h2,#article h3,#article h4,#article h5,#article h6');
 for(const [index,heading] of [...headings].entries()){heading.id='heading-'+index;const link=document.createElement('a');link.href='#'+heading.id;link.textContent=heading.textContent;link.onclick=event=>{event.preventDefault();for(const item of list.children)item.classList.remove('toc-active');link.classList.add('toc-active');heading.scrollIntoView({block:'start'});};list.append(link);}
 if(!headings.length)list.textContent='暂无标题（使用 #、##、###）';
}
function initEditorTools(){
 const input=$('input');
 $('highlight-text').onclick=()=>{
  const a=input.selectionStart,b=input.selectionEnd;
  if(a===b)return;
  input.setRangeText('=='+input.value.slice(a,b)+'==',a,b,'select');
  $('markdown').checked=true;input.dispatchEvent(new Event('input',{bubbles:true}));
  void editSourceMeaning(a);
 };
 input.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.code==='KeyH'){e.preventDefault();$('highlight-text').click();}
 });
}

function createOutlineCard(block,ordinal){
 const row=document.createElement('div');row.className='outline-row';
 const front=document.createElement('button');front.type='button';front.className='outline-card';renderInline(front,block.text);front.setAttribute('aria-expanded','false');
 const back=document.createElement('div');back.className='inline-card-back';back.hidden=true;
 const editor=document.createElement('textarea');editor.className='inline-note-editor';editor.setAttribute('aria-label','编辑背面：'+block.text);editor.placeholder='在这里填写中文意思或笔记…';editor.value=block.back;
 const close=document.createElement('button');close.type='button';close.textContent='返回正面';close.className='card-return';
 const display=document.createElement('button');display.type='button';display.className='card-back-display';display.textContent=block.back||'空白笔记';display.title=block.back||'点击返回正面';
 const pencil=document.createElement('button');pencil.type='button';pencil.className='card-pencil';pencil.textContent='✎';pencil.setAttribute('aria-label','编辑背面');pencil.title='编辑背面';
 editor.hidden=true;close.hidden=true;
 let autoRestore;
 front.onclick=()=>{clearTimeout(autoRestore);autoRestore=setTimeout(restore,5000);front.style.visibility='hidden';back.hidden=false;front.setAttribute('aria-expanded','true');};
 function restore(){clearTimeout(autoRestore);clearTimeout(returnTimer);back.hidden=true;front.style.visibility='';front.setAttribute('aria-expanded','false');editor.hidden=true;close.hidden=true;display.hidden=false;pencil.hidden=false;}
 let returnTimer;
 close.onclick=restore;display.onclick=event=>{clearTimeout(returnTimer);if(event.detail<2)returnTimer=setTimeout(restore,350);};
 function beginEdit(){clearTimeout(autoRestore);clearTimeout(returnTimer);display.hidden=true;pencil.hidden=true;editor.hidden=false;close.hidden=false;editor.focus();}
 display.ondblclick=event=>{event.preventDefault();beginEdit();};
 pencil.onclick=beginEdit;
 editor.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();restore();}};
 editor.oninput=()=>{
   display.textContent=editor.value||'空白笔记';display.title=editor.value;
   const blocks=outlineBlocks(document.getElementById('input').value).filter(item=>item.back!==undefined),target=blocks[ordinal];if(!target)return;
   const lines=document.getElementById('input').value.replace(/\r\n?/g,'\n').split('\n');
   const replacement=editor.value.split('\n').map(line=>'  - '+line);
   lines.splice(target.sourceStart+1,target.sourceEnd-target.sourceStart-1,...replacement);
   document.getElementById('input').value=lines.join('\n');current=document.getElementById('input').value;dirty=true;queueSave();
   void migrateHighlightNotes(current);
   clearTimeout(row.saveTimer);row.saveTimer=setTimeout(()=>void archiveMaterial(),800);
 };
 back.append(display,pencil,editor,close);row.append(front,back);return row;
}

const $=id=>document.getElementById(id);
let dictionary,db,current='',saved,reading=false,rendering=false,saveTimer,dirty=false,revision=0;
let library,activeMaterial,materialTitle='',archivedText='',archivedLanguage='',archivedMarkdown=false,resolveStorage;
const storageReady=new Promise(resolve=>{resolveStorage=resolve;});
const status=message=>{$('status').textContent=message;};
const flips=new Flips(button=>{button.classList.remove('flipped');button.querySelector('.meaning')?.remove();button.removeAttribute('title');button.removeAttribute('aria-label');button.setAttribute('aria-pressed','false');});
const dictionaries=new Map();
const sources={ja:['',''],en:['FLOW_DICTIONARY','dictionary-local.js'],es:['FLOW_ES','dictionary-es.js'],fr:['FLOW_FR','dictionary-fr.js']};
function settings(){try{localStorage.setItem('flow-settings',JSON.stringify({flip:$('flip').checked,language:$('language').value,size:$('size').value,dark:document.body.classList.contains('dark')}));}catch{}}
try{const value=JSON.parse(localStorage.getItem('flow-settings')||'{}');$('size').value=Math.min(32,Math.max(16,Number(value.size)||22));$('language').value=sources[value.language]?value.language:'en';$('flip').checked=value.flip!==false;document.body.classList.toggle('dark',!!value.dark);}catch{}
function applySize(){document.documentElement.style.setProperty('--reading-size',$('size').value+'px');}
function themeLabel(){$('theme').textContent=document.body.classList.contains('dark')?'浅色':'深色';}
applySize();themeLabel();
$('size').oninput=()=>{applySize();settings();};
$('theme').onclick=()=>{document.body.classList.toggle('dark');themeLabel();settings();};
new ResizeObserver(entries=>document.documentElement.style.setProperty('--toolbar-height',entries[0].target.offsetHeight+12+'px')).observe(document.querySelector('header'));
async function selectDictionary(){
  const language=$('language').value;
  dictionary=undefined;$('article').lang=language;
  if(!$('flip').checked||language==='ja'){$('dict-info').textContent='纯文本模式';return;}
  if(!dictionaries.has(language)){
    const [name,path]=sources[language];
    dictionaries.set(language,new Promise((resolve,reject)=>{
      if(window[name]){resolve(window[name]);return;}
      const script=document.createElement('script');script.src=path;
      script.onload=()=>window[name]?resolve(window[name]):reject(Error('missing dictionary'));
      script.onerror=()=>{script.remove();reject(Error('dictionary load failed'));};
      document.head.append(script);
    }));
  }
  $('dict-info').textContent='正在加载本地词典…';
  try{const value=await dictionaries.get(language);if($('language').value===language&&$('flip').checked){dictionary=value;$('dict-info').textContent='本地词典已就绪';}}
  catch{dictionaries.delete(language);if($('language').value===language)status('词典加载失败，请保留完整文件夹后重试。');}
}
try{
  const request=indexedDB.open('flow-reader',2);
  request.onupgradeneeded=()=>{for(const name of ['reading','materials','catalog'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name,name==='reading'?undefined:{keyPath:'id'});};
  request.onerror=()=>{status('无法保存到本地，仍可阅读。');resolveStorage();};
  request.onblocked=()=>{status('请关闭其他旧版阅读页面以启用历史保存。');resolveStorage();};
  request.onsuccess=()=>{
    db=request.result;
    library=historyStore(db);resolveStorage();
    db.onversionchange=()=>{db.close();library=undefined;db=undefined;};
    const transaction=db.transaction('reading'),record=transaction.objectStore('reading').get('latest'),position=transaction.objectStore('reading').get('position');
    transaction.oncomplete=()=>{if(!reading&&!dirty&&!$('input').value&&record.result){saved=record.result;activeMaterial=saved.vaultId;if(position.result?.revision===saved.revision)saved.progress=position.result.progress;$('input').value=saved.text;$('markdown').checked=!!saved.markdown;revision=saved.revision||0;$('resume').hidden=false;
      if(activeMaterial)library.get(activeMaterial).then(doc=>{if(doc?.id===activeMaterial&&doc.title){materialTitle=doc.title;editingSource=doc.text;if(doc.isPdf)void displayPdf(doc);rememberTab();}});
      rememberTab();renderEditor();}};
    if(dirty)persist();
  };
}catch{status('无法保存到本地，仍可阅读。');resolveStorage();}
function newVaultId(){
 return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function archiveMaterial(source={}){
  if(pdfState)return;
  const text=$('input').value,language=$('language').value,markdown=$('markdown').checked,title=materialTitle;
  if(!text.trim())return;
  await storageReady;if(!library)return;
  if(activeMaterial&&text===archivedText&&language===archivedLanguage&&markdown===archivedMarkdown)return;
  const tab=vaultTabs[tabIndex];
  const id=activeMaterial||(tab.draftId??=newVaultId());
  try{const meta=await library.save({text,language,markdown,title,outline:$('outline').checked,id,...source,...(!activeMaterial?{fileId:source.fileId||id}:{})});if(tab===vaultTabs[tabIndex]&&$('input').value===text&&$('language').value===language){activeMaterial=meta.id;
    if(saved?.vaultId!==meta.id){dirty=true;persist();}
    archivedText=text;archivedLanguage=language;archivedMarkdown=markdown;}}
  catch{status('材料历史保存失败，请保留原文件。');}
}
$('history-open').onclick=async()=>{
  $('history-dialog').showModal();$('history-list').textContent='正在读取…';await storageReady;
  if(!library){$('history-list').textContent='本地存储不可用。';return;}
  try{const records=await library.list();$('history-list').replaceChildren();if(!records.length)$('history-list').textContent='暂无历史材料。';
    for(const record of records){const button=document.createElement('button');button.className='history-item';const title=document.createElement('strong');title.textContent=record.title;const meta=document.createElement('small');meta.textContent=({en:'英语',es:'西班牙语',fr:'法语'}[record.language]||'英语')+' · '+new Date(record.importedAt).toLocaleDateString()+' · '+Math.round(record.progress*100)+'%';button.append(title,meta);button.onclick=async()=>{if(rendering)return;persist();const material=await library.get(record.id);if(!material.text){status('材料不存在。');return;}materialTitle=material.title;activeMaterial=material.id;archivedText=material.text;archivedLanguage=material.language;archivedMarkdown=material.markdown;$('input').value=material.text;$('language').value=material.language;$('markdown').checked=material.markdown;dirty=true;$('history-dialog').close();await start(material.progress||0);};$('history-list').append(button);}
  }catch{$('history-list').textContent='历史读取失败，请重试。';}
};
$('history-close').onclick=()=>$('history-dialog').close();
function progress(){return reading?Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)):saved?.progress||0;}
function persist(){
  if(!db||rendering)return;
  try{
    const transaction=db.transaction('reading','readwrite'),store=transaction.objectStore('reading');
    if(dirty){
      revision++;saved={vaultId:activeMaterial,text:reading?current:$('input').value,markdown:$('markdown').checked,revision,progress:reading?progress():0};
      store.put(saved,'latest');dirty=false;
    }
    store.put({revision,progress:reading?progress():saved?.progress||0},'position');
    if(reading&&!pdfState&&activeMaterial&&current===archivedText)void library?.position(activeMaterial,progress()).catch(()=>status('历史进度保存失败。'));
    transaction.onerror=()=>{dirty=true;status('保存失败，请保留原文。');};
  }catch{dirty=true;status('保存失败，请保留原文。');}
}
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(persist,800);}
$('input').oninput=()=>{dirty=true;queueSave();};
$('markdown').onchange=()=>{dirty=true;queueSave();};
window.addEventListener('scroll',()=>{if(reading&&!rendering)queueSave();},{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)persist();});
window.addEventListener('pagehide',persist);
let observer,partsByParagraph=new WeakMap();
function wordNodes(text){
  const fragment=document.createDocumentFragment();
  for(const token of tokenize(text,$('language').value)){
    if(!token.word){fragment.append(document.createTextNode(token.value));continue;}
    const button=document.createElement('button');button.className='word';button.type='button';button.dataset.word=token.value;button.setAttribute('aria-pressed','false');
    const original=document.createElement('span');original.className='original';original.textContent=token.value;button.append(original);fragment.append(button);
  }
  return fragment;
}
function fillParagraph(paragraph,interactive){
  const parts=partsByParagraph.get(paragraph);
  if(!parts)return;
  const fragment=document.createDocumentFragment();
  for(const part of parts){const span=document.createElement(part.tag);if(interactive)span.append(wordNodes(part.text));else span.textContent=part.text;fragment.append(span);}
  paragraph.replaceChildren(fragment);decorateNotes(paragraph);applyHighlightPreferences();
}
function observeParagraphs(){
  observer?.disconnect();
  if(!$('flip').checked)return;
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const paragraph=entry.target;
      if(entry.isIntersecting&&!paragraph.dataset.active){fillParagraph(paragraph,true);paragraph.dataset.active='1';}
      else if(!entry.isIntersecting&&paragraph.dataset.active&&!paragraph.contains(document.activeElement)&&!paragraph.querySelector('.flipped,.custom-note')){
        fillParagraph(paragraph,false);delete paragraph.dataset.active;
      }
    }
  },{rootMargin:'600px 0px'});
  for(const paragraph of $('article').children)observer.observe(paragraph);
}
async function start(position=0,caret=null){
  if(pdfState)return;
  if(rendering)return;
  const text=$('input').value;if(!text.trim()){status('请先粘贴文章。');return;}
  rendering=true;await syncEdits(text);await prepareNotes(text);clearTimeout(saveTimer);observer?.disconnect();flips.reset();
  dirty=dirty||text!==current;current=text;reading=true;document.body.classList.add('reading-mode');
  $('editor').hidden=true;$('reader').hidden=false;$('reading-tools').hidden=false;$('edit').hidden=false;
  $('language').disabled=true;$('flip').disabled=true;$('start').disabled=true;
  $('article').replaceChildren();partsByParagraph=new WeakMap();
  status('正在排版…');
  let count=0,fragment=document.createDocumentFragment(),batch=0,noteIndex=0,cardIndex=0;
  const listCards=$('outline').checked && /^[-+*]\s+.+\r?\n[ \t\u00a0]+[-+*]\s+/m.test(text);
  if(listCards)$('markdown').checked=true;
  const blocks=$('markdown').checked?($('outline').checked?outlineBlocks(text):markdownBlocks(text)):[{tag:'div',text}];
  const offsets=[0];
  for(const match of text.matchAll(/\n/g))offsets.push(match.index+1);
  let sourceLine=0;
  for(const block of blocks){
    const line=block.sourceStart??sourceLine;
    let sourceOffset=offsets[line]??text.length;
    let blockStart=sourceOffset;
    sourceLine=block.sourceEnd??(line+1);
    if(block.tag==='pre')sourceLine+=block.text.split('\n').length;
    if($('markdown').checked && block.tag!=='pre' && block.text.trim()){
      const prefix=text.slice(sourceOffset,offsets[line+1]).indexOf(block.text);
      if(prefix>0)sourceOffset+=prefix;
    }
    if(block.back!==undefined){$('article').append(fragment);fragment=document.createDocumentFragment();const card=createOutlineCard(block,cardIndex++);card.dataset.sourceOffset=sourceOffset;card.dataset.blockStart=blockStart;$('article').append(card);continue;}
    const chunks=block.text.match(/[\s\S]{1,1800}(?:\s|$)|[\s\S]{1,1800}/g)||[''];
    for(const chunk of chunks){
      const paragraph=document.createElement(block.tag);paragraph.className='paragraph';paragraph.dataset.noteIndex=noteIndex++;
      paragraph.dataset.blockStart=blockStart;paragraph.dataset.sourceOffset=sourceOffset;sourceOffset+=chunk.length;blockStart=sourceOffset;
      const parts=$('markdown').checked&&block.tag!=='pre'?inlineMarkdown(chunk):[{tag:'span',text:chunk}];
      partsByParagraph.set(paragraph,parts);fillParagraph(paragraph,false);fragment.append(paragraph);
      for(const part of parts)count+=(part.text.match(/[\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*/gu)||[]).length;
      if(++batch%100===0){$('article').append(fragment);fragment=document.createDocumentFragment();await new Promise(requestAnimationFrame);}
    }
  }
  $('article').append(fragment);$('count').textContent=count.toLocaleString()+' 词';status('');
  $('language').disabled=false;$('flip').disabled=false;$('start').disabled=false;
  await new Promise(requestAnimationFrame);if(caret===null||caret===0)scrollTo(0,position*Math.max(0,document.documentElement.scrollHeight-innerHeight));
  else locateEditorCaret(caret);
  applyHighlightPreferences();rendering=false;updateToc();setupSections();observeParagraphs();persist();void archiveMaterial().then(rememberTab);void selectDictionary();
}
function rerender(){
  flips.reset();settings();
  if(reading)void start(progress());else if(!$('flip').checked){dictionary=undefined;$('dict-info').textContent='纯文本模式';}
}
$('flip').onchange=rerender;
$('language').onchange=rerender;
function locateEditorCaret(caret){
  const blocks=[...$('article').children];
  const target=blocks.reverse().find(el=>Number(el.dataset.blockStart)<=caret)||blocks.at(-1);
  if(!target)return;
  target.scrollIntoView({block:'center',behavior:'instant'});
  if(target.offsetHeight<100||target.matches('.outline-row'))return;
  let remaining=Math.max(0,caret-Number(target.dataset.sourceOffset));
  const walker=document.createTreeWalker(target,NodeFilter.SHOW_TEXT);
  for(let node;node=walker.nextNode();){
    if(node.parentElement.closest('.note-back,.note-return,.meaning,.markdown-note-back'))continue;
    if(remaining>node.length){remaining-=node.length;continue;}
    const range=document.createRange();
    range.setStart(node,remaining);range.collapse(true);
    const rect=range.getBoundingClientRect();
    if(rect.height)window.scrollBy(0,rect.top-innerHeight*.4);
    break;
  }
}
$('start').onclick=()=>{
  const input=$('input');
  readFromEditor();
};
$('resume').onclick=()=>start(saved?.progress||0);
$('edit').onclick=()=>{if(rendering)return;const anchor=editorAnchor($('article'));const offset=readingOffset();editingSource=current;persist();reading=false;document.body.classList.remove('reading-mode');observer?.disconnect();flips.reset();$('reader').hidden=true;$('document-outline').hidden=true;$('reading-tools').hidden=true;$('edit').hidden=true;$('editor').hidden=false;$('resume').hidden=false;renderEditor();inputAt(offset);restoreEditorAnchor(editorView,anchor);};

$('file').onchange=async()=>{
 const file=$('file').files[0];if(!file)return;
 try{
  if(file.type==="application/pdf"||/\.pdf$/i.test(file.name))return await importPdf(file);
  const imported=await unpackMarkdown(await file.text());
  await snapshotTab();
  const candidates=(await vaultFiles()).filter(r=>(r.sourceName||r.title)===file.name);
  let prior;
  for(const r of candidates){
   const doc=await library.get(r.id);
   if(doc.text===imported.text){await openVaultTab(r.id);return;}
   if(candidates.length===1&&sameVaultText(doc.text,imported.text))prior=r;
  }
  await openVaultTab();editingSource=null;
  $('input').value=imported.text;materialTitle=prior?.title||file.name;activeMaterial=undefined;
  $('markdown').checked=imported.markdown??/\.(md|markdown)$/i.test(file.name);
  dirty=true;queueSave();
  await archiveMaterial({sourceName:file.name,fileId:prior?.fileId});
  if(activeMaterial&&prior){
   folders.files[activeMaterial]=folders.files[prior.id]||'';
   folders.tags[activeMaterial]=materialTags(prior.id);
   saveFolders();
  }
  rememberTab();renderEditor();scrollTo(0,0);status('已导入 '+file.name);
 }catch{status('无法读取此文件。');}finally{$('file').value='';}
};
function toggle(event){
  if(!$('flip').checked||rendering)return;
  const button=event.target.closest('.word');if(!button||button.closest('.custom-note'))return;
  if(event.type==='contextmenu')event.preventDefault();
  if(!dictionary){status('词典正在加载，请稍后再点。');return;}
  if(event.type==='click'&&window.getSelection()?.toString())return;
  const meaning=chineseMeaning(lookup(dictionary,button.dataset.word,$('language').value,window['FORMS_'+$('language').value.toUpperCase()]||{}));
  flips.toggle(button,()=>{button.classList.add('flipped');button.setAttribute('aria-pressed','true');const label=document.createElement('span');label.className='meaning';label.textContent=meaning||'未收录';button.title=label.textContent;button.setAttribute('aria-label',label.textContent+'，再次点击恢复');button.append(label);});
}
$('article').addEventListener('click',toggle);$('article').addEventListener('contextmenu',toggle);
initNotes();initEditorTools();
$('outline').onchange=()=>{if(reading)void start(progress());else renderEditor();};
$('save-markdown').onclick=async()=>{const text=await portableMarkdown($('input').value);if(!text.trim()){status('没有可保存的内容。');return;}const name=(materialTitle||'学习笔记').replace(/\.(txt|markdown|md)$/i,'')+'.md';try{if(window.showSaveFilePicker){const handle=await showSaveFilePicker({suggestedName:name,types:[{description:'Markdown',accept:{'text/markdown':['.md']}}]});const stream=await handle.createWritable();await stream.write(text);await stream.close();status('Markdown 已保存。');}else{const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);status('已下载 Markdown，请保存到项目 materials 文件夹。');}}catch(error){if(error.name!=='AbortError')status('保存失败：'+error.message);}};


// Material search and names are independent of the text hash and note IDs.
const historySearch=document.createElement('form');historySearch.className='history-search';
const searchInput=document.createElement('input');searchInput.type='search';searchInput.placeholder='搜索历史材料';searchInput.setAttribute('aria-label','搜索历史材料标题或正文');
const searchButton=document.createElement('button');searchButton.textContent='搜索';searchButton.type='submit';historySearch.append(searchInput,searchButton);
$('history-list').before(historySearch);
let historyGeneration=0;
async function showHistory(){
 trashMenu.hidden=true;
 const version=++historyGeneration;await storageReady;if(!library){$('history-list').textContent='本地存储不可用。';return;}
 try{
  await cleanVaultTrash();
  const files=await vaultFiles(true),query=searchInput.value.trim().toLocaleLowerCase();
  if(version!==historyGeneration)return;
  const inTrash=folder===trashFolder,live=files.filter(r=>!r.trashedAt);
  const records=inTrash?files.filter(r=>r.trashedAt).sort((a,b)=>b.trashedAt-a.trashedAt):live;
  drawFolders(live,files.length-live.length);
  refreshFileTags(live,inTrash);
  const matches=[];
  for(const record of records){
   const tags=materialTags(record.id);
   if(!inTrash&&(!inFolder(record.id)||(fileFilter.value&&!tags.includes(fileFilter.value))))continue;
   if(!query||record.title.toLocaleLowerCase().includes(query))matches.push(record);
   else {const material=await library.get(record.id);if(material.text?.toLocaleLowerCase().includes(query))matches.push(record);}
  }
  if(version!==historyGeneration)return;
  resetVaultSelection(matches,inTrash);
  $('history-list').replaceChildren();
  if(!matches.length)$('history-list').textContent=query?'没有找到匹配材料。':inTrash?'垃圾箱为空':'暂无历史材料。';
  for(const record of matches){
   const row=document.createElement('div');row.className='history-result';
   const open=document.createElement('button');open.className='history-item';
   const title=document.createElement('strong');title.textContent=record.title;
   const meta=document.createElement('small');meta.textContent=new Date(record.importedAt).toLocaleDateString();open.append(title,meta);
   const check=bindVaultSelection(row,record,open);
   row.append(check);
   if(inTrash){
    meta.textContent='剩余 '+Math.ceil((record.trashedAt+trashLife-Date.now())/86400000)+' 天 · 到期永久删除';
    row.append(open,toolButton('恢复',()=>changeVaultTrash([record],true)));
    $('history-list').append(row);continue;
   }
   if(materialTags(record.id).length)meta.textContent+=' · '+materialTags(record.id).map(t=>'#'+t).join(' ');
   open.title='单击打开，双击改名，拖到文件夹归类';
   open.draggable=true;
   open.ondragstart=e=>{
    clearTimeout(openTimer);
    e.dataTransfer.effectAllowed='move';
    e.dataTransfer.setData('application/x-flow-id',record.id);
   };
   open.ondblclick=e=>{
    clearTimeout(openTimer);e.preventDefault();
    const field=document.createElement('input');field.value=record.title;field.maxLength=200;field.setAttribute('aria-label','材料标题');
    const confirm=document.createElement('button'),cancel=document.createElement('button');confirm.textContent='保存';cancel.textContent='取消';
    row.replaceChildren(field,confirm,cancel);field.focus();field.select();
    const commit=async()=>{const value=field.value.trim();if(!value){field.setCustomValidity('请输入标题');field.reportValidity();return;}confirm.disabled=true;try{await renameVaultMaterial(record.id,value);await showHistory();}catch{confirm.disabled=false;status('标题保存失败，请重试。');}};
    confirm.onclick=commit;cancel.onclick=showHistory;field.oninput=()=>field.setCustomValidity('');field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void commit();}if(e.key==='Escape')void showHistory();};
   };
   row.append(open);
   if(record.versions.length){
    const versions=document.createElement('select');
    versions.setAttribute('aria-label','查看历史版本');
    versions.add(new Option('旧版本 · '+record.versions.length,''));
    for(const old of record.versions)versions.add(new Option(new Date(old.updatedAt).toLocaleString()+' · '+old.title,old.id));
    versions.onchange=()=>{if(versions.value)void openVaultTab(versions.value);};
    row.append(versions);
   }
   $('history-list').append(row);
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
 if(vocabScope.value==="all")return showVaultWords();
 if(pdfState)return showPdfDictionary();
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
  wrapper.append(row,edit);
  attachWordActions(wrapper,{key:noteKey,id:target.dataset.noteId,lookup:target.matches('.custom-note')?null:highlightKey(target),word:front,note:back});
  dictionaryList.append(wrapper);wrapper.dataset.tags=JSON.stringify(materialTags(activeMaterial));
 }
 if(!dictionaryList.children.length)dictionaryList.textContent='当前材料还没有高亮词或列表卡片。';refreshTagFilter(dictionaryFilter,dictionaryList);dictionaryDialog.showModal();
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
highlightText.onkeydown=e=>{if(!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&e.key==='Enter'){e.preventDefault();saveNote.click();}};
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
const highlightRetentionMs=3*24*60*60*1000;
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
  const body=document.createElement('button');body.className='flow-dictionary-entry';const front=document.createElement('strong'),back=document.createElement('span');front.textContent=entry.front;back.textContent=entry.note||'暂无释义';body.append(front,back);body.title='已删除，保留 3 天';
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
let editingSource=null;
const newPage=document.createElement('button');
newPage.textContent='＋ 新建';
$('start').before(newPage);
newPage.onclick=()=>openVaultTab();
function readingOffset(){
 const top=document.querySelector('header').getBoundingClientRect().bottom+2;
 const article=$('article'),input=$('input');
 const focused=document.activeElement?.closest('.outline-row,.paragraph');
 const block=focused||[...article.children].find(el=>el.getBoundingClientRect().bottom>top);
 if(!block)return 0;
 const index=Array.from(article.children).indexOf(block);
 const rect=block.getBoundingClientRect();
 const text=block.querySelector('.outline-card')?.textContent||noteParagraphs.get(block)||block.textContent;
 const fragment=text.trim().replace(/^• /,'').slice(0,36);
 let from=0;
 for(const el of Array.from(article.children).slice(0,index)){
  const t=(el.querySelector('.outline-card')?.textContent||noteParagraphs.get(el)||'').trim().replace(/^• /,'').slice(0,36);
  if(t){const found=input.value.indexOf(t,from);if(found>=0)from=found+t.length;}
 }
 let offset=fragment?input.value.indexOf(fragment,from):-1;
 if(offset<0)offset=from;
 if(rect.height>80 && rect.top<top){
  const caret=document.caretPositionFromPoint?.(rect.left+6,top+12);
  if(caret&&block.contains(caret.offsetNode)){
   const range=document.createRange();range.selectNodeContents(block);range.setEnd(caret.offsetNode,caret.offset);
   offset+=range.toString().length;
  }else offset+=Math.floor(text.length*(top-rect.top)/rect.height);
 }
 return Math.min(offset,input.value.length);
}
function focusSource(offset){
 renderEditor();inputAt(offset);if(sourceInput.value)openSourceAt(offset,true);else activeLine?.focus();
}
function tagFilter(container,label){
 const select=document.createElement('select');select.setAttribute('aria-label',label);
 select.className='section-filter';container.before(select);return select;
}

const dictionaryFilter=tagFilter(dictionaryList,'按标签筛选辞书');
function refreshTagFilter(select,container){
 const old=select.value,items=[...container.children];
 const tags=items.map(el=>JSON.parse(el.dataset.tags||'[]'));
 const all=new Set(tags.flat());
 select.replaceChildren(new Option('全部标签',''));
 for(const tag of all)select.add(new Option(tag,tag));
 select.value=all.has(old)?old:'';
 select.onchange=()=>{
  items.forEach((el,i)=>el.hidden=!!select.value&&!tags[i].includes(select.value));
  if(container===dictionaryList)resetWordChecks();
 };
 select.onchange();
}
function setupSections(){
 const links=$('toc-list').querySelectorAll('a');
 let i=0;
 for(const block of $('article').children){
  if(!/^H[1-6]$/.test(block.tagName))continue;
  const link=links[i++];
  if(!link)continue;
  link.textContent=noteParagraphs.get(block)||block.textContent;
  link.title='拖动调整顺序，拖到新建可拆分本节';
  bindSectionDrag(link,i-1);
 }
}
async function materialKey(text){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return 'flow-notes-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
async function syncEdits(text){
 if(editingSource===null||editingSource===text)return;
 const old=await materialKey(editingSource),key=await materialKey(text);
 const prefs=JSON.parse(localStorage.getItem(old+':highlights')||'{}');
 const marksByText=new Map();
 const occurrences=value=>[...value.matchAll(/==([^=\n]+)==/g)].map(m=>m[1]);
 occurrences(text).forEach((word,i)=>{
  if(!marksByText.has(word))marksByText.set(word,[]);
  marksByText.get(word).push(i);
 });
 const mapped={};
 occurrences(editingSource).forEach((word,i)=>{
  const index=marksByText.get(word)?.shift(),key='mark:'+i+':'+word;
  if(index!==undefined&&prefs[key])mapped['mark:'+index+':'+word]=prefs[key];
  delete prefs[key];
 });
 Object.assign(prefs,mapped);
 const records=JSON.parse(localStorage.getItem(old)||'[]');
 const prior=JSON.parse(localStorage.getItem(key)||'[]');
 const lines=($('outline').checked?outlineBlocks(text):markdownBlocks(text)).filter(b=>b.back===undefined).map(b=>inlineMarkdown(b.text).map(p=>p.text).join(''));
 for(const record of records){
  if(prior.some(r=>r.id===record.id))continue;
  if($('markdown').checked&&lines[record.index]!==record.context){
   const match=lines.indexOf(record.context);
   if(match>=0)record.index=match;
   else if(lines[record.index]?.includes(record.expression)){
    record.context=lines[record.index];record.start=record.context.indexOf(record.expression);record.end=record.start+record.expression.length;
   }
  }
  prior.push(record);
 }
 localStorage.setItem(key,JSON.stringify(prior));
 localStorage.setItem(key+':highlights',JSON.stringify({...prefs,...JSON.parse(localStorage.getItem(key+':highlights')||'{}')}));
 editingSource=text;
}
async function portableMarkdown(text){
 if(!text.trim())return text;
 await syncEdits(text);
 const key=await materialKey(text);
 const notes=JSON.parse(localStorage.getItem(key)||'[]').filter(n=>!n.deletedAt);
 const prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
 for(const k in prefs)if(prefs[k].removed)prefs[k]={removed:true};
 if(!notes.length&&!Object.keys(prefs).length)return text;
 const data={notes,prefs,markdown:$('markdown').checked,outline:$('outline').checked};
 return text+'\n\n<!-- FlowReader:v1 '+JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('--','\\u002d\\u002d')+' -->\n';
}
async function unpackMarkdown(raw){
 const source=raw.replace(/\r\n?/g,'\n');
 const match=/\n\n<!-- FlowReader:v1 (.+) -->\s*$/.exec(source);
 if(!match)return {text:source};
 const text=source.slice(0,match.index),data=JSON.parse(match[1]),key=await materialKey(text);
 const notes=JSON.parse(localStorage.getItem(key)||'[]');
 for(const n of data.notes){
  if(typeof n.id==='string'&&typeof n.context==='string'&&typeof n.note==='string'&&typeof n.expression==='string'&&n.context.slice(n.start,n.end)===n.expression&&!notes.some(old=>old.id===n.id||old.index===n.index&&old.start===n.start))notes.push(n);
 }
 const prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
 for(const [k,v] of Object.entries(data.prefs)){
  if(!/^(section|mark|outline):/.test(k)||prefs[k]||!v)continue;
  prefs[k]={note:typeof v.note==='string'?v.note:'',removed:!!v.removed,tags:Array.isArray(v.tags)?v.tags.filter(t=>typeof t==='string'):[]};
 }
 localStorage.setItem(key,JSON.stringify(notes));localStorage.setItem(key+':highlights',JSON.stringify(prefs));
 $('outline').checked=!!data.outline;
 return {text,markdown:!!data.markdown};
}
const sourceNotes=new Map();
async function editSourceMeaning(start){
 const text=$('input').value;
 await syncEdits(text);
 editingSource=text;
 const key=await materialKey(text);
 const index=(text.slice(0,start).match(/==[^=\n]+==/g)||[]).length;
 const front=text.slice(start+2,text.indexOf('==',start+2));
 const dialog=document.createElement('dialog');dialog.className='highlight-note-editor';
 const area=document.createElement('textarea');area.placeholder='输入背面释义';
 const done=document.createElement('button');done.textContent='完成';
 const cancel=document.createElement('button');cancel.textContent='取消';cancel.onclick=()=>dialog.close();
 done.onclick=()=>{
  const prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
  prefs['mark:'+index+':'+front]={note:area.value};sourceNotes.clear();sourceNotes.set(text,prefs);
  localStorage.setItem(key+':highlights',JSON.stringify(prefs));dialog.close();
 };
 area.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();done.click();}};
 dialog.append(front,area,cancel,done);document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();area.focus();
}
function copyStudyText(event){
 if(event.target===$('input')&&!reading){
  const input=$('input'),a=input.selectionStart,b=input.selectionEnd;
  if(a===b)return;
  const text=input.value;
  const matches=[...text.matchAll(/==([^=\n]+)==/g)];
  const index=matches.findIndex(m=>a>=m.index&&b<=m.index+m[0].length&&a<=m.index+2&&b>=m.index+m[0].length-2);
  if(index<0)return;
  const front=matches[index][1];
  const note=(sourceNotes.get(text)||readHighlightPreferences())['mark:'+index+':'+front]?.note;
  if(!note)return;
  event.clipboardData.setData('text/plain','- '+front+'\n'+note.split('\n').map(t=>'  - '+t).join('\n'));
  event.preventDefault();
  if(event.type==='cut'){
   input.setRangeText('',matches[index].index,matches[index].index+matches[index][0].length,'start');
   input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  return;
 }
 const selection=getSelection();
 if(!reading||!event.clipboardData||!selection.rangeCount||selection.isCollapsed||document.querySelector('dialog[open]'))return;
 const range=selection.getRangeAt(0);
 if(!$('article').contains(range.commonAncestorContainer)||event.target.closest('textarea,input'))return;
 const cards=[];
 for(const el of $('article').querySelectorAll('.outline-row,.custom-note,mark')){
  if(!range.intersectsNode(el)||el.closest('.highlight-removed')||el.matches('mark')&&el.closest('.outline-row,.custom-note'))continue;
  const front=el.querySelector('.outline-card,.note-front')?.textContent||cleanHighlightText(el);
  const note=highlightNoteValue(el);
  if(front&&selection.toString().includes(front))cards.push({front,note});
 }
 if(!cards.length)return;
 const clone=range.cloneContents();
 clone.querySelectorAll('.inline-card-back,.note-back,.note-return,.meaning,.markdown-note-back').forEach(n=>n.remove());
 const selected=clone.textContent.trim();
 const onlyCards=selected.replace(/\s/g,'')===cards.map(c=>c.front).join('').replace(/\s/g,'');
 const entries=cards.map(c=>'- '+c.front+'\n'+c.note.split('\n').map(line=>'  - '+line).join('\n')).join('\n');
 event.clipboardData.setData('text/plain',(onlyCards?'':selection.toString()+'\n\n')+entries);
 event.preventDefault();
}
for(const action of ['copy','cut'])document.addEventListener(action,copyStudyText);

let draggedSection=null, movingSection=false;
function clearSectionDrag(){
 draggedSection=null;
 document.body.classList.remove('moving-section');
 document.querySelectorAll('[data-drop-edge]').forEach(el=>delete el.dataset.dropEdge);
}
function bindSectionDrag(link,index){
 link.draggable=true;
 link.ondragstart=e=>{
  if(movingSection||rendering){e.preventDefault();return;}
  draggedSection=index;
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',link.textContent);
  document.body.classList.add('moving-section');
 };
 link.ondragend=clearSectionDrag;
 link.ondragover=e=>{
  if(draggedSection===null)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  const list=$('toc-list'),rect=list.getBoundingClientRect();
  if(e.clientY<rect.top+22)list.scrollTop-=16;
  else if(e.clientY>rect.bottom-22)list.scrollTop+=16;
  link.dataset.dropEdge=e.clientY<link.getBoundingClientRect().top+link.offsetHeight/2?'before':'after';
 };
 link.ondragleave=()=>delete link.dataset.dropEdge;
 link.ondrop=e=>{
  if(draggedSection===null)return;
  e.preventDefault();e.stopPropagation();
  const from=draggedSection,after=link.dataset.dropEdge==='after';
  clearSectionDrag();void moveSection(from,index,after);
 };
}
newPage.ondragover=e=>{
 if(draggedSection===null)return;
 e.preventDefault();e.dataTransfer.dropEffect='move';newPage.dataset.dropEdge='new';
};
newPage.ondragleave=()=>delete newPage.dataset.dropEdge;
newPage.ondrop=e=>{
 if(draggedSection===null)return;
 e.preventDefault();const from=draggedSection;clearSectionDrag();void moveSection(from,null);
};
function planSections(levels,from,target,after){
 const order=levels.map((_,i)=>i);
 function end(i){
  let j=i+1;while(j<levels.length&&levels[j]>levels[i])j++;
  return j;
 }
 const stop=end(from),group=order.slice(from,stop);
 if(target!==null&&target>=from&&target<stop)return null;
 const remaining=order.filter(i=>i<from||i>=stop);
 if(target===null)return {remaining,group};
 const at=after?end(target):target;
 const slot=remaining.filter(i=>i<at).length;
 remaining.splice(slot,0,...group);
 if(remaining.every((n,i)=>n===i))return null;
 return {remaining,group:[]};
}
function collectSections(text){
 const chunks=[{lines:[],blocks:[]}];
 let fence='';
 for(const line of text.split('\n')){
  const boundary=line.match(/^ {0,3}(`{3,}|~{3,})/);
  if(boundary){
   if(!fence)fence=boundary[1];
   else if(fence[0]===boundary[1][0]&&boundary[1].length>=fence.length)fence='';
  }
  if(!fence&&/^ {0,3}#{1,6}\s+/.test(line))chunks.push({lines:[],blocks:[]});
  chunks.at(-1).lines.push(line);
 }
 let i=0;
 for(const block of $('article').children){
  if(/^H[1-6]$/.test(block.tagName))i++;
  if(!chunks[i])throw Error('请重新开始阅读后再拖动标题。');
  chunks[i].blocks.push(block);
 }
 if(i!==chunks.length-1)throw Error('标题与正文不匹配，请先检查 Markdown 标题格式。');
 return chunks;
}
function sectionDocument(chunks){
 const text=chunks.flatMap(c=>c.lines).join('\n');
 const prefs=readHighlightPreferences(),next={},notes=[];
 let heading=0,paragraph=0,card=0,mark=0;
 for(const block of chunks.flatMap(c=>c.blocks)){
  if(/^H[1-6]$/.test(block.tagName)){
   const old='section:'+block.id.slice(8);
   if(prefs[old])next['section:'+heading]=prefs[old];
   heading++;
  }
  if(block.matches('.paragraph')){
   for(const record of noteRecords)if(record.index===Number(block.dataset.noteIndex))notes.push({...record,index:paragraph});
   paragraph++;
  }else if(block.matches('.outline-row')){
   const key=highlightKey(block);
   if(prefs[key])next[key.replace(/^outline:\d+:/,'outline:'+card+':')]=prefs[key];
   card++;
  }
  for(const el of block.querySelectorAll('mark')){
   const key=highlightKey(el);
   if(prefs[key])next[key.replace(/^mark:\d+:/,'mark:'+mark+':')]=prefs[key];
   mark++;
  }
 }
 return {text,notes,prefs:next};
}
async function moveSection(from,target,after=false){
 if(movingSection||rendering||!reading)return;
 movingSection=true;
 const article=$('article'),source=$('input').value;
 try{
  const chunks=collectSections(source),intro=chunks.shift();
  const plan=planSections(chunks.map(c=>Number(c.blocks[0].tagName[1])),from,target,after);
  if(!plan)return;
  const original=sectionDocument([intro,...plan.remaining.map(i=>chunks[i])]);
  const split=target===null;
  if(split&&!original.text.trim()){
   await archiveMaterial();
   if(!activeMaterial||archivedText!==source)throw Error('原文尚未保存，未移动。');
   $('edit').click();focusSource(0);
   status('该节包含全部正文，已在编辑页打开。相同内容只保留一份历史记录。');return;
  }
  if(original.text===source)return;
  const moved=split?sectionDocument(plan.group.map(i=>chunks[i])):original;
  const label=noteParagraphs.get(chunks[from].blocks[0])||'新建材料';
  await archiveMaterial();
  if(!library||!activeMaterial||archivedText!==source)throw Error('原文尚未保存，未移动。');
  const previous=await library.get(activeMaterial);
  const docs=split?[original,moved]:[original];
  const language=$('language').value,markdown=$('markdown').checked;
  for(const doc of docs){
   doc.key=await materialKey(doc.text);
   doc.id=doc===original?previous.id:(await materialKey(JSON.stringify([doc.text,language,markdown]))).slice('flow-notes-'.length);
   doc.title=doc===original?previous.title:label;
   if(doc!==original&&(await library.get(doc.id))?.text)throw Error('历史材料中已有相同正文，已停止移动以免覆盖笔记。');
  }
  if(!reading||source!==$('input').value||previous.id!==activeMaterial)return;
  const undo=new Map();
  try{
   for(const doc of docs){
    for(const [key,value] of [[doc.key,doc.notes],[doc.key+':highlights',doc.prefs]]){
     undo.set(key,localStorage.getItem(key));
     localStorage.setItem(key,JSON.stringify(value));
    }
   }
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(['catalog','materials'],'readwrite');
    tx.oncomplete=resolve;tx.onabort=()=>reject(Error('保存失败，原文已保留。'));
    for(const store of ['catalog','materials'])tx.objectStore(store).delete(previous.id);
    for(const doc of docs){
     const {id,title,text}=doc,now=Date.now();
     tx.objectStore('materials').add({id,title,text,language,markdown});
     tx.objectStore('catalog').add({id,title,language,markdown,progress:0,updatedAt:now,
      fileId:doc===original?previous.fileId:id,sourceName:doc===original?previous.sourceName:undefined,importedAt:doc===original?previous.importedAt:now,customTitle:doc===original?previous.customTitle:undefined});
    }
   });
  }catch(error){
   for(const [key,value] of undo)if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
   throw error;
  }
  if(folders.files[previous.id]){folders.files[original.id]=folders.files[previous.id];saveFolders();}
  if(split){vaultTabs[tabIndex]={id:original.id,title:original.title,reading:true};tabIndex=vaultTabs.push({})-1;}
  editingSource=null;materialTitle=moved.title;activeMaterial=moved.id;
  archivedText=moved.text;archivedLanguage=language;archivedMarkdown=markdown;
  $('input').value=moved.text;dirty=true;
  await start();
  if(split){
   $('edit').click();focusSource(0);status('已移到新页面，原文已保存到历史材料。');
  }else{
   article.querySelector('#heading-'+plan.remaining.indexOf(from))?.scrollIntoView({block:'center'});
  }
 }catch(error){status(error.message||'移动失败');}
 finally{movingSection=false;}
}

function exportStudyDocument(name,groups,subtitles){
 if(!groups.some(g=>g.rows.length)){alert('暂无可导出的内容。');return;}
 const dialog=document.createElement('dialog');dialog.className='dictionary-dialog export-choice';
 const title=document.createElement('h2');title.textContent='导出'+(subtitles?'字幕':'辞书');dialog.append(title);
 function option(label,action){
  const button=document.createElement('button');button.textContent=label;
  button.onclick=()=>{dialog.close();action();};dialog.append(button);
 }
 option('Markdown',()=>{
  const text=groups.map(group=>{
   const lines=group.rows.map(row=>{
    const time=row.time?'**'+row.time+'**':'';
    return subtitles?(time?time+'\n\n':'')+row.word:
     '- '+(time?time+' ':'')+row.word+'\n  - '+row.note.replaceAll('\n','\n    ');
   });
   return (subtitles?'':'## '+group.name+'\n\n')+lines.join(subtitles?'\n\n':'\n');
  }).join('\n\n');
  const a=document.createElement('a');a.download=name+'.md';
  a.href=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
 });
 option('PDF',()=>{
  const frame=document.createElement('iframe');
  frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;left:0;border:none';
  document.body.append(frame);
  const doc=frame.contentDocument;doc.title=name;
  const css=doc.createElement('style');
  css.textContent='@page{margin:16mm}body{font:12pt/1.65 sans-serif;color:#23362f;overflow-wrap:anywhere}h2{break-after:avoid;font-size:16pt}p{white-space:pre-wrap;break-inside:avoid;border-bottom:1px solid #ddd;padding-bottom:8px}small{color:#36725b}';
  doc.head.append(css);
  for(const group of groups){
   const h=doc.createElement('h2');h.textContent=group.name;doc.body.append(h);
   for(const row of group.rows){
    const p=doc.createElement('p'),time=doc.createElement('small');
    time.textContent=row.time?row.time+'  ':'';p.append(time);
    if(subtitles){
     row.word.split('==').forEach((part,i)=>{const span=doc.createElement(i%2?'mark':'span');span.textContent=part;p.append(span);});
    }else{
     const word=doc.createElement('strong');word.textContent=row.word;p.append(word,'\n'+row.note);
    }
    doc.body.append(p);
   }
  }
  frame.contentWindow.onafterprint=()=>setTimeout(()=>frame.remove(),500);
  frame.contentWindow.print();
 });
 option('取消',()=>{});
 const hint=document.createElement('small');hint.textContent='PDF 请在打印窗口选择「另存为 PDF」。';dialog.append(hint);
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
}
function toolButton(label,run){
 const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=run;return b;
}
const folders=JSON.parse(localStorage.getItem('flow-vault-v1')||'{"paths":[],"files":{}}');
const trashFolder=Symbol('trash');
let folder=null;
const folderTree=document.createElement('aside');
folderTree.className='vault-tree';
const vaultGrid=document.createElement('div');vaultGrid.className='vault-grid';
$('history-list').before(vaultGrid);vaultGrid.append(folderTree,$('history-list'));
function saveFolders(){localStorage.setItem('flow-vault-v1',JSON.stringify(folders));}
function inFolder(id){
 const path=folders.files[id]||'';
 return folder===null||path===folder||!!folder&&path.startsWith(folder+'/');
}
// Legacy records had a content hash but no stable file identity.
function sameVaultText(a,b){
 const clean=t=>t.replace(/==|\*\*|\s+/g,'');
 a=clean(a);b=clean(b);
 if(a===b)return true;
 if(Math.min(a.length,b.length)<16)return false;
 if(a.startsWith(b)||b.startsWith(a))return true;
 if(a.length>b.length)[a,b]=[b,a];
 const size=Math.min(48,Math.floor(a.length/8));
 let hits=0;
 for(let i=0;i<size;i++){
  const start=Math.floor(i*a.length/size);
  if(b.includes(a.slice(start,start+8)))hits++;
 }
 return hits>=size*.8;
}
async function vaultFiles(all=false){
 const list=await library.list(all),groups=new Map(),links=[];
 const getPath=r=>folders.files[r.id]||'';
 const key=r=>(r.sourceName||r.title).replace(/==/g,'').trim().normalize().toLowerCase();
 const texts=new Map();
 function body(r){
  if(!texts.has(r.id))texts.set(r.id,library.get(r.id).then(d=>d.text));
  return texts.get(r.id);
 }
 for(const r of list){
  if(!r.fileId)continue;
  if(!groups.has(r.fileId))groups.set(r.fileId,[]);
  groups.get(r.fileId).push(r);
 }
 for(const r of list){
  if(r.fileId)continue;
  let fileId=r.id;
  for(const [id,[head]] of groups){
   if(getPath(head)!==getPath(r)||key(head)!==key(r))continue;
   const [first,second]=await Promise.all([body(head),body(r)]);
   if(first&&second&&sameVaultText(first,second)){
    fileId=id;break;
   }
  }
  links.push([r.id,fileId]);
  if(!groups.has(fileId))groups.set(fileId,[]);
  groups.get(fileId).push({...r,fileId});
 }
 if(links.length)await library.linkFiles(links);
 return [...groups.values()].map(rows=>{
  rows.sort((a,b)=>b.updatedAt-a.updatedAt);
  const [head,...versions]=rows;
  return {...head,versions};
 }).sort((a,b)=>b.updatedAt-a.updatedAt);
}
folders.tags??={};
let openTimer;
function materialTags(id){return folders.tags[id]||[];}
const fileFilter=document.createElement('select');
fileFilter.setAttribute('aria-label','按材料标签筛选');
historySearch.insertBefore(fileFilter,searchInput);
fileFilter.onchange=()=>void showHistory();
function refreshFileTags(records,inTrash){
 const old=fileFilter.value,tags=new Set(records.flatMap(r=>materialTags(r.id)));
 fileFilter.hidden=inTrash;
 fileFilter.replaceChildren(new Option('全部标签',''));
 for(const tag of [...tags].sort())fileFilter.add(new Option(tag,tag));
 if(tags.has(old))fileFilter.value=old;
}
function pickedFiles(){return visibleFiles.filter(r=>selectedFiles.has(r.id));}
function editFileTags(){
 trashMenu.hidden=true;
 const picked=pickedFiles();
 if(!picked.length)return;
 const common=materialTags(picked[0].id).filter(t=>picked.every(r=>materialTags(r.id).includes(t)));
 const value=prompt(picked.length===1?'编辑材料标签，逗号分隔，留空清除':'编辑所选材料的共有标签，逗号分隔。各自独有的标签会保留。',common.join('，'));
 if(value===null)return;
 const tags=value.split(/[,，、\n]/).map(t=>t.trim().replace(/^#/,'')).filter(Boolean);
 for(const r of picked){
  const next=[...new Set([...materialTags(r.id).filter(t=>!common.includes(t)),...tags])];
  for(const doc of [r,...r.versions])folders.tags[doc.id]=next;
 }
 saveFolders();void showHistory();
}
function ensureFolders(path){
 let parent='';
 for(const name of path.split('/').map(x=>x.trim()).filter(Boolean)){
  parent=parent?parent+'/'+name:name;
  if(!folders.paths.includes(parent))folders.paths.push(parent);
 }
 return parent;
}
function createFolder(parent){
 const name=prompt(parent?'新建子文件夹 · '+parent:'新建文件夹，可用 / 分层')?.trim();
 if(!name)return;
 folder=ensureFolders(parent?parent+'/'+name:name);
 saveFolders();void showHistory();
}
function drawFolders(records,trashCount){
 const scroll=folderTree.scrollTop;
 folderTree.replaceChildren();
 const choose=(path,label)=>{
  const button=toolButton(label,()=>{folder=path;void showHistory();});
  button.classList.toggle('chosen',path===folder);
  if(path===trashFolder||!path)folderTree.append(button);
  else{
   const line=document.createElement('div');line.className='folder-line';
   const plus=toolButton('＋',()=>createFolder(path));plus.title='新建子文件夹';
   button.title=path+' · 右键重命名';
   line.style.paddingLeft=Math.min(84,(path.split('/').length-1)*13)+'px';
   line.append(button,plus);folderTree.append(line);
  }
  if(path===trashFolder||path===null)return;
  if(path)button.oncontextmenu=e=>{
   e.preventDefault();
   const next=prompt('重命名文件夹或修改完整路径',path)?.split('/').map(x=>x.trim()).filter(Boolean).join('/');
   if(!next||next===path||folders.paths.includes(next)||next.startsWith(path+'/'))return;
   const change=x=>x===path||x.startsWith(path+'/')?next+x.slice(path.length):x;
   folders.paths=folders.paths.map(change);ensureFolders(next);
   for(const id in folders.files)folders.files[id]=change(folders.files[id]);
   folder=next;saveFolders();void showHistory();
  };
  button.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='move';button.classList.add('drop-folder');};
  button.ondragleave=()=>button.classList.remove('drop-folder');
  button.ondrop=e=>{
   e.preventDefault();button.classList.remove('drop-folder');
   const id=e.dataTransfer.getData('application/x-flow-id');
   const moved=selectedFiles.has(id)?pickedFiles():records.filter(r=>r.id===id);
   for(const r of moved)for(const doc of [r,...r.versions])folders.files[doc.id]=path;
   saveFolders();void showHistory();
  };
 };
 choose(null,'全部材料 · '+records.length);choose(trashFolder,'垃圾箱 · '+trashCount);choose('','未分类');
 folderTree.append(toolButton('＋ 文件夹',()=>createFolder('')));
 const children=new Map();
 for(const path of folders.paths){
  const parent=path.slice(0,Math.max(0,path.lastIndexOf('/')));
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push(path);
 }
 const stack=(children.get('')||[]).sort().reverse();
 while(stack.length){
  const path=stack.pop();
  choose(path,'▸ '+path.split('/').pop());
  stack.push(...(children.get(path)||[]).sort().reverse());
 }
 folderTree.scrollTop=scroll;
}
let vaultTabs=[{}],tabIndex=0,switching=false;
const tabBar=document.createElement('div');tabBar.className='vault-tabs';
document.querySelector('header').append(tabBar);
let pendingTabClick;
async function renameVaultMaterial(id,value,target){
 if(id)await library.rename(id,value);
 if(id?activeMaterial===id:target===vaultTabs[tabIndex])materialTitle=value;
 vaultTabs.forEach((tab,index)=>{
  if(id?tab.id!==id:tab!==target)return;
  tab.title=value;
  const label=tabBar.children[index]?.firstElementChild;
  if(label)label.title=label.textContent=value;
 });
}
async function editTabTitle(index,button){
 if(switching||rendering)return;
 const field=document.createElement('input');
 field.value=button.textContent;
 field.setAttribute('aria-label','修改材料名称');
 field.style.cssText='width:15em;max-width:45vw;font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:5px;padding:4px';
 button.replaceWith(field);
 field.onkeydown=e=>{
  e.stopPropagation();
  if(e.isComposing)return;
  if(e.key==='Escape'){field.value='';field.blur();}
  if(e.key==='Enter'){e.preventDefault();field.blur();}
 };
 field.onblur=async()=>{
  const value=field.value.trim();
  field.replaceWith(button);
  if(!value||value===button.textContent)return;
  try{
   const tab=vaultTabs[index];
   if(index===tabIndex&&!activeMaterial&&$('input').value.trim()){
    await archiveMaterial();
    if(index!==tabIndex||!activeMaterial)throw Error();
   }
   const id=index===tabIndex?activeMaterial:tab.id;
   if(id)tab.id=id;
   await renameVaultMaterial(id,value,tab);
  }catch{status('标题保存失败，请重试。');}
 };
 field.focus();field.select();
}
function drawTabs(){
 tabBar.replaceChildren();
 vaultTabs.forEach((tab,i)=>{
  const group=document.createElement('div');group.classList.toggle('chosen',i===tabIndex);
  const button=toolButton(tab.title||'未命名',e=>{
   clearTimeout(pendingTabClick);
   if(i===tabIndex)return;
   if(!e.detail)return switchTab(i);
   pendingTabClick=setTimeout(()=>{if(button.isConnected)switchTab(i);},320);
  });
  button.ondblclick=e=>{
   clearTimeout(pendingTabClick);e.preventDefault();editTabTitle(i,button);
  };
  button.title=button.textContent;
  const close=toolButton('×',async()=>{
   if(rendering||switching)return;
   if(i===tabIndex){
    if(vaultTabs.length===1)await openVaultTab();
    else await switchTab(i?i-1:1);
    if(tabIndex===i)return;
   }
   vaultTabs.splice(i,1);if(tabIndex>i)tabIndex--;drawTabs();
  });
  close.title='关闭标签页';group.append(button,close);tabBar.append(group);
 });
 const selected=tabBar.children[tabIndex];
 if(selected)tabBar.scrollLeft+=selected.getBoundingClientRect().left-tabBar.getBoundingClientRect().left-tabBar.clientWidth/2+selected.offsetWidth/2;
}
function rememberTab(){
 const text=$('input').value;
 vaultTabs[tabIndex]={id:activeMaterial,title:materialTitle||text.trim().split('\n')[0].slice(0,48),reading,position:reading?progress():0,caret:$('input').selectionStart,outline:$('outline').checked};
 drawTabs();
}
async function snapshotTab(){
 if(pdfState){clearTimeout(pdfState.saveTimer);await savePdfState(pdfState);persist();rememberTab();return;}
 clearTimeout(saveTimer);persist();
 const text=$('input').value;
 if(text.trim()){
  await syncEdits(text);await archiveMaterial();
  if(!activeMaterial||archivedText!==text)throw Error('保存失败，请先导出 Markdown。');
 }else activeMaterial=undefined;
 rememberTab();
}
async function openVaultTab(id){
 const found=id?vaultTabs.findIndex(t=>t.id===id):-1;
 return switchTab(found<0?vaultTabs.length:found,id);
}
async function switchTab(index,id){
 if(switching||rendering)return;
 switching=true;
 try{
  await snapshotTab();
  if(id===undefined&&index<vaultTabs.length)id=vaultTabs[index].id;
  if(id&&id===activeMaterial)index=tabIndex;
  const tab=vaultTabs[index]||{id,reading:!!id};
  const doc=id?await library.get(id):null;
  if(id&&(!doc?.text||doc.trashedAt))throw Error('找不到材料。');
  $('history-dialog').close();
  if(index===tabIndex){return;}
  if(pdfState)leavePdf();else if(reading)$('edit').click();
  tabIndex=index;vaultTabs[index]=tab;
  editingSource=doc?.text??null;current='';activeMaterial=id;materialTitle=doc?.title||tab.title||'';tab.title=materialTitle;
  archivedText=$('input').value=doc?.text||'';
  archivedLanguage=$('language').value=doc?.language||$('language').value;
  archivedMarkdown=$('markdown').checked=doc?.markdown??true;
  $('outline').checked=tab.outline??doc?.outline??true;
  $('article').replaceChildren();noteRecords=[];noteKey='';dirty=true;
  $('resume').hidden=!doc;status('');drawTabs();
  if(doc?.isPdf)await displayPdf(doc);
  else if(tab.reading&&doc)await start(tab.position??doc.progress??0);
  else{persist();focusSource(tab.caret||0);}
 }catch(error){alert(error.message);throw error;}
 finally{switching=false;}
}
$('history-open').onclick=async()=>{
 try{await snapshotTab();}catch(e){alert(e.message);return;}
 $('history-dialog').showModal();searchInput.value='';void showHistory();
};
drawTabs();
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.key.toLowerCase()!=='h'||document.querySelector('dialog[open]'))return;
 if(reading&&!getSelection().isCollapsed&&$('article').contains(getSelection().anchorNode)){
  e.preventDefault();$('note-add').click();
 }else if(e.target===$('input')&&e.target.selectionStart!==e.target.selectionEnd){
  e.preventDefault();$('highlight-text').click();
 }
});
const vocabScope=document.createElement('select');
vocabScope.add(new Option('当前材料','current'));vocabScope.add(new Option('全部材料','all'));
vocabScope.onchange=()=>dictionaryButton.onclick();
const exportWords=toolButton('导出',()=>{
 const groups=new Map();
 for(const row of dictionaryList.querySelectorAll('.dictionary-edit-row:not(.deleted-highlight):not([hidden])')){
  const name=row.dataset.material||materialTitle||$('input').value.split('\n')[0]||'未命名';
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push({word:row.querySelector('strong').textContent,note:row.querySelector('span').textContent,time:''});
 }
 exportStudyDocument('Flow Reader 辞书',Array.from(groups,([name,rows])=>({name,rows})),false);
});
dismiss.before(vocabScope,exportWords);
async function vaultWords(doc){
 const key=await materialKey(doc.text),prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
 const records=JSON.parse(localStorage.getItem(key)||'[]'),words=[];
 let m=0,c=0,p=0;
 const add=(word,note,lookup,id)=>{
  if(!prefs[lookup]?.removed)words.push({key,id,lookup,word,note:note||'',tags:materialTags(doc.id)});
 };
 const blocks=!doc.markdown?[{text:doc.text,tag:'div'}]:doc.outline===false?markdownBlocks(doc.text):outlineBlocks(doc.text);
 for(const block of blocks){
  if(block.back!==undefined){
   const parts=inlineMarkdown(block.text),word=parts.map(a=>a.text).join('');
   add(word,block.back,'outline:'+(c++)+':'+word);m+=parts.filter(a=>a.tag==='mark').length;continue;
  }
  for(const chunk of block.text.match(/[\s\S]{1,1800}(?:\s|$)|[\s\S]{1,1800}/g)||['']){
   if(doc.markdown&&block.tag!=='pre')for(const item of inlineMarkdown(chunk))if(item.tag==='mark'){
    const lookup='mark:'+(m++)+':'+item.text;add(item.text,prefs[lookup]?.note,lookup);
   }
   for(const r of records)if(!r.deletedAt&&r.index===p)add(r.expression,r.note,null,r.id);
   p++;
  }
 }
 return words;
}
async function showVaultWords(){
 dictionaryList.textContent='正在读取…';exportWords.disabled=true;
 if(!dictionaryDialog.open)dictionaryDialog.showModal();
 try{
  await archiveMaterial();
  if(pdfState)await pdfState.writing;
  const fragment=document.createDocumentFragment();
  for(const info of await library.list()){
   const doc=await library.get(info.id);
   if(doc.isPdf){appendPdfEntries(doc,fragment,true);continue;}
   for(const entry of await vaultWords(doc)){
    const row=document.createElement('div');row.className='dictionary-edit-row';row.dataset.material=doc.title;
    row.dataset.tags=JSON.stringify(entry.tags);
    const jump=toolButton('',async()=>{
     dictionaryDialog.close();await openVaultTab(info.id);
     if(!reading)await start();
     const target=[...$('article').querySelectorAll('.custom-note,mark,.outline-row')].find(el=>(el.querySelector('.outline-card,.note-front')?.textContent||cleanHighlightText(el))===entry.word&&highlightNoteValue(el)===entry.note);
     target?.scrollIntoView({block:'center'});
    });
    jump.className='flow-dictionary-entry';
    const front=document.createElement('strong'),back=document.createElement('span'),source=document.createElement('small');
    front.textContent=entry.word;back.textContent=entry.note||'暂无释义';source.textContent=doc.title;
    jump.append(front,back,source);row.append(jump);attachWordActions(row,entry);fragment.append(row);
   }
  }
  if(vocabScope.value!=='all')return;
  dictionaryList.replaceChildren(fragment);
  if(!dictionaryList.children.length)dictionaryList.textContent='暂无高亮词汇';
  refreshTagFilter(dictionaryFilter,dictionaryList);
 }catch{dictionaryList.textContent='材料库读取失败';}
 finally{exportWords.disabled=false;}
}
const preview=document.createElement('dialog');preview.className='highlight-note-editor';
const detail=document.createElement('div');detail.style.whiteSpace='pre-wrap';detail.style.overflowWrap='anywhere';
let previewTarget;
preview.append(detail,toolButton('编辑',()=>{preview.close();openHighlightNote(previewTarget);}),toolButton('关闭',()=>preview.close()));
document.body.append(preview);
new MutationObserver(changes=>{
 if(document.querySelector('dialog[open]'))return;
 for(const {target} of changes){
  if(!target.matches('.custom-note.note-open,mark.markdown-note-open,.inline-card-back:not([hidden])'))continue;
  const back=target.querySelector('.note-back,.markdown-note-back,.card-back-display');
  if(!back?.offsetWidth||back.scrollHeight<=back.clientHeight&&back.scrollWidth<=back.clientWidth)continue;
  const card=back.closest('.custom-note,mark,.outline-row');
  if(!card)continue;
  const value=highlightNoteValue(card);if(!value)continue;
  previewTarget=card;detail.textContent=value;preview.showModal();break;
 }
}).observe($('article'),{subtree:true,attributes:true,attributeFilter:['class','hidden']});
$('note-body').addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();$('note-save').click();}
});
$('input').addEventListener('input',()=>{
 const active=tabBar.children[tabIndex]?.firstElementChild;
 if(active&&!materialTitle)active.textContent=$('input').value.trim().split('\n')[0].slice(0,48)||'未命名';
});
/* A portable snapshot. File handles stay in IndexedDB, never inside the file. */
const backupBar=document.createElement('div'),backupMessage=document.createElement('small');
backupBar.className='vault-backup';backupMessage.setAttribute('role','status');
const restoreInput=document.createElement('input');
restoreInput.type='file';restoreInput.accept='.json';restoreInput.hidden=true;
const saveDisk=toolButton('保存到电脑',()=>runBackup(()=>writeVault(false)));
const updateDisk=toolButton('更新本地备份',()=>runBackup(()=>writeVault(true)));
const restoreDisk=toolButton('恢复备份',()=>restoreInput.click());
updateDisk.hidden=true;
backupBar.append(saveDisk,updateDisk,restoreDisk,restoreInput);
$('history-close').before(backupBar);
backupMessage.className='vault-status';
historySearch.before(backupMessage);
let diskTarget=null;
storageReady.then(()=>{
 if(!db)return;
 const read=db.transaction('reading').objectStore('reading').get('vaultTarget');
 read.onsuccess=()=>{
  if(!diskTarget&&read.result?.handle&&window.showSaveFilePicker){
   diskTarget=read.result;updateDisk.hidden=false;
   backupMessage.textContent='已关联 '+diskTarget.handle.name+' · 手动更新';
  }
 };
});
async function runBackup(action){
 const buttons=[saveDisk,updateDisk,restoreDisk];
 buttons.forEach(b=>b.disabled=true);
 try{await action();}
 catch(error){backupMessage.textContent=error.name==='AbortError'?'操作已取消。':'操作失败 · '+error.message;}
 finally{buttons.forEach(b=>b.disabled=false);}
}
async function buildVault(){
 await snapshotTab();purgeDeletedHighlights();
 const materials=[];
 for(const item of await library.list(true)){
  const doc=await library.get(item.id);
  if(typeof doc.text!=='string')throw Error('材料读取不完整，请检查 '+item.title);
  const key=await materialKey(doc.text);
  if(doc.isPdf){doc.pdfNotes=doc.pdfNotes.filter(n=>!highlightExpired(n.deletedAt));doc.pdfData=await pdfBackup(item.id);}
  materials.push({...doc,fileTags:materialTags(item.id),folder:folders.files[item.id]||'',
   notes:JSON.parse(localStorage.getItem(key)||'[]'),
   highlights:JSON.parse(localStorage.getItem(key+':highlights')||'{}')});
 }
 if(!materials.length&&!folders.paths.length)throw Error('当前材料库为空。');
 return {format:'FlowReaderVault',version:1,savedAt:new Date().toISOString(),paths:folders.paths,materials};
}
async function writeVault(update){
 let handle;
 if(update){
  handle=diskTarget.handle;
  if(await handle.requestPermission({mode:'readwrite'})!=='granted')throw Error('无法写入，请重新选择保存位置。');
  const previous=await handle.getFile();
  if(previous.lastModified!==diskTarget.modified||previous.size!==diskTarget.size)throw Error('备份文件已在外部修改，请另存一份。');
 }else if(window.showSaveFilePicker){
  handle=await window.showSaveFilePicker({suggestedName:'Flow-Reader-Vault.json',types:[{description:'Flow Reader 备份',accept:{'application/json':['.json']}}]});
 }
 backupMessage.textContent='正在整理材料…';
 const data=await buildVault();
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
 if(!handle){
  const a=document.createElement('a');a.download='Flow-Reader-Vault.json';a.href=URL.createObjectURL(blob);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  backupMessage.textContent='已发起下载，共 '+data.materials.length+' 份材料。请保留最新文件。';return;
 }
 const stream=await handle.createWritable();
 try{await stream.write(blob);await stream.close();}catch(error){await stream.abort().catch(()=>{});throw error;}
 const file=await handle.getFile();
 if(file.size!==blob.size)throw Error('备份文件大小校验失败。');
 diskTarget={handle,size:file.size,modified:file.lastModified};
 updateDisk.hidden=false;
 backupMessage.textContent='已保存 '+data.materials.length+' 份材料到 '+file.name+' · '+new Date().toLocaleString();
 try{db.transaction('reading','readwrite').objectStore('reading').put(diskTarget,'vaultTarget');}catch{}
}
function validateVault(data){
 const strings=a=>Array.isArray(a)&&a.every(v=>typeof v==='string');
 if(data?.format!=='FlowReaderVault'||data.version!==1||!strings(data.paths)||!Array.isArray(data.materials))throw Error('请选择 Flow Reader 导出的 Vault 备份。');
 const ids=new Set();
 for(const d of data.materials){
  if(!d||typeof d.id!=='string'||!/^[a-f0-9]{64}$/.test(d.id)||ids.has(d.id)||!strings([d.title,d.text,d.folder,d.language])||typeof d.markdown!=='boolean'||!Array.isArray(d.notes)||!d.highlights||typeof d.highlights!=='object'||Array.isArray(d.highlights))throw Error('材料格式不完整。');
  if(d.fileTags!==undefined&&!strings(d.fileTags))throw Error('材料标签格式错误。');
  if(d.isPdf){validatePdfBackup(d);d.pdfNotes=d.pdfNotes.filter(n=>!highlightExpired(n.deletedAt));}
  ids.add(d.id);
  for(const n of d.notes)if(!n||!strings([n.id,n.note,n.expression,n.context])||![n.index,n.start,n.end].every(Number.isInteger))throw Error('笔记格式错误。');
  for(const [k,v] of Object.entries(d.highlights))if(!/^(section|mark|outline):/.test(k)||!v||typeof v!=='object'||(v.tags&&!strings(v.tags))||(v.note!=null&&typeof v.note!=='string'))throw Error('标签或释义格式错误。');
 }
}
async function restoreVault(data){
 validateVault(data);
 await snapshotTab();
 const existing=new Set((await library.list(true)).map(d=>d.id));
 const fresh=[],pdfMerges=[],updates=new Map();
 const next={paths:[...new Set([...folders.paths,...data.paths])],files:{...folders.files},tags:{...folders.tags}};
 let skipped=0;
 for(const doc of data.materials){
  const {notes,highlights,fileTags,folder:path,...material}=doc;
  if(existing.has(doc.id)){
   const local=await library.get(doc.id);
   if(local.text!==doc.text){skipped++;continue;}
  }else fresh.push(material);
  if(fileTags&&!next.tags[doc.id])next.tags[doc.id]=fileTags;
  if(path&&!next.files[doc.id])next.files[doc.id]=path;
  if(doc.isPdf){
   if(existing.has(doc.id)){
    const local=await library.get(doc.id);
    if(!local.isPdf)continue;
    const known=new Set(local.pdfNotes.map(n=>n.id));
    const extra=doc.pdfNotes.filter(n=>!known.has(n.id));
    const old=local.bookmarks||[],seen=new Set(old.map(b=>b.id));
    const added=(doc.bookmarks||[]).filter(b=>!seen.has(b.id));
    if(extra.length||added.length)pdfMerges.push({...local,pdfNotes:[...local.pdfNotes,...extra],bookmarks:[...old,...added]});
   }
   continue;
  }
  const key=await materialKey(doc.text);
  const records=JSON.parse(updates.get(key)||localStorage.getItem(key)||'[]');
  for(const n of notes)if(!highlightExpired(n.deletedAt)&&!records.some(r=>r.id===n.id||r.index===n.index&&r.start===n.start&&r.end===n.end))records.push(n);
  const prefs=JSON.parse(updates.get(key+':highlights')||localStorage.getItem(key+':highlights')||'{}');
  for(const [k,v] of Object.entries(highlights))if(!Object.hasOwn(prefs,k))prefs[k]=highlightExpired(v.deletedAt)?{removed:true}:v;
  updates.set(key,JSON.stringify(records));updates.set(key+':highlights',JSON.stringify(prefs));
 }
 updates.set('flow-vault-v1',JSON.stringify(next));
 const previous=new Map();
 try{
  for(const [k,v] of updates){previous.set(k,localStorage.getItem(k));localStorage.setItem(k,v);}
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['materials','catalog','reading'],'readwrite');
   tx.oncomplete=resolve;tx.onabort=()=>reject(Error('材料库写入失败。'));
   for(const doc of pdfMerges)tx.objectStore('materials').put(doc);
   for(const doc of fresh){
    const {text,pdfData,pdfNotes,bookmarks,...meta}=doc;
    if(doc.isPdf){
     tx.objectStore('reading').put(decodePdfBackup(pdfData),'pdf:'+doc.id);
     delete doc.pdfData;
    }
    tx.objectStore('materials').add(doc);tx.objectStore('catalog').add(meta);
   }
  });
 }catch(error){
  for(const [k,v] of previous)if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);
  throw error;
 }
 Object.assign(folders,next);folder=null;searchInput.value='';
 if(pdfState){
  const updated=pdfMerges.find(doc=>doc.id===activeMaterial);
  if(updated){pdfState.notes=updated.pdfNotes;pdfState.bookmarks=updated.bookmarks;refreshPdfMarks();drawBookmarks();}
 }else if(reading)await start(progress());
 await showHistory();
 backupMessage.textContent='已新增 '+fresh.length+' 份材料，已有内容优先保留。'+(skipped?'跳过 '+skipped+' 份不同版本。':'');
}
restoreInput.onchange=()=>{
 const file=restoreInput.files[0];restoreInput.value='';
 if(file)void runBackup(async()=>{
  const data=JSON.parse(await file.text());validateVault(data);
  if(confirm('从 '+file.name+' 合并恢复 '+data.materials.length+' 份材料？已有内容优先保留。'))await restoreVault(data);
 });
};

const trashLife=30*86400000;
let cleanupPending,trashBusy=false;
async function cleanVaultTrash(){
 if(cleanupPending)return cleanupPending;
 cleanupPending=(async()=>{
  const cutoff=Date.now()-trashLife;
  const all=await library.list(true);
  if(!all.some(r=>r.trashedAt&&r.trashedAt<=cutoff))return;
  const expired=await library.purgeTrash(cutoff);
  if(!expired)return;
  for(const id of expired.ids){delete folders.files[id];delete folders.tags[id];}
  saveFolders();
  for(const text of expired.texts){
   const key=await materialKey(text);
   localStorage.removeItem(key);localStorage.removeItem(key+':highlights');
  }
 })();
 try{await cleanupPending;}finally{cleanupPending=null;}
}
function scheduledCleanup(){
 if(!library)return;
 if($('history-dialog').open)void showHistory();
 else cleanVaultTrash().catch(()=>status('垃圾箱清理失败，下次打开将重试。'));
}
storageReady.then(scheduledCleanup);
setInterval(()=>{
 if(!library||trashBusy)return;
 if($('history-dialog').open&&folder===trashFolder)void showHistory();
 else cleanVaultTrash().catch(()=>status('垃圾箱清理失败，下次打开将重试。'));
},3600000);

const selectLabel=document.createElement('label'),selectEvery=document.createElement('input');
selectEvery.type='checkbox';selectLabel.className='vault-select';
const selectCount=document.createElement('span');selectLabel.append(selectEvery,selectCount);
historySearch.prepend(selectLabel);
const selectedFiles=new Set();
let visibleFiles=[],viewTrash=false;
const trashMenu=document.createElement('div');
const tagAction=toolButton('编辑标签',editFileTags);
const trashAction=toolButton('',()=>changeVaultTrash(pickedFiles(),viewTrash));
trashMenu.append(tagAction,trashAction);
trashMenu.hidden=true;trashMenu.className='vault-context';$('history-dialog').append(trashMenu);
function refreshVaultSelection(){
 const n=selectedFiles.size;
 selectEvery.checked=n>0&&n===visibleFiles.length;
 selectEvery.indeterminate=n>0&&n<visibleFiles.length;
 selectEvery.disabled=!visibleFiles.length;
 selectCount.textContent=n?'全选 · '+n:'全选';
 for(const box of $('history-list').querySelectorAll('.vault-check')){
  box.checked=selectedFiles.has(box.value);
  box.parentElement.classList.toggle('vault-selected',box.checked);
 }
}
function resetVaultSelection(files,trash){
 visibleFiles=files;viewTrash=trash;selectedFiles.clear();refreshVaultSelection();
}
function selectVisible(on){
 selectedFiles.clear();
 if(on)for(const file of visibleFiles)selectedFiles.add(file.id);
 refreshVaultSelection();
}
selectEvery.onchange=()=>selectVisible(selectEvery.checked);
function bindVaultSelection(row,record,open){
 const box=document.createElement('input');box.type='checkbox';box.value=record.id;
 box.className='vault-check';box.setAttribute('aria-label','选择 '+record.title);
 box.onchange=()=>{
  if(box.checked)selectedFiles.add(record.id);else selectedFiles.delete(record.id);
  refreshVaultSelection();
 };
 open.onclick=e=>{
  clearTimeout(openTimer);
  if(viewTrash||e.ctrlKey||e.metaKey){box.click();return;}
  if(!e.detail)return void openVaultTab(record.id);
  if(e.detail===1)openTimer=setTimeout(()=>{
   if(!open.isConnected||!$('history-dialog').open)return;
   if(selectedFiles.size)box.click();else void openVaultTab(record.id);
  },420);
 };
 row.oncontextmenu=e=>{
  if(!row.contains(box)||trashBusy)return;
  e.preventDefault();
  if(!selectedFiles.has(record.id)){selectedFiles.clear();selectedFiles.add(record.id);refreshVaultSelection();}
  clearTimeout(openTimer);tagAction.hidden=viewTrash;
  trashAction.textContent=(viewTrash?'恢复':'删除')+' · '+selectedFiles.size+' 份材料';
  trashMenu.hidden=false;
  const rect=$('history-dialog').getBoundingClientRect();
  trashMenu.style.left=Math.max(rect.left+4,Math.min(e.clientX,rect.right-trashMenu.offsetWidth-5))+'px';
  trashMenu.style.top=Math.max(rect.top+4,Math.min(e.clientY,rect.bottom-trashMenu.offsetHeight-5))+'px';
  (viewTrash?trashAction:tagAction).focus({preventScroll:true});
 };
 return box;
}
$('history-dialog').addEventListener('pointerdown',e=>{if(!trashMenu.contains(e.target))trashMenu.hidden=true;});
$('history-dialog').addEventListener('close',()=>{trashMenu.hidden=true;});
$('history-list').addEventListener('scroll',()=>{trashMenu.hidden=true;});
$('history-dialog').addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!trashMenu.hidden){e.preventDefault();trashMenu.hidden=true;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!e.target.matches('input:not([type=checkbox]),textarea')){
  e.preventDefault();selectVisible(true);
 }
});
function closeTrashedTabs(ids){
 if(ids.has(activeMaterial)){
  clearTimeout(saveTimer);
  if(pdfState)leavePdf();else if(reading)$('edit').click();
  activeMaterial=undefined;materialTitle='';editingSource=null;
  current=archivedText=$('input').value='';
  $('article').replaceChildren();noteRecords=[];noteKey='';saved=undefined;
  $('resume').hidden=true;dirty=false;renderEditor();
  vaultTabs[tabIndex]={};
 }
 const active=vaultTabs[tabIndex];
 vaultTabs=vaultTabs.filter(tab=>!ids.has(tab.id));
 tabIndex=vaultTabs.indexOf(active);drawTabs();
}
async function changeVaultTrash(files,restore){
 if(trashBusy||!files.length)return;
 trashBusy=true;trashMenu.hidden=true;
 const ids=new Set(files.flatMap(file=>[file.id,...file.versions.map(v=>v.id)]));
 try{
  await library.setTrash(ids,restore?null:Date.now(),Date.now()-trashLife);
  if(!restore)closeTrashedTabs(ids);
  backupMessage.textContent=restore?'已恢复 '+files.length+' 份材料':'已移入垃圾箱 · 30 天内可恢复';
  await showHistory();
 }catch{backupMessage.textContent='操作未完成，请重新打开材料库查看。';}
 finally{trashBusy=false;}
}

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

// The full Markdown stays in #input. Only the paragraph being typed in needs a textarea.
const editorView=$('live-editor'),sourceInput=$('input');
let activeLine=null,outlineTimer,updatingSource=false;
function inputAt(offset,end=offset){sourceInput.setSelectionRange(offset,end);}
function editorAnchor(container){
 const top=document.querySelector('header').getBoundingClientRect().bottom;
 for(const el of container.children){
  const rect=el.getBoundingClientRect();
  if(rect.bottom>top)return {offset:Number(el.dataset.blockStart),top:rect.top};
 }
}
function blockAt(container,offset){
 let result=container.firstElementChild;
 for(const el of container.children){
  if(Number(el.dataset.blockStart)>offset)break;
  result=el;
 }
 return result;
}
function restoreEditorAnchor(container,anchor){
 if(!anchor)return;
 const el=blockAt(container,anchor.offset);
 if(el)window.scrollBy({top:el.getBoundingClientRect().top-anchor.top,behavior:'instant'});
}
async function readFromEditor(){
 const anchor=editorAnchor(editorView);
 const caret=sourceInput.selectionStart;
 clearTimeout(outlineTimer);
 await start(0,anchor?null:caret);
 if(reading)restoreEditorAnchor($('article'),anchor);
}
function editorSections(){
 const text=sourceInput.value,lines=text.split('\n'),items=[];
 const md=$('markdown').checked;
 let off=0;
 for(let n=0;n<lines.length;){
  const first=n,line=lines[n++],start=off;
  const fence=md&&line.match(/^ {0,3}(`{3,}|~{3,})/);
  if(fence){
   while(n<lines.length){
    const end=lines[n++].match(/^ {0,3}(`{3,}|~{3,})/);
    if(end&&end[1][0]===fence[1][0])break;
   }
  }else if(md&&$('outline').checked&&/^[-+*]\s+.+/.test(line)){
   while(n<lines.length&&(/^[ \t\u00a0]/.test(lines[n])||(!lines[n].trim()&&/^[ \t\u00a0]/.test(lines[n+1]||''))))n++;
  }
  const raw=lines.slice(first,n).join('\n');
  off+=raw.length+1;
  const block=md?($('outline').checked?outlineBlocks(raw):markdownBlocks(raw))[0]:{tag:'div',text:line||'\n'};
  items.push({start,end:off-1,raw,block});
 }
 return items;
}
function editorOutline(items=editorSections()){
 if(reading||pdfState||$('editor').hidden)return;
 const toc=$('toc-list');toc.replaceChildren();
 const headings=items.filter(x=>/^h[1-6]$/.test(x.block.tag));
 $('document-outline').hidden=!headings.length;
 for(const {start,block} of headings){
  const link=document.createElement('a');link.href='#editor-'+start;
  link.textContent=inlineMarkdown(block.text).map(p=>p.text).join('');
  link.onclick=e=>{
   e.preventDefault();
   renderEditor();
   const el=blockAt(editorView,start);
   if(!el)return;
   inputAt(start);
   for(const item of toc.children)item.classList.toggle('toc-active',item.hash===link.hash);
   window.scrollBy({top:el.getBoundingClientRect().top-document.querySelector('header').getBoundingClientRect().bottom-16,behavior:'instant'});
  };
  toc.append(link);
 }
}
function showEditorNotes(){
 const original=sourceInput.value;
 const blocks=[...editorView.children];
 const md=$('markdown').checked;
 const apply=(notes,prefs)=>{
  if(reading||pdfState||sourceInput.value!==original||!blocks[0]?.isConnected)return;
  let index=0,card=0,m=0;
  for(const el of blocks){
   if(el.classList.contains('outline-row')){
    if(prefs['outline:'+(card++)+':'+el.textContent]?.removed)el.classList.add('highlight-removed');
    m+=el.querySelectorAll('mark').length;
    continue;
   }
   for(const mark of el.querySelectorAll('mark')){
    if(prefs['mark:'+(m++)+':'+mark.textContent]?.removed)mark.classList.add('highlight-removed');
   }
   if(el.querySelector('textarea')){index++;continue;}
   const text=el.textContent;
   for(const r of notes.get(index)||[]){
    if(text!==r.context||!r.expression||r.start<0||r.end>text.length)continue;
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),range=document.createRange();
    let at=0,found=false;
    for(let n;n=walker.nextNode();){
     if(!found&&at+n.length>r.start){range.setStart(n,r.start-at);found=true;}
     if(found&&at+n.length>=r.end){
      range.setEnd(n,r.end-at);
      const mark=document.createElement('mark');mark.append(range.extractContents());range.insertNode(mark);break;
     }
     at+=n.length;
    }
   }
   index++;
  }
 };
 if(!original||!md)return;
 const load=key=>{
  const byIndex=new Map();
  for(const r of JSON.parse(localStorage.getItem(key)||'[]')){
   if(r.deletedAt)continue;
   if(!byIndex.has(r.index))byIndex.set(r.index,[]);
   byIndex.get(r.index).push(r);
  }
  apply(byIndex,JSON.parse(localStorage.getItem(key+':highlights')||'{}'));
 };
 if(noteKey&&editingSource===current&&current===original)load(noteKey);
 else void materialKey(original).then(load).catch(()=>{});
}
function renderEditor(){
 clearTimeout(outlineTimer);
 if(reading||pdfState)return;
 activeLine=null;
 const items=editorSections(),frag=document.createDocumentFragment();
 const md=$('markdown').checked;
 for(const item of items){
  const {start,end,raw,block}=item;
  const el=document.createElement(block.tag==='hr'?'div':block.tag);
  el.dataset.blockStart=start;el.dataset.end=end;el.className='paragraph';
  if(block.back!==undefined){
   el.className='outline-row';
   const card=document.createElement('span');card.className='outline-card';renderInline(card,block.text);el.append(card);
  }else if(block.tag==='hr')el.append(document.createElement('hr'));
  else if(md&&block.tag!=='pre')renderInline(el,block.text);
  else el.textContent=block.text;
  frag.append(el);
 }
 editorView.replaceChildren(frag);editorOutline(items);showEditorNotes();
 if(!sourceInput.value)openSourceAt(0,false,false);
}
function fitLine(){
 const area=activeLine;if(!area?.isConnected)return;
 area.style.height='auto';area.style.height=area.scrollHeight+'px';
}
function openSourceAt(offset,scroll=false,focus=true){
 const el=blockAt(editorView,offset);if(!el)return;
 const from=Number(el.dataset.blockStart),to=Number(el.dataset.end);
 if(activeLine?.isConnected&&el.contains(activeLine)){if(focus)activeLine.focus();return;}
 const area=document.createElement('textarea');
 area.className='live-line';area.setAttribute('aria-label','编辑当前段落');area.spellcheck=false;
 area.value=sourceInput.value.slice(from,to);
 const prefix=sourceInput.value.slice(0,from),suffix=sourceInput.value.slice(to);
 let priorLength=area.value.length;
 activeLine=area;el.replaceChildren(area);el.classList.add('editing-line');
 const syncCaret=()=>{if(activeLine===area)inputAt(from+area.selectionStart,from+area.selectionEnd);};
 area.onselect=area.onclick=area.onkeyup=syncCaret;
 area.oninput=event=>{
  const delta=area.value.length-priorLength;
  if(delta){
   priorLength=area.value.length;el.dataset.end=from+priorLength;
   for(let next=el.nextElementSibling;next;next=next.nextElementSibling){
    next.dataset.blockStart=Number(next.dataset.blockStart)+delta;
    next.dataset.end=Number(next.dataset.end)+delta;
   }
  }
  updatingSource=true;sourceInput.value=prefix+area.value+suffix;syncCaret();
  sourceInput.dispatchEvent(new Event('input',{bubbles:true}));updatingSource=false;
  fitLine();clearTimeout(outlineTimer);outlineTimer=setTimeout(editorOutline,100);
  if(event?.inputType==='insertFromPaste'&&area.value.includes('\n')){
   const caret=sourceInput.selectionStart;
   requestAnimationFrame(()=>{if(activeLine===area&&!reading&&!pdfState){renderEditor();openSourceAt(caret,true);}});
  }
 };
 area.onkeydown=e=>{
  if(e.isComposing)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
   e.preventDefault();selectEditorSource();return;
  }
  const a=area.selectionStart,b=area.selectionEnd;
  if(e.code==='KeyH'&&a!==b&&(!e.ctrlKey||e.shiftKey)){
   e.preventDefault();e.stopPropagation();
   area.setRangeText('=='+area.value.slice(a,b)+'==',a,b,'select');
   $('markdown').checked=true;area.oninput();void editSourceMeaning(from+a);return;
  }
  if(a!==b)return;
  const left=a===0&&prefix&&(e.key==='ArrowUp'||e.key==='ArrowLeft'||e.key==='Backspace');
  const right=b===area.value.length&&suffix&&(e.key==='ArrowDown'||e.key==='ArrowRight'||e.key==='Delete');
  if(left||right){
   e.preventDefault();
   const at=from+a,join=e.key==='Backspace'||e.key==='Delete';
   if(join){
    const cut=left?at-1:at;sourceInput.setRangeText('',cut,cut+1,'start');
    sourceInput.dispatchEvent(new Event('input',{bubbles:true}));
   }
   renderEditor();openSourceAt(left?at-1:at+(join?0:1),true);
  }
 };
 fitLine();
 if(scroll)el.scrollIntoView({block:'nearest'});
 if(focus)area.focus({preventScroll:true});
 area.setSelectionRange(offset-from,offset-from);syncCaret();
}
editorView.addEventListener('click',e=>{
 if(e.target===activeLine||!getSelection().isCollapsed)return;
 const el=e.target.closest('#live-editor > *');
 if(!el)return;
 const start=Number(el.dataset.blockStart),end=Number(el.dataset.end);
 const caret=document.caretPositionFromPoint?.(e.clientX,e.clientY);
 let pos=0;
 if(caret&&el.contains(caret.offsetNode)){
  const range=document.createRange();range.selectNodeContents(el);range.setEnd(caret.offsetNode,caret.offset);
  pos=range.toString().length;
 }
 const raw=sourceInput.value.slice(start,end);
 let shift=0;
 const plain=el.textContent;
 for(let i=0,j=0;i<plain.length&&i<=pos;i++){
  const hit=raw.indexOf(plain[i],j);
  if(hit>=0){shift=hit-i;j=hit+1;}
 }
 const anchor={offset:start,top:el.getBoundingClientRect().top};
 renderEditor();openSourceAt(Math.min(end,start+shift+pos));restoreEditorAnchor(editorView,anchor);
});
sourceInput.addEventListener('input',()=>{if(!updatingSource)renderEditor();});
$('markdown').addEventListener('change',renderEditor);
$('size').addEventListener('input',fitLine);
window.addEventListener('resize',fitLine);
$('markdown').checked=true;
renderEditor();

function selectEditorSource(){
 const whole=document.createElement('div');
 whole.dataset.blockStart=0;whole.dataset.end=sourceInput.value.length;
 editorView.replaceChildren(whole);openSourceAt(0);activeLine.select();
}

})();