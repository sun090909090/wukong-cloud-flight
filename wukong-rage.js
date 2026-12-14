import * as T from 'three';
import {guardStance} from './wukong-footwork.js';
import {rearCarryGrip} from './combat/afternoon-combo.js?v=landed-idle';
import {gateCombo} from './gate-combo.js?v=rage';
import {exchangeMoves} from './gate-exchanges.js?v=clinch1';

export const rageStages=[
  {threshold:0,label:'凝神',Attack1:'Attack1',RushCombo:'RushCombo'},
  {threshold:35,label:'腾焰',Attack1:'RisingSweep',RushCombo:'RushingSweep'},
  {threshold:70,label:'狂怒',Attack1:'SkyBreaker',RushCombo:'RushingThrust'}
];

export function rageStage(value){
  return rageStages.findLastIndex(stage=>value>=stage.threshold);
}

const ready=guardStance.keys[0][1];
const relaxed=guardStance.freeSwing[0].slice(1);
const guard=[0,ready];
const carry=[0,...rearCarryGrip];
const S=T.MathUtils.smoothstep,rad=T.MathUtils.degToRad;
// Pelvis XZ, each ankle's XYZ, knee opening and toe pitch. The airborne
// poses are local to the tumbling body. The arc is baked after leg IK.
const wide=(x,z)=>[x,z,-.085,0,-.15,.095,0,.18,.47,0];
const low=[-87,-7,-.245,.705,.33,-68,.315,39,35,wide(-.09,.06)];
const high=[84,49,.16,1.31,.35,57,.025,-5,-29,
  [.125,.095,.045,.43,.27,.095,0,.18,.35,0]];
const draw=[114,96,-.477,.94,.12,-22,.15,25,10,[-.07,-.04,-.05,0,-.09,.04,.108,.06]];
const cross=[97,56,-.342,.97,.38,12,.19,22,-8,[-.035,-.035,-.075,0,-.14,.075,.19,.14]];
const returnPose=[98,88,-.407,1.054,.241,-15,.115,18,7,[-.035,.02,-.05,0,-.05,.065,.08,.09]];
const carryBack=[130,81,-.465,.948,-.074,-23,.094,14,12];

// Long low arc, reverse up onto one leg, then keep turning through the jump.
const sweep=[
  guard,[.092,draw],[.163,cross],
  [.265,[104,12,.085,1.09,.331,65,.14,8,-35,[.014,-.015,-.078,0,-.14,.12,.135,.25,.53,0]]],
  [.333,[90,2,.152,.96,.36,63,.175,17,-31,[.075,.04,-.083,.055,-.17,.095,.035,.24,.5,0]]],
  [.411,[43,-12,.115,.76,.51,34,.29,31,-19,[.113,.135,-.085,.125,-.2,.095,0,.18,.48,0]]],
  [.453,[0,-14,.012,.725,.55,-9,.325,36,5,wide(.074,.134)]],
  [.509,[-63,-12,-.185,.695,.423,-57,.328,42,28,wide(-.018,.103)]],
  [.595,low],
  [.693,[-97,-3,-.25,.77,.29,-74,.258,32,38,wide(-.113,.015)]],
  [.761,[-76,-15,-.21,.792,.375,-56,.284,29,26,wide(-.075,.015)]],
  [.822,[-26,-10,-.064,.9,.53,-11,.217,21,4,wide(.013,.083)]],
  [.877,[27,18,.115,1.083,.526,32,.111,9,-17,[.08,.12,-.06,.12,-.135,.095,0,.18]]],
  [.955,[69,45,.186,1.29,.407,57,.043,-2,-28,[.124,.12,.013,.329,.11,.095,0,.18]]],
  [1.044,high],
  [1.155,[97,31,.168,1.17,.31,65,.13,8,-32,[.11,.084,.04,.284,.275,.095,0,.18]]],
  [1.255,[95,4,.16,.881,.361,52,.285,28,-25,[.052,.042,-.033,.098,.152,.095,0,.18,.58,0]]],
  [1.338,[73,-8,.125,.923,.409,29,.175,20,-12,[.03,.081,-.045,.28,.203,.066,0,.087,.55,0]]],
  [1.408,[46,1,.064,.998,.474,0,.11,14,9,[.01,.076,-.045,.49,.23,.028,.164,-.21,.47,22]]],
  [1.503,[12,6,-.075,1.043,.49,-27,.092,9,24,[-.04,.08,-.039,.47,.09,.28,.18,-.39,.64,44]]],
  [1.57,[-9,3,-.051,.979,.535,-18,.097,14,14,[-.05,.118,-.07,.35,.08,.33,.2,-.38,.66,38]]],
  [1.632,[25,-5,.085,.95,.548,27,.134,23,-16,[.034,.14,-.12,.22,-.094,.16,.066,.06,.51,16]]],
  [1.701,[81,-9,.226,.846,.399,65,.198,28,-33,[.117,.142,-.118,.11,-.235,.098,0,.18,.5,0]]],
  [1.795,[108,-6,.246,.67,.271,79,.334,42,-39,wide(.143,.113)]],
  [1.901,[111,3,.222,.735,.278,71,.282,34,-35,wide(.107,.094)]],
  [2.021,[89,28,.074,1.032,.416,43,.164,14,-23,[.059,.077,-.01,.14,.025,.095,0,.18]]],
  [2.142,[82,57,-.156,1.17,.382,1,.065,1,0,[-.014,.052,-.05,0,-.043,.09,0,.15]]],
  [2.256,returnPose]
];

