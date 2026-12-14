import * as T from 'three';
import {rearCarryMoves,rearCarryCombo} from './combat/afternoon-combo.js?v=landed-idle';

const source=rearCarryMoves.Attack1;
const ease=T.MathUtils.smoothstep;
export const gateComboPace=.78;
// Map the donor's seconds to the duel clock. Keep the two early dodge
// windows, give the airborne turn room and shorten the return to guard.
function originalClock(t){
  // Give the reversal a longer arc between the same contact windows.
  if(t<=1.14){
    const wind=ease(t,.65,.84);
    const unwind=ease(t,.84,1.01);
    const settle=ease(t,1.01,1.14);
    return t*.97-.033*wind+.066*unwind-.033*settle;
  }
  if(t<=1.93)return T.MathUtils.lerp(1.14*.97,1.84,(t-1.14)/.79);
  return T.MathUtils.lerp(1.84,2.43,(t-1.93)/(source.duration-1.93));
}
const clock=t=>originalClock(t)*gateComboPace;
export const gateCombo={
  ...source,duration:clock(source.duration),hits:source.hits.map(pair=>pair.map(clock)),
  phases:source.phases.map(clock),cancel:source.cancel.map(clock),
  // Cumulative travel in world units. Integrate differences so a hit pause
  // or a blocked step never builds up a jump in the next frame.
  travelAt(t){
    const beatTime=t/gateComboPace;
    return .54*ease(beatTime,.10,.41)+.32*ease(beatTime,.69,.94)+.70*ease(beatTime,1.31,1.66);
  },
  takeoff:clock(1.39),landing:clock(1.78),release:clock(source.hits.at(-1)[1])+.045
};

// Apply the same change of heading to the body, grip and elbow hints
// before the live two-hand solve. All channels share the donor sample grid.
export function bakeGateCombo(reference,bones,options){
  const clip=rearCarryCombo.afternoonCombo(reference,bones,options);
  const tracks=new Map(clip.tracks.map(track=>[track.name,track.values]));
  const hips=tracks.get(bones.Hips.name+'.position');
  const body=tracks.get(bones.Hips.name+'.quaternion');
  const center=tracks.get('GripMidpoint.position'),shaft=tracks.get('ShaftDirection.quaternion');
  const spacing=tracks.get('GripSpacing.position');
  const poles=options.arms.map(arm=>tracks.get(arm.poleCue.name+'.position'));
  const cape=tracks.get('CapeMotion.position');
  const up=new T.Vector3(0,1,0),pivot=new T.Vector3(),v=new T.Vector3();
  const turn=new T.Quaternion(),q=new T.Quaternion();
  const spine=tracks.get(bones.Spine1.name+'.quaternion');
  const neck=tracks.get(bones.Neck.name+'.quaternion');
  const offset=new T.Quaternion(),angles=new T.Euler();
  const times=clip.tracks[0].times;
  for(let i=0;i<times.length;i++){
    const t=times[i],j=i*3,k=i*4;
    const pulse=(a,b,c)=>ease(t,a,b)*(1-ease(t,b,c));
    const load=pulse(.04,.24,.40),reverse=pulse(.43,.66,.94);
    const coil=pulse(.92,1.17,1.41),jump=pulse(1.39,1.56,1.73);
    const land=pulse(1.70,1.85,2.16);
    const y=-.064*load-.04*coil+.145*jump-.052*land;
    turn.setFromAxisAngle(up,-.21*load+.22*reverse-.23*coil+.18*land);
    pivot.fromArray(hips,j);
    v.fromArray(center,j).sub(pivot).applyQuaternion(turn).add(pivot).toArray(center,j);
    hips[j+1]+=y;center[j+1]+=y;
    // Slide the prop through the grip during the low arcs so neither end
    // cuts through the floor. Keep the wrists on the original grip line.
    center[j+1]+=.23*pulse(.31,.40,.54)+.09*pulse(1.69,1.78,1.91);
    // Carry the draw around the outer shoulder as the chin drops.
    center[j]+=.16*pulse(.33,.414,.52);
    center[j+2]+=.19*pulse(.30,.397,.51);
    center[j+1]-=.05*pulse(1.65,1.78,1.91);
    spacing[j+1]+=.53*ease(t,.16,.255)*(1-ease(t,.395,.455))
      -.17*pulse(.425,.48,.59)+.31*pulse(1.25,1.39,1.49)
      +.46*ease(t,1.70,1.81)*(1-ease(t,1.86,2.30));
    for(const track of [body,shaft])q.fromArray(track,k).premultiply(turn).toArray(track,k);
    // Wind through the waist before the arms catch up. Counterbalance at
    // the neck so the gaze stays forward through the two changes of side.
    const sway=.105*load-.125*reverse+.135*coil-.105*jump+.085*land;
    const lean=.075*load+.092*coil+.14*land;
    offset.setFromEuler(angles.set(lean,sway,-.72*sway));
    q.fromArray(spine,k).multiply(offset).toArray(spine,k);
    offset.setFromEuler(angles.set(-.68*lean,-.81*sway,.45*sway));
    q.fromArray(neck,k).multiply(offset).toArray(neck,k);
    for(const pole of poles)v.fromArray(pole,j).applyQuaternion(turn).toArray(pole,j);
    cape[j]*=1.18;
    cape[j+1]+=.18*jump+.13*land;
    cape[j+2]=cape[j]*.58;
  }
  for(const track of clip.tracks)track.times=track.times.map(clock);
  clip.duration=gateCombo.duration;
  return clip;
}
