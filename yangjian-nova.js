import * as T from 'three';
import {createLightningStrokes} from './yangjian-thunder.js?v=eye-light';

const {smoothstep:ease}=T.MathUtils;
const tau=2*Math.PI;
const gold=[1,.39,.042],ivory=[1,.88,.52],violet=[.48,.15,1];

// Three emitting surfaces and a single dynamic batch for the nine orbiting
// stars, their afterimages and the debris. All follow the combat clock.
export function createNova(layer,depth,emission){
  const root=new T.Group();
  root.name='九曜·星陨';root.visible=false;layer.add(root);
  const time={value:0},age={value:0},impactTime={value:1};
  const plane=new T.PlaneGeometry(2,2);
  const blend={transparent:true,depthWrite:false,forceSinglePass:true,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor};
  function panel(name,body){
    const mesh=new T.Mesh(plane,new T.ShaderMaterial({
      ...blend,uniforms:{...depth,time,age,impactTime},side:T.DoubleSide,
      vertexShader:`
        varying vec2 p; varying float eyeDepth;
        void main(){
          p=position.xy;
          vec4 v=modelViewMatrix*vec4(position,1.);
          eyeDepth=-v.z;
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader:`
        ${emission}
        varying vec2 p; uniform float time,age,impactTime;
        const vec3 sun=vec3(1.,.35,.036),ice=vec3(.43,.12,1.),hot=vec3(1.,.87,.56);
        float glow(float x,float w){return exp(-abs(x)/w);}
        float line(float x,float w){return glow(x,max(w,.6*fwidth(x)));}
        void main(){
          float r=length(p),a=atan(p.y,p.x+.00001);
          float flash=exp(-abs(age)*11.);
          ${body}
        }`
    }));
    mesh.name=name;root.add(mesh);return mesh;
  }
  const star=panel('蚀日星核',`
    float swirl=a*9.-time*4.+r*10.;
    float plasma=.5+.29*sin(swirl)+.21*sin(swirl*3.+sin(a*13.+time*4.));
    float rim=r-.455-.021*plasma;
    vec3 c=ice*glow(rim,.15)*(.42+plasma)*smoothstep(-.12,.03,rim);
    c+=sun*glow(rim,.049)*2.2+hot*line(rim,.008)*3.;
    float flare=pow(max(0.,cos(a*9.-time*3.)),14.);
    c+=sun*glow(rim,.19)*flare*2.2*smoothstep(.21,.46,r);
    float band=length(vec2(p.x,p.y*3.7+p.x*1.07));
    c+=(hot*line(band-.81,.01)+sun*glow(band-.81,.065))*smoothstep(-.06,.08,p.y+.29*p.x+.48*r);
    c+=hot*flash*(glow(p.y,.014)+glow(r,.36)*3.);
    emit(c*(1.-smoothstep(.82,1.,r))*smoothstep(0.,.32,time)*(1.-smoothstep(.0,.22,age)));
  `);
  const seal=panel('九曜星轨·落点',`
    float d=r*1.55;
    float tick=abs(fract(a*1.4323945+time*.18+.5)-.5);
    float countdown=clamp(-age/impactTime,0.,1.);
    float field=1.-smoothstep(.98,1.,d);
    float rune=abs(d-.83)+tick*.55;
    vec3 c=vec3(1.,.046,.018)*field*(.19+.32*glow(d-countdown,.08));
    c+=sun*(line(d-1.,.012)*2.4+line(rune-.125,.009)+glow(d-.98,.065));
    c+=hot*(line(d-countdown,.007)+line(d-.67,.006)+glow(tick,.045)*glow(d-.83,.08));
    c*=smoothstep(.04,.31,time)*(1.-smoothstep(.0,.21,age));
    float front=1.28*(1.-exp(-max(age,0.)*4.6));
    float curl=.038*sin(9.*a+age*7.)+.022*sin(23.*a-age*16.);
    vec3 shock=ice*glow(d-front+curl,.115)*2.+hot*line(d-front,.022)*2.;
    shock+=sun*flash*glow(d,.45)*4.;
    emit(c+shock*step(0.,age)*(1.-smoothstep(.03,.72,age))*(1.-smoothstep(1.27,1.54,d)));
  `);
  seal.rotation.x=-Math.PI/2;
  const blast=panel('星陨·迸光',`
    float spike=pow(max(0.,cos(17.*a+sin(a*7.)*3.)),8.);
    vec3 c=sun*glow(r,.28)*(.83+spike*3.)+hot*(glow(p.y,.008)+glow(r,.13)*4.);
    emit(c*(1.-smoothstep(.66,1.,r))*flash*3.);
  `);
  const trails=createLightningStrokes(root,depth,emission,'九曜·星火',480);
  Object.assign(trails.strokes.material,blend);
  const backdrop={center:star.position,radius:1,opacity:0};
  const start=new T.Vector3(),end=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3();
  const a=new T.Vector3(),b=new T.Vector3();
  let shade=0;
  function draw(g,camera,move,light){
    const t=time.value=g.lunge,h=age.value=t-move.mark;
    const charge=ease(t,.04,1.28),drop=ease(h,-.59,0),fade=1-ease(h,.08,.89);
    root.visible=true;impactTime.value=move.mark;
    shade=.84*ease(t,0,.85)*fade;
    start.copy(g.anchor.position);start.y+=3.53+.94*charge;
    end.copy(g.impact);end.y+=.27;
    seal.position.copy(end);seal.scale.setScalar(move.radius*1.55);
    star.position.lerpVectors(start,end,drop);
    star.position.y+=.44*Math.sin(drop*Math.PI);
    star.quaternion.copy(camera.quaternion);
    star.visible=h<.22;
    const size=(.29+1.39*charge)*(1-.33*drop);
    star.scale.setScalar(size);
    backdrop.radius=size*.77;backdrop.opacity=ease(t,.04,.32)*(1-ease(h,-.11,.05));
    blast.position.copy(end);blast.quaternion.copy(camera.quaternion);
    blast.visible=h>-.09&&h<.51;blast.scale.setScalar(3.24);
    right.setFromMatrixColumn(camera.matrixWorld,0);
    up.setFromMatrixColumn(camera.matrixWorld,1);
    trails.begin();
    trails.view.subVectors(camera.position,star.position).normalize();
    const power=ease(t,.08,.45)*(1-ease(h,-.02,.08));
    if(power>0){
      for(let i=0;i<9;i++){
        const phase=tau*i/9;
        for(let j=0;j<=22;j++){
          const lag=j/22,angle=phase+t*1.55+charge*1.62+drop*2.1-lag*.56;
          const radius=(.85+charge*1.73)*(1-.97*drop)+lag*.31;
          b.copy(star.position).addScaledVector(right,radius*Math.cos(angle))
            .addScaledVector(up,radius*(.50*Math.sin(angle)+.17*Math.cos(angle)));
          b.y+=lag*drop*1.9;
          b.addScaledVector(trails.view,.89*Math.sin(angle)*(1-drop));
          if(j)trails.line(a,b,.082*(1-lag)+.016,i%3?gold:violet,power*(1-lag)*3.6,.86);
          else{
            a.copy(b).addScaledVector(up,.24);
            trails.line(b,a,.14,ivory,power*5,.012);
            a.copy(b).addScaledVector(up,-.24);
            trails.line(b,a,.14,ivory,power*5,.012);
          }
          a.copy(b);
        }
      }
    }
    if(h>0&&fade>0){
      for(let i=0;i<138;i++){
        const angle=i*2.4,speed=2.6+4.8*(i*.618%1),vy=2.1+5.8*(i*.137%1);
        const vx=Math.cos(angle)*speed,vz=Math.sin(angle)*speed;
        const tail=Math.max(0,h-.026-.043*(i*.43%1));
        a.set(end.x+h*vx,end.y+h*(vy-9*h),end.z+h*vz);
        if(a.y<end.y)continue;
        b.set(end.x+tail*vx,end.y+tail*(vy-9*tail),end.z+tail*vz);
        trails.line(a,b,.033+.04*(i%3),i%4?gold:violet,fade*5.1,.08);
      }
    }
    trails.finish();
    light.position.copy(star.position);light.position.y+=.46;
    light.color.setHex(h<-.2?0xa478ff:0xffae53);
    light.intensity=power*7+21*Math.exp(-Math.abs(h)*9);
  }
  return {root,draw,backdrop,get shade(){return root.visible?shade:0}};
}
