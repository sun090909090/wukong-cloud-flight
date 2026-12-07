import * as T from 'three';
import {mergeGeometries} from './vendor/addons/utils/BufferGeometryUtils.js';

const gateDistance=224, gateFloor=16, gateHalfWidth=5.8;
export const encounterDistance=78;
export function ascent(distance){return 14.5*T.MathUtils.smoothstep(distance,7,encounterDistance);}
export function confrontation(distance){return T.MathUtils.smoothstep(distance,48,encounterDistance);}

export function createHeavenGate(){
  const gate=new T.Group();
  gate.name='南天门';
  gate.position.set(0,gateFloor,-gateDistance);
  const parts={stone:[],trim:[],roof:[],gold:[]};
  function block(surface,x,y,z,w,h,d){
    parts[surface].push(new T.BoxGeometry(w,h,d).translate(x,y,z));
  }
  function eave(x,y,z,w,d){
    const cross=new T.Shape();
    cross.moveTo(-w/2,1.7);
    cross.quadraticCurveTo(-w*.37,-.7,-w*.20,3.7);
    cross.lineTo(w*.20,3.7);
    cross.quadraticCurveTo(w*.37,-.7,w/2,1.7);
    cross.quadraticCurveTo(w*.14,-1.2,-w/2,1.7);
    const roof=new T.ExtrudeGeometry(cross,{depth:d,bevelEnabled:false,curveSegments:8});
    parts.roof.push(roof.translate(x,y,z-d*.5));
    const lip=new T.QuadraticBezierCurve3(new T.Vector3(x-w/2,y+1.68,z+d*.5),
      new T.Vector3(x,y-1.92,z+d*.5),new T.Vector3(x+w/2,y+1.68,z+d*.5));
    parts.gold.push(new T.TubeGeometry(lip,18,.12,5,false));
    block('gold',x,y+3.75,z,w*.41,.36,.78);
  }
  const arch=new T.Shape();
  arch.moveTo(-16,0);arch.lineTo(-gateHalfWidth,0);arch.lineTo(-gateHalfWidth,9);
  arch.absarc(0,9,gateHalfWidth,Math.PI,0,true);
  arch.lineTo(gateHalfWidth,0);arch.lineTo(16,0);arch.lineTo(16,25);arch.lineTo(-16,25);arch.closePath();
  parts.stone.push(new T.ExtrudeGeometry(arch,{depth:7,bevelEnabled:false,curveSegments:16}).translate(0,0,-7));
  const molding=new T.Path();
  molding.moveTo(-6.1,0);molding.lineTo(-6.1,9);
  molding.absarc(0,9,6.1,Math.PI,0,true);
  molding.lineTo(6.1,0);
  const archPath=new T.CurvePath();
  for(const curve of molding.curves){
    const points=curve.getPoints(18).map(p=>new T.Vector3(p.x,p.y,.28));
    for(let i=1;i<points.length;i++)archPath.add(new T.LineCurve3(points[i-1],points[i]));
  }
  parts.gold.push(new T.TubeGeometry(archPath,52,.32,6,false));
  for(const x of [-14,-9.3,9.3,14]){
    block('trim',x,11.5,.3,1.35,23,1.5);
    block('gold',x,21.5,1,1.8,.7,1.1);
    block('stone',x,1.3,1,2.4,2.6,1.7);
  }
  block('trim',0,24.1,0,33,2.5,8);
  eave(0,25, -2,39,13);
  block('stone',0,30.2,-2,24,4,7);
  eave(0,32,-2,31,10);
  block('stone',0,36.5,-2,16,2.3,5);
  eave(0,38,-2,24,7.6);
  for(const x of [-34,34]){
    block('stone',x,7,-3,36,14,7);
    block('trim',x,12.2,.85,37,1.2,.8);
    for(let i=-2;i<=2;i++){
      block('trim',x+i*6,7.5,1,1,15,1.1);
      block('gold',x+i*6,14.25,-1,1.3,.8,1.4);
    }
    eave(x,15,-3,25,9);
    block('stone',x,20.1,-3,13,3,4.7);
    eave(x,21.7,-3,18,7);
  }
  for(let i=0;i<11;i++)block('trim',0,-.32*i,1.1+.84*i,18+.78*i,.46,1);
  const colors={stone:0x72798b,trim:0xa09180,roof:0x374251,gold:0xf1aa54};
  const materials=[];
  for(const [surface,geometries] of Object.entries(parts)){
    const expanded=geometries.map(geo=>geo.index?geo.toNonIndexed():geo);
    const material=new T.MeshStandardMaterial({color:colors[surface],roughness:.71,
      metalness:surface==='gold'?.45:.04,emissive:0x5e3920,emissiveIntensity:surface==='gold'?.65:.12});
    gate.add(new T.Mesh(mergeGeometries(expanded),material));
    materials.push(material);
    for(const geo of new Set([...geometries,...expanded]))geo.dispose();
  }
  const plaqueCanvas=document.createElement('canvas');
  plaqueCanvas.width=384;plaqueCanvas.height=112;
  const ctx=plaqueCanvas.getContext('2d');
  ctx.fillStyle='#172d48';ctx.fillRect(0,0,384,112);
  ctx.strokeStyle='#e8b45e';ctx.lineWidth=5;ctx.strokeRect(4,4,376,104);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#ffe2a0';ctx.font='bold 64px Songti SC, serif';
  ctx.fillText('南天门',192,59);
  const plaque=new T.CanvasTexture(plaqueCanvas);plaque.colorSpace=T.SRGBColorSpace;
  const plaqueMat=new T.MeshBasicMaterial({map:plaque});materials.push(plaqueMat);
  const sign=new T.Mesh(new T.PlaneGeometry(11,3.2),plaqueMat);sign.position.set(0,21.8,1.48);gate.add(sign);
  const glowMaterial=new T.ShaderMaterial({
    uniforms:{strength:{value:0}},
    vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float strength;varying vec2 vUv;
      void main(){vec2 p=2.*vUv-1.;float light=exp(-3.4*dot(p,p))*(1.-smoothstep(.48,1.,length(p)));
        gl_FragColor=vec4(1.,.67,.32,light*strength*.82);
        #include <colorspace_fragment>
      }`,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  });
  const glow=new T.Mesh(new T.PlaneGeometry(44,48),glowMaterial);glow.position.set(0,14,-11);glow.renderOrder=1.5;gate.add(glow);
  function fade(amount){
    gate.visible=amount>.005;
    for(const material of materials){
      const transparent=amount<.999;
      if(material.transparent!==transparent){material.transparent=transparent;material.needsUpdate=true;}
      material.depthWrite=!transparent;
      material.opacity=amount;
    }
    glowMaterial.uniforms.strength.value=amount;
  }
  fade(0);
  return {gate,fade};
}
