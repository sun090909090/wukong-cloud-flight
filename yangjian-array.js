import {makeSigil} from './yangjian-sigil.js?v=gold-light1';
import * as T from 'three';

// A persistent heavenly seal. Each pulse snapshots its centre before the warning.
export function createArray(scene,floor,depth,emit){
  const root=new T.Group();
  scene.add(root);
  const draw=makeSigil(root,depth,emit);
  const footprint=new T.Vector4(),pulse=new T.Vector2();
  let cooldown,age,remaining,ring,nextRing,delay,radius;
  function reset(){
    root.visible=false;
    cooldown=6;remaining=0;nextRing=false;
  }
  reset();
  return {reset,footprint,pulse,get visible(){return root.visible},
    get label(){return root.visible?(ring?'天罡锁界 · 避开蓝环':'追魂金印 · 离开红圈'):''},
    step(dt,g,hero,blocked,impact){
      if(g.broken){root.visible=false;remaining=0;cooldown=3;return}
      if(!root.visible){
        if(blocked||(cooldown-=dt)>0)return;
        if(!remaining){
          ring=nextRing;
          nextRing=!ring;
          remaining=ring?1:g.enraged?3:2;
        }
        age=0;
        radius=ring?5.6:1.85;
        delay=(ring?1.42:1.05)-(g.enraged?.16:0);
        const center=ring?g.anchor.position:hero;
        root.position.set(center.x,floor+.09,center.z);
        root.visible=true;
      }
      const before=age;
      age+=dt;
      draw(age,delay,radius,ring);
      footprint.set(root.position.x,root.position.y,root.position.z,radius);
      pulse.set(ring?.5:0,T.MathUtils.smoothstep(age,0,.16)*(1-T.MathUtils.smoothstep(age-delay,.06,.32)));
      if(before<delay&&age>=delay){
        const d=Math.hypot(hero.x-root.position.x,hero.z-root.position.z);
        impact(root.position,d<radius&&(!ring||d>=radius/2),ring?4:3);
      }
      if(age>=delay+.32){
        root.visible=false;
        remaining--;
        cooldown=remaining ? .12 : g.hp<=g.max*.25?4:g.enraged?5.5:8;
      }
    }
  };
}
