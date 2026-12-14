import * as T from 'three';
import {mergeGeometries} from './vendor/addons/utils/BufferGeometryUtils.js';

const {smoothstep:ease,lerp,clamp}=T.MathUtils;
const vector=()=>new T.Vector3();
const size=2.32;

// Coordinates shared by the sculpted crescent, the glint and the trailing sparks.
function rim(u){
  return [2.13-.76*u*u,1.62*u];
}

// Solid noise avoids UV seams across the individual bands and raised details.
// Channels select the pale rim, recessed field, raised gilding and bronze.
// The shaft and the luminous eye share the glow without the hammered finish.
const surfaceShader=`
  varying vec3 relief;
  uniform vec4 surface;
  uniform float veil,charge;
  float fleck(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float mottling(vec2 p){
    vec2 cell=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(fleck(cell),fleck(cell+vec2(1,0)),f.x),
               mix(fleck(cell+vec2(0,1)),fleck(cell+1.),f.x),f.y);
  }
`;

function weather(material,veil,charge,channels){
  material.onBeforeCompile=shader=>{
    shader.uniforms.veil=veil;
    shader.uniforms.charge=charge;
    shader.uniforms.surface={value:new T.Vector4(...channels)};
    shader.vertexShader='varying vec3 relief;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n relief=position;');
    shader.fragmentShader=surfaceShader+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec2 p=relief.xy+abs(relief.z)*vec2(.24,.15);
        float broad=mottling(p*5.8);
        float hammered=mottling(p*19.+broad);
        float pits=mottling(p*54.+hammered);
        float grain=mottling(p*131.);
        float front=relief.y+.31*(hammered-.5)+.19*(grain-.5)+.10*sin(13.*p.x)-veil;
        float aged=smoothstep(.32,.73,.40*broad+.28*hammered+.22*pits+.1*grain);
        float oxide=smoothstep(.52,.82,.5*pits+.3*grain+.2*hammered);
        // Directional striations follow the outer crescent. Fade the finest
        // marks with pixel footprint so the surface stays stable in motion.
        float arc=abs(relief.x)+.294*p.y*p.y;
        float polish=1.-smoothstep(.004,.025,fwidth(arc));
        float brush=(mottling(vec2(arc*153.,p.y*5.))-.5)*polish;
        float folds=sin(87.*arc+6.*broad+2.1*hammered+2.*pits);
        float scuff=smoothstep(.72,.91,mottling(vec2(p.x*11.,(p.y-.34*p.x)*117.)))*polish;
        float metal=dot(surface,vec4(1.));
        float worn=surface.x*(1.-smoothstep(.0,.052,abs(relief.z)));
        float soot=dot(surface,vec4(.16,.34,.27,.35));
        diffuseColor.rgb*=1.-soot*(aged*.84+oxide*.5);
        diffuseColor.rgb*=1.+surface.x*(.54*brush+.105*folds)+surface.y*(.21*folds+.3*brush);
        diffuseColor.rgb+=vec3(.074,.061,.041)*scuff*metal;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.78,.45),worn*.82);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.153,.036),surface.w*aged*oxide);
        roughnessFactor=clamp(roughnessFactor+metal*(.17*aged+.093*oxide+.067*(grain-.5)-.13*scuff)
          +surface.x*.16*brush-.1*worn,.11,.75);
        totalEmissiveRadiance+=vec3(3.6,1.34,.21)*(1.-smoothstep(.0,.14,front));
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        float bump=(.78*hammered+.15*pits+.035*grain-.05*scuff)*dot(surface,vec4(.0019,.006,.0036,.0055));
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        vec3 sx=cross(dy,normal),sy=cross(normal,dx);
        float determinant=dot(dx,sx);
        normal=normalize(normal-sign(determinant)*(sx*dFdx(bump)+sy*dFdy(bump))/max(abs(determinant),1e-9));
        // The warm core lights the broad faces from within. Fine gilt lines,
        // the polished perimeter and grazing views reach pale champagne.
        float rim=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),2.);
        float vein=pow(.5+.5*folds,6.)*polish;
        float tracery=abs(sin(23.*broad+10.*hammered+3.*pits+6.*p.y));
        vein+=.74*(1.-smoothstep(.06,.38,tracery))*polish;
        float face=dot(surface,vec4(.51,.26,.57,.29))+.30*(1.-metal);
        float engraving=surface.y*(.24*vein+.13*scuff+.16*(hammered-.5));
        float focus=exp(-dot(relief.xy,relief.xy)*1.36);
        float goldLight=charge*(face*(1.-.34*aged)+engraving+.57*focus+1.12*rim+.83*worn);
        if(front<0.)discard;
        totalEmissiveRadiance+=goldLight*mix(vec3(1.,.58,.20),vec3(1.,.84,.52),smoothstep(.25,1.,goldLight));

      `)
      .replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        vec3 sky=reflectedLight.indirectSpecular;
        vec3 neutral=vec3(dot(sky,vec3(.27,.63,.10)));
        reflectedLight.indirectSpecular=mix(sky,neutral*vec3(1.14,.82,.46),.59);
        reflectedLight.indirectSpecular*=.66;
      `);
  };
}

