import {clinchDuration} from './gate-clinch.js';
import * as T from 'three';
import {chain,orient,solve,aim} from './combat/limb-ik.js';

// Times are seconds. Each pose gives the right wrist offset from the shoulder
// followed by the direction of the blade in Yang Jian's local frame.
export const yangjianSize=1.15;
// Low right-hand carry: the butt clears the left shoulder behind the back.
const rear=[-.118,-.373,-.216,-.79,-.594,.17];
export const yangjianMoves={
  dash:{
    source:'Sword_Dash',label:'掠云突刺',duration:1.43,active:[.53,.77],drive:[.43,.69],bodyWeight:.21,
    distance:2.08,range:2.08+2.20*yangjianSize,damage:2,recovery:.77,width:.61,
    turn:[[0,0],[.18,-.18],[.38,-.53],[.61,.085],[.79,.18],[1.10,-.24],[1.43,0]],
    shift:[[0,0,0,0],[.23,.11,0,-.04],[.39,-.13,0,-.18],[.63,.04,0,.29],
      [.76,.08,0,.23],[1.04,.19,0,-.04],[1.24,-.04,0,-.06],[1.43,0,0,0]],
    stances:[[0,0,.88,.18,.22,-.22,-.18],[.23,.93,.79,.20,.26,-.23,-.35],
      [.39,1,.64,.23,.34,-.32,-.42],[.54,.84,.77,.20,.39,-.17,-.38],
      [.68,1,.54,.24,.44,-.25,-.56],[.80,1,.60,.22,.42,-.29,-.56],
      [1.03,.91,.77,.24,.32,-.26,-.19],[1.25,.66,.82,.18,.17,-.30,-.24],[1.43,0,.88,.18,.22,-.22,-.18]],
    gusts:[[.31,.61,.96,1],[.98,1.17,1.41,.35]],
    balance:[[0,.102,-.392,.026],[.20,.21,-.16,.21],[.39,.10,-.07,.33],
      [.64,.29,-.09,-.30],[.81,.31,-.14,-.19],[1.06,.16,-.21,.19],[1.43,.102,-.392,.026]],
    poses:[
      [0,...rear],
      [.255,-.242,-.318,-.034,.03,.75,.65],
      [.40,-.237,-.325,.03,.02,.28,1],
      [.61,-.193,-.266,.38,.066,.13,1],
      [.74,-.182,-.26,.36,.073,.12,1],
      [1.02,-.235,-.316,.04,0,.43,.90],
      [1.43,...rear]
    ]
  },
  cleave:{
    source:'Sword_Regular_B_Rec',label:'回锋横斩',duration:1.54,active:[.55,.83],drive:[.48,.77],bodyWeight:.24,
    distance:.83,range:.83+2.36*yangjianSize,damage:2,recovery:.71,width:.92,
    turn:[[0,0],[.22,.14],[.48,-.62],[.58,-.52],[.70,.10],[.86,.91],[1.04,.73],[1.30,-.15],[1.54,0]],
    shift:[[0,0,0,0],[.20,.16,0,.05],[.47,-.23,0,-.09],[.70,.04,0,.19],
      [.87,.24,0,.12],[1.04,.18,0,.03],[1.30,-.08,0,-.06],[1.54,0,0,0]],
    stances:[[0,0,.88,.18,.22,-.20,-.23],[.21,.8,.79,.25,.24,-.21,-.28],
      [.48,1,.63,.27,.27,-.32,-.36],[.65,1,.72,.28,.29,-.32,-.45],
      [.85,1,.59,.19,.39,-.31,-.45],[1.07,.94,.72,.14,.32,-.26,-.27],
      [1.28,.8,.79,.24,.14,-.23,-.32],[1.54,0,.88,.18,.22,-.20,-.23]],
    gusts:[[.22,.49,.69,.44],[.53,.84,1.34,.94]],
    balance:[[0,.102,-.392,.026],[.22,.13,-.23,.26],[.46,.12,-.04,.31],
      [.70,.31,-.12,-.18],[.90,.29,-.04,-.25],[1.16,.19,-.23,.15],[1.54,.102,-.392,.026]],
    poses:[
      [0,...rear],
      [.28,-.25,-.30,.08,.08,.91,.40],
      [.45,-.32,-.12,.18,-.204,.55,.85],
      [.57,-.32,-.16,.25,-.237,.31,.95],
      [.68,-.16,-.235,.39,.10,.15,1],
      [.82,.145,-.15,.38,.91,.27,.35],
      [.98,.14,-.12,.35,.91,.42,.13],
      [1.21,-.24,-.26,.10,.09,.72,.72],
      [1.54,...rear]
    ]
  },
  slam:{
    source:'Sword_Regular_C',label:'引雷震云',duration:1.94,active:[.78,1.00],drive:[.70,.96],
    distance:.62,range:3.45+1.58*(yangjianSize-1),damage:3,recovery:1.12,width:1.07,radius:2.05,mark:.94,
    groundLead:1.58*yangjianSize,air:[.19,.61,.72,.94,1.12],
    balance:[[0,.102,-.392,.026],[.45,.25,-.15,.15],[.70,.30,-.12,.16],
      [.92,.23,-.24,-.20],[1.18,.17,-.31,-.10],[1.94,.102,-.392,.026]],
    poses:[
      [0,...rear],
      [.32,-.26,-.24,.02,.03,.99,.25],
      [.60,-.30,.04,.19,-.04,.97,-.36],
      [.70,-.30,.07,.23,-.05,.97,-.42],
      [.83,-.26,-.03,.32,.04,.65,.79],
      [.96,-.26,-.30,.17,.19,-.45,.82],
      [1.08,-.26,-.33,.14,.19,-.47,.78],
      [1.43,-.25,-.30,.09,.05,.51,.89],
      [1.94,...rear]
    ]
  }
};

// Extend the high pose, keeping the actual downswing at full speed.
const overhead=yangjianMoves.slam;
const peakKeys=[0,.46,1.02,1.46,1.74,1.92,2.08,2.44,2.88];
yangjianMoves.axe={
  ...overhead,label:'开山·断岳',bodyWeight:.21,duration:2.88,mark:1.92,
  active:[1.78,1.95],drive:[.28,1.92],air:[.24,.91,1.46,1.92,9.6],summon:1.04,
  distance:0,range:5.5,lock:true,radius:2.20,recovery:1.25,
  poses:overhead.poses.map(([, ...pose],i)=>[peakKeys[i],...pose]),
  balance:[[0,...overhead.balance[0].slice(1)],[.23,.20,-.24,.26],
    [.74,.32,-.09,.24],[1.41,.23,.12,.19],[1.78,.30,-.03,-.09],
    [1.97,.24,-.29,-.23],[2.34,.18,-.32,-.08],[2.88,...overhead.balance[0].slice(1)]]
};
const suspend=.52;
yangjianMoves.storm={
  ...overhead,label:'天眼·流霆',duration:overhead.duration+suspend,
  range:6.2,distance:0,damage:2,radius:1.72,recovery:1.20,
  active:overhead.active.map(t=>t+suspend),mark:overhead.mark+suspend,
  air:[.18,.65,1.22,1.46,1.48],
  poses:overhead.poses.map(([t,...key])=>[t>=.70?t+suspend:t,...key]),
  balance:[[0,...overhead.balance[0].slice(1)],[.38,.21,-.20,.19],
    [.76,.22,.04,.36],[1.16,.16,.09,.40],[1.41,.24,-.19,.27],
    [1.74,.16,-.31,-.10],[overhead.duration+suspend,...overhead.balance[0].slice(1)]]
};

// Hold the raised pose while the nine satellites form, then cast downward.
const novaKeys=[0,.38,.79,1.49,1.81,2.06,2.24,2.66,3.14];
yangjianMoves.nova={
  ...overhead,label:'九曜·星陨',duration:3.14,range:9.2,damage:4,lock:true,
  distance:0,groundLead:0,active:[1.91,2.12],mark:2.04,radius:2.45,
  air:[.19,.92,1.68,2.06,1.05],bodyWeight:.22,
  turn:[[0,0],[.31,-.58],[.92,.18],[1.47,-.37],[2.04,.28],[2.35,.33],[3.14,0]],
  gusts:[[.12,.91,1.47,.81],[1.48,2.05,2.63,1]],
  poses:overhead.poses.map(([, ...pose],i)=>[novaKeys[i],...pose]),
  balance:[[0,...overhead.balance[0].slice(1)],[.33,.21,-.22,.15],[.88,.28,.24,.17],
    [1.49,.24,.33,.15],[1.81,.12,.14,.39],[2.06,.19,-.29,.29],[2.38,.25,-.15,.12],
    [3.14,...overhead.balance[0].slice(1)]]
};

