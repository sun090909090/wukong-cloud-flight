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
  const intensity={value:0};
  const mark=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    uniforms:{...depth,ink:{value:inscription()},intensity},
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
      uniform float intensity;
      void main(){
        float brush=texture2D(ink,coord).a;
        vec2 d=coord-.5;
        vec3 halo=vec3(1.,.32,.018)*exp(-dot(d,d)*12.);
        emit(intensity*(vec3(5.,2.25,.36)*brush+halo*.76));
      }`
  }));
  mark.name='天眼·定身金印';mark.visible=false;layer.add(mark);
  const gold=[1,.48,.055],white=[1,.84,.42],ease=T.MathUtils.smoothstep;
  const a=new T.Vector3(),b=new T.Vector3(),center=new T.Vector3(),up=new T.Vector3();
  return function bind(origin,remaining,head,camera){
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
    mark.scale.setScalar(.87+.36*flash+.24*release);
    intensity.value=power;
    // Two tilted, counter-rotating bands tighten on contact and burst apart.
    for(const sign of [-1,1]){
      const radius=.60+.41*flash+release*.49;
      for(let j=0;j<=54;j++){
        const u=j/54,angle=sign*(u*5.8+t*3.2);
        b.set(origin.x+radius*Math.cos(angle),origin.y+1.04+.23*sign+.35*Math.sin(angle+sign*t),
          origin.z+radius*Math.sin(angle));
        if(j)strokes.line(a,b,.046,white,power*(.35+1.55*u));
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
  };
}
