export function historyStore(db){
  function transaction(names,mode,operation){return new Promise((resolve,reject)=>{const tx=db.transaction(names,mode);let result;operation(tx,value=>{result=value;});tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('storage aborted'));});}
  return {
    async save(material){
      const bytes=new TextEncoder().encode(JSON.stringify([material.text,material.language,material.markdown]));
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      const id=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
      return transaction(['materials','catalog'],'readwrite',(tx,done)=>{
        const catalog=tx.objectStore('catalog'),get=catalog.get(id);
        get.onsuccess=()=>{const previous=get.result;const meta={id,title:previous?.customTitle||material.title||previous?.title||material.text.trim().split('\n')[0].slice(0,70)||'未命名材料',customTitle:previous?.customTitle,language:material.language,markdown:material.markdown,updatedAt:Date.now(),importedAt:previous?.importedAt||Date.now(),progress:previous?.progress||0};tx.objectStore('materials').put({...material,id});catalog.put(meta);done(meta);};
      });
    },
    rename(id,title){return transaction(['catalog','materials'],'readwrite',(tx,done)=>{
      const catalog=tx.objectStore('catalog'),request=catalog.get(id);
      request.onsuccess=()=>{if(!request.result){tx.abort();return;}catalog.put({...request.result,title,customTitle:title,updatedAt:Date.now()});
        const materials=tx.objectStore('materials'),body=materials.get(id);body.onsuccess=()=>{if(body.result)materials.put({...body.result,title});done(title);};};
    });},
    list(){return transaction(['catalog'],'readonly',(tx,done)=>{const request=tx.objectStore('catalog').getAll();request.onsuccess=()=>done(request.result.sort((left,right)=>right.updatedAt-left.updatedAt));});},
    get(id){return transaction(['materials','catalog'],'readonly',(tx,done)=>{let material,meta;const body=tx.objectStore('materials').get(id),record=tx.objectStore('catalog').get(id);body.onsuccess=()=>{material=body.result;done({...material,...meta});};record.onsuccess=()=>{meta=record.result;done({...material,...meta});};});},
    position(id,progress){return transaction(['catalog'],'readwrite',tx=>{const catalog=tx.objectStore('catalog'),request=catalog.get(id);request.onsuccess=()=>{if(request.result)catalog.put({...request.result,progress,updatedAt:Date.now()});};});}
  };
}
