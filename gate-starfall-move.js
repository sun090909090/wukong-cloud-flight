import * as T from 'three';
import {guardStance} from './wukong-footwork.js';
import {rearCarryGrip} from './combat/afternoon-combo.js?v=landed-idle';

const S=T.MathUtils.smoothstep;
const speed=2;
const gameplayTime=seconds=>seconds/speed;

export const starfall={
  launch:gameplayTime(.165),pushOff:gameplayTime(1.44),touchdown:gameplayTime(1.94),land:gameplayTime(2),
  release:gameplayTime(2.35),duration:gameplayTime(2.78),radius:2.83,damage:7,
  lift(t,scale=1.56){
    const poseTime=t*speed;
    if(t<this.pushOff)return scale*(.69*S(poseTime,.165,.66)+.57*S(poseTime,.53,1.23));
    const p=T.MathUtils.clamp((t-this.pushOff)/(this.touchdown-this.pushOff),0,1);
    return scale*(1-p)*(1.26+1.65*p);
  },
  advance(t){return 2.96*S(t,this.pushOff,this.touchdown)},
  glow(t){return S(t,0,gameplayTime(.32))*(1-S(t,this.land,gameplayTime(2.35)))},
  closeup(t){
    return .37*S(t,0,gameplayTime(.25))*(1-S(t,gameplayTime(.25),gameplayTime(.63)))+
      .32*S(t,gameplayTime(1.45),this.land)*(1-S(t,gameplayTime(2.13),this.duration));
  }
};

// Heel stays planted until the right shoulder opens. The extended left
// leg leads the turn, then the ribs unwind and pull the staff overhead.
const k=(time,rod,hip,r,l,knee=.46,leftUp=0)=> {
  const [h,p,x,y,z]=rod,[u,v,w,twist,lean,neck,tilt=0]=hip,drop=.921-v;
  return [time,[h,p,x,y+.30*drop,z,twist,drop,lean,neck,
    [u,w,r[0]+.227,r[1]-.135,r[2]+.127,l[0]-.227,l[1]-.135,l[2]-.093,knee,0,leftUp],
    {pitch:tilt,gaze:-lean*.48,right:r[3],left:l[3],leftOut:knee,leftPitch:0}]];
};
const planted=[0,90,-.308,1.006,.326],r=[-.26,.135,-.14,0],l=[.26,.135,.13,0];
const tuck=[-.208,.37,.08,39];
// Staggered, flat soles. The pelvis drops between the feet while
// the shoulders continue to turn after the end of the downward arc.
const back=[-.292,.135,-.264,0],lead=[.247,.135,.245,0];
const land=(t,p,x,y,z,h,d,yaw,hinge,lean)=>
 k(t,[18,p,x-.102,y-.085*S(t,1.926,2),z+.045*S(t,1.926,2)],[.01,h,d,yaw,lean,-yaw*.42,hinge],back,lead,.39);
