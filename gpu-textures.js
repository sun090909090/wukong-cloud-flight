import * as T from 'three';

export async function fetchGlbBuffer(url,signal){
  const response=await fetch(url,{signal});
  if(!response.ok)throw new Error(String(url)+' · HTTP '+response.status);
  const buffer=await response.arrayBuffer();
  const bytes=new Uint8Array(buffer);
  // A proxy can unpack transport gzip before handing us the asset.
  if(bytes[0]!==0x1f||bytes[1]!==0x8b)return buffer;
  if(typeof DecompressionStream!=='undefined'){
    try{
      return await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }catch(error){
      if(signal.aborted)throw error;
    }
  }
  const {gunzipSync}=await import('./vendor/addons/libs/fflate.module.js');
  return gunzipSync(bytes).buffer;
}

export function loadGpuTextures(parser){
  return {
    name:'NativeETC2Textures',
    loadTexture(index){
      const {extras}=parser.json.textures[index];
      const encoded=extras?.etc2;
      if(!encoded)return null;
      const {bufferView,width,height,levels,rgba}=encoded;
      const format=rgba?T.RGBA_ETC2_EAC_Format:T.RGB_ETC2_Format;
      return parser.getDependency('bufferView',bufferView).then(buffer=>{
        const mipmaps=[];
        let offset=0;
        for(let level=0;level<levels;level++){
          const w=Math.max(1,width>>level),h=Math.max(1,height>>level);
          const bytes=Math.ceil(w/4)*Math.ceil(h/4)*(rgba?16:8);
          mipmaps.push({width:w,height:h,data:new Uint8Array(buffer,offset,bytes)});
          offset+=bytes;
        }
        const texture=new T.CompressedTexture(mipmaps,width,height,format);
        texture.minFilter=T.LinearMipmapLinearFilter;
        texture.wrapS=texture.wrapT=T.RepeatWrapping;
        texture.needsUpdate=true;
        parser.associations.set(texture,{textures:index});
        return texture;
      });
    }
  };
}