// A held recoil between two fast accents, then tuck and unfold into the drop.
const breaker=[
  guard,[.084,draw],[.149,cross],
  [.244,[43,19,-.298,1.194,.325,-49,.111,7,26,[-.115,-.064,-.07,0,-.14,.053,.28,.175,.32,0]]],
  [.332,[13,6,-.232,1.032,.32,-62,.191,19,33,[-.132,-.085,-.082,0,-.165,.095,.19,.255,.51,0]]],
  [.397,[3,1,-.122,.966,.469,-26,.245,29,14,[-.054,.045,-.085,.069,-.185,.095,.06,.234]]],
  [.452,[0,0,.031,.911,.685,21,.275,36,-11,wide(.084,.165)]],
  [.498,[-3,1,.052,.923,.637,25,.269,34,-13,wide(.105,.152)]],
  [.575,[-26,17,-.062,1.1,.431,-6,.153,13,4,wide(.034,.073)]],
  [.691,[-88,42,-.227,1.29,.337,-62,.075,-8,32,wide(-.115,-.037)]],
  [.76,[-99,37,-.25,1.278,.273,-73,.099,-3,36,wide(-.123,-.048)]],
  [.824,[-57,22,-.189,1.194,.465,-43,.153,12,21,[-.065,.018,-.085,0,-.15,.11,.134,.194]]],
  [.879,[1,-2,.016,.974,.573,12,.242,29,-7,[.052,.144,-.091,0,-.18,.11,.065,.26]]],
  [.937,[65,-15,.203,.779,.427,61,.308,37,-31,wide(.113,.157)]],
  [1.026,[102,-11,.25,.722,.285,76,.308,39,-38,wide(.137,.118)]],
  [1.131,[106,2,.197,.815,.268,65,.235,25,-33,wide(.098,.075)]],
  [1.245,[92,10,.053,.929,.369,28,.289,34,-14,[.018,.059,-.068,.078,-.018,.09,0,.18,.62,0]]],
  [1.338,[87,7,.001,1.051,.398,9,.108,23,-5,[.012,.096,-.025,.287,.175,.081,0,.093,.46,0]]],
  [1.417,[89,4,-.035,1.077,.433,-8,.113,27,4,[0,.08,-.036,.418,.121,.012,.199,-.22,.41,37]]],
  [1.504,[82,6,-.061,1.102,.459,-18,.123,32,7,[-.013,.071,-.055,.414,.089,.053,.393,-.093,.58,56]]],
  [1.561,[67,26,-.07,1.245,.422,-21,.086,13,9,[-.023,.092,-.068,.299,-.145,.058,.396,.081,.51,46]]],
  [1.614,[20,61,-.097,1.484,.45,-16,.036,-9,8,[-.019,.108,-.113,.195,-.28,.072,.24,.151,.48,25]]],
  [1.666,[4,17,-.101,1.204,.619,1,.108,16,1,[.034,.161,-.115,.118,-.318,.09,.056,.209,.47,8]]],
  [1.711,[2,-17,.016,.793,.605,14,.258,46,-7,[.079,.177,-.096,.08,-.24,.095,0,.18,.52,0]]],
  [1.785,[6,-19.8,.074,.681,.56,18,.352,55,-9,wide(.09,.164)]],
  [1.884,[9,-14,.085,.721,.527,22,.327,49,-11,wide(.088,.132)]],
  [1.998,[39,-6,.157,.896,.481,36,.208,31,-17,[.066,.08,-.028,.115,-.049,.094,0,.18]]],
  [2.117,[94,23,.016,1.063,.372,25,.111,11,-13,[-.007,.04,-.05,0,-.05,.085,0,.15]]],
  [2.255,returnPose]
];