const keys=[
 [0,guardStance.keys[0][1]],
 k(.072,[105,76,-.43,.845,.17],[-.03,.71,-.06,-32,28,12],r,l),
 k(.145,planted,[-.035,.71,-.045,-21,27,16],r,l),
 k(.23,planted,[-.01,.81,.02,-6,18,13],[-.22,.156,-.16,17],[.075,.43,.46,10]),
 k(.36,planted,[-.02,.825,.04,24,10,-18],[-.17,.24,-.21,38],[.03,.538,.514,17],.26,.63),
 k(.52,planted,[-.045,.782,.03,38,7,-23],[-.128,.33,-.28,47],[-.065,.59,.45,18],.20,1.2),
 k(.71,planted,[-.02,.755,0,33,14,-22],[-.29,.42,-.09,41],[-.23,.7,.466,14],.24,1.5),
 k(.87,planted,[-.01,.76,0,9,17,-4],[-.327,.44,.035,32],[-.13,.839,.498,4],.3,1.2),
 k(.98,planted,[.025,.766,.014,-21,12,14],tuck,[.091,.988,.49,0],.45,.86),
 k(1.12,planted,[.055,.79,.014,-27,1,15],tuck,[.385,1.357,.33,-19],.61,.45),
 k(1.237,planted,[.073,.804,.012,-16,-8,12],tuck,[.592,1.373,.302,-21],.54,.32),
 k(1.34,[0,90,-.306,1.04,.208],[.078,.824,0,-9,-14,7],[-.21,.395,.04,38],[.828,1.146,.195,-15],.38,.32),
 k(1.435,[0,90,-.38,1.084,.11],[.054,.844,0,-8,-30,6,-10],[-.16,.235,-.03,42],[.907,.883,.139,-13],.42,.22),
 k(1.53,[80,75,-.5,1.18,.051],[.045,.871,0,-19,-31,12,-8],[-.205,.197,-.163,39],[.842,.54,.14,-12]),
 k(1.614,[82,49,-.56,1.302,.048],[.014,.878,-.018,-32,-27,14],[-.302,.23,.104,42],[.671,.301,.18,6]),
 k(1.69,[88,23,-.435,1.42,.045],[-.03,.854,-.05,-43,-27,17],[-.39,.28,.175,42],[.403,.142,.17,2]),
 k(1.76,[59,-5,-.207,1.54,.086],[-.06,.84,-.055,-31,-21,9],[-.335,.236,-.14,36],[.326,.156,.213,9]),
 k(1.824,[57,-28,-.075,1.528,.163],[-.035,.837,-.033,-15,-16,5],[-.314,.194,-.23,24],[.282,.155,.24,6]),
 k(1.875,[46,-71,-.016,1.435,.294],[-.012,.827,-.017,-6,-9,2],[-.30,.163,-.26,10],lead),
 land(1.92,-124,.002,1.263,.428,.823,-.008,1,1,4),
 land(1.94,-148,.015,1.13,.469,.809,-.004,6,4,11),
 land(1.967,-174,.023,.936,.493,.741,-.009,12,10,21),
 land(2,-204,.022,.735,.478,.639,-.035,16,16,31),
 land(2.043,-202,.018,.683,.452,.593,-.072,18,19,35),
 land(2.079,-202,.014,.652,.43,.581,-.092,19,20,36),
 land(2.135,-201,.012,.671,.437,.596,-.083,18,18,34),
 land(2.22,-202,.01,.724,.452,.626,-.054,15,15,30),
 land(2.33,-204,.006,.749,.446,.647,-.04,14,13,27),
 land(2.51,-203,.005,.727,.44,.635,-.046,13,14,28),
 land(2.78,-203,.004,.738,.444,.644,-.043,13,14,27)
];
const channels={keys,
 rightElbow:[[0,-1,-.53,-.7],[.35,-1,-.27,-.62],[1.2,-1,-.34,-.45],[1.55,-1,-.2,-.33],
 [1.73,-1,.05,-.13],[1.85,-1,-.21,-.27],[1.95,-.88,-.45,-.73],[2.06,-.81,-.32,-.92],[2.78,-.85,-.42,-.96]],
 leftElbow:[[.1,1,-.41,-.4],[.58,1,.13,-.26],[1.08,1,.14,-.1],[1.59,1,.1,-.42],[1.79,1,.07,-.2],[1.91,1,-.4,-.55],[2.06,.9,-.31,-.78],[2.78,.9,-.35,-.84]],
 grips:[[0,...rearCarryGrip],[.155,-.16,.108,.9],[.27,-.14,.25,1],[.8,-.137,.59,1],[.94,-.112,.75,.85],[1.06,0,.834,0],[1.44,0,1.01,0],
 [1.7,0,1.005,0],[1.775,.12,1.025,.41],[1.84,.206,1.101,1],[1.92,.242,1.138,1],[2.78,.242,1.138,1]],
 freeSwing:[[0,.09,.09,.23],[.155,-.272,.389,.27],[.89,-.246,.482,.27],[1.051,-.128,.536,.266],
 [1.221,-.035,.38,.289],[1.413,.036,.354,.241],[1.59,-.072,.408,.239],[1.69,-.116,.479,.225],
 [1.786,-.157,.65,.317],[1.94,-.05,.208,.294],[2.78,-.05,.208,.294]],
 cape:[[0,0,.04],[.2,-.59,.25],[.57,-1.06,.51],[.99,-.29,.32],[1.33,.15,.26],[1.63,.33,.41],[1.85,.63,.71],[2.033,.16,.19],[2.25,-.08,.08],[2.78,0,.04]]};