// Hold the guard. Contact recoil comes from the live exchange, not a timer.
// Only a sustained exchange reaches the final kick.
const readyLeft=[.102,-.392,.026];
// This clip is driven only by the paired controller, outside the AI attack list.
yangjianMoves.clinch={
  source:'Sword_Regular_B_Rec',label:'角力',duration:clinchDuration,bodyWeight:0,
  active:[.42,.72],fromGuard:true,
  shift:[[0,0,0,0],[.24,0,-.13,.08],[.68,-.06,-.17,.18],[1.25,.08,-.19,-.06],
    [1.71,-.04,-.15,.16],[1.91,0,-.16,.08],[2.14,.08,-.11,-.13],[clinchDuration,0,0,0]],
  stances:[[0,0,.88,.18,.22,-.22,-.18],[.24,1,.71,.23,.36,-.24,-.35],
    [.68,1,.67,.23,.36,-.24,-.35],[1.25,1,.68,.24,.30,-.26,-.42],
    [1.91,1,.71,.22,.36,-.24,-.35],[2.14,.89,.74,.19,.30,-.28,-.45],[clinchDuration,0,.88,.18,.22,-.22,-.18]],
  poses:[[0,-.16,-.10,.31,.75,-.43,.43],[.24,-.16,.105,.37,.81,-.5,.36],
    [.68,-.16,.095,.4,.76,-.51,.35],[1.25,-.19,.15,.34,.88,-.39,.43],
    [1.7,-.15,.075,.4,.79,-.54,.36],[1.92,-.17,.11,.37,.82,-.44,.37],
    [2.14,-.36,-.14,.14,.34,.83,.43],[clinchDuration,...rear]],
  balance:[[0,...readyLeft],[.24,.15,-.23,.13],[.68,.18,-.24,-.12],[1.25,.04,-.12,.26],
    [1.72,.22,-.22,-.08],[2.14,.31,-.15,-.11],[clinchDuration,...readyLeft]]
};
const guardPose=[-.25,-.21,.23,.11,.93,.38];
const lifted=[-.26,-.24,.02,.03,.99,.25];
yangjianMoves.parry={
  source:'Sword_Regular_B_Rec',label:'架势·回身蹬',duration:2.86,bodyWeight:0,kick:true,
  active:[2.04,2.26],drive:[1.81,2.13],distance:.94,range:2.95,damage:2,recovery:1.05,
  balance:[[0,...readyLeft],[.32,.13,-.18,.27],[1.45,.16,-.12,.33],
    [1.87,.21,-.21,.23],[2.15,.32,-.15,-.21],[2.86,...readyLeft]],
  poses:[[0,...rear],[.12,...lifted],[.22,...guardPose],
    [.48,-.19,-.15,.27,.51,.78,.25],[.72,-.29,-.19,.24,-.28,.92,.32],
    [.98,-.23,-.10,.29,.12,.95,.27],[1.25,-.16,.03,.23,.84,.36,.21],
    [1.57,-.26,-.16,.23,.29,.9,.35],
    [1.85,...lifted],[2.14,-.29,-.31,-.03,.04,.8,.58],[2.47,...lifted],[2.86,...rear]]
};
// Start from the catch itself. Shorter and more upright than the travelling palm.
yangjianMoves.riposte={
  source:'Sword_Dash',label:'回身反掌',duration:1.24,bodyWeight:.14,palm:true,fromGuard:true,
  active:[.43,.62],drive:[.23,.53],distance:.89,range:2.65,damage:2,recovery:.85,
  turn:[[0,0],[.22,.63],[.52,-.76],[.65,-.62],[1.02,.12],[1.24,0]],
  balance:[[0,.14,-.16,.28],[.18,.22,-.21,.14],[.34,.10,-.09,.27],
    [.49,.16,-.08,.48],[.60,.16,-.08,.48],[.84,.26,-.20,.18],[1.24,...readyLeft]],
  poses:[[0,...guardPose],[.29,...lifted],[.55,-.29,-.31,-.03,.04,.8,.58],
    [.84,...lifted],[1.24,...rear]]
};
yangjianMoves.bow={
  source:'Sword_Dash',label:'金弓·逐日',duration:1.89,bodyWeight:.24,
  active:[.93,1.19],drive:[0,.32],distance:0,range:8.7,damage:2,recovery:.78,
  radius:.93,mark:1.19,lock:true,
  balance:[[0,...readyLeft],[.36,.08,-.17,.32],[.75,-.11,.005,.45],
    [.95,-.12,.005,.45],[1.23,-.08,-.04,.38],[1.89,...readyLeft]],
  poses:[[0,...rear],[.30,...lifted],[.53,...guardPose],[.90,-.24,-.05,.08,.05,.97,.28],
    [1.04,-.28,-.14,-.02,.03,.97,.22],[1.46,...lifted],[1.89,...rear]]
};
yangjianMoves.seal={
  source:'Sword_Regular_B_Rec',label:'天眼·缚身',duration:2.04,bodyWeight:.38,
  active:[.93,1.16],drive:[.38,.76],distance:.26,range:5.3,damage:1,recovery:.4,
  mark:1.16,radius:1.47,lock:true,
  turn:[[0,0],[.30,-.53],[.76,.62],[1.13,-.19],[1.64,.15],[2.04,0]],
  balance:[[0,...readyLeft],[.42,.29,-.20,.17],[.84,.12,.14,.23],
    [1.12,.06,.015,.42],[1.47,.18,-.18,.21],[2.04,...readyLeft]],
  poses:[[0,...rear],[.32,...lifted],[.56,-.29,-.18,.2,-.18,.71,.72],
    [.80,-.26,-.29,.22,.09,.32,.97],[1.03,...guardPose],[1.32,...lifted],[2.04,...rear]]
};

// Plant the feet, raise the left palm to the brow, then drive it forward.
// The blade stays outside the right shoulder throughout the cast.
yangjianMoves.judgment={
  source:'Sword_Regular_B_Rec',label:'天眼·破界',bodyWeight:.16,
  duration:2.72,range:9,distance:0,drive:[0,.32],damage:5,
  active:[1.32,1.68],reach:12,halfWidth:1.13,recovery:1.58,
  turn:[[0,0],[.44,-.32],[1.16,-.19],[1.39,.20],[1.85,.15],[2.72,0]],
  balance:[[0,...readyLeft],[.35,.28,-.09,.23],[.78,-.085,.14,.26],
    [1.18,-.085,.14,.26],[1.38,.07,.02,.46],[1.71,.08,-.04,.43],
    [2.03,.19,-.27,.25],[2.72,...readyLeft]],
  poses:[[0,...rear],[.38,...lifted],[.82,-.35,-.16,.12,-.31,.94,.20],
    [1.17,-.37,-.13,.11,-.33,.93,.21],[1.42,-.32,-.29,.05,-.19,.74,.64],
    [1.93,-.26,-.33,.04,.02,.69,.71],[2.29,...lifted],[2.72,...rear]]
};

// These are continuous phrases. The pose, footwork and hit windows share
// one clock so the upper body never passes through idle between contacts.
const wind=[-.32,-.12,.18,-.204,.55,.85];
const cross=[-.16,-.235,.39,.10,.15,1];
const open=[.145,-.15,.38,.91,.27,.35];
const low=[-.26,-.30,.17,.19,-.45,.82];
const reach=[-.193,-.266,.38,.066,.13,1];
// Sink onto the front leg, sweep low, pivot through a full turn and rise.
// Keep the heading unwrapped: interpolating back to zero reverses the spin.
yangjianMoves.moonrise={
  source:'Sword_Regular_B_Rec',label:'掠地·挑月',duration:2.34,bodyWeight:.14,
  active:[.43,.79],beats:[[.43,.79],[1.21,1.57]],arcBeat:0,
  drive:[.31,.66],distance:.56,steps:[[.31,.66,.56],[1.04,1.49,.78]],
  range:3.18,damage:1,recovery:.84,width:.92,
  gusts:[[.24,.64,.92,1],[.92,1.43,2.01,1]],
  turn:[[0,0],[.24,-.39],[.41,-.89],[.61,.04],[.84,1.19],[1.03,3.68],
    [1.26,5.69],[1.43,6.32],[1.66,6.83],[2,6.09],[2.34,2*Math.PI]],
  shift:[[0,0,0,0],[.39,-.14,0,-.09],[.64,.08,0,.16],[.86,.17,0,.04],
    [1.05,0,0,0],[1.26,-.11,0,-.06],[1.47,.03,0,.19],[1.84,.11,0,-.06],[2.34,0,0,0]],
  stances:[[0,0,.88,.18,.22,-.2,-.2],[.32,.92,.64,.28,.36,-.33,-.37],
    [.61,1,.48,.24,.39,-.38,-.53],[.83,.88,.58,.21,.34,-.36,-.46],
    [1.03,.28,.81,.14,.22,-.21,-.19],[1.26,1,.53,.29,.32,-.31,-.42],
    [1.5,.96,.81,.2,.36,-.26,-.44],[1.76,.94,.7,.25,.31,-.28,-.36],[2.34,0,.87,.19,.2,-.2,-.19]],
  balance:[[0,...readyLeft],[.34,.28,.09,.21],[.69,.32,.17,-.15],[.99,.13,-.1,.27],
    [1.24,.31,.18,.11],[1.54,.34,-.15,-.23],[1.89,.13,-.18,.24],[2.34,...readyLeft]],
  poses:[[0,...rear],[.23,...lifted],[.41,-.36,-.14,.14,-.66,.14,.74],
    [.6,-.16,-.26,.35,.08,-.09,1],[.79,.14,-.22,.34,.87,.07,.49],[.99,...guardPose],
    [1.22,-.31,-.29,.12,-.42,-.24,.88],[1.39,-.18,-.22,.36,.11,.04,1],
    [1.58,.04,.21,.34,.52,.83,.21],[1.78,-.12,.19,.28,.11,.96,-.23],
    [2,...lifted],[2.34,...rear]]
};

// A diagonal aerial roll ends before the landing cut. The second beat
// follows a short, grounded pause so a sideways dodge can clear the rush.
yangjianMoves.skyfall={
  source:'Sword_Regular_C',label:'翻霄·落星',duration:2.67,bodyWeight:.16,
  active:[.93,1.24],beats:[[.93,1.24],[1.69,1.98]],arcBeat:0,
  drive:[.27,1.14],distance:1.91,steps:[[.27,1.14,1.91],[1.54,1.91,1.05]],
  hop:[.25,.69,.71,1.17,1.78],bank:[.31,1.04,'diagonal'],pursuit:[1.3,1.52],
  range:4.18,damage:1,recovery:.87,width:.87,
  gusts:[[.11,.58,1.18,1],[.92,1.17,1.46,.93],[1.52,1.83,2.38,.85]],
  turn:[[0,0],[.22,.49],[.58,-.14],[.92,-.64],[1.13,.02],[1.31,.44],
    [1.6,-.53],[1.86,.06],[2.04,.2],[2.35,-.24],[2.67,0]],
  balance:[[0,...readyLeft],[.23,.15,-.18,.34],[.51,.29,.11,.2],[.74,.32,.15,-.12],
    [.98,.16,.28,.23],[1.22,.09,-.32,.25],[1.51,.22,.07,.29],
    [1.86,.32,-.09,-.21],[2.27,.17,-.13,.21],[2.67,...readyLeft]],
  poses:[[0,...rear],[.22,...lifted],[.44,...guardPose],[.68,-.24,-.15,.27,.01,.23,1],
    [.94,-.29,.12,.23,-.26,.94,.12],[1.1,-.17,-.09,.38,.09,.22,1],
    [1.24,...low],[1.43,...low],[1.63,-.24,-.32,.04,.04,.24,.98],
    [1.84,...reach],[2,...reach],[2.31,...lifted],[2.67,...rear]]
};

