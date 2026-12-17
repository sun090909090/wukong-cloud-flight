import {createSeal} from './yangjian-seal.js?v=eye-light';
import * as T from 'three';

const {smoothstep:ease,lerp}=T.MathUtils;
const tau=Math.PI*2;
// A faint advancing leader, a fast return, then progressively weaker strokes.
export function discharge(age){
  if(age<-.15||age>.34)return 0;
  return .18*ease(age,-.15,-.03)*(1-ease(age,0,.3))
    +1.32*Math.exp(-Math.abs(age)/.031)
    +.84*Math.exp(-Math.abs(age-.096)/.021)
    +.42*Math.exp(-Math.abs(age-.208)/.029);
}
const stormBlue=[.08,.28,1],silver=[.58,.83,1],gold=[1,.72,.32],red=[1,.075,.035];

// A single dynamic mesh for the fine, tapered strokes. Keep the same
// depth-in-alpha convention as the blade trail for the cloud compositor.
export function createLightningStrokes(layer,depth,emission,name,capacity,storm=false){
  const geometry=new T.BufferGeometry();
  const xyz=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage);
  const tint=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage);
  const uv=[],indices=[];
  for(let i=0;i<capacity;i++){
    const j=i*4;
    indices.push(j,j+1,j+2,j+2,j+1,j+3);
    uv.push(0,-1,0,1,1,-1,1,1);
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position',xyz);
  geometry.setAttribute('tint',tint);
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const strokes=new T.Mesh(geometry,new T.ShaderMaterial({
    defines:storm?{STORM:1}:{},uniforms:depth,side:T.DoubleSide,
    vertexShader:`
      attribute vec3 tint;
      varying vec3 energy;
      varying float edge,eyeDepth,arc;
      void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        eyeDepth=-v.z;
        edge=uv.y;arc=step(tint.r,0.);
        energy=abs(tint);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      ${emission}
      varying vec3 energy;
      varying float edge,arc;
      void main(){
        float f=edge*edge;
        if(arc>.5){
          float pixel=max(.001,fwidth(edge));
          float sigma=.052+.32*pixel;
          #ifdef STORM
            float spine=exp(-f/(sigma*sigma))*.14/sigma;
            emit(vec3(energy.b)*spine+energy*(1.15*exp(-68.*f)+.083*exp(-6.*f)));
            return;
          #endif
          float core=exp(-f/(sigma*sigma))*.086/sigma;
          vec3 white=mix(energy,vec3(max(energy.r,energy.b)),.81);
          emit(white*core*3.2+energy*(.74*exp(-30.*f)+.16*exp(-4.7*f)));
          return;
        }
        emit(energy*(2.12*exp(-34.*f)+.46*exp(-4.5*f)));
      }`
  }));
  strokes.name=name;
  strokes.frustumCulled=false;
  strokes.visible=false;
  layer.add(strokes);

  const v=()=>new T.Vector3();
  const view=v(),side=v(),tangent=v();

  let count=0;
  function line(p,q,width,color,energy,tail=1,arc=false){
    if(energy<.012||count>=capacity)return;
    side.crossVectors(tangent.subVectors(q,p),view).normalize().multiplyScalar(width);
    for(let j=0;j<4;j++){
      const pt=j<2?p:q;
      const w=(j%2?1:-1)*(j<2?1:tail);
      const index=count*4+j;
      xyz.setXYZ(index,pt.x+w*side.x,pt.y+w*side.y,pt.z+w*side.z);
      tint.setXYZ(index,(arc?-1:1)*energy*color[0],energy*color[1],energy*color[2]);
    }
    count++;
  }
  // Midpoint displacement in the two axes normal to the discharge. Reuse
  // scratch storage for all strikes, including the many simultaneous field hits.
  const paths=[64,16,8].map(n=>Array.from({length:n+1},v));
  const along=v(),across=v(),normal=v(),lastSide=v();
  const branchEnds=[v(),v()];
  let state;
  function random(){
    state^=state<<13;state^=state>>>17;state^=state<<5;
    return (state>>>0)/4294967296;
  }
  function channel(p,q,n,width,power,color,depth,forks,reveal){
    const path=paths[depth],len=p.distanceTo(q);
    if(len<.008||count>=capacity||power<.05)return;
    along.subVectors(q,p).normalize();
    across.crossVectors(along,view);
    if(across.lengthSq()<.001)across.set(1,0,0).projectOnPlane(along);
    across.normalize();normal.crossVectors(along,across);
    path[0].copy(p);path[n].copy(q);
    let deviation=storm?Math.min(.88,len*.17):Math.min(1.38,len*.215);
    for(let step=n;step>1;step>>=1){
      for(let i=0;i<n;i+=step){
        path[i+step/2].lerpVectors(path[i],path[i+step],.4+.2*random())
          .addScaledVector(across,(random()*2-1)*deviation)
          .addScaledVector(normal,(random()*2-1)*deviation*.76);
      }
      deviation*=storm?.50:.58;
    }
    let prior=-1;
    for(let i=1;i<=n&&count<capacity;i++){
      const t=i/n,fade=depth?1-.83*t:1-.12*t;
      const first=count*4;
      // Consume the same random sequence even for hidden segments so forks stay fixed.
      const thickness=width*fade*(storm?.68+.57*random():.88+.23*random());
      if(t>reveal)continue;
      line(path[i-1],path[i],thickness,color,power*fade,.95,true);
      if(first===count*4)continue;
      if(prior>=0){
        const flip=lastSide.dot(side)<0?1:0;
        xyz.copyAt(first,xyz,prior+flip);xyz.copyAt(first+1,xyz,prior+1-flip);
      }
      lastSide.copy(side);prior=first+2;
    }
    for(let j=0;j<forks;j++){
      const k=1+Math.floor((.06+.77*(j+random())/forks)*(n-1));
      const reach=len*(.11+.24*random());
      const tip=branchEnds[depth].copy(path[k])
        .addScaledVector(along,reach*(.45+.4*random()))
        .addScaledVector(across,reach*(j%2?-.73:.73))
        .addScaledVector(normal,reach*(random()-.5));
      // Reconstruct the parent basis after the child scribes its channel.
      channel(path[k],tip,depth?8:16,width*(storm?.38:.64),power*(storm?.62:.87),color,depth+1,!depth&&reach>1?1:0,reveal>=1?1:(reveal-k/n)*len/reach);
      along.subVectors(q,p).normalize();across.crossVectors(along,view).normalize();
      normal.crossVectors(along,across);
    }
  }
  function bolt(p,q,seed,width,power,color=gold,join=false,detail=1,reveal=1){
    state=(Math.floor(seed*100003)^0x71c3d9ab)>>>0;
    const len=p.distanceTo(q),long=len>3.1;
    channel(p,q,long?(detail>1?64:32):16,width*1.23,power,color,0,
      long?(storm?3:join?5:3):len>1.4?1:0,reveal);
  }
  function finish(){
    strokes.visible=count>0;
    geometry.setDrawRange(0,count*6);
    if(count){
      for(const attribute of [xyz,tint]){
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0,count*12);
        attribute.needsUpdate=true;
      }
    }
  }
  return {strokes,view,bolt,line,finish,begin(){count=0}};
}