export const starFallMove={
  label:'踏云坠星',duration:starfall.duration,
  // Start damage on the contact tick, avoiding two separate hits from
  // the downswing and the shockwave.
  hits:[[starfall.land,gameplayTime(2.02)]],
  ...Object.fromEntries(Object.entries(channels).map(([name,rows])=>
    [name,rows.map(([t,...values])=>[gameplayTime(t),...values])])),
  adjustPose(bones,time){
    const t=time*speed;
    const tuck=S(t,.71,1.165)*(1-S(t,1.18,1.52));
    const arch=S(t,1.30,1.66)*(1-S(t,1.70,1.928));
    const radians=T.MathUtils.degToRad;
    bones.Hips.rotateZ(radians(24*tuck-15*arch));
    bones.Spine1.rotateZ(radians(-6*tuck-14*arch));
    bones.Neck.rotateZ(radians(-13*tuck+9*arch));
    bones.Spine.rotateX(radians(-14*arch));
  },
  footRoll(side,t){
    if(side<0)return 0;
    t*=speed;
    return (1.86*S(t,.86,1.18)+.31*S(t,1.12,1.235))*(1-S(t,1.265,1.685));
  }
};

export function createStarFallMotion(rig,home){
  const {model,legs,placeLeg,heel}=rig;
  const shaft=model.getObjectByName('ShaftDirection');
  const gripCenter=model.getObjectByName('GripMidpoint').position;
  const sash=prepareSash(model.getObjectByProperty('isSkinnedMesh',true));
  const restRotation=model.quaternion.clone();
  const up=new T.Vector3(0,1,0);
  const target=new T.Vector3(),foot=new T.Vector3(),knee=new T.Vector3(),pole=new T.Vector3();
  const staffEnd=new T.Vector3(),pin=new T.Vector3(),axis=new T.Vector3();
  const worldRotation=new T.Quaternion(),sole=new T.Quaternion(),plantedSole=new T.Quaternion();
  const twist=new T.Quaternion(),tilt=new T.Quaternion();
  const shaftEuler=new T.Euler(0,0,0,'YXZ');
  const strikeYaw=T.MathUtils.degToRad(18);
  // Measured from the grip midpoint to the striking cap during the downswing.
  const reach=1.97,capRadius=.0306;
  let angle=0,endHeight=0,previous=0;

  function turnAt(t){
    return 2*Math.PI*(S(t,-.005,1.023)-.082*S(t,.52,.78)*(1-S(t,.78,1.13)));
  }

  return {
    reset(){
      model.position.copy(home);
      model.quaternion.copy(restRotation);
      sash(0);
      previous=0;
    },
    prepare(time){
      const t=time*speed;
      const turn=turnAt(t);
      model.position.copy(home);
      model.position.y+=starfall.lift(time,model.scale.x);
      model.quaternion.copy(restRotation).multiply(twist.setFromAxisAngle(up,turn));

      if(t>.16&&t<1.392){
        axis.set(-Math.sin(turn),0,Math.cos(turn));
        const lean=.285*S(t,.128,.29)*(1-S(t,.79,1.385));
        shaft.quaternion.copy(tilt.setFromAxisAngle(axis,lean))
          .multiply(twist.setFromAxisAngle(axis.set(1,0,0),-Math.PI/2));
      }
      if(t>=1.86){
        model.getWorldQuaternion(worldRotation);
        const blend=S(t,1.86,1.94);
        for(const leg of legs){
          const [x,y,z]=leg.side<0?back:lead;
          model.localToWorld(target.set(x,y,z));
          leg.end.getWorldPosition(foot);
          leg.end.getWorldQuaternion(sole);
          leg.mid.getWorldPosition(knee).sub(leg.top.getWorldPosition(pole)).normalize();
          pole.set(.39*leg.side,0,1).applyQuaternion(worldRotation);
          plantedSole.copy(worldRotation).multiply(leg.sole);
          placeLeg(leg,foot.lerp(target,blend),knee.lerp(pole,blend),sole.slerp(plantedSole,blend));
        }
      }
      if(t>=1.91){
        // Ensure that the actual IK pose hits the floor even if a simulation
        // slice steps over the exact contact time.
        const contact=previous<starfall.land&&time>=starfall.land;
        const age=contact?0:t-2;
        const bounce=age<0?0:.067*Math.max(0,1-((age-.053)/.053)**2);
        endHeight=capRadius+bounce+Math.max(0,-age)*24;
        angle=Math.PI+Math.asin((gripCenter.y-capRadius-bounce)/reach)+Math.min(0,age)*15.4;
        shaft.quaternion.slerp(tilt.setFromEuler(shaftEuler.set(angle,strikeYaw,0)),S(t,1.91,1.963));
      }
      previous=time;
    },
    finish(time,dt){
      const t=time*speed;
      if(t>=1.95){
        const endBeforeCorrection=model.worldToLocal(heel.getWorldPosition(staffEnd)).y;
        const targetHeight=T.MathUtils.lerp(endBeforeCorrection,endHeight,S(t,1.95,1.98));
        axis.set(0,0,1).applyQuaternion(shaft.quaternion);
        const pitch=Math.atan2(-axis.y,axis.x*Math.sin(strikeYaw)+axis.z*Math.cos(strikeYaw));
        angle+=Math.atan2(Math.sin(pitch-angle),Math.cos(pitch-angle));
        for(let i=0;i<4;i++){
          const actual=model.worldToLocal(heel.getWorldPosition(staffEnd)).y;
          const error=actual-targetHeight;
          if(Math.abs(error)<.00025)break;
          angle+=error/1.73;
          shaft.quaternion.setFromEuler(shaftEuler.set(angle,strikeYaw,0));
          rig.lockGrips(0,dt/4,true);
        }
      }
      if(t<1.482){
        const weight=S(t,.148,.221)*(1-S(t,1.401,1.482));
        const plant=S(t,.09,.156)*(1-S(t,1.44,1.535));
        rig.plantHeel(starfall.lift(time,model.scale.x),plant);
        model.parent.worldToLocal(heel.getWorldPosition(staffEnd));
        if(t<=.158)pin.copy(staffEnd);
        model.position.x+=(pin.x-staffEnd.x)*weight;
        model.position.z+=(pin.z-staffEnd.z)*weight;
      }
      sash(t);
    }
  };
}

