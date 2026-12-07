import {steps,gateMoves,makeFootPlants} from './gate-footwork.js';
// The flight pose edits its geometry and skeleton in place. Give the arena clips
// independent bones and writable geometry, while sharing the decoded image maps.
import * as T from 'three';
import {loadRig} from './combat/rig.js';
import {moves} from './combat/moves.js';

export function gateRigAssets(asset,hand,cape,rod){
  const model=asset.scene.clone(true);
  const source=asset.scene.getObjectByProperty('isSkinnedMesh',true);
  const body=model.getObjectByProperty('isSkinnedMesh',true);
  const skeleton=source.skeleton.clone();
  skeleton.bones=source.skeleton.bones.map(b=>model.getObjectByName(b.name));
  body.bind(skeleton,source.bindMatrix);body.geometry=source.geometry.clone();body.material=source.material.clone();
  const fist=hand.scene.clone(true);
  fist.traverse(o=>{if(o.isMesh)o.geometry=o.geometry.clone()});
  const silk=cape.scene.clone(true);
  silk.traverse(o=>{if(o.isMesh)o.material=o.material.clone()});
  const staff=rod.clone(true);staff.position.set(0,0,0);staff.rotation.set(0,0,0);staff.scale.setScalar(1);
  return [{scene:model,animations:asset.animations},{scene:fist},{scene:silk},staff,rod.handheldMaterial.map];
}

export async function createGateFighter(renderer,reflection,assets,hero,source,bendCape){
  const rig=await loadRig(renderer,{assets,reflection,moves:gateMoves});
  const {model,mixer,clips}=rig;
  model.position.copy(source.position);model.scale.copy(source.scale);model.quaternion.copy(source.quaternion);
  const hem={value:0};bendCape(rig.cape,hem);
  model.name='南天门悟空';model.visible=false;hero.add(model);
  const actions={};
  for(const id of ['Idle','Walk','Attack1','Attack2','Attack3','HeavyAttack']){
    const action=actions[id]=mixer.clipAction(clips[id]);
    if(!moves[id].loop){action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true}
  }
  const feet=makeFootPlants(rig);
  let id='Idle',clock=0;
  function play(next,travel=0,yaw=0){
    if(steps[next])feet.plant(next,travel,yaw);
    const old=actions[id],action=actions[next];id=next;
    action.reset().setEffectiveWeight(1).play();
    if(old!==action&&old.enabled)old.crossFadeTo(action,next==='Attack2'?.15:.115,false);
    else if(old!==action)old.stop();
  }
  return {rig,play,
    enter(){feet.restore();mixer.stopAllAction();id='Idle';actions.Idle.reset().play();source.parent.visible=false;model.visible=true;clock=hem.value=0;mixer.update(0);rig.lockGrips()},
    leave(){model.visible=false;source.parent.visible=true;mixer.stopAllAction()},
    step(dt,walking,tip,heel){
      if(moves[id].loop){const next=walking?'Walk':'Idle';if(id!==next)play(next)}
      feet.restore();mixer.update(dt);feet.solve(id,actions[id].time);rig.lockGrips();rig.tip.getWorldPosition(tip);rig.heel.getWorldPosition(heel);
      clock+=dt;rig.animateCloth(clock,false);
      const beat=actions[id].time, window=moves[id].hits[0];
      const drag=window?Math.sin(Math.PI*T.MathUtils.clamp((beat-window[0]+.04)/(.23+window[1]-window[0]),0,1)):0;
      hem.value=T.MathUtils.damp(hem.value,(id==='Attack2'?-1:1)*drag*.18,10,dt);
    }
  };
}
