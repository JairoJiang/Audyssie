export function historyStore(db){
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