// The hound emerges on the caster's flank at .27 and leaps at .67.
// Open the free arm to send it forward, then recover over the rear foot.
yangjianMoves.hound={
  source:'Sword_Regular_B_Rec',label:'哮天·追影',duration:2.04,bodyWeight:.16,
  active:[.93,1.16],drive:[.38,.76],distance:.26,range:7.2,damage:1,recovery:.53,
  mark:1.09,radius:1.24,lock:true,
  gusts:[[.08,.41,.83,.78],[.62,.93,1.42,1]],
  turn:[[0,0],[.25,-.82],[.48,-1.13],[.81,.47],[1.08,.24],[1.51,-.34],[2.04,0]],
  stances:[[0,0,.89,.18,.21,-.2,-.23],[.27,1,.53,.28,.33,-.38,-.45],
    [.51,1,.62,.26,.33,-.29,-.41],[.89,1,.71,.19,.43,-.36,-.45],
    [1.14,.97,.59,.2,.46,-.35,-.49],[1.61,.82,.79,.19,.27,-.28,-.31],[2.04,0,.88,.18,.21,-.2,-.2]],
  balance:[[0,...readyLeft],[.27,-.13,-.39,.14],[.51,.28,.13,.15],[.74,.19,.23,.31],
    [.9,-.03,.03,.46],[1.18,-.05,-.06,.45],[1.55,.29,-.19,.19],[2.04,...readyLeft]],
  poses:[[0,...rear],[.24,...lifted],[.48,-.3,.045,.18,-.05,.98,-.26],
    [.75,-.31,-.09,.15,-.22,.88,.38],[1.09,...wind],
    [1.42,...guardPose],[1.72,...lifted],[2.04,...rear]]
};

yangjianMoves.whirl={
  source:'Sword_Regular_B_Rec',label:'回身·连环三式',duration:2.52,bodyWeight:.17,
  active:[.40,.71],beats:[[.40,.71],[1.02,1.41],[1.76,2.00]],
  drive:[.29,.60],distance:.50,steps:[[.29,.60,.50],[.83,1.23,.51],[1.62,1.92,.86]],
  range:3.42,damage:1,recovery:.89,width:.87,
  turn:[[0,0],[.17,-.13],[.37,-.63],[.49,-.39],[.69,.65],[.88,1.02],
    [1.065,.78],[1.23,-.03],[1.40,-.87],[1.53,-.96],[1.74,-.52],[1.91,.05],
    [2.05,.18],[2.29,-.23],[2.52,0]],
  shift:[[0,0,0,0],[.18,.11,0,.04],[.36,-.19,0,-.10],[.61,.06,0,.15],[.79,.24,0,.14],
    [1.03,.14,0,-.09],[1.31,-.14,0,.18],[1.49,-.26,0,.10],[1.69,-.09,0,-.16],
    [1.92,.06,0,.26],[2.08,.16,0,.18],[2.32,-.06,0,-.06],[2.52,0,0,0]],
  stances:[[0,0,.88,.18,.23,-.22,-.18],[.19,.91,.78,.21,.22,-.21,-.42],
    [.38,1,.61,.26,.32,-.40,-.38],[.58,1,.74,.20,.38,-.27,-.45],
    [.74,1,.58,.24,.39,-.29,-.48],[.97,1,.78,.15,.24,-.28,-.31],
    [1.14,1,.71,.20,-.22,-.22,.27],[1.38,1,.53,.37,-.50,-.20,.37],
    [1.52,1,.59,.39,-.46,-.21,.37],[1.71,1,.72,.22,.20,-.32,-.23],
    [1.94,1,.51,.19,.42,-.32,-.58],[2.07,1,.58,.19,.44,-.31,-.54],
    [2.29,.86,.78,.21,.33,-.22,-.23],[2.52,0,.88,.18,.23,-.22,-.18]],
  gusts:[[.19,.63,1,.92],[.93,1.29,1.68,1],[1.62,1.95,2.39,.89]],
  balance:[[0,...readyLeft],[.32,.12,-.10,.31],[.64,.33,-.11,-.21],[.83,.28,.04,-.20],
    [1.02,.21,-.13,.24],[1.31,.30,-.16,-.19],[1.48,.29,-.11,-.24],
    [1.70,.13,-.07,.32],[1.93,.28,-.10,-.29],[2.19,.28,-.15,.12],[2.52,...readyLeft]],
  poses:[[0,...rear],[.24,-.25,-.30,.08,.08,.91,.40],[.405,...wind],[.565,...cross],
    [.71,...open],[.88,.13,-.01,.35,.85,.51,.10],[1.06,.10,-.06,.39,.87,.23,.46],
    [1.23,-.16,-.26,.36,.10,-.13,1],[1.39,-.31,-.21,.24,-.32,.19,.92],
    [1.55,-.27,-.14,.13,-.18,.68,.78],[1.74,-.237,-.325,.03,.02,.28,1],
    [1.90,...reach],[2.015,-.18,-.27,.35,.09,.10,1],
    [2.21,-.235,-.316,.04,0,.43,.90],[2.52,...rear]]
};
yangjianMoves.palm={
  source:'Sword_Dash',label:'错步·回身掌',duration:1.55,bodyWeight:.38,palm:true,
  active:[.55,.77],drive:[.28,.64],distance:1.46,range:2.99,damage:2,recovery:.73,
  turn:[[0,0],[.31,.73],[.64,-.68],[.78,-.57],[1.11,.29],[1.55,0]],
  shift:[[0,0,0,0],[.17,-.14,0,.03],[.34,.16,0,-.12],[.62,-.13,0,.19],
    [.78,-.16,0,.11],[1.04,.16,0,-.07],[1.26,.12,0,-.13],[1.55,0,0,0]],
  stances:[[0,0,.88,.18,.23,-.22,-.18],[.31,1,.67,.18,.29,-.33,-.41],
    [.47,.98,.76,.21,.13,-.25,-.18],[.64,1,.57,.32,-.54,-.21,.39],
    [.80,1,.65,.28,-.50,-.23,.36],[1.07,.92,.78,.25,-.23,-.18,.18],
    [1.30,.84,.75,.22,.22,-.26,-.29],[1.55,0,.88,.18,.23,-.22,-.18]],
  gusts:[[.16,.59,.90,.97],[.83,1.10,1.46,.47]],
  balance:[[0,...readyLeft],[.18,.16,-.15,.24],[.36,.07,-.08,.20],
    [.61,.19,-.11,.47],[.71,.19,-.11,.47],[.99,.12,-.19,.27],[1.55,...readyLeft]],
  poses:[[0,...rear],[.27,...lifted],[.46,...guardPose],[.68,-.29,-.31,-.03,.04,.8,.58],
    [.97,...lifted],[1.24,...guardPose],[1.55,...rear]]
};
yangjianMoves.vault={
  source:'Sword_Regular_C',label:'凌空·引雷掌',duration:2.22,bodyWeight:.24,
  active:[1.06,1.30],mark:1.27,drive:[.89,1.28],distance:4.26,range:5.5,
  lock:true,damage:2,radius:1.51,recovery:1.03,air:[.21,.64,1.01,1.27,1.54],
  turn:[[0,0],[.21,.36],[.62,-.46],[1,-.33],[1.28,.13],[1.61,.17],[2.22,0]],
  balance:[[0,...readyLeft],[.21,.14,-.29,.18],[.49,.29,.12,.19],[.69,.28,.32,.14],
    [.98,.26,.34,.13],[1.17,.07,.019,.44],[1.30,-.04,-.37,.29],[1.52,-.04,-.37,.29],
    [1.81,.23,-.17,.12],[2.22,...readyLeft]],
  poses:[[0,...rear],[.29,...lifted],[.57,-.25,-.30,.09,.05,.51,.89],[.74,...low],
    [.97,...low],[1.19,-.26,-.24,.02,.03,.99,.25],[1.45,...guardPose],[1.86,...lifted],[2.22,...rear]]
};
// Fold the free arm in on take-off, then open across the chest to release.
yangjianMoves.swords={
  source:'Sword_Regular_B_Rec',label:'青锋·列剑',bodyWeight:.19,
  range:7.7,duration:2.13,active:[1.06,1.34],drive:[.24,.53],distance:0,damage:2,
  mark:1.31,lock:true,radius:1.52,recovery:.76,air:[.18,.64,1.28,1.64,1.26],
  turn:[[0,0],[.19,-.32],[.65,4.68],[.97,6.55],[1.29,5.99],[1.76,6.53],[2.13,2*Math.PI]],
  balance:[[0,...readyLeft],[.34,.16,-.16,.25],[.61,-.18,-.03,.28],
    [.89,.37,.11,.26],[1.17,.08,.09,.39],[1.39,.23,.09,.28],[1.60,.16,-.14,.24],[2.13,...readyLeft]],
  poses:[[0,...rear],[.28,...lifted],[.59,...guardPose],[.86,...wind],
    [1.17,...cross],[1.37,.13,-.15,.43,.91,.27,.35],[1.76,-.24,-.26,.10,.09,.72,.72],[2.13,...rear]]
};
// A lateral draw, rising turn and a single locked landing. Keep the low
// recovery playable so a successful dodge leaves time for a counter.
yangjianMoves.tempest={
  source:'Sword_Regular_C',label:'赤霆·归墟',bodyWeight:.18,
  duration:3.37,range:6.5,lock:true,damage:2,radius:1.92,recovery:.66,
  active:[1.98,2.19],mark:2.16,drive:[1.76,2.16],distance:5.1,
  air:[.53,1.13,1.84,2.16,1.91],
  turn:[[0,0],[.32,-.82],[.55,-.56],[.83,1.74],[1.23,5.74],
    [1.58,6.54],[1.85,6.06],[2.18,6.72],[2.69,6.64],[3.37,2*Math.PI]],
  balance:[[0,...readyLeft],[.34,.18,-.25,.20],[.55,.23,-.23,.15],
    [.91,.29,-.11,-.20],[1.20,-.15,-.03,.29],[1.55,.33,.08,.28],
    [1.86,.27,.31,.14],[2.16,-.04,-.37,.29],[2.66,-.04,-.37,.29],
    [2.99,.21,-.21,.23],[3.37,...readyLeft]],
  poses:[[0,...rear],[.31,-.25,-.30,.08,.08,.91,.40],[.50,...wind],
    [.71,...cross],[.95,...open],[1.30,...guardPose],[1.56,...lifted],
    [1.84,-.30,.07,.23,-.05,.97,-.42],[2.03,-.26,-.03,.32,.04,.65,.79],
    [2.17,...low],[2.64,...low],[2.89,-.25,-.30,.09,.05,.51,.89],
    [3.09,...lifted],[3.37,...rear]]
};

