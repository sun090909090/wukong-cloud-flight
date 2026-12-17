import {duelArena} from './gate-arena.js';
import * as T from 'three';
import {createLightningStrokes,discharge} from './yangjian-thunder.js?v=gold-seal';

const tau=Math.PI*2, lanes=6, maxSites=1+5+lanes*lanes;
const waveOffsets=[[-.29,.18],[.27,-.23],[.04,.28]];
const warningTimes=[1.02,.94,.89];
const afterglow=.68;
const ice=[.095,.39,1],white=[.84,.94,1];
const {smoothstep:ease}=T.MathUtils;

// Each wave snapshots the player once. The exact same disks drive the
// warning, lightning and contact test. A gap separates each pair of disks.
function lockWave(sites,hero,floor,wave){
  let n=0;
  function add(x,z,radius,delay){
    if(!duelArena.contains(x,z))return;
    for(let i=0;i<n;i++){
      const s=sites[i];
      if(Math.hypot(x-s.at.x,z-s.at.z)<s.radius+radius+.70)return;
    }
    const s=sites[n++];
    s.at.set(x,floor+.38,z);
    s.radius=radius;s.delay=delay;s.seed=wave*41+n*3.97;
  }
  add(hero.x,hero.z,1.56,0);
  const spokes=5;
  for(let i=0;i<spokes;i++){
    const angle=wave*2.4+tau*i/spokes;
    const reach=4.1+.28*Math.cos(i*3+wave);
    add(hero.x+reach*Math.cos(angle),hero.z+reach*Math.sin(angle),1.35,.045*(i%3));
  }
  // Shift the grid each wave so the safe lanes move between pulses.
  const [offsetX,offsetZ]=waveOffsets[wave-1];
  for(let row=0;row<lanes;row++)for(let col=0;col<lanes;col++){
    const seed=col*13.4+row*8.1+wave*3.6;
    const x=T.MathUtils.lerp(-duelArena.halfWidth,duelArena.halfWidth,(col+.5+offsetX)/lanes);
    const z=T.MathUtils.lerp(duelArena.minZ,duelArena.maxZ,(row+.5+offsetZ)/lanes);
    add(x+.27*Math.sin(seed),z+.27*Math.cos(seed*4),1.88,.07*(1+Math.sin(seed*2)));
  }
  return n;
}

