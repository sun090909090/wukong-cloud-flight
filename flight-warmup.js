import * as T from 'three';

// Linking a WebGL program doesn't upload its buffers, or build the driver's
// pipeline for a particular attachment layout. Draw the actual meshes once
// offscreen. Keep the real camera, world matrices, lights and parents intact.
function drawHidden(renderer,scene,camera,target,lit){
  const stage=new T.Scene();
  stage.fog=scene.fog;
  stage.matrixWorldAutoUpdate=false;
  const shadows=[];
  if(lit)scene.traverseVisible(light=>{
    if(!light.isLight)return;
    const copy=light.clone();
    if(copy.castShadow){
      copy.shadow.mapSize.set(4,4);
      copy.shadow.needsUpdate=true;
      shadows.push(copy.shadow);
    }
    stage.add(copy);
  });
  const saved=[];
  function collect(node,hidden){
    hidden ||= !node.visible;
    if(hidden&&(node.isMesh||node.isPoints||node.isLine||node.isSprite)){
      saved.push([node,node.visible,node.frustumCulled,node.count]);
      // The stage borrows leaves only for this synchronous draw. Never
      // attach them to a different skeleton or change their local pose.
      stage.children.push(node);
      node.visible=true;
      node.frustumCulled=false;
      if(node.isInstancedMesh)node.count=1;
      return;
    }
    for(const child of node.children)collect(child,hidden);
  }
  try{
    collect(scene,!lit);
    renderer.setRenderTarget(target);
    renderer.render(stage,camera);
  }finally{
    for(const [node,visible,culled,count] of saved){
      node.visible=visible;node.frustumCulled=culled;
      if(node.isInstancedMesh)node.count=count;
    }
    for(const shadow of shadows)shadow.dispose();
  }
}

export function warmFlight(renderer,scene,camera,sweep,beauty,warmVolumes){
  const previous=renderer.getRenderTarget();
  const type=beauty.texture.type;
  const target=new T.WebGLRenderTarget(2,2,{type,samples:beauty.samples});
  target.texture.colorSpace=beauty.texture.colorSpace;
  const particles=new T.WebGLRenderTarget(2,2,{type,depthBuffer:false});
  const emission=new T.WebGLRenderTarget(2,2,{type});
  try{
    drawHidden(renderer,scene,camera,target,true);
    sweep.slash.warm(renderer,camera);
    sweep.slash.trackDepth(beauty.depthTexture,2,2);
    sweep.layer.depth.value=beauty.depthTexture;
    drawHidden(renderer,sweep.slash.emissionScene,camera,emission,false);
    drawHidden(renderer,sweep.layer.scene,camera,particles,false);
    warmVolumes(emission);
  }finally{
    renderer.setRenderTarget(previous);
    target.dispose();particles.dispose();emission.dispose();
  }
}
