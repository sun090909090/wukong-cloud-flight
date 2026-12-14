import * as T from 'three';

// The two vectors are shared by the volume pass and the final composite.
// sky = sunlight, cloud cover, thunderhead, gale. Air = rift, flash, drift, azimuth.
export function createDuelWeather(){
  const sky=new T.Vector4(0,0,0,0),air=new T.Vector4(0,0,0,0);
  const target=new T.Vector4();
  let lastLife=null,age=0,nextBolt=0,boltAge=1,boltIndex=0;
  function reset(){
    sky.set(0,0,0,0);
    air.set(0,0,0,0);
    lastLife=null;
    age=nextBolt=boltIndex=0;
    boltAge=1;
  }
  function update(dt,life){
    if(life===null){
      if(lastLife!==null)reset();
      return;
    }
    if(lastLife!==null&&life>lastLife)reset();
    const clear=life>.75||life<=0;
    const storm=life<=.30&&life>0;
    const rift=life<=.10&&life>0;
    const blend=1-Math.exp(-(life<=0?1.12:2.15)*dt);
    target.set(Number(clear),Number(!clear),Number(storm),Number(storm));
    sky.lerp(target,blend);
    air.x=T.MathUtils.lerp(air.x,Number(rift),blend);
    air.z+=dt*(.44*sky.y+.94*sky.z+1.65*sky.w);
    age+=dt;
    boltAge+=dt;
    const crossing=lastLife===null||lastLife>.30||(rift&&lastLife>.10);
    if(storm&&(crossing||age>=nextBolt)){
      air.w=[-.39,.52,-.58,.31,-.49,.63][boltIndex%6];
      boltIndex++;
      nextBolt=age+(rift?1.95:3.1)+.54*Math.sin(3.87*boltIndex);
      boltAge=0;
    }
    air.y=storm?Math.min(1,boltAge*28)*Math.exp(-5.8*boltAge):0;
    lastLife=life;
  }
  return {sky,air,update,reset};
}

export const weatherGLSL=`
  uniform vec4 duelSky,duelAir;
  uniform mat4 camWorld,invProj;
  // Angular coordinates keep the fissure and the forked lightning in the
  // distance when the camera swings around the fighters.
  float fracture(float t){
    return .55*abs(fract(7.1*t)-.5)+.28*abs(fract(23.3*t)-.5)
          +.13*abs(fract(65.2*t)-.5)+.04*abs(fract(181.*t)-.5);
  }
  vec3 lightBattlefield(vec3 color,float surface,float mist){
    vec4 ray=invProj*vec4(coord*2.-1.,1.,1.);
    vec3 dir=normalize(mat3(camWorld)*ray.xyz);
    float farField=smoothstep(16.,48.,surface);
    float air=max(farField,mist);
    float sun=duelSky.x,cover=duelSky.y,storm=duelSky.z,gale=duelSky.w;
    float luma=dot(color,vec3(.213,.715,.072));
    float crest=smoothstep(.11,.83,luma);
    vec3 warm=color*vec3(1.24,1.07,.87)+vec3(.18,.091,.024)*crest;
    vec3 bank=mix(color,luma*vec3(.57,.74,.99),.56)*(.57+.23*crest);
    vec3 night=mix(color*.25,luma*vec3(.05,.24,.34),.78)+vec3(.004,.016,.03);
    night*=.76+.50*crest-.34*gale;
    vec3 lit=mix(color,warm,sun);
    lit=mix(lit,bank,cover);
    lit=mix(lit,night,storm);
    color=mix(color,lit,air);
    if(duelAir.y<.002&&duelAir.x<.001&&sun<.001)return color;
    float az=atan(dir.x,-dir.z);
    float altitude=dir.y;
    if(duelAir.y>.002){
      float t=altitude+duelAir.w;
      float x=az-duelAir.w+.25*altitude+.13*(fracture(t)-.25);
      float fork=x-1.05*(.21-altitude)+.052*(fracture(t*1.85)-fracture((.21+duelAir.w)*1.85));
      float arc=exp(-abs(x)*530.)+.55*exp(-abs(fork)*720.)*step(altitude,.21);
      float glow=exp(-abs(x)*10.);
      float strike=smoothstep(-.04,.065,altitude)*(1.-smoothstep(.34,.66,altitude));
      color+=vec3(.42,.72,1.)*duelAir.y*(air*(.065+.27*crest)+
        farField*(1.-.84*mist)*strike*(5.*arc+.43*glow));
    }
    if(duelAir.x>.001||sun>.001){
      float side=az+.22-.42*altitude;
      float seam=altitude-.21-.105*sin(3.*az)-.093*(fracture(az*.36)-.25);
      float opening=exp(-abs(seam)*97.)+.31*exp(-abs(seam)*14.);
      float shafts=.52+.26*sin(21.*side)+.14*sin(48.*side)+.08*sin(119.*side);
      float fan=exp(-abs(side)*2.25)*smoothstep(-.74,.04,altitude);
      float beam=fan*pow(max(0.,shafts),3.)*(.23*sun+.31*duelAir.x)*(.54+.65*crest);
      float gap=duelAir.x*opening*smoothstep(40.,78.,surface)*(1.-.8*mist)*exp(-abs(az)*1.25)*(1.-smoothstep(1.2,2.1,abs(az)));
      color+=vec3(1.,.53,.13)*(beam*air+gap*2.6);
    }
    return color;
  }
`;