export function createStormField(layer,depth,emission,light,ambient=false){
  const capacity=ambient?1:maxSites;
  const sites=Array.from({length:capacity},()=>({at:new T.Vector3()}));
  const arcs=createLightningStrokes(layer,depth,emission,ambient?'雷暴·落雷':'云海·连环落雷',
    ambient?1024:maxSites*192+1800,true);
  // Add light where a fork crosses its impact ring. Alpha is depth in this
  // render target, so replace it instead of accumulating it with RGB.
  Object.assign(arcs.strokes.material,{
    transparent:true,forceSinglePass:true,depthWrite:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor
  });
  const ground=new T.PlaneGeometry(2,2);
  const delays=new T.InstancedBufferAttribute(new Float32Array(capacity),1);
  ground.setAttribute('delay',delays);
  const clock={value:0},lead={value:1};
  const circles=new T.InstancedMesh(ground,new T.ShaderMaterial({
    uniforms:{...depth,clock,lead},side:T.DoubleSide,
    vertexShader:`
      attribute float delay;
      uniform float clock;
      varying float age,eyeDepth;
      varying vec2 p;
      void main(){
        p=(uv*2.-1.)*1.45;
        age=clock-delay;
        vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.);
        eyeDepth=-v.z;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      ${emission}
      uniform float lead;
      varying float age;
      varying vec2 p;
      void main(){
        float r=length(p);
        if(age<0.){
          float progress=smoothstep(-lead,0.,age);
          float rim=exp(-abs(r-1.)*42.);
          float inner=exp(-abs(r-(1.-progress)) * 32.);
          float ticks=pow(max(0.,cos(atan(p.y,p.x)*12.)),6.);
          float spokes=pow(max(0.,cos(atan(p.y,p.x)*24.)),12.);
          float runes=spokes*exp(-abs(r-.88)*24.);
          float mask=rim*(.88+.58*ticks)+runes*.58+inner*.62+.055*(1.-smoothstep(.8,1.,r));
          vec3 color=mix(vec3(.17,.64,1.),vec3(.32,.77,1.),progress*progress);
          emit(color*mask*(.64+progress*.84)*smoothstep(-lead,-lead+.13,age));
        }else{
          float t=clamp(age/.65,0.,1.);
          float angle=atan(p.y,p.x);
          float front=1.-pow(1.-t,4.);
          float curl=sin(7.*angle+5.*t)+.55*cos(13.*angle-7.*t);
          float lip=(r-.18-front*(.81+.14*curl))*6.;
          float spray=exp(-lip*lip)*(.55+.30*curl)*(1.-smoothstep(.86,1.38,r));
          float core=exp(-r*r*10.)*(1.-smoothstep(.06,.40,age));
          float glare=exp(-abs(p.y)*42.-abs(p.x)*3.7);
          float falloff=1.-.72*smoothstep(10.,21.,eyeDepth);
          emit((vec3(.10,.49,1.)*spray*1.25+vec3(.26,.66,1.)*(core*3.8+glare*1.45))
            *falloff*(1.-t));
        }
      }`
  }),capacity);
  circles.name=ambient?'雷暴·落雷预警':'云海·落雷预警';circles.frustumCulled=false;layer.add(circles);
  const stamp=new T.Matrix4(),size=new T.Vector3(),top=new T.Vector3(),p=new T.Vector3(),q=new T.Vector3();
  const screen=new T.Vector3(),right=new T.Vector3();

  // World-space footprints for the cloud resolve. Keep the visual clock
  // separate from the hit callbacks, which can run several times per frame.
  const footprints=Array.from({length:6},()=>new T.Vector4());
  function atmosphere(state){
    if(!count||ambient)return;
    const age=clock.value;
    // Hold some cover between waves instead of flashing back to daylight.
    const rise=ease(age,-lead.value,-.12),fade=ease(age,.15,afterglow);
    const cover=(wave>1?.65+.35*rise:rise)*(1-(remaining?.35:1)*fade);
    state.set(cover,
      sites[0].at.y,Math.min(6,count),age);
  }
  let wave,remaining,until,count,channelSide;
  function reset(){
    wave=remaining=count=0;until=0;
    circles.visible=arcs.strokes.visible=false;
  }
  reset();
  function cast(){
    wave=0;remaining=ambient?1:waveOffsets.length;until=0;
  }
  function start(target,floor){
    channelSide=0;
    lead.value=ambient?.88:warningTimes[wave];
    clock.value=-lead.value;
    if(ambient){
      const site=sites[0],angle=Math.random()*tau;
      // Bias some bolts close enough to threaten a stationary player.
      const distance=Math.random()<.36?.35+Math.random()*.85:1.8+Math.random()*3.5;
      site.at.set(target.x+Math.cos(angle)*distance,floor+.38,target.z+Math.sin(angle)*distance);
      duelArena.confine(site.at);
      site.radius=1.4;site.delay=0;site.seed=Math.random()*97;
      count=1;
    }else count=lockWave(sites,target,floor,++wave);
    for(let i=0;i<count;i++){
      const s=sites[i];
      stamp.makeRotationX(-Math.PI/2).scale(size.setScalar(1.45*s.radius)).setPosition(s.at);
      circles.setMatrixAt(i,stamp);
      delays.setX(i,s.delay);
      if(i<6)footprints[i].set(s.at.x,s.at.z,s.radius,s.delay);
    }
    circles.count=count;circles.visible=true;
    delays.needsUpdate=circles.instanceMatrix.needsUpdate=true;
    remaining--;
    until=lead.value+afterglow;
  }
  function step(dt,target,floor,onStrike){
    until-=dt;
    if(remaining&&until<=0)start(typeof target==='function'?target(warningTimes[wave]):target,floor);
    if(!count)return;
    const before=clock.value;
    clock.value+=dt;
    for(let i=0;i<count;i++){
      const s=sites[i];
      if(before<s.delay&&clock.value>=s.delay)onStrike(s.at,s.radius,i);
    }
    if(clock.value>afterglow){count=0;circles.visible=false}
  }
  // Rebuild just once per rendered pose, independently of combat substeps.
  function draw(camera){
    arcs.begin();
    right.setFromMatrixColumn(camera.matrixWorld,0);
    for(let i=0;i<count;i++){
      const {at,radius,delay,seed}=sites[i],age=clock.value-delay;
      if(age<-.19||age>.61)continue;
      const nearTarget=i<6;
      // Suppress overlapping background shafts. All sites retain
      // their warning, contact flash and ground discharge at the locked point.
      screen.copy(at).project(camera);
      const edge=ease(Math.abs(screen.x),.09,.34);
      const framed=ease(screen.y,-1.06,-.72)*(1-ease(Math.abs(screen.x),.97,1.18));
      if(!nearTarget&&(Math.abs(screen.x)>1.35||screen.y< -1.32||screen.z>1))continue;
      arcs.view.subVectors(camera.position,at).normalize();
      // Leaders rise from the locked sites before the return stroke.
      // Keep the middle of the warning and the player's silhouette open.
      if(age<0){
        if(nearTarget&&framed>.01){
          const charge=ease(age,-.19,0);
          for(const side of [-1,1]){
            q.copy(at).addScaledVector(right,side*radius*(.34+.69*charge));
            q.y+=charge*(1.1+.43*Math.cos(seed+side));
            arcs.bolt(at,q,seed+side,.066,charge*1.35,ice);
          }
        }
        continue;
      }
      const flash=seed+(age>.21?2.75:0);
      const returnStroke=discharge(age);
      const strength=i===0?1:nearTarget?.69:.13+.11*(.5+.5*Math.sin(seed));
      const energy=(.21+returnStroke)*strength*(1-ease(age,.16,.53));
      if(i===0&&returnStroke*18>light.intensity){
        light.position.copy(at).addScaledVector(right,1.22);light.position.y+=1.07;
        light.color.setHex(0x85c5ff);light.intensity=returnStroke*18;
      }
      top.set(at.x+.78*Math.sin(seed),at.y+14,at.z+1.08*Math.cos(seed));
      // A slanted main channel comes in beside the hero. Outside the
      // central lane, several thinner channels converge at the same foot.
      const weight=framed*(i===0?.78:edge);
      if(i===0){
        if(!channelSide)channelSide=screen.x>0?1:-1;
        top.addScaledVector(right,channelSide*6.2);
      }
      if(weight>.02){
        const width=(i===0?.41:nearTarget?.29:.12)*(1+.11*Math.sin(seed));
        arcs.bolt(top,at,flash,width,energy*weight*3.55,ice,true,nearTarget?3:1);
        if(nearTarget&&age<.32){
          // One fine satellite reconnects on the second pulse. Leave the
          // first return channel sharply defined against the blue corona.
          const echo=ease(age,.04,.09)*(1-ease(age,.13,.26));
          if(echo>0){
            p.copy(top).addScaledVector(right,.63*Math.sin(seed));
            arcs.bolt(p,at,flash+.6,.112,weight*energy*echo*1.33,ice);
          }
          arcs.line(at,top,1.24,ice,weight*energy*.26,.54);
          // A second broad, short column scatters into the spray at the foot.
          q.copy(at).lerp(top,.22);
          arcs.line(at,q,.92,ice,weight*energy*.32,.12);
        }
      }
      // A broad blue corona at the foot of the filament fades into the mist.
      const glow=energy*(1-ease(age,.06,.49));
      p.copy(at);p.y+=.11;
      q.copy(p);q.y-=.37;
      arcs.line(p,q,.91*radius,ice,glow*.25,.02);
      q.y=p.y+.79;
      arcs.line(p,q,.91*radius,ice,glow*.25,.03);
      const detail=nearTarget?9:3;
      const residue=(1-ease(age,.20,.61))*strength;
      for(let j=0;j<detail;j++){
        const a=seed+j*tau/detail,dx=Math.cos(a),dz=Math.sin(a);
        const length=radius*(.72+.34*Math.cos(5.*j+seed))*(.38+.64*ease(age,0,.22));
        if(nearTarget){
          q.set(at.x+dx*length,at.y+(.74+.42*Math.cos(seed+j*3))*ease(age,-.05,.18),at.z+dz*length);
          arcs.line(at,q,.125,ice,glow*.74,.18);
          if(j%2===0&&age<.31){
            q.y+=.33;q.addScaledVector(right,.63*Math.cos(seed+j));
            arcs.bolt(at,q,seed+j*.41,.081,glow*1.53,ice);
          }
        }
        p.copy(at);
        const steps=nearTarget?10:4;
        for(let k=1;k<=steps;k++){
          const r=length*k/steps,zig=.11*Math.sin(j*3+k*9+flash);
          q.set(at.x+r*dx+zig*dz,at.y+.06+.07*Math.cos(k+flash),at.z+r*dz-zig*dx);
          arcs.line(p,q,.061,ice,(energy+.43*residue)*(1.3-.95*k/steps),.76,true);
          p.copy(q);
        }
      }
      // Short, ballistic chips travel past the expanding ring.
      for(let j=0;j<(nearTarget?40:6);j++){
        const angle=seed+j*2.4,t=age+.044-.025*(1+Math.sin(j*7));
        if(t<0)continue;
        const speed=radius*(4.3+2.2*Math.cos(seed+j*3));
        const vy=3.85+2.13*Math.sin(j*8+seed),tail=Math.max(0,t-.018-.016*(1+Math.cos(j)));
        const vx=speed*Math.cos(angle),vz=speed*Math.sin(angle);
        p.set(at.x+t*vx,at.y+t*(vy-9*t),at.z+t*vz);
        q.set(at.x+tail*vx,at.y+tail*(vy-9*tail),at.z+tail*vz);
        if(p.y>at.y)arcs.line(p,q,j%3?.031:.055,j%4?white:ice,4.5*strength*(1-ease(t,.11,.43)),.14);
      }
    }
    arcs.finish();
  }
  return {reset,cast,step,draw,atmosphere,footprints,get active(){return remaining>0||count>0},
    get visible(){return circles.visible||arcs.strokes.visible}};
}