// The two red waist panels were auto-weighted to BOTH thighs. Follow the
// belt instead. Use connected components below the waistband to separate
// the hanging cloth from the adjacent leg armour even at UV seams.
function prepareSash(mesh){
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
  const indices=mesh.geometry.index.array;
  const components=Int32Array.from({length:position.count},(_,index)=>index);
  const seams=new Map();
  function root(index){
    while(components[index]!==index){
      components[index]=components[components[index]];
      index=components[index];
    }
    return index;
  }
  for(let index=0;index<position.count;index++){
    const y=position.getY(index);
    if(y>.72||y<.18)continue;
    const key=[position.getX(index),y,position.getZ(index)].join(',');
    if(seams.has(key))components[index]=seams.get(key);
    else seams.set(key,index);
  }
  for(let offset=0;offset<indices.length;offset+=3){
    const a=indices[offset],b=indices[offset+1],c=indices[offset+2];
    if(Math.max(position.getY(a),position.getY(b),position.getY(c))>.72)continue;
    const component=root(a);
    components[root(b)]=component;
    components[root(c)]=component;
  }
  const panels=new Set();
  for(let index=0;index<position.count;index++){
    const y=position.getY(index);
    if(y>.42&&y<.6&&Math.abs(position.getX(index))<.033&&Math.abs(position.getZ(index))>.048)
      panels.add(root(index));
  }
  const cloth=[];
  const hip=mesh.skeleton.bones.findIndex(bone=>/Hips$/.test(bone.name));
  for(let index=0;index<position.count;index++){
    const x=position.getX(index),y=position.getY(index),z=position.getZ(index);
    const panel=y<=.72?panels.has(root(index)):y<.81&&Math.abs(x)<.057&&Math.abs(z)>.05;
    if(panel){
      const start=index*4;
      cloth.push({index,x,y,z,joints:skinIndex.array.slice(start,start+4),weights:skinWeight.array.slice(start,start+4)});
    }
  }
  let animated=false;
  return t=>{
    const active=t>0;
    if(!active&&!animated)return;
    if(active!==animated){
      for(const {index,joints,weights} of cloth){
        if(active){
          skinIndex.setXYZW(index,hip,0,0,0);
          skinWeight.setXYZW(index,1,0,0,0);
        }else{
          skinIndex.setXYZW(index,...joints);
          skinWeight.setXYZW(index,...weights);
        }
      }
      skinIndex.needsUpdate=skinWeight.needsUpdate=true;
      animated=active;
    }
    const down=S(t,1.83,2.07)*(1-S(t,2.23,2.78));
    const air=S(t,.18,.58)*(1-S(t,1.78,2.07));
    const curl=air*(.38+.12*Math.sin(t*6))+.455*down;
    const lag=air*(-.23+.24*Math.sin(5*t+.8));
    for(const {index,x,y,z} of cloth){
      const length=Math.max(0,.768-y),span=S(length,0,.28);
      const bend=curl*(.76+.24*span),swing=lag*(.4+span*.6);
      position.setXYZ(index,x+length*Math.sin(swing),
        y+length*(1-Math.cos(bend)*Math.cos(swing)),z-length*Math.sin(bend));
    }
    position.needsUpdate=true;
  };
}
