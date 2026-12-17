import * as T from 'three';

// A gate-local displacement field, shared by both fighters. R is the trough,
// G the rolling lip. Only geometry/density changes, never the deck palette.
const size=256, span=40, pixels=size/span, midZ=-6;
const {smoothstep:ease}=T.MathUtils;
export function createCloudMotion(){
  const data=new Uint8Array(size*size*2);
  const map=new T.DataTexture(data,size,size,T.RGFormat);
  map.minFilter=map.magFilter=T.LinearFilter;
  const events=Array.from({length:64},()=>({life:0,age:0}));
  const paths=[0,1].map(()=>({valid:false,previous:new T.Vector3(),trail:new T.Vector3(),lift:0}));
  const ankle=new T.Vector3(),other=new T.Vector3();
  let cursor=0,active=false;
  function stamp(x,z,radius,power,life,dx=0,dz=0){
    const e=events[cursor++%events.length];
    e.x=x;e.z=z;e.radius=radius;e.power=power;e.life=life;e.age=0;
    e.dx=dx;e.dz=dz;
  }
  function impact(at,power,direction){
    stamp(at.x,at.z,1.15+1.29*power,Math.min(1,power),.54+.32*power);
    // The first compression stays at contact. A slower furrow follows
    // the displaced body, with two banks of cloud curling up beside it.
    if(direction&&power>.55){
      const r=1.05+power;
      stamp(at.x+.32*direction.x,at.z+.32*direction.z,r,
        Math.min(1,power*.90),.76+.38*power,direction.x,direction.z);
    }
  }
  // Sample after animation and IK. Distance spacing avoids a denser wake
  // at high refresh rates. Do not bridge jumps, retries or teleport cuts.
  function follow(index,root,left,right,floor,visible,dt){
    const path=paths[index];
    if(!visible){path.valid=false;return 1}
    left.getWorldPosition(ankle);right.getWorldPosition(other);
    if(other.y<ankle.y)ankle.copy(other);
    const lift=ankle.y-floor;
    if(!path.valid||root.distanceToSquared(path.previous)>6.25){
      path.valid=true;path.trail.copy(root);path.lift=lift;
    }
    if(lift<.42){
      if(path.lift>=.42)stamp(ankle.x,ankle.z,1.44,.6,.58);
      const dx=root.x-path.trail.x,dz=root.z-path.trail.z;
      const distance=Math.hypot(dx,dz);
      if(distance>.31){
        const speed=Math.hypot(root.x-path.previous.x,root.z-path.previous.z)/Math.max(.001,dt);
        const rush=ease(speed,1.2,8.5);
        const steps=Math.ceil(distance/.45);
        for(let i=0;i<steps;i++){
          const x=root.x-dx*i/steps,z=root.z-dz*i/steps;
          stamp(x+(ankle.x-root.x)*.38,z+(ankle.z-root.z)*.38,
            .73+.72*rush,.52+.43*rush,.57+.30*rush,-dx/distance,-dz/distance);
        }
        path.trail.copy(root);
      }
    }else path.trail.copy(root);
    path.lift=lift;path.previous.copy(root);
    return 1-ease(lift,.28,1.36);
  }
  function draw(e){
    const t=e.age/e.life, wake=e.dx!==0||e.dz!==0;
    const grow=1-(1-t)**3;
    const drift=grow*e.radius*.58;
    const x=(e.x+e.dx*drift)*pixels+size*.5-.5;
    const z=(e.z+e.dz*drift-midZ)*pixels+size*.5-.5;
    const radius=e.radius*pixels*(.24+.76*grow);
    const width=1.45+radius*(wake?.43:.25);
    const strength=255*e.power*(1-ease(t,.21,1))*ease(t,0,.075);
    const limit=radius+width;
    const x0=Math.max(1,Math.floor(x-limit)),x1=Math.min(size-2,Math.ceil(x+limit));
    const z0=Math.max(1,Math.floor(z-limit)),z1=Math.min(size-2,Math.ceil(z+limit));
    const release=ease(t,.32,.87);
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const r=Math.sqrt((i-x)**2+(j-z)**2);
      if(r>=limit)continue;
      // Only the flanks pile up during a run. Suppress rings across
      // the centre of the path where adjacent footprints overlap.
      const side=wake?Math.min(1,Math.abs((i-x)*e.dz-(j-z)*e.dx)/radius):1;
      const crest=side*Math.max(0,1-((r-radius)/width)**2);
      const hollow=Math.max(0,1-(r/radius)**2);
      const k=2*(j*size+i);
      data[k]=Math.max(data[k],strength*hollow*(1-release));
      data[k+1]=Math.max(data[k+1],strength*(crest*crest+.62*release*hollow));
    }
  }
  function step(dt){
    active=false;
    for(const event of events){
      if(event.age>=event.life)continue;
      event.age+=dt;
      if(event.age>=event.life)continue;
      if(!active){data.fill(0);active=true}
      draw(event);
    }
    if(active)map.needsUpdate=true;
  }
  function reset(){
    active=false;cursor=0;
    for(const e of events)e.life=0;
    for(const path of paths)path.valid=false;
  }
  return {map,impact,follow,step,reset,get active(){return active}};
}
