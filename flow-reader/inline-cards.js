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
