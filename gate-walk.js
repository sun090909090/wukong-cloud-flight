import * as T from 'three';
export const gateWalkSpeed=1.75;
export const gateWalkStride=1.68;
export const gateRunSpeed=5.95;
// The duel opponent keeps the original charge cadence.
export const gateRunStride=3.85;
export const wukongRunStride=3.42;

// The charge contains 16 distinct samples and forward root motion. Supply
// the missing loop sample and leave displacement to the arena controller.
export function runningPosture(source,side=null){
  const clip=source.clone(),q=new T.Quaternion(),offset=new T.Quaternion();
  const angles=new T.Euler(0,0,0,'YXZ'),out=new T.Vector3(0,0,1);
  const rotation={};
  // No side argument selects the original posture used by Yangjian.
  // Wukong uses 0 for straight travel, +1 / -1 for looking across his path.
  const sprint=side!==null;
  const pose=sprint?{
    Spine:[.268,-.12+.14*side,-.07*side],Spine1:[.137,-.06+.10*side,-.05*side]
  }:{
    Spine:[.15,-.075,0],Spine1:[.095,-.04,0]
  };
  const samples=clip.tracks.find(track=>track.name.endsWith('Hips.position')).times;
  clip.duration=source.duration+(samples[1]-samples[0]);
  for(const track of clip.tracks){
    const name=track.name.replace(/^mixamorig:?/,'').split('.')[0];
    const v=track.values;
    if(track.name.endsWith('.position')&&name==='Hips'){
      for(let i=0;i<v.length;i+=3){
        // Settle onto each supporting foot, lift through the flight phase.
        const phase=i*2*Math.PI/v.length;
        if(sprint){
          v[i]=.02*Math.cos(phase-2.26);
          v[i+1]=.782-.033*Math.cos(2*(phase-2.18));
        }else{
          v[i]*=.65;
          v[i+1]-=.014+.016*Math.cos(2*(phase+.71));
        }
        v[i+2]=0;
      }
    }else if(track.name.endsWith('.quaternion')){
      rotation[name]=v;
      if(name.endsWith('UpLeg'))offset.setFromAxisAngle(out,name==='LeftUpLeg'?.058:-.058);
      for(let i=0;i<v.length;i+=4){
        q.fromArray(v,i);
        if(name==='Hips'){
          angles.setFromQuaternion(q);
          angles.y*=.7;angles.z*=.28;
          if(sprint){
            const phase=i*2*Math.PI/v.length;
            angles.x+=.34+.026*Math.sin(2*phase);
            angles.y=-.155*Math.cos(phase-.98);
            angles.z=.055*Math.cos(phase-2.2);
          }
          q.setFromEuler(angles);
        }else if(name.endsWith('UpLeg'))q.premultiply(offset);
        else if(pose[name]){
          const phase=i*2*Math.PI/v.length;
          const drive=-Math.cos(phase-(sprint ? .83 : .22));
          const [lean,yaw,bank]=pose[name];
          // Shoulder counter-rotation trails the advancing knee.
          q.multiply(offset.setFromEuler(angles.set(lean+.018*Math.sin(2*phase),
            yaw-(sprint ? .146 : .068)*drive,bank+.036*Math.sin(phase))));
        }
        q.toArray(v,i);
      }
    }
  }
  // Counter shoulder roll at the neck so the gaze stays on the opponent
  // during the push-off. Keep a little head movement on each footfall.
  const chest=new T.Quaternion(),gaze=new T.Quaternion();
  for(let i=0;i<rotation.Neck.length;i+=4){
    const t=2*Math.PI*i/rotation.Neck.length;
    chest.fromArray(rotation.Hips,i);
    for(const bone of ['Spine','Spine1','Spine2'])chest.multiply(q.fromArray(rotation[bone],i));
    gaze.setFromEuler(angles.set((sprint ? .274 : .11)+.028*Math.sin(2*t),
      (side??0)*.64+.04*Math.cos(t),.025*Math.sin(t)));
    chest.invert().multiply(gaze).toArray(rotation.Neck,i);
    q.setFromEuler(angles.set(.15,0,0)).toArray(rotation.Head,i);
  }
  for(const track of clip.tracks){
    const v=track.values,size=track.getValueSize();
    track.values=Float32Array.of(...v,...v.slice(0,size));
    track.times=Float32Array.of(...track.times,clip.duration);
  }
  return clip;
}

export function gateGait(idle,animation,run,side=0){
  const duration=animation.duration;
  const keys=[],cape=[],freeSwing=[];
  for(let i=0;i<=32;i++){
    const angle=i*Math.PI/16,t=duration*i/32;
    const swing=Math.sin(angle),bounce=-Math.cos(2*angle);
    // The free elbow trails the chest, then the fist folds in beneath it.
    // Keep the low end behind the right hip through both changes of lead.
    const drive=-Math.cos(angle-.89),load=Math.cos(2*(angle-2.18));
    const lag=Math.sin(angle-1.08);
    if(run)freeSwing.push([t,.079-.061*drive,.133-.013*drive+.076*drive*drive,
      -.095+.28*drive-.028*lag]);
    const pose=run?
      [67+side*2-2*drive,19+2.5*lag,-.345-.018*lag,.79-.027*load-.04*drive,-.321-.018*drive]:
      [131+5*swing,29+3*swing,-.368,.81+.022*bounce,-.10+.066*swing];
    keys.push([t,[...pose,0,0,0,0]]);
    cape.push(run?[t,.26*Math.sin(angle-.78)+.32*side,.034-.042*load]:
      [t,.26*Math.sin(angle-.6),.19+.045*bounce]);
  }
  const hold=run?[0,.506,0]:idle.grips[0].slice(1);
  return {
    ...idle,label:side?'侧身疾跑':run?'持棍疾跑':'持棍走路',duration,keys,cape,
    freeSwing:run?freeSwing:undefined,
    leftElbow:run?[[.08*duration,.81,-.29,-1],[.25*duration,.86,-.31,-1],
      [.48*duration,.55,-.74,-1],[.70*duration,.42,-.71,-1],[.89*duration,.62,-.65,-1]]:undefined,
    grips:[[0,...hold],[duration,...hold]]
  };
}