// A low reverse sweep sets up the airborne chase. The second contact is
// made on the way down, then the lead leg absorbs the landing.
yangjianMoves.breaker={
  source:'Sword_Regular_C',label:'回潮·逐浪',duration:2.95,bodyWeight:.26,
  gusts:[[.15,.64,.94,.79],[.92,1.47,2.15,1],[1.86,2.03,2.56,.70]],
  active:[.42,.76],beats:[[.42,.76],[1.63,1.99]],drive:[.27,.65],distance:.68,
  steps:[[.27,.65,.68],[1.01,1.86,1.96]],hop:[.94,1.39,1.48,1.94,1.12],
  range:3.86,damage:1,recovery:.83,width:.81,
  turn:[[0,0],[.37,.86],[.79,-.72],[1.02,-.97],[1.73,-6.52],[1.99,-5.95],[2.95,-2*Math.PI]],
  balance:[[0,...readyLeft],[.34,.22,-.18,-.20],[.76,.15,-.13,.32],[1.03,.25,-.22,.16],
    [1.40,.33,.06,.18],[1.74,.21,.19,.21],[1.98,-.04,-.37,.29],[2.18,.12,-.23,.26],
    [2.41,.31,-.06,.10],[2.65,.21,-.22,-.11],[2.95,...readyLeft]],
  poses:[[0,...rear],[.23,...lifted],[.41,...open],[.58,...cross],[.78,...wind],
    [1.01,...guardPose],[1.37,...lifted],[1.53,-.30,.07,.23,-.05,.97,-.42],
    [1.78,-.26,-.03,.32,.04,.65,.79],[1.95,...low],[2.19,...low],
    [2.39,-.25,-.30,.09,.05,.51,.89],[2.57,...lifted],[2.95,...rear]]
};

// Draw across the waist, turn through the second sweep, vault sideways
// and catch on one knee. The pause before the last dash is intentional.
yangjianMoves.surge={
  source:'Sword_Regular_B_Rec',label:'翻云·四连式',duration:4.48,bodyWeight:.21,
  gusts:[[.14,.66,1.11,.84],[.83,1.24,1.68,.96],[1.64,2.21,2.84,1],[3.02,3.56,4.11,.98]],
  active:[.41,.75],beats:[[.41,.75],[1.14,1.52],[2.17,2.62],[3.25,3.69]],
  drive:[.28,.65],distance:.61,steps:[[.28,.65,.61],[.98,1.39,.56],[1.78,2.57,.84],[3.11,3.55,1.81]],
  hop:[1.74,2.11,2.18,2.58,1.19],bank:[1.78,2.56],pursuit:[2.71,3.01],
  range:3.72,damage:1,recovery:.98,width:.84,
  turn:[[0,0],[.36,-.49],[.76,.66],[1.19,5.73],[1.54,6.77],[1.78,6.22],
    [2.48,6.22],[2.66,6.53],[3.06,5.81],[3.56,6.38],[4.48,2*Math.PI]],
  balance:[[0,...readyLeft],[.34,.20,-.18,.27],[.72,.29,-.25,-.15],[1,.31,-.09,.21],
    [1.5,.28,-.20,-.22],[1.77,.11,-.26,.22],[2.07,.32,.14,.16],[2.34,.24,-.15,.26],
    [2.61,-.04,-.37,.29],[2.84,.27,-.14,.18],[3.19,.12,-.05,.31],[3.56,.26,-.14,-.28],
    [3.84,.33,-.07,-.09],[4.12,.21,-.19,.20],[4.48,...readyLeft]],
  poses:[[0,...rear],[.25,-.25,-.30,.08,.08,.91,.40],[.40,...wind],[.57,...cross],[.77,...open],
    [1.01,...guardPose],[1.15,...wind],[1.33,...cross],[1.53,...open],
    [1.80,...cross],[2.05,...reach],[2.32,...cross],[2.59,...low],[2.86,...low],
    [3.09,-.235,-.316,.04,0,.43,.90],[3.26,-.237,-.325,.03,.02,.28,1],
    [3.53,...reach],[3.70,...reach],[4.09,...lifted],[4.48,...rear]]
};

yangjianMoves.riptide={
  source:'Sword_Regular_B_Rec',label:'流云·回澜',duration:6.22,bodyWeight:.20,
  active:[.51,.85],beats:[[.51,.85],[1.67,2.15],[2.53,3.14],[4.38,4.65],[5.22,5.73]],
  release:3.22,
  range:4.42,damage:1,width:.91,distance:0,drive:[4.08,4.63],
  arcBeat:2,
  steps:[[.01,.46,.92],[.27,.84,.77],[1.39,2.23,.62],[2.04,3.01,.78],
    [4.08,4.64,3.05],[4.45,5.82,3.81]],
  retreat:[3.22,3.65,1.78],pursuit:[3.54,3.93],rushBeat:3,
  hop:[4.59,5.09,5.09,5.69,.84],
  shift:[[0,0,0,0],[.14,.12,0,.07],[.32,-.17,0,.08],[.48,-.21,0,-.08],
    [.65,.08,0,.02],[.84,.29,0,.17],[1.08,.19,0,.11],[1.34,-.12,0,-.07],
    [1.61,-.25,0,-.04],[1.89,.06,0,.08],[2.09,-.16,0,.20],[2.29,.13,0,.08],
    [2.51,-.08,0,.01],[2.78,.11,0,.14],[3.06,.24,0,.21],[3.31,-.16,0,-.03],
    [3.51,-.23,0,-.16],[3.78,.04,0,-.09],[4.04,.20,0,.21],[4.30,.04,0,.30],
    [4.54,-.18,0,.17],[4.87,-.17,0,.10],[5.26,.07,0,.04],[5.53,.19,0,.12],
    [5.77,-.18,0,.23],[5.95,-.22,0,.01],[6.12,.09,0,-.08],[6.22,0,0,0]],
  gusts:[[.02,.37,.93,.96],[1.42,1.92,2.30,.61],[2.14,2.83,3.38,1],
    [3.94,4.35,4.94,1],[4.73,5.50,6.13,1]],
  turn:[[0,0],[.21,-.18],[.37,-.43],[.56,.12],[.74,1.18],[.92,.97],[1.27,.91],
    [1.51,.68],[1.75,.39],[2.04,-.53],[2.20,-.24],[2.36,1.61],[2.50,3.13],
    [2.66,4.55],[2.84,5.86],[3.04,6.93],[3.165,6.16],[3.29,6.70],[3.56,7.18],[3.78,7.06],
    [4.09,6.30],[4.22,6.09],[4.36,6.28],[4.48,6.74],[4.65,6.19],[4.91,5.65],[5.08,5.19],[5.37,6.84],
    [5.51,7.21],[5.73,5.62],[5.92,5.39],[6.22,2*Math.PI]],
  balance:[[0,...readyLeft],[.21,.14,-.18,.28],[.48,.28,-.14,.25],[.75,.25,-.23,-.26],
    [1.31,.22,-.26,-.19],[1.65,.20,-.09,.29],[2.04,.36,-.20,-.23],[2.33,.17,-.13,.30],
    [2.68,.34,.06,.14],[2.90,.41,.01,-.12],[3.06,.31,-.18,-.24],[3.41,.04,-.41,.18],
    [3.76,.07,-.40,.20],[4.13,.34,-.12,.21],[4.48,.19,-.21,-.31],[4.77,.33,-.05,.13],
    [5.05,.34,.06,.18],[5.37,.37,-.14,-.21],[5.71,.02,-.37,.23],[5.99,.13,-.24,.18],[6.22,...readyLeft]],
  poses:[[0,...rear],[.21,-.17,-.34,-.20,-.77,-.59,.20],
    [.34,-.35,-.14,.09,-.26,.54,.83],[.43,-.29,.18,.19,.28,.91,.19],
    [.51,-.16,.37,.20,.94,.24,.25],[.62,-.30,.25,.22,.18,.56,.84],
    [.74,-.29,-.12,.29,.08,.04,.99],[.89,-.19,-.28,.32,.25,-.47,.81],
    [1.27,-.14,-.27,.36,.30,-.46,.80],[1.42,-.08,-.23,.38,.52,-.18,.83],
    [1.55,.10,-.12,.39,.42,.88,.26],[1.69,.08,.01,.40,.13,.97,.18],
    [1.77,-.18,-.05,.37,.12,.95,.28],[1.86,-.29,-.06,.23,-.09,.78,.62],[2.02,-.30,.08,.19,.27,.96,.09],
    [2.13,-.30,-.04,.25,.19,.58,.80],[2.27,...cross],[2.40,...wind],[2.51,...lifted],
    [2.65,-.31,.13,.20,.03,.28,.96],[2.77,-.34,.29,.15,-.24,.62,.74],
    [2.88,-.19,.33,.22,.16,.98,.17],[3.01,-.08,.26,.34,.61,.52,.58],
    [3.11,...cross],[3.165,-.268,-.12,.15,.08,.92,.42],[3.265,-.16,-.035,.415,.12,.97,.19],
    [3.40,-.34,-.16,.10,-.04,.16,.97],[3.58,-.32,-.18,-.14,-.60,-.23,.78],
    [3.82,-.28,-.21,-.18,-.61,-.21,.77],[4.06,-.33,-.19,-.10,-.59,-.09,.78],
    [4.21,-.37,-.16,.11,-.18,.58,.87],[4.355,-.27,-.04,.37,.04,.97,.24],
    [4.46,-.14,-.19,.38,.21,.20,.97],[4.59,...reach],[4.76,-.28,-.12,.26,-.24,.11,.97],[4.91,...guardPose],
    [5.04,-.30,.03,.26,-.31,.22,.92],[5.15,-.22,.22,.32,.06,.46,.88],
    [5.31,-.15,.31,.26,.72,-.18,.62],[5.47,-.16,.26,.31,.58,-.21,.79],
    [5.65,...cross],[5.79,-.34,-.15,.12,-.32,.04,.94],[5.95,-.34,-.21,.11,-.56,.08,.81],
    [6.22,...rear]],
  stances:[
    [0,0,.89,.18,.24,-.18,-.24],[.14,1,.77,.08,.33,-.13,-.54],
    [.31,1,.81,.11,-.45,-.14,.40],[.54,1,.58,.19,.28,-.24,-.43],
    [.76,1,.58,.25,.45,-.30,-.50],[.88,1,.48,.22,.44,-.30,-.51],
    [1.13,1,.57,.23,.45,-.31,-.48],[1.39,1,.66,.25,.42,-.28,-.42],[1.66,1,.74,.26,.34,-.36,-.39],
    [2.06,1,.42,.31,-.36,-.23,.39],[2.26,1,.54,.29,-.32,-.28,.31],
    [2.47,1,.76,.06,.21,-.11,-.22],[2.65,1,.68,.14,.30,-.21,-.32],
    [2.88,1,.84,.19,.25,-.23,-.26],[3.06,1,.60,.33,.45,-.43,-.49],
    [3.26,1,.58,.26,.32,-.42,-.42],[3.47,1,.33,.08,.34,-.29,-.62],
    [3.73,1,.43,.10,.35,-.30,-.57],[3.95,1,.57,.18,.44,-.30,-.52],
    [4.31,1,.51,.16,.36,-.24,-.76],[4.49,1,.56,.16,.31,-.26,-.72],
    [4.61,.66,.77,.18,.36,-.24,-.37],[4.80,0,.84,.21,.24,-.27,-.33],
    [5.34,0,.84,.22,.29,-.31,-.23],[5.53,.81,.83,.21,-.29,-.12,.32],
    [5.69,1,.64,.36,-.42,-.12,.32],[5.81,1,.38,.45,-.51,-.13,.27],
    [5.97,1,.52,.27,-.35,-.13,.21],[6.10,1,.71,.18,.03,-.17,.18],
    [6.22,0,.88,.18,.24,-.18,-.24]
  ]
};

