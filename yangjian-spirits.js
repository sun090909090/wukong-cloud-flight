import {createAxeSpirit} from './yangjian-axe.js?v=half-health-aim';
import * as T from 'three';
import {loadWhiteTiger} from './white-tiger.js?v=golden-tiger';

const {smoothstep:ease,lerp}=T.MathUtils;
const sphere=new T.SphereGeometry(1,16,12);
const point=new T.ConeGeometry(1,1,7);
const ice=new T.MeshBasicMaterial({color:0xcfffff});
const gold=new T.MeshStandardMaterial({color:0xffc566,metalness:.55,roughness:.26,emissive:0x83400e});
const dark=new T.MeshStandardMaterial({color:0x142337,roughness:.48,metalness:.36});
const ivory=new T.MeshStandardMaterial({color:0xd4ebff,emissive:0x344959,roughness:.5});
function joint(parent,x=0,y=0,z=0){
  const group=new T.Group();
  parent.add(group);group.position.set(x,y,z);
  return group;
}
function part(parent,shape,material,x,y,z,w,h,l){
  const mesh=new T.Mesh(shape,material);
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,l);
  parent.add(mesh);
  return mesh;
}

// Tapered cross-sections along the spine, from rump to nape. Vary each
// silhouette independently, with the highlights following the curved flanks.
function coat(){
  const stations=[[-1.16,.06,1.1,.12],[-.94,.29,1.10,.36],[-.62,.28,1.11,.37],[-.35,.23,1.16,.31],
     [.13,.31,1.12,.43],[.57,.39,1.16,.57],[.79,.34,1.31,.51],[1.09,.22,1.53,.29]];
  const xyz=[],colors=[],ids=[],rows=42,len=104;
  const color=new T.Color();
  for(let i=0;i<=len;i++){
    const u=(stations.length-1)*i/len,k=Math.min(Math.floor(u),stations.length-2);
    const [z,w,y,h]=stations[k].map((n,j)=>lerp(n,stations[k+1][j],u-k));
    for(let j=0;j<=rows;j++){
      const a=j/rows*Math.PI*2,s=Math.sin(a),c=Math.cos(a);
      xyz.push(w*s,y+h*c,z);
      color.setHex(0x16223b).multiplyScalar(1+2.7*Math.pow(Math.abs(s),8));
      colors.push(color.r,color.g,color.b);
      const n=xyz.length/3-1;
      if(i&&j)ids.push(n-rows-2,n-rows-1,n,n-rows-2,n,n-1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(ids);geo.computeVertexNormals();
  return new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.56}));
}
// A shared world-space pattern runs through the joints as the silhouette
// stretches. The high frequency strands dissolve along the rim.
function spiritSkin(){
  return new T.ShaderMaterial({
    vertexShader:`
      varying vec3 world,n;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        world=p.xyz;
        n=normalMatrix*normal;

        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 world,n;
      float hash(vec3 p){
        p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
      }
      float cloud(vec3 p){
        vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        vec3 u=vec3(1,0,0);
        return mix(mix(mix(hash(i),hash(i+u),f.x),mix(hash(i+u.yxy),hash(i+u.xxy),f.x),f.y),
          mix(mix(hash(i+u.yyx),hash(i+u.xyx),f.x),mix(hash(i+u.yxx),hash(i+1.),f.x),f.y),f.z);
      }
      void main(){
        vec3 N=normalize(n);
        float grain=cloud(world*vec3(28.,38.,8.));
        float billow=cloud(world*6.)+.34*grain;
        float rim=pow(1.-abs(N.z),2.);
        float flare=smoothstep(.73,1.12,billow+rim*.50);
        float shade=clamp(dot(N,normalize(vec3(.32,.86,.45))),0.,1.);
        vec3 deep=vec3(.005,.011,.028);
        vec3 blue=vec3(.065,.14,.22);
        vec3 col=mix(deep,blue,clamp(.08+shade*.35+billow*.51,0.,1.));
        col+=vec3(.38,.76,1.)*(rim*.97+flare*.62)*.42;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}
function createHound(scene){
  const root=joint(scene),body=joint(root),fur=spiritSkin();
  root.visible=false;root.name='哮天犬';
  body.add(coat());
  const skull=joint(body,0,1.44,1.13),size=.83;
  skull.scale.set(size,size*.93,size);
  part(skull,sphere,fur,0,.035,.07,.373,.312,.405);
  part(skull,sphere,dark,0,-.203,.335,.181,.131,.212);
  const jaw=joint(skull,0,-.21,.20);
  part(jaw,sphere,fur,0,-.082,.16,.165,.066,.27);
  part(skull,sphere,fur,0,-.066,.372,.203,.12,.33);
  part(skull,sphere,dark,0,-.054,.65,.098,.054,.057);
  for(const s of [-1,1]){
    const ear=part(skull,point,fur,s*.245,.29,-.048,.090,.45,.080);
    ear.rotation.z=-s*.32;
    part(skull,sphere,fur,s*.245,-.042,.18,.172,.19,.163);
    part(skull,sphere,dark,s*.158,.061,.406,.113,.051,.041).rotation.z=s*.33;
    part(skull,sphere,ice,s*.157,.058,.439,.061,.020,.02).rotation.z=s*.33;
    part(skull,point,ivory,s*.128,-.215,.493,.028,.185,.028).rotation.x=Math.PI;
    // Brow plates, cheek tufts and whiskers break up the round cranial volume.
    part(skull,sphere,fur,s*.177,.142,.371,.195,.069,.081).rotation.z=s*.33;
    part(skull,sphere,fur,s*.107,-.106,.492,.114,.082,.071);
    for(let j=0;j<5;j++){
      const tuft=part(skull,point,fur,s*(.29+.019*j),-.149+.059*j,.126,.092,.38,.092);
      tuft.rotation.set(-.59,0,-s*(2.42-.14*j));
      const whisker=part(skull,point,ice,s*.293,-.104-j*.022,.527,.004,.37,.004);
      whisker.rotation.z=-s*(1.40+.12*j);
    }
    for(let i=0;i<3;i++){
      const slash=part(skull,point,gold,s*(.065+.056*i),.279-.043*i,.304+.018*i,.027,.141,.031);
      slash.rotation.z=-s*.64;slash.rotation.x=-.66;
    }
  }
  const collar=part(body,new T.TorusGeometry(.40,.038,8,36),gold,0,1.34,.92,1,1,1);
  collar.rotation.x=-.55;
  part(body,new T.OctahedronGeometry(.10),ice,0,.95,1.16,1,1.32,1);
  const legs=[];
  for(const rear of [false,true])for(const s of [-1,1]){
    const hip=joint(body,s*.24,1.14,rear?-.79:.61);
    const knee=joint(hip,0,-.51,rear?.19:-.11);
    const ankle=joint(knee,0,-.48,rear?-.18:.11);
    part(hip,sphere,fur,0,-.186,rear?.11:-.055,.134,.432,rear?.246:.184).rotation.x=rear?-.30:.20;
    part(knee,sphere,fur,0,-.20,rear?-.08:.056,.092,.318,.114).rotation.x=rear?.33:-.21;
    part(ankle,sphere,fur,0,-.054,.105,.133,.098,.204);
    for(let i=-1;i<=1;i++)part(ankle,point,ivory,.072*i,-.072,.287,.026,.112,.03).rotation.x=1.55;
    legs.push({hip,knee,ankle,rear,s});
  }
  let base=joint(body,0,1.31,-.96);
  const tail=[];
  for(let i=0;i<9;i++){
    base=joint(base,0,0,-.137);tail.push(base);
    const r=.122-i*.009;
    part(base,sphere,fur,0,0,-.065,r,r,.138);
  }
  return {root,run(t,leap){
    const beat=t*17;
    body.position.y=.065*Math.sin(beat)+leap*.26;
    body.rotation.x=.125*Math.sin(beat-.6)-.10*leap;
    skull.rotation.x=-body.rotation.x+.12;
    jaw.rotation.x=.06+.18*leap;
    for(const {hip,knee,ankle,rear,s} of legs){
      const phase=beat+s*.52+(rear?Math.PI:0);
      hip.rotation.x=lerp(.76*Math.sin(phase),rear?.85:-1.45+s*.21,leap);
      knee.rotation.x=lerp(.54*Math.sin(phase-1.6),rear?.40:.24,leap);
      ankle.rotation.x=-hip.rotation.x-knee.rotation.x-leap*.55;
    }
    tail.forEach((node,i)=>{
      node.rotation.x=i===0?.36:.13*Math.cos(t*7-.51*i);
      node.rotation.y=.16*Math.sin(t*6-.45*i);
    });
  }};
}

export function createSpirits(scene,reflection){
  let hound,tiger,axe,loading;
  function prepareTiger(){
    loading??=loadWhiteTiger(scene).then(model=>{tiger=model}).catch(error=>{
      loading=null;
      console.warn('白虎载入失败，本轮保留杨戬人形',error);
    });
    return loading;
  }
  const start=new T.Vector3(),end=new T.Vector3();
  function hide(){
    if(hound)hound.root.visible=false;
    if(tiger)tiger.root.visible=false;
    if(axe)axe.root.visible=false;
  }
  function update(id,g,camera,attack){
    const t=g.lunge,p=g.anchor.position;
    hide();
    if(id==='axe'){
      axe??=createAxeSpirit(scene,reflection);
      if(t<attack.summon){
        axe.reset();
        return;
      }
      return axe.update(g,camera,attack);
    }
    if(id!=='hound'&&id!=='tiger')return;
    if(id==='tiger'){
      tiger?.pose(g,t);
      return;
    }
    hound??=createHound(scene);
    const {root}=hound;
    const u=ease(t,.27,1.19);
    const pulse=ease(t,.14,.40)*(1-ease(t,1.18,1.48));
    root.visible=pulse>.005;
    root.scale.setScalar(.80*pulse);
    const leap=ease(u,.28,.57)*(1-ease(u,.84,1));
    start.copy(p);start.x-=g.aimZ*1.46;start.z+=g.aimX*1.46;
    end.copy(g.impact);end.x-=g.aimX*.48;end.z-=g.aimZ*.48;
    root.position.lerpVectors(start,end,u);
    root.rotation.y=Math.atan2(end.x-start.x,end.z-start.z);
    root.position.y+=.20+.42*leap;
    hound.run(t,leap);
  }
  return {prepareTiger,update,hide};
}
