import {moves} from './moves.js';

// BoStaff AnimSet demo: relaxed free movement around 44 s; the UE4
// Combo 01 silhouette from 5–8 s. Values are authored on Wukong's rig.
const carry=[-32,-30,-.34,.92,.19,-7,.028,2,2];
const brace=[-59,18,-.045,.99,.37,-20,.105,7,4];
const stand=[0,0,0,0,0,0,0,0];
const k=(t,row,feet=stand)=>[t,[...row,feet]];
const walkDuration=1.16,walking=[],swing=[];
for(let i=0;i<=48;i++){
 const t=i/48,a=t*2*Math.PI;
 const foot=s=>{const u=(t+s)%1;return u<.5?[0,.17-.68*u]:[.085*Math.sin((u-.5)*2*Math.PI),-.17+.68*(u-.5)];};
 const [ry,rz]=foot(0),[ly,lz]=foot(.5);
 walking.push(k(t*walkDuration,[carry[0]+4*Math.sin(a),carry[1]+3*Math.cos(a),carry[2],carry[3]+.016*Math.cos(2*a),carry[4]+.030*Math.cos(a),-7+5*Math.sin(a),.028+.016*Math.cos(2*a),2,2],[.032*Math.sin(a),0,0,ry,rz,0,ly,lz]));
 swing.push([t*walkDuration,.045,.04+.023*(1+Math.cos(a)),.115*Math.cos(a)]);
}
// The feet stay at the same targets over each support phase. The pelvis
// keeps moving over them and the feet relocate only after they lift.
const ready=[0,0,-.025,0,-.10,.035,0,.12];
const draw=[-.05,-.04,-.025,0,-.10,.035,0,.12];
const rise=[.045,.045,-.025,.21,-.08,.035,0,.12];
const lifted=[.055,.10,-.025,.29,.02,.035,0,.12];
const land=[.075,.14,-.022,0,.20,.035,0,.12];
const lunge=[.04,.24,-.022,0,.20,.04,0,.49];
const keys=[
 k(0,carry),
 k(.14,[-44,-10,-.21,.94,.26,-16,.068,5,4],[-.022,-.005,-.015,.055,-.055,.015,0,.07]),
 k(.28,[-70,15,-.13,1.02,.35,-34,.130,8,5],draw),
 k(.47,[-25,18,-.04,1.10,.44,-13,.102,7,2],ready),
 k(.64,[42,23,.10,1.32,.43,27,.035,4,-5],rise),
 k(.83,[72,8,.10,1.64,.32,31,-.072,-2,-4],lifted),
 k(.96,[60,0,.065,1.65,.31,20,-.057,0,-2],[.067,.13,-.025,.23,.11,.035,0,.12]),
 k(1.13,[19,-12,.055,1.30,.42,2,.089,9,0],[.072,.13,-.022,.08,.18,.035,0,.12]),
 k(1.31,[-42,-25,-.02,.98,.40,-24,.166,15,6],land),
 k(1.49,[-62,-16,-.07,.94,.40,-35,.145,12,8],land),
 k(1.68,[-24,-3,-.04,.99,.47,-18,.103,9,4],[.052,.19,-.022,0,.20,.045,.105,.29]),
 k(1.90,[10,2,.055,.96,.57,17,.163,18,-4],lunge),
 k(2.04,[16,-4,.075,.96,.53,24,.18,23,-6],lunge),
 k(2.25,[-15,0,-.055,1.01,.43,2,.121,11,2],[.017,.18,-.022,0,.20,.027,.08,.29]),
 k(2.43,[-34,3,-.15,.95,.31,-8,.085,6,3],[.005,.10,-.022,0,.20,.015,0,.04]),
 k(2.62,[-29,-21,-.30,.91,.22,-8,.045,3,2],[0,.035,-.01,.04,.06,0,0,0]),
 k(2.75,carry)
];

// Resample the authored pose before IK. A shared derivative on both sides
// of each key removes velocity jumps without overshooting the planted feet.
function resample(rows){
 const slope=(i,c)=>i>0&&i<rows.length-1
   ? monotoneSlope(rows[i-1],rows[i],rows[i+1],c)
   : 0;
 const out=[];
 for(let i=0;i<rows.length-1;i++){
  const [t0,p0]=rows[i], [t1,p1]=rows[i+1], dt=t1-t0;
  const left=p0.slice(0,9).concat(p0[9]), right=p1.slice(0,9).concat(p1[9]);
  const samples=Math.ceil(dt*120);
  for(let j=0;j<samples;j++){
   const u=j/samples, u2=u*u, u3=u2*u;
   const values=left.map((value,c)=>(2*u3-3*u2+1)*value+(-2*u3+3*u2)*right[c]
     +dt*((u3-2*u2+u)*slope(i,c)+(u3-u2)*slope(i+1,c)));
   out.push([t0+dt*u,[...values.slice(0,9),values.slice(9)]]);
  }
 }
 out.push(rows.at(-1));
 return out;
}
function monotoneSlope(a,b,c,index){
 const get=([,row])=>index<9?row[index]:row[9][index-9];
 const before=(get(b)-get(a))/(b[0]-a[0]);
 const after=(get(c)-get(b))/(c[0]-b[0]);
 return before*after>0?2*before*after/(before+after):0;
}
const oneHand=d=>[[0,.32,.20,0],[d,.32,.20,0]];
export const sequenceMoves={...moves,
 Idle:{...moves.Idle,keys:[k(0,carry),k(2.4,carry)],grips:oneHand(2.4)},
 Walk:{...moves.Walk,authored:true,speed:.68/walkDuration,label:'单手持棍走步',duration:walkDuration,keys:walking,grips:oneHand(walkDuration),freeSwing:swing},
 Attack1:{...moves.Attack1,label:'持棍三连',duration:2.75,chain:null,keys:resample(keys),grips:[[0,.32,.20,0],[.20,.35,.14,1],[.89,.39,.13,1],[1.54,.36,.14,1],[2.10,.35,.14,1],[2.52,.35,.14,1],[2.75,.32,.20,0]],rightElbow:[],hits:[[.40,.67],[1.10,1.39],[1.78,2.10]],phases:[.47,2.10,2.52],trail:null,cape:[[0,0,0],[.65,.55,0],[1.28,-.48,0],[1.96,.49,0],[2.75,0,0]]}
};