// Running entries inherit momentum from the gait. Change support on the
// first contact and be back over the front foot by the movement release.
const bound=[.025,.064,-.076,.127,-.193,.075,.095,.214,.42,12];
const rushSweep=[
  guard,[.062,draw],[.102,cross],
  [.161,[92,6,-.01,.95,.403,48,.127,19,-23,bound]],
  [.211,[61,-6,.119,.813,.477,47,.212,31,-23,[.082,.09,-.09,.203,-.245,.093,.05,.26]]],
  [.267,[1,-13,.02,.733,.57,-7,.297,34,3,[.07,.153,-.103,.158,-.22,.095,0,.18,.55,0]]],
  [.323,[-65,-10,-.179,.702,.423,-58,.329,41,29,wide(-.047,.093)]],
  [.394,low],
  [.462,[-95,-6,-.239,.782,.303,-71,.272,28,35,wide(-.105,.017)]],
  [.532,[-60,-15,-.173,.836,.447,-38,.234,22,19,wide(-.037,.05)]],
  [.586,[-2,-1,.022,1.002,.561,9,.132,14,-5,[.047,.105,-.066,.105,-.146,.095,0,.18]]],
  [.646,[51,34,.179,1.184,.458,46,.046,3,-23,[.107,.143,-.014,.312,.053,.095,0,.18]]],
  [.723,high],
  [.813,[98,31,.104,1.152,.348,47,.133,14,-22,[.088,.103,.011,.204,.16,.095,0,.18]]],
  [.916,[96,52,-.167,1.079,.394,5,.175,24,-3,[.013,.067,-.045,0,.006,.082,0,.168]]],
  [1.002,returnPose]
];
const rushThrust=[
  guard,[.061,draw],[.104,cross],
  [.163,[31,9,-.231,1.077,.356,-41,.124,16,21,bound]],
  [.221,[5,0,-.091,.967,.48,-17,.189,26,9,[.006,.113,-.127,.167,-.252,.095,.051,.25]]],
  [.271,[0,-1,.047,.908,.668,21,.266,38,-9,[.082,.179,-.134,.135,-.27,.095,0,.18]]],
  [.318,[-6,3,.044,.934,.622,18,.271,34,-8,wide(.087,.149)]],
  [.395,[-61,27,-.178,1.188,.409,-43,.12,9,21,wide(-.042,.057)]],
  [.474,[-97,35,-.212,1.252,.294,-71,.077,-4,35,wide(-.094,-.023)]],
  [.542,[-60,19,-.148,1.213,.44,-39,.127,9,19,wide(-.042,.046)]],
  [.601,[3,-1,.044,.982,.57,19,.225,26,-9,[.074,.149,-.052,.076,-.114,.095,0,.18]]],
  [.661,[73,-14,.218,.771,.423,68,.314,39,-33,[.119,.135,-.032,.154,-.084,.095,0,.18]]],
  [.743,[105,-7,.234,.732,.269,78,.285,35,-39,[.138,.108,.025,.067,.031,.095,0,.18]]],
  [.843,[104,15,.134,.905,.323,54,.198,22,-25,[.087,.084,-.04,0,.026,.095,0,.18]]],
  [.924,[93,43,-.113,1.071,.398,12,.119,15,-6,[-.006,.047,-.04,0,.01,.084,.086,.131]]],
  [1.002,returnPose]
];