yangjianMoves.twinstorm={
  gusts:[[.06,.47,.97,1],[.97,1.52,2.22,.52],[2.26,2.76,3.27,1],
    [3.28,3.76,4.29,1],[4.47,5.18,5.95,1]],
  source:'Sword_Regular_B_Rec',label:'惊鸿·双雷',duration:6.48,bodyWeight:.18,
  active:[1.04,1.29],beats:[[1.04,1.29],[1.39,1.67],[1.89,2.16]],
  range:3.85,damage:1,width:.84,distance:0,drive:[3.42,3.93],
  steps:[[.15,.87,.92],[.84,1.21,.70],[1.31,1.60,.38],[1.78,2.08,.70]],
  retreat:[2.32,3.15,2.67],
  flights:[
    {hop:[.14,.39,.40,.71,.84],bank:[.10,.75,'diagonal']},
    {hop:[2.38,2.68,2.69,3.04,1.10],bank:[2.33,3.08,'back']},
    {hop:[4.59,5.02,5.08,5.48,1.72],bank:[4.54,5.54,'unfold']}
  ],
  bolts:[
    {lock:3.28,mark:4.05,radius:1.72,damage:2,reach:5.7},
    {lock:4.54,mark:5.48,radius:2.28,damage:3,reach:4.1}
  ],
  turn:[[0,0],[.14,-.38],[.48,.40],[.78,.18],[1,-.72],[1.28,.80],[1.34,.86],
    [1.69,-.91],[1.82,-.64],[2.09,.27],[2.33,.13],[2.63,-.28],[3.12,.38],
    [3.41,-.56],[3.85,.08],[4.12,.54],[4.55,-.82],[4.87,-.23],[5.23,.61],
    [5.37,.18],[5.57,-.45],[5.86,-.33],[6.25,.07],[6.48,0]],
  balance:[[0,...readyLeft],[.32,.29,.09,.18],[.69,.21,-.23,.22],[.83,.02,-.37,.23],
    [.99,.23,-.16,.31],[1.29,.32,-.21,-.18],[1.48,.35,.02,.19],[1.78,.14,-.12,.32],
    [2.08,.23,-.21,-.29],[2.37,.32,.12,.16],[2.71,.17,-.15,.24],[3.11,.02,-.37,.25],
    [3.43,.23,-.14,.23],[3.91,.26,-.22,-.24],[4.13,.02,-.34,.25],[4.50,.21,-.14,.28],
    [4.89,.38,.10,.14],[5.19,.34,-.14,-.22],[5.55,-.04,-.37,.29],[5.93,.09,-.31,.20],[6.48,...readyLeft]],
  poses:[[0,...rear],[.26,...lifted],[.48,...guardPose],[.76,...low],[1.02,...wind],
    [1.15,...cross],[1.30,...open],[1.38,.14,-.12,.35,.91,.42,.13],[1.50,...cross],[1.68,...wind],
    [1.86,-.237,-.325,.03,.02,.28,1],[2.04,...reach],[2.24,...cross],[2.50,...guardPose],
    [2.78,...lifted],[3.11,...low],[3.43,...wind],[3.76,...reach],[3.93,...cross],
    [4.08,...low],[4.23,-.29,-.28,.13,.02,-.19,.91],[4.57,...guardPose],[4.94,...lifted],
    [5.18,-.30,.07,.23,-.05,.97,-.42],[5.36,-.26,-.03,.32,.04,.65,.79],
    [5.49,...low],[5.72,...low],[5.92,-.25,-.30,.09,.05,.51,.89],[6.10,...lifted],[6.48,...rear]]
};

export function flightAt(move,time){
  return move.flights?.find(({hop})=>time<=hop[3]+.43)??move;
}

yangjianMoves.twinstorm.stances=[
  [0,0,.90,.18,.24,-.18,-.24],[.13,.84,.71,.31,.28,-.32,-.40],
  [.31,0,.86,.27,.18,-.26,-.24],[.56,0,.85,.20,.24,-.25,-.30],
  [.71,.95,.74,.25,.43,-.37,-.37],[.80,1,.49,.21,.36,-.62,-.46],
  [1.02,1,.69,.32,.24,-.43,-.39],[1.20,1,.56,.16,.39,-.45,-.59],
  [1.38,1,.82,.24,.19,-.35,-.30],[1.58,1,.68,.37,-.36,-.25,.41],
  [1.77,1,.60,.43,-.47,-.27,.42],[1.91,1,.73,.33,.11,-.40,-.30],
  [2.09,1,.48,.14,.44,-.36,-.73],[2.23,1,.59,.23,.37,-.39,-.52],
  [2.33,.94,.63,.26,.29,-.28,-.32],[2.48,0,.87,.21,.23,-.26,-.18],
  [2.91,0,.89,.22,.36,-.29,-.36],[3.04,.87,.77,.26,.38,-.29,-.37],
  [3.13,1,.49,.23,.32,-.55,-.51],[3.36,1,.63,.26,.40,-.39,-.52],
  [3.61,1,.58,.16,.34,-.27,-.73],[3.84,1,.67,.19,.44,-.30,-.59],
  [4.10,1,.47,.22,.34,-.65,-.41],[4.31,1,.68,.35,.27,-.35,-.33],
  [4.52,1,.53,.21,.31,-.46,-.41],[4.69,0,.87,.19,.38,-.33,-.23],
  [5.30,0,.86,.27,.30,-.33,-.20],[5.48,.98,.76,.19,.38,-.40,-.32],
  [5.58,1,.40,.16,.38,-.81,-.28],[5.79,1,.47,.22,.31,-.77,-.29],
  [6.11,.67,.78,.22,.26,-.39,-.27],[6.43,0,.89,.19,.25,-.20,-.19]
];

function plantStance(bones,time,stances,shift){
  let index=1;
  while(index<stances.length-1&&time>stances[index][0])index++;
  const progress=clamp((time-stances[index-1][0])/(stances[index][0]-stances[index-1][0]),0,1);
  const sample=column=>curve(stances,index,column,progress);
  const weight=sample(1);
  if(!weight)return;
  for(const side of ['Left','Right']){
    const leg=chain(bones.get(side+'UpLeg'),bones.get(side+'Leg'),bones.get(side+'Foot'));
    const thigh=leg.top.quaternion.clone(),shin=leg.mid.quaternion.clone();
    const sole=leg.end.getWorldQuaternion(new T.Quaternion());
    const scale=leg.top.getWorldScale(new T.Vector3()).y;
    const column=side==='Left'?3:5;
    const offset=new T.Vector3(sample(column),-sample(2),sample(column+1));
    const target=leg.top.getWorldPosition(new T.Vector3()).addScaledVector(offset,(leg.a+leg.b)*scale);
    if(shift)target.addScaledVector(shift,-weight);
    solve(leg,target,new T.Vector3(side==='Left'?.42:-.34,0,1),scale);
    leg.top.quaternion.slerp(thigh,1-weight);
    leg.mid.quaternion.slerp(shin,1-weight);
    orient(leg.end,sole);
  }
}

