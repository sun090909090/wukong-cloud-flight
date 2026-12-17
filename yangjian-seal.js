import * as T from 'three';
import {sealDuration} from './yangjian-duel.js?v=gold-seal';

// Brush contours in a 100-unit square keep the mark independent of device fonts.
function inscription(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.scale(2.56,2.56);
  ctx.fillStyle='white';
  ctx.fill(new Path2D([
    'M43 6 Q62 9 55 20 L49 21 Z',
    'M18 20 L23 25 Q18 46 11 37 Z',
    'M20 25 L78 19 L84 16 L94 26 L76 37 L79 26 L24 31 Z',
    'M24 41 Q52 38 69 34 L77 39 L70 42 L27 47 Z',
    'M44 43 L55 42 L52 76 L45 75 Z',
    'M51 56 L69 51 L76 57 L52 62 Z',
    'M27 51 L37 55 Q31 81 7 91 Q24 74 27 51 Z',
    'M29 65 Q51 80 94 77 L82 89 Q50 87 29 69 Z'
  ].join(' ')));
  return new T.CanvasTexture(canvas);
}

export function createSeal(layer,depth,emission,strokes){
  const intensity={value:0},phase={value:0};
  const mark=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    uniforms:{...depth,ink:{value:inscription()},intensity,phase},
    vertexShader:`
      varying float eyeDepth;
      varying vec2 coord;
      void main(){
        coord=uv;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        eyeDepth=-pos.z;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`
      ${emission}
      varying vec2 coord;
      uniform sampler2D ink;
      uniform float intensity,phase;
      void main(){
        vec2 uv=(coord-.5)*1.44+.5;
        float brush=texture2D(ink,uv).a;
        vec2 d=coord-.5;
        vec3 halo=vec3(1.,.32,.018)*exp(-dot(d,d)*12.);
        float r=length(d),a=atan(d.y,d.x+.00001);
        float ticks=pow(max(0.,cos(a*24.+phase*6.)),7.);
        float rim=exp(-abs(r-.369)*128.)+.64*exp(-abs(r-.408)*173.)*ticks;
        float jewel=abs(fract(a*8./6.283185-phase*.22+.5)-.5)*.27+abs(r-.401);
        rim+=exp(-abs(jewel-.041)*145.);
        float glint=exp(-abs(uv.y-.5-.42*sin(phase*5.))*18.);
        vec3 inkLight=mix(vec3(2.8,.93,.054),vec3(5.,3.4,1.12),clamp(uv.y*.68+glint,0.,1.));
        emit(intensity*(inkLight*brush+halo*.28+vec3(1.36,.63,.076)*rim));
      }`
  }));
  mark.name='天眼·定身金印';mark.visible=false;layer.add(mark);
  const gold=[1,.48,.055],white=[1,.84,.42],ease=T.MathUtils.smoothstep;
  const a=new T.Vector3(),b=new T.Vector3(),center=new T.Vector3(),up=new T.Vector3();
  const backdrop={center:mark.position,radius:0,opacity:0};
  function bind(origin,remaining,head,camera){
    strokes.begin();
    mark.visible=remaining>0;
    if(!mark.visible){strokes.finish();return}
    const t=sealDuration-remaining,release=1-ease(remaining,0,.22);
    const flash=Math.exp(-t*11),power=(1-release)*(1+.12*Math.cos(t*12)+flash);
    head.getWorldPosition(center);
    strokes.view.subVectors(camera.position,center).normalize();
    up.set(0,1,0).applyQuaternion(camera.quaternion);
    mark.position.copy(center).addScaledVector(up,.78+.16*release).addScaledVector(strokes.view,.32);
    mark.quaternion.copy(camera.quaternion);
    mark.scale.setScalar(1.44*(.87+.36*flash+.24*release));
    phase.value=t;
    backdrop.radius=mark.scale.x*.58;
    backdrop.opacity=1-release;
    intensity.value=power;
    // Two tilted, counter-rotating bands tighten on contact and burst apart.
    for(const sign of [-1,1]){
      const radius=.60+.41*flash+release*.49;
      for(let j=0;j<=54;j++){
        const u=j/54,angle=sign*(u*5.8+t*3.2);
        b.set(origin.x+radius*Math.cos(angle),origin.y+1.04+.23*sign+.35*Math.sin(angle+sign*t),
          origin.z+radius*Math.sin(angle));
        if(j){
          const crest=Math.pow(.5+.5*Math.cos(angle*6-sign*t*12),5);
          strokes.line(a,b,.041+.052*crest,j%9?gold:white,power*(.56+1.28*u+crest));
        }
        a.copy(b);
      }
    }
    for(let j=0;j<46;j++){
      const angle=j*2.4+t*.48,u=(j*.618+t*.72)%1;
      const r=.42+.36*Math.sin(j*5)**2+.83*release;
      a.set(origin.x+r*Math.cos(angle),origin.y+.24+u*1.89,origin.z+r*Math.sin(angle));
      b.copy(a);b.y-=.044+.081*u;b.x-=.16*release*Math.cos(angle);
      strokes.line(a,b,.034,j%3?gold:white,power*2.1*Math.sin(Math.PI*u),.11);
    }
    strokes.finish();
  }
  return {bind,mark,backdrop};
}
