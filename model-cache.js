// Cache only versioned model bytes. Private mode and storage quotas may disable Cache Storage.
export async function modelBytes(url,signal,priority='auto'){
  const key=new URL(url,document.baseURI);
  key.searchParams.set('model','1');
  let cache;
  try{
    cache=await caches.open('wukong-models-v1');
    const hit=await cache.match(key);
    if(hit)return await hit.arrayBuffer();
  }catch{/* HTTP cache still works. */}
  const response=await fetch(key,{signal,priority,cache:'force-cache'});
  if(!response.ok)throw Error(key.pathname+' · HTTP '+response.status);
  const buffer=await response.arrayBuffer();
  const magic=new Uint8Array(buffer,0,Math.min(buffer.byteLength,4));
  if(!(magic[0]===31&&magic[1]===139)&&String.fromCharCode(...magic)!=='glTF'){
    throw Error('Invalid model: '+key.pathname);
  }
  if(cache)cache.put(key,new Response(buffer)).catch(()=>{});
  return buffer;
}