function poseTwinstorm(bones,time){
  const pulse=(start,peak,hold,end)=>smoothstep(time,start,peak)*(1-smoothstep(time,hold,end));
  const gather=pulse(0,.13,.15,.31)+pulse(2.10,2.29,2.32,2.45)+pulse(4.26,4.51,4.55,4.72);
  const land=pulse(.61,.78,.82,1.09)+pulse(2.92,3.12,3.15,3.43)+pulse(5.36,5.56,5.62,6.13);
  const drive=pulse(1.76,2.06,2.10,2.36)+pulse(3.26,3.69,3.83,4.18);
  const twist=pulse(.79,1.04,1.08,1.29)-pulse(1.21,1.40,1.45,1.65);
  const roll=pulse(.12,.31,.45,.69),tuck=pulse(2.43,2.64,2.74,2.96);
  const reach=pulse(4.55,4.94,5.17,5.44);
  const fold=.42*gather+.45*land+.54*drive+.51*tuck+.49*roll-.25*reach;
  bones.get('Spine').rotateX(fold*.63);
  bones.get('Spine1').rotateX(fold*.37);
  bones.get('Spine1').rotateZ(.22*land-.31*twist-.26*reach);
  bones.get('Spine2').rotateY(-.26*twist+.18*drive);
  bones.get('Neck').rotateX(-.58*fold+.29*tuck);
  bones.get('Neck').rotateY(-.63*bodyTurn(yangjianMoves.twinstorm,time)+.24*twist);
  bones.get('LeftUpLeg').rotateX(-.48*roll-.62*tuck-.23*reach);
  bones.get('LeftLeg').rotateX(.67*roll+.70*tuck+.29*reach);
  bones.get('RightUpLeg').rotateX(-.45*roll-1.30*tuck+.66*reach);
  bones.get('RightLeg').rotateX(.77*roll+1.19*tuck+.21*reach);
  bones.get('RightUpLeg').rotateZ(.41*reach);
}

function poseRiptide(bones,time){
  const pulse=(start,peak,hold,end)=>smoothstep(time,start,peak)*(1-smoothstep(time,hold,end));
  const run=pulse(0,.22,.27,.53);
  const rise=pulse(.29,.49,.56,.78)+pulse(2.52,2.77,2.91,3.08);
  const sweep=pulse(.61,.80,1.28,1.62)-pulse(1.65,2.02,2.12,2.38);
  const spin=pulse(2.13,2.33,2.51,2.78);
  const gather=pulse(3.25,3.56,3.62,4.04);
  const rush=pulse(3.82,4.26,4.51,4.86);
  const sail=pulse(4.58,4.96,5.05,5.48);
  const land=pulse(5.52,5.79,5.82,6.21);
  const catchWeight=pulse(.54,.84,.89,1.42)+pulse(1.69,2.11,2.16,2.38);
  const launch=pulse(3.64,3.92,4.04,4.38);
  const coil=pulse(4.52,4.79,4.83,5.13)-pulse(5.01,5.30,5.34,5.71);
  const bend=.62*run-.29*rise+.38*catchWeight+.51*spin+.93*gather+.44*launch+.69*rush-.37*sail+.64*land;
  bones.get('Spine').rotateX(.63*bend);
  bones.get('Spine1').rotateX(.37*bend);
  bones.get('Spine').rotateZ(-.22*catchWeight+.19*launch+.32*coil-.21*spin);
  bones.get('Spine1').rotateZ(.16*sweep-.25*spin-.28*gather-.28*rush+.44*sail-.31*land);
  bones.get('Spine2').rotateY(-.44*sweep-.34*gather+.26*rush-.27*coil);
  bones.get('Neck').rotateX(-.65*bend);
  bones.get('Neck').rotateY(-.51*sweep+.51*spin-.51*gather+.38*land+.28*coil);
  bones.get('Head').rotateY(.32*pulse(2.09,2.27,2.42,2.67)-.26*launch+.25*pulse(5.59,5.81,5.94,6.20));
  bones.get('LeftUpLeg').rotateX(-.65*sail-.29*coil);
  bones.get('LeftLeg').rotateX(.59*sail+.25*coil);
  bones.get('RightUpLeg').rotateX(.56*sail+.37*coil);
  bones.get('RightUpLeg').rotateZ(.35*sail);
  bones.get('RightLeg').rotateX(.40*sail-.41*coil);
}

export function poseChain(bones,move,t){
  if(move===yangjianMoves.riptide)return poseRiptide(bones,t);
  if(move===yangjianMoves.twinstorm)return poseTwinstorm(bones,t);
  const pulse=(a,b,c,d)=>smoothstep(t,a,b)*(1-smoothstep(t,c,d));
  const flip=move===yangjianMoves.surge;
  const load=flip?pulse(.06,.36,.49,.79)+pulse(.93,1.44,1.68,1.94):pulse(.04,.55,.84,1.14);
  const catchStep=flip?pulse(2.40,2.63,2.66,3.07):pulse(1.76,1.98,2.02,2.54);
  const spring=flip?pulse(1.77,2.07,2.26,2.55):pulse(.98,1.37,1.54,1.88);
  const drive=flip?pulse(3.06,3.50,3.72,4.31):0;
  const uncoil=flip?pulse(2.68,2.95,3.01,3.37):pulse(2.01,2.31,2.37,2.85);
  bones.get('Spine').rotateX(.25*load+.34*catchStep-.12*spring+.32*drive-.14*uncoil);
  bones.get('Spine2').rotateY((flip?-.31:.29)*uncoil);
  bones.get('Neck').rotateY((flip?.26:-.24)*uncoil);
  bones.get('Spine1').rotateZ((flip?-.16:.18)*load+.17*catchStep);
  bones.get('Neck').rotateX(-.34*catchStep-.18*drive+.08*uncoil);
  bones.get('LeftUpLeg').rotateX(-.53*load-.46*spring-.64*drive);
  bones.get('LeftLeg').rotateX(.82*load+.41*spring+.85*drive);
  bones.get('RightUpLeg').rotateX(-.19*load+.55*spring+.26*drive);
  bones.get('RightUpLeg').rotateZ(.39*load+.22*spring);
  bones.get('RightLeg').rotateX(.45*load+.12*spring);
  sinkStance(bones,catchStep);
}

export function poseTempest(bones,time){
  const load=smoothstep(time,0,.31)*(1-smoothstep(time,.46,.66));
  const spring=smoothstep(time,.54,.91)*(1-smoothstep(time,1.81,2.13));
  const land=smoothstep(time,1.91,2.18)*(1-smoothstep(time,2.64,3.21));
  const brace=smoothstep(time,2.08,2.21)*(1-smoothstep(time,2.26,2.60));
  bones.get('Spine').rotateX(.24*load-.16*spring+.39*land+.25*brace);
  bones.get('Spine1').rotateZ(-.20*load+.13*spring+.18*land);
  bones.get('Neck').rotateX(-.17*land);
  bones.get('LeftUpLeg').rotateX(-.47*load-.63*spring);
  bones.get('LeftLeg').rotateX(.79*load+.65*spring);
  bones.get('RightUpLeg').rotateX(-.23*load+.34*spring);
  bones.get('RightUpLeg').rotateZ(.33*load);
  bones.get('RightLeg').rotateX(.52*load+.27*spring);
  sinkStance(bones,land);
}

function sinkStance(bones,land){
  if(!land)return;
  // Bake a deep lateral stance with both ankles on the same plane.
  // The right leg extends while the left knee folds under the chest.
  for(const side of ['Right','Left']){
    const leg=chain(bones.get(side+'UpLeg'),bones.get(side+'Leg'),bones.get(side+'Foot'));
    const thigh=leg.top.quaternion.clone(),shin=leg.mid.quaternion.clone();
    const sole=leg.end.getWorldQuaternion(new T.Quaternion());
    const scale=leg.top.getWorldScale(new T.Vector3()).y;
    const length=(leg.a+leg.b)*scale;
    const right=side==='Right';
    const target=leg.top.getWorldPosition(new T.Vector3());
    target.addScaledVector(new T.Vector3(right?-.80:.20,-.42,right?-.28:.33),length);
    solve(leg,target,new T.Vector3(right?-.16:.42,0,1),scale);
    leg.top.quaternion.slerp(thigh,1-land);
    leg.mid.quaternion.slerp(shin,1-land);
    orient(leg.end,sole);
  }
}

Object.assign(yangjianMoves.parry,{
  turn:[[0,0],[.45,-.28],[.91,.36],[1.55,-.29],[1.88,.30],[2.15,-.14],[2.48,.58],[2.86,0]],
  hop:[2.26,2.50,2.52,2.79,.61],retreat:[2.26,2.80,1.31]
});

// Shape-preserving Hermite curves keep velocity through intermediate poses.
// A channel only brakes to zero at a reversal, a hold, or a clip boundary.
function slope(keys,i,k){
  if(i<=0||i>=keys.length-1)return 0;
  const a=keys[i-1],b=keys[i],c=keys[i+1];
  const before=(b[k]-a[k])/(b[0]-a[0]),after=(c[k]-b[k])/(c[0]-b[0]);
  return before*after>0?2*before*after/(before+after):0;
}
function curve(keys,i,k,u){
  const a=keys[i-1],b=keys[i],dt=b[0]-a[0];
  return lerp(a[k],b[k],u*u*(3-2*u))
    +dt*u*(1-u)*((1-u)*slope(keys,i-1,k)-u*slope(keys,i,k));
}
export function bodyTurn(move,time){
  const keys=move.turn;
  if(!keys)return 0;
  let i=1;
  while(i<keys.length-1&&time>keys[i][0])i++;
  const u=clamp((time-keys[i-1][0])/(keys[i][0]-keys[i-1][0]),0,1);
  return curve(keys,i,1,u);
}

