import * as T from 'three';

// A scan has a solid crown and a soft transition into the clouds. Submit
// guaranteed solid triangles to the opaque queue. The GPU can then reject
// hidden folds before evaluating any of the expensive engraved surfaces.
export function splitGuardian(part,fade,approach,depthMaterial){
  const source=part.geometry,material=part.material;
  const surface=new T.Mesh(source,material);
  part.material=depthMaterial;
  part.add(surface);
  if(!source.index||material.opacity<1||material.alphaMap)return;
  if(!source.boundingBox)source.computeBoundingBox();
  if(!source.boundingSphere)source.computeBoundingSphere();
  const {min,max}=source.boundingBox;
  const pos=source.attributes.position,indices=source.index.array;
  const bands=24,dy=(max.y-min.y)/bands;
  if(!dy)return;
  const band=new Uint8Array(indices.length/3);
  for(let i=0;i<indices.length;i+=3){
    const y=Math.min(pos.getY(indices[i]),pos.getY(indices[i+1]),pos.getY(indices[i+2]));
    band[i/3]=Math.min(bands-1,Math.floor((y-min.y)/dy));
  }
  function subset(){
    const g=new T.BufferGeometry();
    for(const [name,a] of Object.entries(source.attributes))g.setAttribute(name,a);
    g.setIndex(new T.BufferAttribute(new indices.constructor(indices.length),1).setUsage(T.DynamicDrawUsage));
    g.boundingBox=source.boundingBox;g.boundingSphere=source.boundingSphere;
    return g;
  }
  const skirt=subset(),top=subset();
  const solid=material.clone();
  solid.transparent=false;
  solid.onBeforeCompile=shader=>{
    material.onBeforeCompile(shader);
    shader.fragmentShader=shader.fragmentShader.replace('if(diffuseColor.a<.01)discard;','');
  };
  const upper=new T.Mesh(top,solid);
  upper.renderOrder=-6; // The sky can skip covered pixels as well.
  part.add(upper);
  part.geometry=surface.geometry=skirt;
  let last=-1;
  return ()=>{
    solid.envMapIntensity=material.envMapIntensity;
    const m=part.matrixWorld.elements;
    // Lower bound on world Y for all vertices above a band, including
    // rotation from tracking the rider. Retain original triangle order
    // below the cut so overlapping transparent folds blend as authored.
    const base=m[13]+Math.min(min.x*m[1],max.x*m[1])+Math.min(min.z*m[9],max.z*m[9]);
    const full=approach.value<1?Math.max(fade.value.x+8,fade.value.y+3.28):fade.value.x+8;
    const cut=m[5]>0?T.MathUtils.clamp(Math.ceil(((full+.01-base)/m[5]-min.y)/dy),0,bands):bands;
    if(cut===last)return;
    last=cut;
    let a=0,b=0;
    const lo=skirt.index.array,hi=top.index.array;
    for(let i=0;i<indices.length;i+=3){
      if(band[i/3]<cut){lo[a++]=indices[i];lo[a++]=indices[i+1];lo[a++]=indices[i+2]}
      else{hi[b++]=indices[i];hi[b++]=indices[i+1];hi[b++]=indices[i+2]}
    }
    skirt.setDrawRange(0,a);top.setDrawRange(0,b);
    skirt.index.needsUpdate=top.index.needsUpdate=true;
  };
}