function combo(label,poses,heavy,rush=false){
  const base=rush?exchangeMoves.RushCombo:gateCombo;
  const {duration}=base;
  const keys=[...poses,[duration-(rush?.068:.084),carryBack],[duration,ready]];
  const grips=rush?
    [carry,[.067,-.045,-.16,.08],[.16,-.29,-.13,1],[.235,-.17,heavy?-.76:-.59,1],
      [.31,-.17,-.62,1],[.407,-.287,-.07,1],[.478,-.31,-.06,1],
      [.571,-.163,-.64,1],[.643,-.17,-.57,1],[.742,-.29,-.09,1],[.89,-.24,-.11,.82]]:
    [carry,[.119,-.06,-.11,.08],[.24,-.31,-.09,1],[.335,-.29,-.16,1],
      [.432,-.175,heavy?-.78:-.61,1],[.504,-.18,-.57,1],[.625,-.32,-.04,1],
      [.746,-.31,-.09,1],[.857,-.169,-.64,1],[.931,-.181,-.49,1],[1.047,-.3,-.055,1],
      [1.29,-.34,.032,1],[1.486,-.315,.046,1],
      ...(heavy?[[1.605,-.225,-.14,1],[1.657,-.19,-.575,1],[1.703,-.19,-.52,1],[1.82,-.215,-.48,1]]:
        [[1.551,-.221,-.321,1],[1.616,-.172,-.66,1],[1.706,-.22,-.49,1],[1.8,-.31,-.04,1]]),
      [2.108,-.26,-.08,1]];
  grips.push([poses.at(-1)[0],-.105,-.21,.18],[duration,...rearCarryGrip]);

  // Use the local change of angle, not a fixed offset, to lead each
  // reversal with the pelvis and leave the cloth trailing the shoulders.
  const turns=keys.map(([t,row],i)=>{
    const [a,p]=keys[Math.max(0,i-1)],[b,q]=keys[Math.min(i+1,keys.length-1)];
    const speed=(q[5]-p[5])/(b-a);
    const weight=S(t,0,.14)*(1-S(t,duration-.21,duration));
    const lead=T.MathUtils.clamp(speed*.031,-19,19)*weight;
    const bank=(-.22*row[5]+.45*lead)*weight;
    return {lead,bank,speed,weight};
  });
  const elbows=side=>keys.slice(1,-1).map(([t,p])=>{
    const turn=rad(p[5]*.66);
    return [t,side*.71*Math.cos(turn)-.78*Math.sin(turn),
      -.83+.56*S(p[3],.85,1.3),-.78*Math.cos(turn)-side*.71*Math.sin(turn)];
  });
  const cape=keys.map(([t,p],i)=>{
    const {weight,speed}=turns[i];
    const lift=rush?1-S(t,.29,.66):S(t,1.222,1.382)*(1-S(t,1.58,1.9));
    const spin=!rush&&!heavy?lift:0;
    return [t,T.MathUtils.clamp(-.013*p[5]*weight-.00145*speed*weight-spin,-1.62,1.62),
      .04+.39*lift+weight*(p[6]*.84+Math.min(.31,Math.abs(speed)*.00045))];
  });
  // Keep the original beat ends for dodges and links. Contact begins
  // inside each beat, after the windup or the inverted part of the flip.
  const starts=rush?(heavy?[.226,.565]:[.208,.55]):
    heavy?[.399,.833,1.664]:[.385,.792,1.584];
  const hits=base.hits.map(([,end],i)=>[starts[i],end]);
  // Foot index and four times (catch, lock, release, free). Leave the
  // lifted knee out of the ordinary three-hit clip's two-foot plant.
  const plants=rush?
    [[1,.245,.295,.74,.831],[0,.338,.388,.49,.567]]:
    [[0,.043,.098,.163,.303],[1,.332,.422,.69,.813],
     [0,.368,.423,.755,.856],[1,.847,.934,1.218,1.33],
     [1,1.698,1.748,2.012,2.174],[0,1.804,1.86,1.913,2.024]];
  return {...base,label,keys,grips,cape,hits,plants,basicCombo:!rush,
    release:rush?base.release:2.115,
    rightElbow:elbows(-1),leftElbow:elbows(1),
    freeSwing:[[0,...relaxed],[rush?.09:.15,-.073,.223,.371],[duration-.21,.12,.18,.31],[duration,...relaxed]],
    adjustPose(bones,t){
      const i=keys.findIndex(([at])=>at===t);
      const {lead,bank,weight}=turns[i],p=keys[i][1];
      bones.Hips.rotateY(rad(.183*p[5]*weight+lead));
      bones.Spine.rotateY(rad(-.122*p[5]*weight-.45*lead));
      bones.Spine1.rotateZ(rad(bank));
      bones.Spine2.rotateY(rad(-.061*p[5]*weight-.84*lead));
      bones.Neck.rotateX(rad(-p[7]*.55*weight));
      bones.Head.rotateZ(rad(-bank*.5));
      // Match the extra lean applied to Guard in finishFootwork.
      bones.Spine.rotateX(.086*(1-weight));
      bones.Spine1.rotateX(.086*(1-weight));
    }};
}