// The pelvis initiates a turn, the ribs follow, then the empty arm unwinds.
// These offsets are baked before solving the hands, never on top of the grip.
export function transferWeight(bones,move,t,scale,hipsVector){
  const {duration,beats,active}=move;
  const {air,hop,bank}=flightAt(move,t);
  const flight=air??hop;
  const envelope=smoothstep(t,0,.24)*(1-smoothstep(t,duration-.37,duration));
  if(!envelope)return;
  const speed=clamp((bodyTurn(move,t+.10)-bodyTurn(move,t-.10))*.34,-1,1);
  let load=0,release=0,follow=0;
  for(const [start,end] of beats??[active]){
    const hit=lerp(start,end,.54);
    load+=smoothstep(t,start-.37,start-.065)*(1-smoothstep(t,start-.065,hit));
    release+=smoothstep(t,start-.10,hit)*(1-smoothstep(t,hit,end+.18));
    follow+=smoothstep(t,hit,end+.04)*(1-smoothstep(t,end+.04,end+.38));
  }
  const single=!beats&&!move.air;
  const side=move===yangjianMoves.breaker||move.palm?-1:1;
  const twist=side*(single?.19:.13)*(release-load);
  const pelvis=(.29*speed+twist)*envelope;
  const ribs=(-.45*speed+side*(.13*follow-.08*release))*envelope;
  const spine=bones.get('Spine'),chest=bones.get('Spine1');
  if(move===yangjianMoves.moonrise){
    const dip=smoothstep(t,.16,.51)*(1-smoothstep(t,.7,.99));
    const rise=smoothstep(t,1.25,1.54)*(1-smoothstep(t,1.62,1.99));
    spine.rotateX(.38*dip-.24*rise);
    chest.rotateZ(-.26*dip+.18*rise);
    bones.get('Neck').rotateX(-.25*dip+.18*rise);
  }
  if(move===yangjianMoves.skyfall){
    const fold=smoothstep(t,.36,.6)*(1-smoothstep(t,.74,1.02));
    const land=smoothstep(t,1.02,1.2)*(1-smoothstep(t,1.35,1.62));
    spine.rotateX(.26*fold+.39*land);
    bones.get('RightUpLeg').rotateX(-.81*fold);
    bones.get('RightLeg').rotateX(1.13*fold);
    bones.get('Neck').rotateX(-.27*land);
  }
  if(move===yangjianMoves.hound){
    const call=smoothstep(t,.04,.26)*(1-smoothstep(t,.31,.61));
    const send=smoothstep(t,.68,.93)*(1-smoothstep(t,1.18,1.55));
    spine.rotateX(.46*call+.25*send);
    chest.rotateZ(.23*call-.15*send);
    bones.get('Neck').rotateY(.41*call-.18*send);
  }
  if(move===yangjianMoves.riposte){
    const coil=smoothstep(t,0,.21)*(1-smoothstep(t,.21,.52));
    spine.rotateX(.28*coil+.23*release);
    chest.rotateY(.29*(coil-release));
    bones.get('LeftUpLeg').rotateX(-.47*coil);
    bones.get('LeftLeg').rotateX(.66*coil);
  }
  bones.get('Hips').rotateY(pelvis);
  spine.rotateY(ribs*.61);
  chest.rotateY(ribs*.39);
  chest.rotateZ((-.095*speed+.076*side*(load-release))*envelope);
  spine.rotateX((.11*load+.14*release-.07*follow)*envelope);
  bones.get('Neck').rotateY((.56*speed-.13*side*follow)*envelope);
  bones.get('Neck').rotateX(-.09*(load+release)*envelope);
  if(move===yangjianMoves.axe){
    const lift=smoothstep(t,.24,.82)*(1-smoothstep(t,1.45,1.87));
    const fold=smoothstep(t,1.57,1.94)*(1-smoothstep(t,2.03,2.47));
    bones.get('LeftUpLeg').rotateX(-.57*lift);
    bones.get('LeftLeg').rotateX(.56*lift);
    bones.get('RightUpLeg').rotateX(.29*lift);
    chest.rotateX(-.23*lift+.28*fold);
    bones.get('Neck').rotateX(.32*lift-.19*fold);
  }
  // Compress before the step and absorb the landing after contact.
  const spring=flight?smoothstep(t,flight[0]-.21,flight[0]-.045)*(1-smoothstep(t,flight[0]-.045,flight[0]+.12)):0;
  const catchStep=flight?smoothstep(t,flight[3]-.055,flight[3]+.08)*(1-smoothstep(t,flight[3]+.08,flight[3]+.41)):0;
  const crouch=(.24*load+.13*release+.43*spring+.38*catchStep)*envelope;
  if(!move.kick){
    for(const leg of ['Left','Right']){
      const bend=crouch*(leg==='Left'?1.12:.9);
      bones.get(leg+'UpLeg').rotateX(-bend*.53);
      bones.get(leg+'Leg').rotateX(bend);
      bones.get(leg+'Foot').rotateX(-bend*.47);
    }
  }
  spine.rotateX((spring*.21+catchStep*.24)*envelope);
  let shift;
  if(move.shift){
    const hips=bones.get('Hips');
    shift=new T.Vector3();
    readPose(move.shift,t,shift);
    shift.applyAxisAngle(new T.Vector3(0,1,0),-bodyTurn(move,t)).multiplyScalar(1/scale);
    hips.position.add(shift.clone().applyMatrix3(hipsVector));
  }
  if(move.stances)plantStance(bones,t,move.stances,shift);
  if(move===yangjianMoves.whirl||move===yangjianMoves.dash||move===yangjianMoves.cleave||move===yangjianMoves.palm){
    const recoil=move===yangjianMoves.whirl?smoothstep(t,.72,.98)*(1-smoothstep(t,1.41,1.66)):0;
    const lean=(.23*release+.12*load-.09*follow+.14*recoil)*envelope;
    const bank=(.13*side*(load-follow)-.17*speed-.19*recoil)*envelope;
    spine.rotateX(.68*lean);
    chest.rotateX(.32*lean);
    spine.rotateZ(.66*bank);
    chest.rotateZ(.34*bank);
    // Look across the turn, then pick up the next change of direction
    // just before the chest reverses. Split the correction at the neck.
    const neck=bones.get('Neck'),head=bones.get('Head');
    const look=new T.Quaternion().setFromEuler(new T.Euler(.10+.059*release,
      -.82*bodyTurn(move,t)+.13*speed,.14*bank,'YXZ'));
    const current=head.getWorldQuaternion(new T.Quaternion());
    const delta=look.multiply(current.invert());
    const correction=new T.Quaternion().slerp(delta,.59*envelope);
    orient(neck,correction.multiply(neck.getWorldQuaternion(new T.Quaternion())));
    correction.identity().slerp(delta,.34*envelope);
    orient(head,correction.multiply(head.getWorldQuaternion(current)));
  }
  if(bank&&bank[2]!=='back'){
    // Lead the lateral vault with one knee. Open the trailing leg late,
    // then extend the landing foot before the other leg takes the load.
    const [a,b]=bank,u=clamp((t-a)/(b-a),0,1);
    const tuck=Math.sin(Math.PI*u),split=Math.sin(2*Math.PI*u)*tuck;
    bones.get('RightUpLeg').rotateZ(.39*tuck);
    bones.get('RightUpLeg').rotateX(.67*split);
    bones.get('LeftUpLeg').rotateX(-.34*split);
    bones.get('RightLeg').rotateX(.39*split);
    spine.rotateZ(-.22*split);
    bones.get('Neck').rotateZ(-.28*tuck);
  }
}
const {smoothstep,lerp,clamp}=T.MathUtils;
// Aim the thigh and shin independently so the supporting foot stays planted.
export function poseKick(bones,t){
  const knee=smoothstep(t,1.65,1.98)*(1-smoothstep(t,2.31,2.61));
  if(!knee)return;
  const extend=smoothstep(t,1.97,2.13)*(1-smoothstep(t,2.21,2.39));
  const thigh=bones.get('LeftUpLeg'),shin=bones.get('LeftLeg'),foot=bones.get('LeftFoot');
  const target=new T.Vector3();
  function swing(bone,child,y,z){
    const rest=bone.quaternion.clone();
    bone.getWorldPosition(target);
    target.y+=y;target.z+=z;
    aim(bone,child,target);
    bone.quaternion.slerp(rest,1-knee);
  }
  swing(thigh,shin,.43-.23*extend,1);
  swing(shin,foot,-.94+.99*extend,-.25+1.25*extend);
  swing(foot,bones.get('LeftToeBase'),-.58+.95*extend,1);
  bones.get('Spine').rotateX(-.19*knee);
}
export function airborneHeight(move,time){
  if(!move)return 0;
  const {air,hop}=flightAt(move,time);
  const flight=air??hop;
  if(!flight)return 0;
  const [start,apex,drop,land,height]=flight;
  if(hop||move===yangjianMoves.axe){
    // Short leaps leave the ground quickly and accelerate on the way down.
    const rise=clamp((time-start)/(apex-start),0,1),fall=clamp((time-drop)/(land-drop),0,1);
    return height*rise*(2-rise)*(1-fall*fall);
  }
  return height*smoothstep(time,start,apex)*(1-smoothstep(time,drop,land));
}

export function sourcePhase(move,time){
  if(move!==overhead&&move!==yangjianMoves.nova&&move!==yangjianMoves.storm&&move!==yangjianMoves.axe){
    // Skip the donor's abrupt pelvic reversal in the wind-up. Blend into
    // the next stable pose while the authored load and arm tracks run.
    const phase=time/move.duration;
    return move.source===overhead.source?Math.max(.255,phase):phase;
  }
  // Hold the borrowed lower-body pose only during the extra hang time.
  const t=time-clamp(time-.60,0,move.duration-overhead.duration);
  return Math.max(.355,t/overhead.duration);
}
function readPose(keys,time,out,dir){
  let i=1;
  while(i<keys.length-1&&time>keys[i][0])i++;
  const a=keys[i-1],b=keys[i];
  const u=clamp((time-a[0])/(b[0]-a[0]),0,1);
  if(dir&&(i===1||i===keys.length-1)){
    // Preserve the calibrated route around the shoulder and its reverse.
    const t=lerp(u,smoothstep(u,0,1),.3);
    out.set(lerp(a[1],b[1],t),lerp(a[2],b[2],t),lerp(a[3],b[3],t));
    dir.set(lerp(a[4],b[4],t),lerp(a[5],b[5],t),lerp(a[6],b[6],t));
    return;
  }
  out.set(curve(keys,i,1,u),curve(keys,i,2,u),curve(keys,i,3,u));
  if(dir)dir.set(curve(keys,i,4,u),curve(keys,i,5,u),curve(keys,i,6,u));
}