export function createThunder(layer,depth,emission){
  const {strokes,view,bolt,line,begin,finish}=createLightningStrokes(layer,depth,emission,'天眼·雷丝与流光',2900);
  const v=()=>new T.Vector3();
  const eye=v(),right=v(),up=v(),a=v(),b=v(),c=v(),d=v(),top=v(),tip=v(),start=v(),end=v();
  function flare(color,power){
    const span=.32+.56*power;
    for(const sign of [-1,1]){
      line(eye,a.copy(eye).addScaledVector(right,sign*span),.073,color,power*1.5,.02);
      line(eye,b.copy(eye).addScaledVector(up,sign*.13),.105,color,power*1.65,.03);
      line(eye,c.copy(eye).addScaledVector(right,sign*.18),.29,color,power*.56,.01);
    }
  }
  const plasma=[1,.53,.135],ivory=[1,.92,.69],node=v(),fork=v(),tipArc=v();
  // First the brow opens, then a fast leader and a fading return stroke.
  // Keep the discharge at the marked position so a dodge clears it.
  function eyeStrike(g,age){
    if(age<-.29||age>.34)return;
    const seed=age<.17?17.1:22.4;
    const flash=ease(age,-.29,-.16)*(1-ease(age,-.13,.08));
    const energy=discharge(age);
    flare(ivory,.81*flash);
    for(const sign of [-1,1]){
      line(eye,fork.copy(eye).addScaledVector(right,.23*sign),.27,gold,flash*1.34,.18);
      line(eye,fork.copy(eye).addScaledVector(up,.32*sign),.19,ivory,flash*.88,.12);
    }
    if(energy<.01)return;
    node.copy(g.impact);node.y+=1.35;
    tipArc.lerpVectors(eye,node,ease(age,-.15,-.025));
    bolt(eye,tipArc,seed,.062,energy*1.86,plasma,true,2);

    if(age<-.045)return;
    // Thin, short-lived ejecta trace the local flash without following the player.
    for(let i=0;i<27;i++){
      const u=(age+.025)/(.12+.14*(i%5)/4);
      if(u<0||u>=1)continue;
      const angle=i*2.4,r=(.23+u)*(.45+.76*Math.sin(i*32)**2);
      fork.copy(node).addScaledVector(right,r*Math.cos(angle)).addScaledVector(up,r*Math.sin(angle)-u*u*.64);
      fork.addScaledVector(view,.26+.42*Math.sin(7*i));
      tipArc.copy(fork).lerp(node,.05+.13*(1-u));
      line(fork,tipArc,.018,plasma,1.74*(1-u),.08);
    }
    for(let i=0;i<5;i++){
      const phi=i*2.4+seed*.08;
      if(i<2){
        fork.copy(node);fork.y+=.41;
        tipArc.copy(node);tipArc.x+=.88*Math.cos(phi);tipArc.z+=.88*Math.sin(phi);
        tipArc.y+=.76*Math.cos(phi+seed);
        bolt(fork,tipArc,seed+i,.039,energy*1.42,plasma);
      }
      fork.copy(node);
      fork.x+=.55*Math.sin(phi);fork.z+=.55*Math.cos(phi);
      fork.y+=.58*Math.sin(i*4+seed)-.24;
      tipArc.copy(g.impact);
      tipArc.x+=Math.sin(phi+.83)*1.14;tipArc.z+=Math.cos(phi+.83)*1.14;
      tipArc.y+=.08;
      bolt(node,fork,seed+i,.043,energy*1.66,plasma);
      bolt(fork,tipArc,seed-i,.034,energy*1.56,plasma);
    }
    for(const sign of [-1,1]){
      line(node,fork.copy(node).addScaledVector(right,sign*.54),.38,ivory,energy*1.06,.01);
      line(node,fork.copy(node).addScaledVector(up,sign*.68),.19,gold,energy,.01);
    }
  }
  function vortex(origin,target,time,mark){
    // Stagger the flight, but keep the entire fan aimed at the locked circle.
    for(let i=0;i<8;i++){
      const seed=i*2.4;
      const launch=.88+.012*i;
      const fly=ease(time,launch,mark-.10+.005*i);
      const power=.36*ease(time,.16+i*.017,.53+i*.017)*(1-ease(time,mark-.06,mark+.09));
      if(power<.012)continue;
      const r=1.76+.62*Math.sin(seed*3.2);
      for(let j=0;j<=12;j++){
        const t=j/12,angle=seed+Math.min(time,launch)*4.6-t*(1.23-.79*fly);
        const u=fly*(1-.44*t);
        const radius=r*(1-u)+.45*u;
        a.lerpVectors(origin,target,u);
        a.x+=Math.cos(angle)*radius;
        a.z+=Math.sin(angle)*radius;
        a.y+=lerp(3.54+.74*Math.cos(seed)+.82*Math.cos(angle+.2)+.66*t,.22,u);
        if(j){
          line(b,a,(j<4?.123:.068)*(1-.61*t),silver,power*(1.46-t*1.31),.86);
          // A close secondary filament peels off the leading arc.
          c.copy(b);c.y-=.07+.11*t;
          d.copy(a);d.y-=.08+.11*t;
          line(c,d,.041,silver,power*(1-t)*.86,.72);
        }
        b.copy(a);
      }
    }
  }
  // Fixed to the victim, independent of the caster's recovery or interruption.
  const residual=createLightningStrokes(layer,depth,emission,'定身术·金缕',160);
  const prison=residual.strokes;
  const seal=createSeal(layer,depth,emission,residual);

  const hand=v(),pull=v(),facing=v(),lateral=v();
  function bow(g,t){
    g.hand.getWorldPosition(hand);g.weapon.getWorldPosition(pull);
    const intensity=ease(t,.14,.42)*(1-ease(t,1.14,1.50));
    const release=ease(t,.93,1.02);
    pull.lerp(hand,release);
    for(const s of [-1,1]){
      a.copy(hand);
      for(let i=1;i<=26;i++){
        const u=i/26;
        b.copy(hand).addScaledVector(lateral,.39*u*s).addScaledVector(facing,-.38*u*u+.08*Math.sin(7*u));
        b.y+=1.32*u*s;
        line(a,b,.116*(1-.64*u),gold,1.28*intensity);
        a.copy(b);
      }
      line(a,pull,.036,gold,.79*intensity);
    }
    if(t>.25&&t<1.22){
      const fly=ease(t,.93,1.19);
      a.copy(hand).addScaledVector(facing,.23);
      b.copy(g.impact);b.y+=1.39;
      c.lerpVectors(a,b,fly);d.lerpVectors(pull,b,Math.max(0,fly-.55));
      line(c,d,.071,silver,1.92*intensity,.39);
      line(c,d,.212,gold,.84*intensity,.05);
      for(const s of [-1,1]){
        a.copy(c).addScaledVector(right,s*(.26+.58*intensity));
        line(c,a,.058,gold,intensity,.015);
        a.copy(c).addScaledVector(up,s*.27);
        line(c,a,.105,gold,intensity,.02);
      }
    }
  }
  function halo(center,radius,progress,power,color){
    for(let i=0;i<=60;i++){
      const angle=tau*(i/60*progress+.14);
      a.copy(center).addScaledVector(lateral,radius*Math.cos(angle));
      a.y+=radius*Math.sin(angle);
      if(i)line(b,a,.058,color,power*(.46+i/90));
      if(i%5===0){
        c.lerpVectors(center,a,.82);
        line(a,c,.046,color,power,.12);
      }
      b.copy(a);
    }
  }
  // Fan out in the caster's frame, then converge in a staggered volley.
  function swords(g,t,mark){
    const energy=ease(t,.18,.54)*(1-ease(t,mark,mark+.14));
    if(!energy)return;
    flare(red,energy*1.37);
    for(let i=-5;i<=5;i++){
      const gather=ease(t,.18,.85);
      const angle=i*.315+(1-gather)*tau*.61,delay=Math.abs(i)*.041;
      const flight=ease(t,.68+delay,mark-.14+.026*Math.abs(i));
      start.copy(g.anchor.position).addScaledVector(lateral,(1.24+1.82*gather)*Math.sin(angle));
      start.y+=1.78+g.liftHeight+(1.14+.81*gather)*Math.cos(angle)+.16*Math.sin(8*t+i);
      end.copy(g.impact).addScaledVector(lateral,.208*i);
      end.y+=.34;
      tip.lerpVectors(start,end,flight);
      a.copy(start).sub(end).normalize();
      b.copy(tip).addScaledVector(a,1.38);
      for(const s of [-1,1]){
        c.copy(tip).addScaledVector(a,1.05).addScaledVector(lateral,.097*s);
        line(c,tip,.068,silver,energy*1.54,.12);
        d.copy(tip).addScaledVector(a,1.07).addScaledVector(lateral,.31*s);
        line(c,d,.074,gold,energy,.03);
      }
      line(tip,b,.105,silver,energy*1.35,.31);
      c.copy(b).addScaledVector(a,flight*1.62+.20);
      line(b,c,.084,red,energy,.02);
    }
  }
  // Two inclined orbits leave the face open. The blades turn inward
  // together before the red return stroke reaches the marked spot.
  const orbitColor=[0,0,0];
  function tempest(g,t,move){
    const age=t-move.mark;
    const rise=ease(t,.43,1.10),charge=ease(t,1.06,1.81);
    const dive=ease(t,...move.drive),fade=1-ease(age,-.05,.075);
    const power=rise*fade;
    const seed=Math.floor(t*14)*.79;
    for(let i=0;i<3;i++)orbitColor[i]=lerp(silver[i],red[i],charge);
    flare(orbitColor,power*(.62+.44*charge));
    if(power>.01){
      for(let i=0;i<20;i++){
        const row=i%2,sign=row?1:-1;
        const phase=i*tau/20+sign*(t*4.6+charge*1.68);
        const spread=(row?2.09:2.89)*(.50+.50*rise);
        const r=lerp(spread,.32+.53*row,dive);
        for(let j=0;j<=11;j++){
          const u=j/11,angle=phase-sign*u*(.77+.35*charge);
          a.lerpVectors(g.anchor.position,g.impact,dive);
          a.x+=r*Math.cos(angle);a.z+=r*Math.sin(angle);
          a.y+=lerp(1.26+g.liftHeight+.87*row+.57*sign*Math.cos(angle+.5),.32,dive)
            +u*(.18+dive*2.12);
          if(j===0)tip.copy(a);
          else line(b,a,j<4?.096:.05,orbitColor,power*(1.22-u),.88);
          if(j===4){
            c.copy(a);c.y-=.135;
            d.copy(a);d.y+=.135;
            line(c,d,.043,gold,power,.64);
            line(a,tip,.036,silver,power,.08);
          }
          b.copy(a);
        }
      }
      if(charge>.04){
        g.hand.getWorldPosition(hand);
        for(let i=0;i<4;i++){
          const angle=tau*i/4+t*3.8;
          top.copy(hand);
          top.x+=Math.cos(angle)*2.35;top.z+=Math.sin(angle)*2.35;
          top.y+=.51+1.05*Math.sin(angle*2+.4);
          bolt(top,hand,seed+i,.074,charge*power*.87,red);
        }
      }
    }
    if(age<-.19||age>.67)return;
    const strike=discharge(age)+.23*ease(age,-.19,0)*(1-ease(age,.045,.62));
    start.copy(g.impact);start.y+=.29;
    top.copy(start);top.y+=7.1;top.x+=.46;
    bolt(top,start,seed,.162,2.36*strike,red,true);
    // The lower branches travel out from the same centre as the warning.
    for(let i=0;i<6;i++){
      const angle=i*tau/6+.4;
      end.copy(start);
      end.x+=Math.cos(angle)*move.radius;
      end.y+=1.1+.76*Math.sin(i*4.3);
      end.z+=Math.sin(angle)*move.radius;
      bolt(end,start,seed+i,.104,1.58*strike,i%3?red:gold);
    }
    for(let i=0;i<13;i++){
      const angle=tau*i/13+.13*Math.sin(9*i);
      const r=move.radius*(.74+.25*Math.cos(4*i))*ease(age,-.03,.11);
      end.set(start.x+r*Math.cos(angle),start.y+.19+.36*Math.cos(i*3.9),start.z+r*Math.sin(angle));
      bolt(start,end,seed+i,.101,strike,red);
    }
    for(let i=0;i<39;i++){
      const angle=i*2.4;
      const r=(.64+Math.sin(8*i)*.57)*ease(age,0,.34);
      a.set(start.x+Math.sin(angle)*r,start.y+(.5+.47*Math.sin(i*4))*Math.sin(Math.PI*ease(age,-.02,.68))*2.85,start.z+Math.cos(angle)*r);
      b.lerpVectors(a,start,.15);
      line(a,b,.037,i%3?red:gold,strike,.04);
    }
  }
  function magic(id,g,t){
    facing.set(g.aimX,0,g.aimZ);lateral.set(g.aimZ,0,-g.aimX);
    if(id==='bow')bow(g,t);
    if(id==='palm'){
      const burst=ease(t,.32,.59)*(1-ease(t,.66,.91));
      g.hand.getWorldPosition(hand);
      for(let i=0;i<10;i++){
        const angle=i*tau/10;
        a.copy(hand).addScaledVector(lateral,.33*Math.cos(angle));
        a.y+=.33*Math.sin(angle);
        b.copy(a).addScaledVector(facing,-.72*burst);
        line(a,b,.052,i%2?silver:gold,burst,.03);
      }
    }
    if(id==='parry'){
      const flick=ease(t,1.91,2.13)*(1-ease(t,2.17,2.41));
      g.foot.getWorldPosition(tip);
      for(let i=-3;i<=3;i++){
        a.copy(tip).addScaledVector(facing,-flick*(1.5-.12*Math.abs(i)));
        a.y-=.062*i+.34;
        line(tip,a,.059,silver,flick*.74,.02);
      }
    }
    if(id==='seal'){
      const pulse=ease(t,.22,.63)*(1-ease(t,1.14,1.41));
      flare(gold,pulse);
      start.copy(g.anchor.position).addScaledVector(facing,.92);start.y+=1.89;
      halo(start,1.12,ease(t,.20,.91),pulse,gold);
      const blink=Math.exp(-Math.abs(t-1.04)*19);
      for(const sign of [-1,1]){
        end.copy(eye).addScaledVector(right,sign*1.06);
        line(eye,end,.12,plasma,blink*4,.02);
      }
      eyeStrike(g,t-1.16);
    }
    if(id==='tiger'||id==='hound'){
      const white=id==='tiger';
      const active=ease(t,.15,.39)*(1-ease(t,1.14,1.46));
      if(white){
        const change=Math.min(Math.abs(t-.27),Math.abs(t-1.32));
        if(change<.12)flare(gold,1.45*(1-ease(change,0,.12)));
      }else flare(silver,active);
      const u=ease(t,.27,1.19);
      start.copy(g.anchor.position);
      if(white){
        start.addScaledVector(facing,-1.10-.65*u);
        start.y+=.65+.30*Math.sin(u*Math.PI);
      }else start.addScaledVector(lateral,-1.46).lerp(g.impact,u).addScaledVector(facing,-.48*u);
      for(let i=0;i<84;i++){
        const k=i*2.4+t*5;
        a.copy(start).addScaledVector(lateral,Math.cos(k)*(.44+.4*Math.sin(i*1.78))).addScaledVector(facing,.66*Math.cos(i*3.1));
        a.y+=1.37+.84*Math.sin(k)+.3*Math.sin(u*Math.PI);
        b.copy(a).addScaledVector(facing,-.86-.53*Math.cos(3*i));
        b.y+=.32*Math.sin(k);
        line(a,b,.049+.04*Math.sin(3*i),white||i%7===0?gold:silver,active*(white ? .52 : .68),.02);
      }
    }
    if(id==='storm'){
      const pulse=ease(t,.36,.82)*(1-ease(t,1.20,1.46));
      for(let i=0;i<7;i++){
        const ang=tau*i/7+t*2;
        start.copy(g.anchor.position).addScaledVector(lateral,2.33*Math.cos(ang));
        start.y+=3.56+1.29*Math.sin(ang);
        end.copy(start);end.y+=2.4;
        line(start,end,.026,silver,pulse*.16,.08);
        for(const s of [-1,1]){
          end.copy(start).addScaledVector(right,.54*s);
          line(start,end,.077,red,1.9*pulse,.01);
          end.copy(start).addScaledVector(up,.21*s);
          line(start,end,.135,red,pulse,.03);
        }
      }
    }
  }
  const ember=[1,.36,.066];
  function skyAxe(g,t,move,pose){
    const age=t-move.mark,seed=Math.floor(t*8)*.87;
    const gather=ease(t,move.summon,move.summon+.20)*(1-ease(age,-.28,-.025));
    const plunge=ease(age,-.39,-.08)*(1-ease(age,0,.14));
    const shock=discharge(age)*ease(age,-.04,0);
    flare(gold,gather*.79);
    eyeStrike(g,age);
    if(plunge>.01){
      for(const sign of [-1,1]){
        top.copy(pose.crown).addScaledVector(right,sign*3.1);top.y+=9;
        bolt(top,pose.eye,seed+sign,.084,plunge*1.6,ivory,true,2);
      }
    }
    if(gather>.01){
      g.hand.getWorldPosition(hand);
      bolt(hand,pose.eye,seed+.41,.067,gather*1.24,gold,true,2);
      top.copy(pose.crown).addScaledVector(right,.9);
      top.y+=6;
      bolt(top,pose.crown,seed,.073,gather*1.16,gold,true,2);
      for(let i=0;i<44;i++){
        const u=(t*1.39+i*.618)%1;
        const angle=i*2.4+u*.81;
        const r=(1-u*u)*2.38;
        a.copy(pose.eye).addScaledVector(right,Math.cos(angle)*r).addScaledVector(up,Math.sin(angle)*r);
        b.copy(a).lerp(pose.eye,.028+.1*u);
        line(a,b,.022+.017*u,i%3?gold:silver,gather*Math.sin(u*Math.PI)*1.48,.17);
      }
    }
    // Sweep a narrow catchlight along the silver arc.
    for(const sign of [-1,1]){
      a.copy(pose.glint).addScaledVector(view,.032);
      line(a,b.copy(a).addScaledVector(right,.41*sign),.045,silver,gather*1.54,.012);
      line(a,b.copy(a).addScaledVector(up,.19*sign),.032,silver,gather,.02);
      line(pose.eye,b.copy(pose.eye).addScaledVector(right,.65*sign),.06,gold,gather*.68,.03);
    }
    if(plunge>.01){
      for(let i=1;i<pose.trail.length;i++){
        const w=1-i/pose.trail.length;
        const p=pose.trail[i-1],q=pose.trail[i];
        line(p,q,.14*w,gold,plunge*w*1.61,.8);
        line(p,q,.5*w,ember,plunge*w*.39,.8);
        for(const sign of [-1,1]){
          a.copy(p).addScaledVector(right,sign*(.17+.057*i));
          b.copy(q).addScaledVector(right,sign*(.227+.057*i));
          line(a,b,.036*w,silver,plunge*w,.7);
        }
      }
    }
    if(shock>.01){
      top.copy(g.impact).addScaledVector(right,-1.23);top.y+=8;
      bolt(top,g.impact,seed,.147,shock*1.54,gold,true,2);
      for(let i=0;i<11;i++){
        const angle=i*2.4+.15*Math.sin(i*3);
        const r=move.radius*(.81+.19*Math.sin(i*4))*ease(age,-.035,.075);
        start.copy(g.impact);start.y+=.31;
        end.set(start.x+r*Math.sin(angle),start.y+.12*Math.cos(i),start.z+r*Math.cos(angle));
        bolt(start,end,i,.052,shock*.92,i%3?gold:silver);
      }
    }
    if(age<0||age>.72)return;
    // Fragments scatter on impact, slow in the mist, then fall back into it.
    for(let i=0;i<78;i++){
      const angle=i*2.4,life=.49+.21*Math.sin(7.3*i);
      const u=age/life;
      if(u>=1)continue;
      const speed=2.48+1.57*Math.sin(i*9.81);
      const r=speed*(2*u-u*u);
      a.set(g.impact.x+r*Math.sin(angle),g.impact.y+.24+13*life*life*u*(1-u),g.impact.z+r*Math.cos(angle));
      b.copy(a);
      b.x-=.11*speed*(1-u)*Math.sin(angle);b.z-=.11*speed*(1-u)*Math.cos(angle);
      b.y-=.9*life*life*(1-2*u);
      line(a,b,.018+.023*(i%4)/3,i%4?gold:ember,(1-u)*1.93,.1);
    }
  }
  function cast(id,g,camera,move,apparition){
    const pos=g.anchor.position,time=id==='slip'?g.dodge:g.lunge;
    begin();
    view.subVectors(camera.position,pos).normalize();
    right.set(1,0,0).applyQuaternion(camera.quaternion);
    up.set(0,1,0).applyQuaternion(camera.quaternion);
    g.head.getWorldPosition(eye);
    eye.y+=.15;
    eye.x+=g.aimX*.167;eye.z+=g.aimZ*.167;
    eye.lerp(camera.position,.32/Math.max(.5,eye.distanceTo(camera.position)));
    magic(id,g,time);
    if(id==='shatter'){
      const age=2.4-g.broken;
      for(let i=0;i<38;i++){
        const angle=i*2.4,travel=(.18+age*3.7)*(.76+.29*Math.cos(i*4));
        a.copy(pos);a.y+=1.6+age*(1.25+2.1*Math.sin(i*3.1))-age*age*4.5;
        a.x+=travel*Math.cos(angle);a.z+=travel*Math.sin(angle);
        b.copy(a);b.x+=.19*Math.cos(angle);b.z+=.19*Math.sin(angle);b.y+=.063*Math.sin(i*4);
        line(a,b,.036,gold,(1-ease(age,.08,.62))*1.7,.09);
      }
    }else if(id==='awaken'){
      const power=ease(time,.28,.72)*(1-ease(time,1.25,1.8));
      flare(gold,power*2.3);
      const pulse=ease(time,.6,1.48);
      for(let i=0;i<10;i++){
        const angle=i*tau/10+.22;
        a.copy(pos);a.y+=.46;
        b.copy(a);b.x+=Math.sin(angle)*6*pulse;b.z+=Math.cos(angle)*6*pulse;
        b.y+=.16*Math.sin(time*6+i);
        if(pulse>.01)bolt(a,b,i+Math.floor(time*9),.052,power*.81);
      }
    }else if(id==='slip'||id==='dash'){
      const t=id==='slip'?time:time-.24;
      flare(gold,ease(t,0,.09)*(1-ease(t,.11,.33)));
      const power=ease(t,.04,.17)*(1-ease(t,.28,.47));
      for(let i=0;i<12;i++){
        const x=id==='slip'?g.aimZ*g.side:g.aimX;
        const z=id==='slip'?-g.aimX*g.side:g.aimZ;
        const length=(.74+.46*Math.cos(i*4))*power;
        a.set(pos.x+z*.34*Math.sin(i),pos.y+.33+i*.139,pos.z-x*.34*Math.sin(i));
        b.set(a.x-x*length,a.y-.11*Math.sin(i*3),a.z-z*length);
        line(a,b,.048,silver,power*.47,.02);
      }
    }else if(id==='tempest'){
      tempest(g,time,move);
    }else if(id==='swords'){
      swords(g,time,move.mark);
    }else if(id==='axe'){
      if(apparition)skyAxe(g,time,move,apparition);
    }else if(move.air||move.bolts){
      const event=move.bolts?move.bolts.find(bolt=>time>=bolt.lock&&time<bolt.mark+.32):move;
      if(!event){finish();return}
      const storm=id==='storm',age=time-event.mark;
      const power=(move.bolts?ease(time,event.lock,event.lock+.25):ease(time,.16,.43))*(1-ease(age,-.19,0));
      g.tip.getWorldPosition(tip);
      flare(storm?red:gold,power*(.78+.22*Math.cos(age*16)));
      const seed=Math.floor(time*13)*.79;
      if(move.bolts&&power>.01){
        g.weapon.getWorldPosition(hand);
        bolt(hand,tip,seed,.064,power*1.17,gold);
        if(event===move.bolts[0]){
          for(const side of [-1,1]){
            start.copy(pos).addScaledVector(lateral,side*.31);
            start.y+=.48;
            end.copy(start).addScaledVector(facing,-2.3*power);
            bolt(start,end,seed+side,.049,power*.90);
          }
        }else{
          top.copy(tip);top.y+=5.5;
          bolt(top,tip,seed+2,.084,power*1.32,gold,true);
        }
      }else if(id==='vault'){
        g.hand.getWorldPosition(hand);
        top.copy(hand);top.y+=4.75;top.x+=.36;
        bolt(top,hand,seed,.079,power);
        for(let i=0;i<7;i++){
          a.copy(hand).addScaledVector(right,.34*Math.cos(i*tau/7)).addScaledVector(up,.34*Math.sin(i*tau/7));
          line(hand,a,.063,gold,power,.03);
        }
      }else if(storm){
        vortex(pos,g.impact,time,move.mark);
        g.weapon.getWorldPosition(hand);
        const charge=power*(2.1+.35*Math.cos(time*29));
        for(let i=0;i<2;i++){
          for(let j=0;j<=9;j++){
            const u=j/9,angle=time*8+u*11+i*Math.PI;
            const r=.045+.19*Math.sin(u*Math.PI);
            a.lerpVectors(hand,tip,1.55*u-.55).addScaledVector(right,r*Math.cos(angle))
              .addScaledVector(up,.13*Math.sin(angle));
            if(j)bolt(b,a,seed+j+i*13,.086,charge,stormBlue);
            b.copy(a);
          }
        }
        for(const sign of [-1,1]){
          a.copy(tip).addScaledVector(up,sign*.34);
          line(tip,a,.115,silver,charge*2,.03);
        }
      }
      else if(power>.01){
        top.copy(tip);top.y+=5;top.x-=1.5;
        bolt(top,tip,seed,.103,power*1.23);
        top.x+=4;top.z-=2;
        bolt(top,tip,seed+4,.078,power*.86);
      }
      if(!storm&&age>=-.065&&age<.32){
        const energy=ease(age,-.065,0)*(1-ease(age,.055,.32));
        top.copy(g.impact);top.y+=7.5;top.x+=.9;
        if(move.bolts){
          const finish=event===move.bolts.at(-1);
          bolt(top,g.impact,seed,finish?.20:.15,energy*2.1,gold,true,2);
          if(finish){
            for(const side of [-1,1]){
              a.copy(top).addScaledVector(right,side*2.7);
              bolt(a,g.impact,seed+side,.088,energy*1.36,plasma);
            }
          }
        }else bolt(top,g.impact,seed,.113,energy*1.52);
        for(let i=0;i<12;i++){
          const angle=i*tau/12+.19*Math.sin(i*4);
          const reach=event.radius*(.84+.16*Math.sin(i*3.7));
          start.copy(g.impact);start.y+=.33;
          end.set(start.x+reach*Math.cos(angle),start.y+.18*Math.cos(i),start.z+reach*Math.sin(angle));
          bolt(start,end,i+seed,.052,energy*.82);
        }
      }
    }
    finish();
  }
  return {cast,bind:seal.bind,seal,hide(){strokes.visible=false},get visible(){return strokes.visible||prison.visible}};
}