// Add gold haze just beyond the silhouette. Opaque relief and nearer actors
// occlude this plane, so neither the glow nor the rays wash out their detail.
function createAura(veil,charge){
  const mesh=new T.Mesh(new T.PlaneGeometry(8,8),new T.ShaderMaterial({
    uniforms:{veil,charge},transparent:true,depthWrite:false,side:T.DoubleSide,
    blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 p;
      void main(){
        p=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float veil,charge;
      void main(){
        float r=length(p);
        float u=clamp(abs(p.y)/1.62,0.,1.);
        float edge=length(vec2(p.x-(2.13-.76*u*u),abs(p.y)-1.62*u));
        float handle=length(vec2(p.x,p.y-clamp(p.y,-3.14,.92)));
        float beam=pow(abs(cos(atan(p.y,p.x)*6.+.15)),22.);
        float scatter=.73*exp(-r*r*.37)+.28*exp(-r*r*.48)*beam;
        float v=min(1.,abs(p.y)/1.10);
        float back=length(vec2(p.x+.52*(2.13-.76*v*v),abs(p.y)-1.10*v));
        edge=min(edge,back);
        scatter+=.32*exp(-edge*edge*3.)+.65*exp(-edge*edge*52.);
        scatter+=.28*exp(-handle*handle*11.)+.38*exp(-handle*handle*69.);
        scatter*=smoothstep(veil-.3,veil+.14,p.y)*(1.-smoothstep(3.55,4.,r));
        gl_FragColor=vec4(vec3(1.,.59,.19)*scatter*charge,1.);
      }`
  }));
  mesh.material.forceSinglePass=true;
  mesh.name='开天斧·金辉';
  return mesh;
}

function sculpt(root,reflection,veil,charge){
  const batches=new Map();
  function finish(name,color,metalness,roughness,intensity,channels,emissive=0){
    const material=new T.MeshStandardMaterial({name,color,metalness,roughness,emissive,
      envMap:reflection,envMapIntensity:intensity});
    weather(material,veil,charge,channels);
    batches.set(material,[]);
    return material;
  }
  const steel=finish('白金',0xffdc93,.95,.19,.77,[1,0,0,0]);
  const inlay=finish('流金',0xce8b37,.94,.27,.84,[0,1,0,0]);
  const gold=finish('鎏金',0xffcc6e,.96,.22,.76,[0,0,1,0]);
  const bronze=finish('古铜',0xc88532,.90,.24,.73,[0,0,0,1]);
  const shaft=finish('赤金',0xe7992c,.87,.22,.97,[0,0,0,0]);
  const amber=finish('天眼',0xffba4c,.28,.21,1,[0,0,0,0],0xff790c);

  function add(mat,geo,x=0,y=0,z=0){
    if(geo.index)geo=geo.toNonIndexed();
    geo.deleteAttribute('uv');
    batches.get(mat).push(geo.translate(x,y,z));
  }
  // Both faces follow the same curved cross sections. Split the normals
  // across ridges, smooth them along the arc for moving sky reflections.
  function crescent(sign,w,h){
    const profile=[
      [bronze,0,0,0,.22],[gold,0,.22,.035,.265],[inlay,.035,.265,.31,.23],[bronze,.31,.23,.35,.25],[gold,.35,.25,.38,.225],
      [inlay,.38,.225,.64,.159],[gold,.64,.159,.662,.18],[bronze,.662,.18,.69,.144],
      [inlay,.69,.144,.755,.13],[steel,.755,.13,.79,.131],[steel,.79,.131,.97,.027],
      [steel,.97,.027,1,0]
    ];
    for(const [mat,u0,z0,u1,z1] of profile){
      const pos=[],indices=[];
      for(const face of [1,-1]){
        for(let i=0;i<=48;i++){
          const t=i/24-1,[x,y]=rim(t);
          const hollow=.035+1.335*Math.pow(ease(Math.abs(t),.16,1),.74);
          const k=face*Math.pow(Math.max(0,1-t*t),.65);
          const j=pos.length/3;
          pos.push(sign*w*lerp(hollow,x,u0),y*h,k*z0,sign*w*lerp(hollow,x,u1),y*h,k*z1);
          if(i>0){
            if(face*sign>0)indices.push(j-2,j-1,j,j,j-1,j+1);
            else indices.push(j-2,j,j-1,j,j+1,j-1);
          }
        }
      }
      const surface=new T.BufferGeometry();
      surface.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      surface.setIndex(indices);surface.computeVertexNormals();
      add(mat,surface);
    }
  }
  crescent(1,1,1);
  crescent(-1,.52,.68);

  // Raised cloud scrolls and open flame-shaped spurs, mirrored on each face.
  function scroll(mat,r,points){
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    add(mat,new T.TubeGeometry(curve,points.length*3,r,6,false));
  }
  // Convex, tapered flutes catch thin highlights between the scrolls.
  function flute(path,s,side){
    const positions=[],indices=[];
    for(let i=0;i<path.length;i++){
      const [x,y,z,w]=path[i];
      const next=path[Math.min(i+1,path.length-1)],prev=path[Math.max(i-1,0)];
      const a=Math.atan2(next[1]-prev[1],next[0]-prev[0]);
      for(const d of [-1,0,1]){
        positions.push(x-d*w*Math.sin(a),s*(y+d*w*Math.cos(a)),side*(z+(1-Math.abs(d))*w*.76));
        const j=positions.length/3-1;
        if(i&&d>-1){
          if(side*s>0)indices.push(j-4,j-1,j,j-4,j,j-3);
          else indices.push(j-4,j,j-1,j-4,j-3,j);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setIndex(indices);
    const facets=geo.toNonIndexed();facets.computeVertexNormals();
    add(gold,facets);
  }
  for(const s of [1,-1]){
    for(const side of [1,-1]){
      const relief=(mat,r,path)=>scroll(mat,r,path.map(([x,y,z])=>[x,y*s,z*side]));
      flute([[.23,.28,.29,.082],[.52,.46,.224,.085],[.94,.73,.181,.12],[1.26,1.10,.114,.079],[1.36,1.58,.021,.004]],s,side);
      flute([[.33,.1,.31,.066],[.66,.23,.231,.089],[.87,.38,.212,.047],[1.04,.55,.19,.005]],s,side);
      flute([[.43,.025,.258,.025],[.78,.042,.22,.05],[1.11,.065,.198,.036],[1.46,.024,.144,.003]],s,side);
      flute([[-.22,.32,.29,.09],[-.49,.46,.164,.073],[-.66,.67,.131,.051],[-.71,1.08,.009,.004]],s,side);
      relief(bronze,.068,[[.12,.5,.13],[.27,.82,.08],[.55,.79,.05],[1.33,1.32,.02]]);
      relief(gold,.026,[[.14,.53,.20],[.28,.85,.147],[.54,.82,.109],[1.32,1.32,.071]]);
      relief(gold,.033,[[.35,.12,.28],[.69,.23,.245],[1.04,.55,.19],[1.22,.52,.17],
        [1.25,.34,.185],[1.12,.30,.196],[1.09,.40,.21]]);
      relief(gold,.019,[[.38,.07,.277],[.76,.11,.23],[1.21,.19,.195],[1.46,.41,.148],[1.39,.92,.113]]);
      relief(gold,.023,[[.31,.44,.238],[.52,.61,.24],[.79,.63,.212],[.93,.53,.19],[.83,.42,.22],[.74,.48,.225]]);
      relief(gold,.024,[[.26,.72,.132],[.17,.99,.065],[.38,1.10,.041],[.43,.99,.026],[.34,.96,.019]]);
      relief(gold,.027,[[-.12,.42,.237],[-.35,.37,.196],[-.60,.51,.157],[-.69,.90,.09]]);
      for(let i=0;i<5;i++){
        const y=.09+i*.15;
        add(gold,new T.OctahedronGeometry(.043).scale(1,1.4,.62),1.515-.11*y,y*s,(.146-.069*y*y)*side);
      }
      relief(bronze,.05,[[-.25,.19,.225],[-.46,.1,.195],[-.61,.27,.173],[-.52,.33,.18]]);
    }
  }
  function band(y,height,top,bottom,mat){
    add(mat,new T.CylinderGeometry(top,bottom,height,24),0,y,0);
  }
  band(-1.19,3.85,.109,.093,shaft);
  band(-2.07,1.27,.105,.106,inlay);
  for(const y of [-3.02,-2.72,-1.43,-.88,-.61,.59]){
    band(y,.15,.138,.138,bronze);
    for(const d of [-.079,.079])band(y+d,.034,.147,.147,gold);
  }
  for(let i=0;i<12;i++)add(bronze,new T.CylinderGeometry(.11,.11,.023,16).rotateZ(.22),0,-2.58+.092*i,0);
  for(const s of [-1,1]){
    add(bronze,new T.OctahedronGeometry(.22).scale(1,2.3,1),0,s*.64,0);
    add(gold,new T.OctahedronGeometry(.14).scale(1,2,1),0,s*.88,0);
    for(const [r,t,z,mat] of [[.39,.095,.25,bronze],[.395,.037,.34,gold],[.298,.03,.362,gold]]){
      add(mat,new T.TorusGeometry(r,t,8,40),0,0,s*z);
    }
    add(inlay,new T.SphereGeometry(.36,26,14).scale(1,1,.52),0,0,s*.25);
    add(amber,new T.SphereGeometry(.104,20,12).scale(1,2.47,.78),0,0,s*.43);
    add(inlay,new T.SphereGeometry(.037,12,8).scale(1,4.56,.7),0,0,s*.497);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      add(gold,new T.OctahedronGeometry(.071).scale(.75,1.68,1).rotateZ(-a),.441*Math.sin(a),.441*Math.cos(a),s*.314);
    }
    scroll(gold,.033,[[0,-.29,s*.375],[.152,-.1,s*.436],[.14,.12,s*.435],[0,.29,s*.375]]);
    scroll(gold,.033,[[0,-.29,s*.375],[-.152,-.1,s*.436],[-.14,.12,s*.435],[0,.29,s*.375]]);
  }
  add(gold,new T.OctahedronGeometry(.155).scale(1,1.7,1),0,-3.14,0);
  for(const [mat,parts] of batches){
    const mesh=new T.Mesh(mergeGeometries(parts),mat);
    mesh.name=mat.name;
    root.add(mesh);
  }
}

export function createAxeSpirit(scene,reflection){
  const root=new T.Group(),veil={value:-4};
  root.name='开山法相';root.visible=false;root.scale.setScalar(size);
  const charge={value:0};
  sculpt(root,reflection,veil,charge);
  root.add(createAura(veil,charge));
  scene.add(root);
  const source=vector(),target=vector(),axis=vector(),normal=vector();
  const vertical=vector(),up=new T.Vector3(0,1,0),matrix=new T.Matrix4(),rotation=new T.Quaternion();
  const swing=new T.Quaternion(),z=new T.Vector3(0,0,1);
  const trail=Array.from({length:7},()=>vector());
  const pose={trail,eye:vector(),crown:vector(),glint:vector()};
  let flight,mark,previous=Infinity;

  // Time samples, rather than frame history, keep the wake the same length
  // on a slow phone and a high-refresh display. At contact the rim is submerged.
  function sample(t,out){
    const [start,apex,fall,land,height]=flight;
    const rise=clamp((t-start)/(apex-start),0,1);
    const drop=clamp((t-fall)/(land-fall),0,1)**2;
    const recoil=ease(t-mark,0,.093)*(1-ease(t-mark,.093,.28));
    const angle=-.14+.43*ease(t,.65,fall)-2.15*drop+.074*recoil;
    out.lerpVectors(source,target,drop);
    out.y+=(height*rise*(2-rise)+1.9)*(1-drop)+size*1.63*drop+.12*recoil;
    const reach=size*2.78*(1-drop);
    out.addScaledVector(axis,-Math.sin(angle)*reach);
    out.addScaledVector(vertical,Math.cos(angle)*reach);
    return angle;
  }
  function update(g,camera,attack){
    const t=g.lunge;
    if(t<=previous){
      mark=attack.mark;flight=attack.air;
      source.copy(g.anchor.position);
      target.copy(g.impact);
      // Preserve a three-quarter silhouette for head-on summons. Freeze this
      // frame at cast time so dodging cannot steer the descending apparition.
      axis.set(1,0,0).applyQuaternion(camera.quaternion);axis.y=0;axis.normalize();
      const direction=vector().subVectors(target,source).normalize();
      if(axis.dot(direction)<0)axis.negate();
      axis.addScaledVector(direction,.85).normalize();
      normal.crossVectors(axis,up);
      const tilt=normal.dot(camera.position)-normal.dot(target)>0?-.10:.10;
      vertical.copy(up).applyAxisAngle(axis,tilt);
      normal.crossVectors(axis,vertical);
      rotation.setFromRotationMatrix(matrix.makeBasis(axis,vertical,normal));
    }
    // Move the raised axe with the circle, keeping its swing plane stable.
    if(previous<g.targetLock){
      source.x+=g.impact.x-target.x;
      source.z+=g.impact.z-target.z;
      target.copy(g.impact);
    }
    previous=t;
    const age=t-mark;
    const forming=ease(t,attack.summon,attack.summon+.24);
    veil.value=2.1-6.05*forming+6.05*ease(age,.09,.55);
    charge.value=forming*(.8+.15*ease(t,.48,mark)+.24*Math.exp(-age*age*75.))*(1-ease(age,.31,.56));
    root.visible=t>=attack.summon&&age<.55;
    const angle=sample(t,root.position);
    root.quaternion.copy(rotation).multiply(swing.setFromAxisAngle(z,angle));
    pose.crown.set(0,1.14,0).multiplyScalar(size).applyQuaternion(root.quaternion).add(root.position);
    const side=normal.dot(camera.position)-normal.dot(root.position)>0?1:-1;
    pose.eye.copy(root.position).addScaledVector(normal,side*.51*size);
    const [x,y]=rim(.85-1.67*ease(t,.34,mark-.11));
    pose.glint.set(x,y,0).multiplyScalar(size).applyQuaternion(root.quaternion).add(root.position);
    for(let i=0;i<trail.length;i++){
      const point=trail[i],a=sample(t-i*.024,point);
      point.addScaledVector(axis,size*2.13*Math.cos(a));
      point.addScaledVector(vertical,size*2.13*Math.sin(a));
    }
    return pose;
  }
  return {root,update,reset(){previous=Infinity}};
}
