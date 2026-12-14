import * as T from 'three';

const sampleCount=1320;

function sampleSurface(geometry){
  const {position}=geometry.attributes;
  const index=geometry.index;
  const area=new Float32Array(index.count/3);
  const triangle=new T.Triangle();
  let totalArea=0;
  for(let i=0;i<area.length;i++){
    triangle.a.fromBufferAttribute(position,index.getX(i*3));
    triangle.b.fromBufferAttribute(position,index.getX(i*3+1));
    triangle.c.fromBufferAttribute(position,index.getX(i*3+2));
    area[i]=totalArea+=triangle.getArea();
  }

  const quad=new T.InstancedBufferGeometry();
  quad.setIndex([0,1,2,0,2,3]);
  quad.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  const origins=new T.InstancedBufferAttribute(new Float32Array(sampleCount*3),3);
  const normals=new T.InstancedBufferAttribute(new Float32Array(sampleCount*3),3);
  quad.setAttribute('surfaceOrigin',origins);
  quad.setAttribute('surfaceNormal',normals);
  quad.instanceCount=sampleCount;

  const point=new T.Vector3(),direction=new T.Vector3(),temp=new T.Vector3();
  for(let i=0,face=0;i<sampleCount;i++){
    while(face<area.length-1&&area[face]<(i+.5)*totalArea/sampleCount)face++;
    const r=Math.sqrt((i*.754878)%1),s=(i*.56984)%1;
    const weights=[1-r,r*(1-s),r*s];
    point.set(0,0,0);
    direction.set(0,0,0);
    for(let j=0;j<3;j++){
      const vertex=index.getX(face*3+j);
      point.addScaledVector(temp.fromBufferAttribute(position,vertex),weights[j]);
      direction.addScaledVector(temp.fromBufferAttribute(geometry.attributes.normal,vertex),weights[j]);
    }
    point.toArray(origins.array,i*3);
    direction.normalize().toArray(normals.array,i*3);
  }
  return quad;
}

// Both passes bend the same rest pose. Apply the inverse transpose of the
// wave's shear to the normals so highlights follow the scales.
const deformation=`
  uniform float dragonPhase, dragonFront, dragonLength;
  vec2 dragonOffset(float z){
    float u=clamp((z-dragonFront)/dragonLength,0.,1.);
    float phase=10.6*u-dragonPhase;
    return smoothstep(.23,.88,u)*vec2(1.04*sin(phase),.42*cos(phase+.6));
  }
  vec3 dragonNormal(vec3 n,float z){
    vec2 slope=(dragonOffset(z+.01)-dragonOffset(z-.01))/.02;
    return normalize(vec3(n.xy,n.z-dot(n.xy,slope)));
  }
`;

export function createDragonAura(bodyLength){
  const time={value:0},glow={value:0},speed={value:0};
  const wave={dragonPhase:{value:0},dragonFront:{value:0},dragonLength:{value:bodyLength}};
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time,glow,speed,...wave},
    vertexShader:`${deformation}
      attribute vec3 surfaceOrigin, surfaceNormal;
      uniform float time, glow, speed;
      varying vec2 corner;
      varying float light, ember;
      void main() {
        float id=float(gl_InstanceID);
        float seed=fract(id*.6180339);
        float cycle=fract(time*(.85+seed*1.05)+id*.3741);
        ember=step(.80,seed);
        vec3 bentNormal=dragonNormal(surfaceNormal,surfaceOrigin.z);
        vec3 point=surfaceOrigin+vec3(dragonOffset(surfaceOrigin.z),0.)+bentNormal*mix(.10,.16,ember);
        point+=ember*(bentNormal*cycle*.39+vec3(.13*sin(id+time*5.),1.08,.32+speed*1.38)*cycle);
        vec4 mv=modelViewMatrix*vec4(point,1.);
        float rim=1.-abs(dot(normalize(normalMatrix*bentNormal),normalize(mv.xyz)));
        float pulse=.5+.5*sin(surfaceOrigin.z*3.8-time*8.6);
        float radius=mix(.34+.15*pulse,.032+.043*seed,ember);
        radius*=length(modelMatrix[0].xyz);
        mv.z-=.47*radius*(1.-ember);
        mv.xy+=position.xy*vec2(radius,radius*mix(1.,1.+speed,ember));
        light=glow*mix((.052+.085*pulse)*pow(max(0.,rim),2.),1.85*sin(cycle*3.14159265),ember);
        corner=position.xy;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 corner;
      varying float light, ember;
      void main() {
        float r=dot(corner,corner);
        float edgeFade=1.-smoothstep(.4,1.,r);
        float haze=exp(-4.5*r)*edgeFade;
        float core=exp(-16.*r)*edgeFade;
        vec3 amber=vec3(1.,.28,.006);
        vec3 gold=vec3(1.,.68,.095);
        gl_FragColor=vec4(light*(amber*haze+mix(.35,1.45,ember)*gold*core),1.);
      }`
  });

  function attach(mesh,frontZ){
    wave.dragonFront.value=frontZ;
    mesh.material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,wave,{dragonTime:time,dragonGlow:glow});
      shader.vertexShader=deformation+'varying float dragonDistance;\n'+shader.vertexShader
        .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
          objectNormal=dragonNormal(objectNormal,position.z);`)
        .replace('#include <begin_vertex>',`#include <begin_vertex>
          transformed.xy+=dragonOffset(position.z);
          dragonDistance=position.z;`);
      shader.fragmentShader='varying float dragonDistance; uniform float dragonTime, dragonGlow;\n'+shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        float rim=1.-abs(dot(normal,normalize(vViewPosition)));
        float pulse=.5+.5*sin(dragonDistance*3.8-dragonTime*8.6);
        // Keep the gold on grazing angles even during the hit flash.
        float edge=pow(max(0.,rim),3.8);
        vec3 edgeGold=vec3(1.,.57,.12)*edge*(.78+1.04*pulse);
        vec3 hotEdge=vec3(1.,.89,.59)*pow(edge,2.4)*(.78+.43*pulse);
        totalEmissiveRadiance+=dragonGlow*(edgeGold+hotEdge);`);
    };
    const halo=new T.Mesh(sampleSurface(mesh.geometry),material);
    halo.name='白龙金光';
    halo.frustumCulled=false;
    mesh.add(halo);
  }

  function animate(seconds,intensity,charge,progress){
    time.value=seconds;
    glow.value=intensity;
    speed.value=charge;
    wave.dragonPhase.value=8.5*seconds+1.4*progress;
  }
  return {attach,animate};
}
