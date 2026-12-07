import * as T from 'three';
import {openingSettings} from './opening-settings.js';

const plateAspect=1671/941;
const halfLens=Math.tan(T.MathUtils.degToRad(55/2));
const tilt=T.MathUtils.degToRad(-openingSettings.cameraPitch);
const eye=new T.Vector3(0,openingSettings.cameraHeight,openingSettings.cameraDistance);
const forward=new T.Vector3(0,Math.sin(tilt),-Math.cos(tilt));
const up=new T.Vector3(0,Math.cos(tilt),Math.sin(tilt));

const strata=[
  {name:'天王身前的远云',depth:157,top:.304,bottom:.445,opening:.081,variation:.040,opacity:.92,phase:1.7},
  {name:'后军阵间的云',depth:91,top:.416,bottom:.502,opening:.095,variation:.039,opacity:.88,phase:3.8},
  {name:'中军阵间的云',depth:73,top:.467,bottom:.558,opening:.11,variation:.040,opacity:.86,phase:5.9},
  {name:'前军阵脚下的云',depth:52,top:.541,bottom:.665,opening:.126,variation:.046,opacity:.94,phase:3.0},
  {name:'悟空脚下的前景云',depth:18,top:.689,bottom:1.14,opening:.07,variation:.095,opacity:.99,phase:4.2}
];

function buildGeometry(depth,phase,foreground){
  const geo=new T.PlaneGeometry(2,2,42,24);
  const uv=geo.attributes.uv;
  const position=geo.attributes.position;
  const point=new T.Vector3();
  for(let i=0;i<uv.count;i++){
    const u=uv.getX(i),v=foreground?T.MathUtils.lerp(-.16,1,uv.getY(i)):uv.getY(i);
    uv.setY(i,v);
    const x=u*2-1,y=v*2-1;
    // Place a gently curved surface along the projection rays. When viewed
    // from the opening camera, the source and the layer line up at every vertex.
    const curvedDepth=depth*(1+.035*Math.sin(x*4.3+phase)*Math.cos(y*5.6-phase)+.028*x*x);
    point.copy(eye).addScaledVector(forward,curvedDepth).addScaledVector(up,y*halfLens*curvedDepth);
    point.x+=x*plateAspect*halfLens*curvedDepth;
    position.setXYZ(i,point.x,point.y,point.z);
  }
  geo.computeBoundingSphere();
  return geo;
}

export function createOpeningCloudLayers(route,plate){
  const group=new T.Group();
  group.name='开场云海分层';
  route.add(group);
  const layers=strata.map(({name,depth,top,bottom,opening,variation,opacity,phase},index)=>{
    const uniforms={
      plate,weight:{value:0},phase:{value:phase},opening:{value:opening},
      foreground:{value:depth<20?1:0},
      limits:{value:new T.Vector3(top,bottom,variation)}
    };
    const material=new T.ShaderMaterial({
      uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
      vertexShader:`varying vec2 sourceUV;
        void main(){sourceUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 sourceUV;
        uniform sampler2D plate;uniform float phase,weight,opening,foreground;uniform vec3 limits;
        void main(){
          vec2 uv=sourceUV;
          vec3 color=texture2D(plate,vec2(uv.x,abs(uv.y))).rgb;
          float x=uv.x-.5,y=1.-uv.y;
          float lit=dot(color,vec3(.2126,.7152,.0722));
          float broad=.46*sin(16.*x+phase)+.29*sin(34.*x-phase)+.14*cos(63.*x+phase);
          float small=.040*sin(91.*x+y*32.)+.030*cos(117.*x-32.*y+phase);
          float edge=limits.x+limits.z*(broad+small*3.)+.023*exp(-110.*x*x);
          edge-=.029*smoothstep(.17,.49,lit);
          float foot=smoothstep(edge-.008,edge+.030,y);
          float tail=1.-smoothstep(limits.y-.068,limits.y,y);
          float sides=smoothstep(opening*.63,opening+.050,abs(x)+.014*sin(31.*y+phase));
          if(limits.x>.65) sides=mix(sides,1.,smoothstep(.78,.95,y));
          float verticalEdge=min(uv.y+.16*foreground,1.-uv.y);
          float border=smoothstep(0.,.051,min(uv.x,1.-uv.x))*smoothstep(0.,.042,verticalEdge);
          float cloudMask=foot*tail*sides*border;
          float colorBreak=mix(.57,1.,smoothstep(.055,.23,lit));
          float alpha=cloudMask*colorBreak*weight;
          if(alpha<.009)discard;
          gl_FragColor=vec4(color,alpha);
          #include <colorspace_fragment>
        }`
    });
    const mesh=new T.Mesh(buildGeometry(depth,phase,depth<20),material);
    mesh.name=name;
    mesh.renderOrder=4+index*.05;
    group.add(mesh);
    return {mesh,weight:uniforms.weight,depth,opacity};
  });
  function update(distance,camera){
    const yaw=T.MathUtils.smoothstep(camera.getWorldDirection(direction).dot(forward),.40,.81);
    const openingWeight=1-T.MathUtils.smoothstep(distance,37,67);
    for(const {mesh,weight,depth,opacity} of layers){
      const cameraClearance=camera.position.z-eye.z+depth*Math.cos(tilt)-distance;
      const crossing=T.MathUtils.smoothstep(cameraClearance,2.6,11);
      weight.value=opacity*yaw*openingWeight*crossing;
      mesh.visible=plate.value!==null&&weight.value>.008;
    }
  }
  const direction=new T.Vector3();
  return {update};
}
