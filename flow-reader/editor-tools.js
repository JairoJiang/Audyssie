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
