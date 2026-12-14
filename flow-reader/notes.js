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
   noteRecords.push({id:crypto.randomUUID(),index,start,end,expression:range.toString(),context:noteParagraphs.get(paragraph)||paragraph.textContent,note:''});if(saveNotes()){selection.removeAllRanges();redraw();}
 };
 function redraw(){for(const paragraph of article.children){const text=noteParagraphs.get(paragraph);if(text!==undefined&&paragraph.querySelector('.custom-note'))paragraph.textContent=text;decorateNotes(paragraph);}}
 document.getElementById('note-save').onclick=()=>{pending.note=document.getElementById('note-body').value;const previous=noteRecords.findIndex(record=>record.id===pending.id);if(previous<0)noteRecords.push(pending);else noteRecords[previous]=pending;if(saveNotes()){dialog.close();redraw();}};
 document.getElementById('note-delete').onclick=()=>{const record=noteRecords.find(record=>record.id===pending.id);if(record)record.deletedAt=Date.now();if(saveNotes()){dialog.close();redraw();}};
 document.getElementById('note-close').onclick=()=>dialog.close();
 document.getElementById('note-highlight').onchange=event=>article.classList.toggle('notes-highlight',event.target.checked);
 document.getElementById('note-blank').onchange=event=>article.classList.toggle('notes-blank',event.target.checked);
 article.classList.add('notes-highlight');
 document.getElementById('reset').addEventListener('click',()=>{for(const mark of article.querySelectorAll('.note-open'))mark.classList.remove('note-open');});
 let flipTimer;const noteTimers=new WeakMap();
 function toggleNote(mark){clearTimeout(noteTimers.get(mark));mark.classList.toggle('note-open');if(mark.classList.contains('note-open'))noteTimers.set(mark,setTimeout(()=>mark.classList.remove('note-open'),5000));}
 article.addEventListener('click',event=>{if(event.target.closest('.note-return'))return;const mark=event.target.closest('.custom-note');if(mark&&!getSelection().toString()){clearTimeout(flipTimer);if(event.detail<2)flipTimer=setTimeout(()=>toggleNote(mark),350);}});
 article.addEventListener('dblclick',event=>{if(event.target.closest('.note-return'))return;const mark=event.target.closest('.custom-note');if(mark){clearTimeout(flipTimer);clearTimeout(noteTimers.get(mark));edit({...noteRecords.find(record=>record.id===mark.dataset.noteId)});}});
 const popup=document.createElement('div');popup.id='selection-actions';popup.hidden=true;popup.setAttribute('role','toolbar');popup.setAttribute('aria-label','选中文字操作');
 const add=document.createElement('button'),remove=document.createElement('button');add.textContent='标注短语';remove.textContent='取消标注短语';popup.append(add,remove);document.body.append(popup);let selectedRange;
 popup.onmousedown=event=>event.preventDefault();
 function selectedMarks(){return selectedRange?[...article.querySelectorAll('.custom-note')].filter(mark=>selectedRange.intersectsNode(mark)):[];}
 function showSelection(){const selection=getSelection();popup.hidden=true;selectedRange=undefined;if(!selection.rangeCount||selection.isCollapsed||!selection.toString().trim())return;const range=selection.getRangeAt(0);const element=node=>node.nodeType===1?node:node.parentElement;const start=element(range.startContainer),end=element(range.endContainer);if(!article.contains(start)||!article.contains(end)||start.closest('textarea,[contenteditable=true],.note-back,.outline-row'))return;const paragraph=start.closest('.paragraph');if(!paragraph||paragraph!==end.closest('.paragraph'))return;selectedRange=range.cloneRange();const marks=selectedMarks();add.disabled=marks.length>0;remove.disabled=!marks.length;const bounds=range.getBoundingClientRect();popup.hidden=false;popup.style.left=Math.max(8,Math.min(bounds.left,innerWidth-popup.offsetWidth-8))+'px';popup.style.top=Math.max(document.querySelector('header').getBoundingClientRect().bottom+4,Math.min(bounds.bottom+6,innerHeight-popup.offsetHeight-8))+'px';}
 let selectionTimer;document.addEventListener('selectionchange',()=>{clearTimeout(selectionTimer);selectionTimer=setTimeout(showSelection,100);});
 add.onclick=()=>{if(!selectedRange)return;const selection=getSelection();selection.removeAllRanges();selection.addRange(selectedRange);document.getElementById('note-add').click();popup.hidden=true;};
 remove.onclick=()=>{const ids=new Set(selectedMarks().map(mark=>mark.dataset.noteId));for(const record of noteRecords)if(ids.has(record.id))record.deletedAt=Date.now();if(saveNotes()){getSelection().removeAllRanges();redraw();}popup.hidden=true;};
 document.addEventListener('keydown',event=>{if(event.key==='Escape')popup.hidden=true;});window.addEventListener('scroll',()=>{popup.hidden=true;},{passive:true});
 article.addEventListener('keydown',event=>{if(event.target.matches('.custom-note')&&['Enter',' '].includes(event.key)){event.preventDefault();toggleNote(event.target);}});
}
