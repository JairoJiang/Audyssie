export function tokenize(text, language='en') {
  const pattern=language==='fr'?/([\p{Script=Latin}\p{M}]+(?:-[\p{Script=Latin}\p{M}]+)*)/gu:/([\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*)/gu;
  return text.split(pattern).filter(Boolean).map(value=>({value,word:/^[\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*$/u.test(value)}));
}
export function chineseMeaning(value) {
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
export function lookup(dictionary, word, language='en', forms={}) {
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
export class Flips {
  constructor(restore, schedule = (callback,delay)=>globalThis.setTimeout(callback,delay), cancel = timer=>globalThis.clearTimeout(timer)) {this.items = new Map(); this.restore = restore; this.schedule = schedule; this.cancel = cancel;}
  toggle(key, show) {if(this.items.has(key)){this.clear(key);return;} show();this.items.set(key,this.schedule(()=>this.clear(key),5000));}
  clear(key) {if(!this.items.has(key))return;this.cancel(this.items.get(key));this.items.delete(key);this.restore(key);}
  reset() {for(const key of this.items.keys())this.clear(key);}
}