export const rageMoves={
  RisingSweep:combo('扫地挑云',sweep,false),
  SkyBreaker:combo('穿云劈山',breaker,true),
  RushingSweep:combo('疾步扫挑',rushSweep,false,true),
  RushingThrust:combo('突刺斜斩',rushThrust,true,true)
};

// Apply one continuous rotation about the pelvis to all model-space
// channels, including both IK poles. Only the clip moves, so the camera,
// opponent tracking and the next input keep the controller's facing.
export function bakeRageFlight(clip,rig){
  const flip=clip.name==='SkyBreaker';
  const {takeoff,landing}=gateCombo;
  const tracks=new Map(clip.tracks.map(track=>[track.name,track]));
  const hips=rig.legs[0].top.parent.name;
  const {times,values:root}=tracks.get(hips+'.position');
  const center=tracks.get('GripMidpoint.position').values;
  const axes=[hips+'.quaternion','ShaftDirection.quaternion'].map(name=>tracks.get(name).values);
  const poles=rig.arms.map(arm=>tracks.get(arm.poleCue.name+'.position').values);
  const pivot=new T.Vector3(),v=new T.Vector3(),q=new T.Quaternion();
  const turn=new T.Quaternion(),tilt=new T.Quaternion();
  const axis=flip?new T.Vector3(1,0,0):new T.Vector3(0,1,0);
  const bank=new T.Vector3(0,0,1);
  times.forEach((t,i)=>{
    const u=T.MathUtils.clamp((t-takeoff)/(landing-takeoff),0,1);
    const arc=4*u*(1-u);
    const angle=flip?S(t,takeoff-.038,landing-.012):S(t,takeoff-.09,landing+.025);
    if(arc===0&&(angle===0||angle===1))return;
    turn.setFromAxisAngle(axis,angle*2*Math.PI)
      .premultiply(tilt.setFromAxisAngle(bank,arc*(flip?-.28:.42)));
    const j=i*3,k=i*4;
    pivot.fromArray(root,j);
    v.fromArray(center,j).sub(pivot).applyQuaternion(turn).add(pivot).toArray(center,j);
    const lift=arc*(flip?.66:.37);
    root[j+1]+=lift;center[j+1]+=lift;
    for(const values of axes)q.fromArray(values,k).premultiply(turn).toArray(values,k);
    for(const values of poles)v.fromArray(values,j).applyQuaternion(turn).toArray(values,j);
  });
}
