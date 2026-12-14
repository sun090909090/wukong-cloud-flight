import {gildTiger} from './tiger-radiance.js';
import {MathUtils} from 'three';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';

const {smoothstep:ease}=MathUtils;
export async function loadWhiteTiger(scene){
  const {scene:root}=await new GLTFLoader().loadAsync(new URL('./assets/white-tiger.glb',import.meta.url).href);
  root.name='白虎法相';
  root.visible=false;
  const bones={};
  const body=root.getObjectByProperty('isSkinnedMesh',true);
  root.traverse(node=>{
    if(node.isBone)bones[node.name]=node;
    if(node.isSkinnedMesh)node.frustumCulled=false;
  });
  const radiance=gildTiger(body);
  const legs=[-1,1].map(s=>{
    const key=s===1?'L':'R';
    return {s,shoulder:bones['Shoulder'+key],elbow:bones['Elbow'+key],wrist:bones['Wrist'+key],
      hip:bones['Hip'+key],knee:bones['Knee'+key],hock:bones['Hock'+key],paw:bones['Paw'+key]};
  });
  const tail=Array.from({length:6},(_,i)=>bones['Tail'+i]);
  scene.add(root);

  // All joints use the existing attack clock. Leading paw lands at the impact marker.
  function pose(g,t){
    const appear=ease(t,.19,.36)*(1-ease(t,1.19,1.43));
    root.visible=appear>.45;
    g.body.visible=!root.visible;
    if(!root.visible)return;
    const coil=ease(t,.25,.42)*(1-ease(t,.42,.58));
    const push=ease(t,.41,.66)*(1-ease(t,.97,1.23));
    const air=ease(t,.44,.72)*(1-ease(t,.86,1.15));
    const land=ease(t,1.07,1.17)*(1-ease(t,1.17,1.35));
    const pitch=.08*coil-.045*push+.115*ease(t,.82,1.06)*(1-ease(t,1.09,1.25));
    radiance(t,appear,air);
    const size=3.10*(.80+.20*appear);
    root.scale.setScalar(size);
    const setback=1.01+.65*ease(t,.65,1.06);
    root.position.copy(g.anchor.position);
    root.position.x-=g.aimX*setback;
    root.position.z-=g.aimZ*setback;
    root.position.y+=.15+.58*air-.11*coil-.08*land;
    root.rotation.y=g.anchor.rotation.y;
    g.bar.position.y=size+.30+.60*air;
    bones.Spine.rotation.x=pitch;
    bones.Chest.rotation.set(.08*(coil+land)-.06*air,0,.042*Math.sin(t*11));
    bones.Neck.rotation.set(.11+.13*coil+.33*push,-.17,0);
    bones.Head.rotation.set(-pitch*.42-.14*coil-.10*push+.03*land,-.18+.04*Math.sin(8*t),-.036*Math.sin(11*t));

    for(const {s,shoulder,elbow,wrist,hip,knee,hock,paw} of legs){
      const phase=t+.028*s;
      const reach=ease(phase,.46,.78)*(1-ease(phase,1.005,1.18));
      const tuck=ease(phase,.38,.56)*(1-ease(phase,.56,.79));
      shoulder.rotation.set(.39*(coil+land)-(1.08-.10*s)*reach-.42*tuck,0,s*(.055+.145*reach));
      elbow.rotation.x=-.82*(coil+land)-.41*reach-.50*tuck;
      wrist.rotation.x=-shoulder.rotation.x-elbow.rotation.x-pitch+.40*tuck-.045*reach;
      hip.rotation.set(-.52*coil+(.89+s*.084)*push-.47*land,0,s*.06);
      knee.rotation.x=.94*coil-.24*push+.67*land;
      hock.rotation.x=-.65*coil+.56*push-.52*land;
      paw.rotation.x=-hip.rotation.x-knee.rotation.x-hock.rotation.x+push*1.4;
    }
    tail.forEach((bone,i)=>{
      bone.rotation.x=.21*air+.11*Math.cos(8*t-i*.54);
      bone.rotation.y=.16*Math.sin(6*t-i*.54);
    });
  }
  return {root,pose};
}
