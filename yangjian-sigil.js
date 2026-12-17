import * as T from 'three';

// Normalized radii keep the luminous boundaries aligned with the combat test.
export function makeSigil(root,depth={},emit='void emit(vec3 c){gl_FragColor=vec4(1.-exp(-c),1.);}') {
  const uniforms={...depth,clockTime:{value:0},charge:{value:0},burst:{value:0},ice:{value:0}};
  const common=`
    uniform float clockTime,charge,burst,ice;
    varying vec2 v;
    ${emit}
    float glow(float d,float width){return exp(-abs(d)/width);}
    float spoke(float x){return abs(fract(x+.5)-.5);}
    vec3 fire(float heat,float white){
      vec3 tint=mix(vec3(1.15,.105,.009),vec3(.008,.23,1.),ice);
      vec3 core=mix(vec3(1.15,.66,.14),vec3(.23,.82,1.),ice);
      return (tint*heat+core*white+vec3(.26)*white*white)*(1.-smoothstep(.16,1.,burst));
    }
  `;
  const vertex=`
    varying vec2 v;
    varying float eyeDepth;
    void main(){
      v=uv;
      vec4 p=modelViewMatrix*vec4(position,1.);
      eyeDepth=-p.z;
      gl_Position=projectionMatrix*p;
    }`;
  function mesh(geometry,fragment){
    const m=new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms,vertexShader:vertex,fragmentShader:common+fragment,
      transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.CustomBlending,
      // RGB adds light. Alpha stores eye depth and must never accumulate.
      blendSrc:T.OneFactor,blendDst:T.OneFactor,
      blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor
    }));
    m.material.forceSinglePass=true;
    root.add(m);
    return m;
  }
  const seal=mesh(new T.PlaneGeometry(2.36,2.36),`
    void main(){
      vec2 p=(v-.5)*2.36;
      float r=length(p),a=atan(p.y,p.x+.000001)/6.2831853;
      float inside=ice*.5;
      float field=step(inside,r)*step(r,1.);
      float edge=min(abs(r-1.),abs(r-inside)+1.-ice);
      float heat=field*(.065+.125*charge)+.95*glow(edge,.032);
      float white=1.7*glow(edge,.009);
      float spin=a+.043*clockTime;
      float ticks=spoke(spin*64.);
      white+=glow(ticks,.055)*smoothstep(.88,.9,r)*(1.-smoothstep(.955,.96,r));
      white+=.66*glow(r-.885,.005)+.55*glow(r-.968,.004);
      // Eight rotating lozenges and a counter-rotating braided band.
      float x=spoke((a-.055*clockTime)*8.)*.57;
      float jewel=x+abs(r-.77);
      white+=glow(jewel-.101,.006)+1.8*glow(jewel,.034);
      float braid=.046*sin(100.531*spin);
      heat+=1.1*glow(abs(r-.757)-abs(braid),.013);
      // Eight trigrams: a broken or solid stroke for each bit of the sector.
      float sector=fract(a-.055*clockTime+.0625)*8.;
      float row=clamp(floor((r-.535)/.037),0.,2.);
      float solid=mod(floor(floor(sector)/exp2(row)),2.);
      float offset=abs(fract(sector)-.5);
      float bars=(1.-smoothstep(.24,.27,offset))*mix(smoothstep(.04,.065,offset),1.,solid);
      float line=r-(.5535+.037*row);
      float aa=min(.024,fwidth(r));
      white+=bars*glow(line,.006+aa*.4)*.011/(.008+aa*.4);
      white+=.64*glow(r-.658,.005);
      float sweep=spoke(4.*a-1.35*clockTime);
      white+=1.5*glow(sweep,.036)*glow(edge,.021);
      // A moving pupil and fine radial striations inside the red seal.
      float iris=.16-.077*charge;
      heat+=(1.-ice)*glow(r-iris,.092)*(.52+.46*sin(201.062*a+r*12.+clockTime*4.));
      white+=(1.-ice)*glow(r-iris,.009);
      float wave=1.-charge*(1.-inside);
      heat+=field*glow(r-wave,.055);
      white+=field*glow(r-wave,.009);
      // The iris marks the centre of the pursuit seal.
      float eye=abs(p.y)+.95*p.x*p.x-.24;
      white+=(1.-ice)*(glow(eye,.012)+glow(r-.166,.01)+glow(length(p*vec2(3.,1.)),.067));
      float flash=step(.0001,burst)*exp(-burst*6.);
      heat+=field*flash*2.;
      white+=flash*3.*glow(r-mix(inside,1.12,sqrt(burst)),.064);
      white+=(1.-ice)*field*(.075+.1*charge)*(1.-smoothstep(.12,.94,r));
      emit(fire(heat,white));
    }`);
  seal.rotation.x=-Math.PI/2;
  const curtain=mesh(new T.CylinderGeometry(1,1,1,128,1,true),`
    void main(){
      float a=v.x,y=v.y;
      float arc=spoke(a*12.+.12*sin(14.*y+clockTime*6.)+.035*sin(y*59.+a*75.398));
      float flash=step(.0001,burst)*exp(-3.*burst);
      float taper=1.-smoothstep(.06,1.,y);
      float spears=glow(spoke(a*16.+clockTime*.25),.033);
      float sparks=glow(spoke(a*85.),.048)*glow(spoke(y*2.-clockTime*1.7+sin(floor(a*85.+.5)*17.)),.079);
      float bolt=glow(arc,.027)*ice;
      float power=.055+.13*charge+flash*1.4;
      // Broken streaks rise at different speeds between the fixed pillars.
      float lane=floor(a*72.);
      float phase=fract(lane*.618);
      float drift=fract(clockTime*(.46+.74*phase)+phase*13.);
      float streak=glow(fract(a*72.)-.5,.052)*glow(y-drift,.043+.08*phase);
      sparks+=streak*(.58+1.4*flash);
      emit(fire(taper*(.52+spears+bolt)*power,
        taper*(sparks*2.+(spears+bolt)*power)+glow(y,.025)));
    }`);
  const shafts=mesh(new T.CylinderGeometry(.97,.97,1,96,1,true),`
    void main(){
      float x=spoke(v.x*8.+.125);
      float y=v.y;
      float tip=abs(y-.32);
      float needle=glow(x,.012)+glow(x+.37*tip-.048,.008);
      needle+=.72*glow(x+.37*tip-.083,.006);
      needle+=glow(x,.026)*glow(tip,.028)*1.45;
      float power=smoothstep(.6,1.,charge)*(1.-smoothstep(.0,.65,burst));
      emit(fire(glow(x,.049),needle)*power*(1.-smoothstep(.28,1.,y)));
    }`);
  return (age,delay,radius,ring)=>{
    const charge=Math.min(1,age/delay),burst=T.MathUtils.clamp((age-delay)/.32,0,1);
    uniforms.clockTime.value=age;uniforms.charge.value=charge;
    uniforms.burst.value=burst;uniforms.ice.value=Number(ring);
    seal.scale.setScalar(radius);
    const height=.65+charge*.96+5*(1-Math.exp(-burst*10));
    curtain.scale.set(radius,height,radius);
    curtain.position.y=height/2;
    shafts.visible=charge>.6&&burst<.65;
    const length=ring?5:2.1;
    shafts.scale.set(radius,length,radius);
    shafts.position.y=length*(1.5-charge);
  };
}
