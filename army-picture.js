import * as T from 'three';
import {buildArmyGround,uploadFooting} from './army-terraces.js';

// Lay the photographed ranks along the receding terraces. Each row is
// projected through the original 55-degree opening lens at its own depth.
export function createArmyPicture(camera,settings,onError){
  const group=new T.Group();
  group.name='天兵军阵';
  const geometry=new T.PlaneGeometry(1,1,48,28);
  const material=new T.MeshBasicMaterial({transparent:true,fog:false,alphaTest:.001,depthWrite:false,side:T.DoubleSide});
  material.forceSinglePass=true;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float rankDepth;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nrankDepth=-mvPosition.z;');
    shader.fragmentShader='varying float rankDepth;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',
      'diffuseColor.a*=smoothstep(17.,52.,rankDepth);\n#include <alphatest_fragment>');
  };
  const mesh=new T.Mesh(geometry,material);
  mesh.name='军阵贴图';
  mesh.visible=false;
  group.add(mesh);
  const map=new T.TextureLoader().load('./assets/army-mist.webp',()=>{
    mesh.visible=true;
  },undefined,onError);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  material.map=map;
  function resize(){
    const {fit}=buildArmyGround(camera.aspect,settings);
    uploadFooting();
    const uv=geometry.attributes.uv,points=geometry.attributes.position;
    const lens=Math.tan(T.MathUtils.degToRad(55/2));
    const tilt=T.MathUtils.degToRad(-settings.cameraPitch);
    for(let i=0;i<uv.count;i++){
      const u=uv.getX(i),v=uv.getY(i);
      const depth=48+settings.armyDepth*(.18+1.43*v*v);
      const row=1.-2.*(292+(1.-v)*341)/941;
      const h=row*lens*depth;
      points.setXYZ(i,-.64+(2*u-1)*lens*depth*(1672/941)*Math.max(.72,fit),
        settings.cameraHeight+depth*Math.sin(tilt)+h*Math.cos(tilt),
        settings.cameraDistance-depth*Math.cos(tilt)+h*Math.sin(tilt));
    }
    points.needsUpdate=true;
    geometry.computeBoundingSphere();
  }
  function update(time,distance){
    // Fade the distant ranks before their pale plate crosses the guardians' armour.
    material.opacity=1.-T.MathUtils.smoothstep(distance,12,29);
    group.visible=material.opacity>0;
  }
  return {group,resize,update};
}