export function makeYangjianArms(model,bones,mount){
  const arm=side=>{
    const limb=chain(bones.get(side+'Arm'),bones.get(side+'ForeArm'),bones.get(side+'Hand'));
    // Start every solve from the same bind axes. A retargeted sword pose can
    // carry unrelated axial twist even after the elbow has been repositioned.
    limb.upper=limb.top.quaternion.clone();
    limb.lower=limb.mid.quaternion.clone();
    limb.hand=limb.end.quaternion.clone();
    const lengthAt=bend=>Math.sqrt(limb.a**2+limb.b**2+2*limb.a*limb.b*Math.cos(bend));
    limb.min=lengthAt(2.15);limb.max=lengthAt(.36);
    return limb;
  };
  const right=arm('Right'),left=arm('Left');
  const target=new T.Vector3(),base=new T.Vector3(),dir=new T.Vector3();
  const forearm=new T.Vector3(),elbow=new T.Vector3();

  const rightPole=new T.Vector3(-1,-.12,-.29),leftPole=new T.Vector3(.62,-.23,-1);
  const swingPole=new T.Vector3();
  const matrix=new T.Matrix4(),across=new T.Vector3(),normal=new T.Vector3();
  const handRotation=new T.Quaternion();
  const shaft=new T.Vector3(1,0,0).applyQuaternion(mount.quaternion);
  const palm=bones.get('RightHandMiddle1').position.clone().normalize();
  function frame(axis,guide){
    normal.crossVectors(axis,guide).normalize();
    across.crossVectors(normal,axis);
    return handRotation.setFromRotationMatrix(matrix.makeBasis(axis,across,normal));
  }
  const gripInverse=frame(shaft,palm).clone().invert();

  function place(limb,pole){
    limb.top.quaternion.copy(limb.upper);
    limb.mid.quaternion.copy(limb.lower);
    limb.end.quaternion.copy(limb.hand);
    limb.top.getWorldPosition(base);
    const scale=limb.top.getWorldScale(forearm).y;
    const reach=clamp(target.length(),limb.min,limb.max);
    target.transformDirection(model.matrixWorld).multiplyScalar(reach*scale).add(base);
    elbow.copy(pole).transformDirection(model.matrixWorld);
    solve(limb,target,elbow,scale);
  }

  // Share pronation between the arm segments. Each correction is undone on
  // the child so neither the solved joint centres nor the grip can move.
  const roll=new T.Quaternion(),axis=new T.Vector3(),local=new T.Quaternion();
  function distribute(parent,child,angle){
    roll.setFromAxisAngle(axis.copy(child.position).normalize(),angle);
    parent.quaternion.multiply(roll);
    child.quaternion.premultiply(roll.invert());
  }
  function hold(limitWrist=false){
    place(right,rightPole);
    right.end.getWorldPosition(forearm).sub(right.mid.getWorldPosition(base)).normalize();
    dir.transformDirection(model.matrixWorld);
    if(limitWrist){
      const along=dir.dot(forearm);
      const tilt=clamp(along,-.76,.76);
      if(tilt!==along){
        dir.addScaledVector(forearm,-along).setLength(Math.sqrt(1-tilt*tilt)).addScaledVector(forearm,tilt);
      }
    }
    // Roll about the fixed grip so the knuckles continue the forearm. There
    // is only one hand frame for the draw, contact, return and idle.
    orient(right.end,frame(dir,forearm).multiply(gripInverse));
    local.copy(right.end.quaternion).multiply(roll.copy(right.hand).invert());
    // This grip travels through +180 in the walk. Unwrap around the centre
    // of its working range instead of reversing the sleeve at that seam.
    const twist=T.MathUtils.euclideanModulo(2*Math.atan2(local.y,local.w)+2,2*Math.PI)-2;
    distribute(right.top,right.mid,.42*twist);
    distribute(right.mid,right.end,.85*twist);
  }

  function arc(t){
    const outside=Math.sin(Math.PI*t);
    target.x-=.17*outside;
    target.z-=.13*outside;
    dir.x-=.435*outside;
    dir.z+=.36*outside;
  }

  function strikeArm(move,time){
    readPose(move.poses,time,target,dir);
    // Sweep behind the skirt before turning up outside the shoulder.
    const start=move.poses[1][0],end=move.poses.at(-2)[0];
    const t=time<start&&!move.fromGuard?time/start:time>end?(move.duration-time)/(move.duration-end):1;
    if(move!==yangjianMoves.riptide||time>end)arc(t);
    // Both overhead wind-ups raise the knee early. Let the lower end
    // clear the flared skirt before the arm reaches its vertical pose.
    if(time<start&&(move===overhead||move===yangjianMoves.nova||move===yangjianMoves.storm||move===yangjianMoves.axe)){
      const clearance=t*Math.sin(Math.PI*t);
      dir.x+=.36*clearance;
      dir.z+=.22*clearance;
    }
    hold(move===yangjianMoves.riptide||move===yangjianMoves.whirl||
      move===yangjianMoves.moonrise||move===yangjianMoves.skyfall||move===yangjianMoves.hound);
  }

  const readyArm=[];
  const armBones=[right.top,right.mid,right.end],airPose=armBones.map(()=>new T.Quaternion());
  const upperAxis=right.mid.position.clone().normalize();
  const foreAxis=right.end.position.clone().normalize();
  const airBend=new T.Vector3(),restBend=new T.Vector3(),desired=new T.Vector3();
  let tumbling=false,arcAngle,fromBend,toBend;
  let interrupted,cut,finish;
  const startOffset=new T.Vector3(),startAxis=new T.Vector3();
  const readyOffset=new T.Vector3().fromArray(rear),readyAxis=new T.Vector3().fromArray(rear,3);
  const returnOffset=new T.Vector3(-.25,-.285,.08),returnAxis=new T.Vector3(.05,.76,.65);
  return {
    // An interruption can occur at any time. Record the visible pose, including
    // mixer fades, so the reaction can start immediately without snapping the arm.
    interrupt(move,time){
      // In a sideways inversion, carrying the original world-space hand
      // target through the fall would turn the wrist inside out. Recover
      // in local joint space so the pelvis can unwind with the whole arm.
      const {bank}=flightAt(move,time);
      tumbling=move===yangjianMoves.riptide||(bank&&time>=bank[0]&&time<=bank[1]);
      if(tumbling){
        armBones.forEach((bone,i)=>airPose[i].copy(bone.quaternion));
        // Interpolate flexion separately from the bend plane. A direct
        // blend between opposite planes would pass through a straight arm.
        airBend.copy(foreAxis).applyQuaternion(airPose[1]);
        restBend.copy(foreAxis).applyQuaternion(readyArm[1]);
        fromBend=airBend.angleTo(upperAxis);toBend=restBend.angleTo(upperAxis);
        airBend.projectOnPlane(upperAxis).normalize();
        restBend.projectOnPlane(upperAxis).normalize();
        arcAngle=Math.atan2(axis.crossVectors(airBend,restBend).dot(upperAxis),airBend.dot(restBend));
        return;
      }
      interrupted=move;
      cut=time;
      finish=time<=move.poses[1][0]&&!move.fromGuard?0:time>=move.poses.at(-2)[0]?move.duration:null;
      model.worldToLocal(right.end.getWorldPosition(startOffset));
      startOffset.sub(model.worldToLocal(right.top.getWorldPosition(base)));
      mount.updateWorldMatrix(true,false);
      startAxis.set(1,0,0).transformDirection(mount.matrixWorld)
        .transformDirection(matrix.copy(model.matrixWorld).invert());
    },
    recover(time){
      if(time>=.37){
        right.top.quaternion.copy(readyArm[0]);
        right.mid.quaternion.copy(readyArm[1]);
        right.end.quaternion.copy(readyArm[2]);
        return false;
      }
      if(tumbling){
        const t=smoothstep(time,0,.36);
        armBones.forEach((bone,i)=>bone.quaternion.slerpQuaternions(airPose[i],readyArm[i],t));
        const flex=lerp(fromBend,toBend,t);
        desired.copy(airBend).applyAxisAngle(upperAxis,t*arcAngle)
          .multiplyScalar(Math.sin(flex)).addScaledVector(upperAxis,Math.cos(flex));
        axis.copy(foreAxis).applyQuaternion(right.mid.quaternion);
        right.mid.quaternion.premultiply(roll.setFromUnitVectors(axis,desired));
        return true;
      }
      // When still drawing or already returning, retrace only the remaining
      // arc. Going forward to the generic recovery would cross the wrist.
      if(finish!==null){
        strikeArm(interrupted,lerp(cut,finish,clamp(time/.36,0,1)));
        return true;
      }
      const draw=smoothstep(time,0,.14);
      const back=clamp((time-.14)/.23,0,1);
      target.lerpVectors(startOffset,returnOffset,draw).lerp(readyOffset,back);
      dir.lerpVectors(startAxis,returnAxis,draw).lerp(readyAxis,back);
      arc(back);
      hold();
      return true;
    },
    stride(drive,lag,load){
      // The carrying arm follows a shorter arc. Let the grip pitch a
      // little later than the elbow so it doesn't mirror the free wrist.
      target.set(-.148+.022*drive,-.302+.037*drive-.018*load,-.272-.082*drive);
      dir.set(-.81,-.505+.073*lag,.34+.095*lag);
      hold(true);
      // Drive the elbow back past the waist, fold the forearm on the
      // upswing and bring the hand in towards the centre of the chest.
      const high=.5+.5*drive;
      target.set(.099-.165*high,-.311+.241*high*high-.018*lag,
        .058+.264*drive-.032*lag);
      swingPole.set(.44,-.31-.73*high,-1+.64*high);
      place(left,swingPole);
    },
    carry(phase,armSwing,breath=0,running=false,freeArm){
      target.fromArray(rear);
      target.y+=.012*armSwing*armSwing+.011*breath;
      target.z-=.032*armSwing;
      dir.fromArray(rear,3);
      dir.y-=.026*armSwing+.023*breath;
      if(running){
        target.x-=.055*running;target.z-=.092*running;
        dir.z+=.16*running;
      }
      hold();
      if(!readyArm.length){
        for(const bone of [right.top,right.mid,right.end])readyArm.push(bone.quaternion.clone());
      }
      target.set(.102+.018*Math.abs(armSwing),-.392+.035*armSwing*armSwing,
        .026+.157*armSwing+.008*Math.sin(2*Math.PI*phase));
      if(freeArm)target.add(freeArm);
      place(left,leftPole);
    },
    strike(move,time){
      strikeArm(move,time);
      const lag=.061*Math.sin(Math.PI*time/move.duration);
      readPose(move.balance,time-(move.palm?0:lag),target);
      place(left,leftPole);
    }
  };
}
