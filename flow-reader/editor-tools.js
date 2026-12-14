function renderInline(target,text){target.replaceChildren();for(const part of inlineMarkdown(text)){const element=document.createElement(part.tag);element.textContent=part.text;target.append(element);}}
function updateToc(){
 const panel=document.getElementById('document-outline'),list=document.getElementById('toc-list');list.replaceChildren();panel.hidden=document.getElementById('reader').hidden;
 const headings=document.querySelectorAll('#article h1,#article h2,#article h3,#article h4,#article h5,#article h6');
 for(const [index,heading] of [...headings].entries()){heading.id='heading-'+index;const link=document.createElement('a');link.href='#'+heading.id;link.textContent=heading.textContent;link.onclick=event=>{event.preventDefault();for(const item of list.children)item.classList.remove('toc-active');link.classList.add('toc-active');heading.scrollIntoView({block:'start'});};list.append(link);}
 if(!headings.length)list.textContent='暂无标题（使用 #、##、###）';
}
function initEditorTools(){
 const input=document.getElementById('input'),hint=document.getElementById('line-role'),preview=document.getElementById('card-preview');let timer;
 function role(){const line=input.value.slice(0,input.selectionStart).split('\n').at(-1);hint.textContent=/^\s{2,}|^\t/.test(line)?'当前行：背面笔记':/^[-+*]\s/.test(line)?'当前行：正面短语':/^#{1,6}\s/.test(line)?'当前行：标题':'当前行：普通 Markdown';}
 function refresh(){role();preview.replaceChildren();let count=0;for(const block of outlineBlocks(input.value)){if(block.back===undefined)continue;if(++count>100)break;const row=document.createElement('div');row.className='card-preview-row';for(const [label,text] of [['正面',block.text],['背面',block.back]]){const cell=document.createElement('div'),title=document.createElement('small'),body=document.createElement('div');title.textContent=label;body.textContent=text;cell.append(title,body);row.append(cell);}preview.append(row);}if(!count)preview.textContent='一级列表写短语，下一行缩进两个空格后写笔记。';}
 input.addEventListener('input',()=>{role();clearTimeout(timer);if(document.getElementById('preview-toggle').open)timer=setTimeout(refresh,200);});for(const event of ['click','keyup','select'])input.addEventListener(event,role);
 document.getElementById('preview-toggle').addEventListener('toggle',refresh);
 function highlight(){const start=input.selectionStart,end=input.selectionEnd;if(start===end){hint.textContent='先选中要高亮的文字，再按 Ctrl + Shift + H';return;}const selection=input.value.slice(start,end);input.setRangeText('=='+selection+'==',start,end,'select');document.getElementById('markdown').checked=true;input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();}
 input.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.shiftKey&&event.code==='KeyH'){event.preventDefault();highlight();}});
 document.getElementById('highlight-text').onmousedown=event=>event.preventDefault();document.getElementById('highlight-text').onclick=highlight;
 refresh();
}
