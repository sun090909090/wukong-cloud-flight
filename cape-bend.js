import * as T from 'three';
import {brocade} from './opening-silk.js';
import {filterCostumeMaps} from './lookdev.js?v=character-surfaces';
import {clearanceGLSL} from './combat/cape-clearance.js?v=continuous';

export function bendCape(mesh,crosswind,capeClock,turn={value:0},clearance,hemLift=null,airstream=null,fold=null){
  const {material,geometry}=mesh,{position,uv}=geometry.attributes;
  filterCostumeMaps(material);
  const weave=new Float32Array(position.count*2),seams=new Map();
  const key=i=>[position.getX(i),position.getY(i),position.getZ(i)].join('/');
  for(let i=0;i<uv.count;i++){
    const v=uv.getY(i);
    if(v>.945)continue;
    const width=T.MathUtils.clamp(((uv.getX(i)%.5)-.01)/.47,0,1)*2-1;
    const length=T.MathUtils.clamp((.94-v)/.93,0,1);
    seams.set(key(i),[width,length]);
  }
  for(let i=0;i<uv.count;i++)weave.set(seams.get(key(i))||[0,0],2*i);
  geometry.setAttribute('clothCoord',new T.BufferAttribute(weave,2));
  const pattern=brocade();
  material.normalScale.multiplyScalar(1.35);
  material.customProgramCacheKey=()=>fold?'cape-gate-roll':airstream?'cape-in-flight':hemLift?'cape-gate-motion':clearance?'cape-with-staff-clearance':'cape-bend';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,clearance?.uniforms);
    shader.uniforms.brocade={value:pattern};shader.uniforms.gateTurn=turn;
    if(airstream){
      shader.uniforms.airstream=airstream;
      shader.vertexShader='uniform vec4 airstream;\n'+shader.vertexShader;
      shader.fragmentShader='uniform vec4 airstream;\n'+shader.fragmentShader;
    }
    if(fold){
      shader.uniforms.capeFold=fold;
      shader.fragmentShader='uniform vec2 capeFold;\n'+shader.fragmentShader;
      shader.vertexShader='uniform vec2 capeFold;\n'+shader.vertexShader;
    }
    if(hemLift){
      shader.uniforms.hemLift=hemLift;
      shader.vertexShader='uniform float hemLift;\n'+shader.vertexShader;
    }
    shader.vertexShader='varying vec3 silkNormal;\n'+shader.vertexShader;
    shader.fragmentShader='varying vec3 silkNormal;\n'+shader.fragmentShader;
    shader.uniforms.crosswind=crosswind;shader.uniforms.capeClock=capeClock;
    shader.fragmentShader='uniform sampler2D brocade;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 clothUV=vec2((mod(vMapUv.x,.5)-.01)/.47,(vMapUv.y-.01)/.93);
      float thread=texture2D(brocade,clamp(clothUV,0.,1.)).a*step(vMapUv.y,.94);
      vec2 yarn=clothUV*vec2(442.,684.);
      vec2 visibleYarn=1.-smoothstep(vec2(.18),vec2(.48),fwidth(yarn));
      vec2 fibres=cos(yarn*6.283185)*visibleYarn;
      float textile=.06*fibres.x+.045*fibres.y+.065*fibres.x*fibres.y;
      float border=1.-smoothstep(.017,.023,min(min(clothUV.x,1.-clothUV.x),clothUV.y));
      vec3 crimson=diffuseColor.rgb*vec3(1.24,.73,.88)*(1.+textile-.31*border);
      diffuseColor.rgb=mix(crimson,vec3(.82,.39,.092)*(1.+textile),thread);
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(.65+textile,.34,thread);
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      metalnessFactor=.64*thread;`).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 folded=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition)));
      vec3 crest=normalize(silkNormal);
      crest*=dot(crest,folded)<0.?-1.:1.;
      vec3 clothFace=mix(folded,crest,smoothstep(.025,.16,1.-clothUV.y)*${airstream?'0.':fold?'(1.-max(capeFold.x,capeFold.y))':'1.'});
      normal=normalize(mix(normal,clothFace,.76));
    `).replace('#include <opaque_fragment>',`
      // Backlighting through the red fabric and a glancing reflection on
      // the fold crests follow the deformed surface on both sides.
      vec3 skyKey=normalize(mat3(viewMatrix)*vec3(.53,.62,-.74));
      float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float through=pow(max(0.,dot(-normal,skyKey)),2.);
      float sheen=grazing*grazing*smoothstep(-.58,.55,dot(normal,skyKey));
      float nap=smoothstep(-.35,.84,dot(normal,skyKey));
      outgoingLight*=mix(.76,1.07,nap)+.12*thread;
      outgoingLight+=diffuseColor.rgb*(.04+.39*through*through+.87*sheen);
      outgoingLight+=vec3(.24,.13,.042)*thread*(.52+nap);
      outgoingLight+=vec3(.27,.032,.023)*sheen*(1.-thread);
      ${airstream?`
      // At speed, the backlit edges stay luminous while light falls off
      // rapidly into the folds. Retain the metallic embroidery response.
      float silkLight=.26+.50*pow(max(0.,dot(normal,skyKey)),1.6)+.16*through+.42*grazing*grazing;
      float silkWeight=airstream.x*(1.-.79*thread);
      outgoingLight*=mix(1.,silkLight,silkWeight);
      outgoingLight+=vec3(.32,.023,.012)*pow(grazing,5.)*silkWeight;`:''}
      #include <opaque_fragment>
    `);
    shader.vertexShader=(clearance?'uniform vec3 staffStart,staffEnd,capeEscape;uniform float capeContact;\n':'')+'attribute vec2 clothCoord;uniform float crosswind,capeClock,gateTurn;\n'+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float tail=smoothstep(.13,1.32,length(position.xz-vec2(0.,-.07)));
      float turn=crosswind*(.11+.09*tail)*smoothstep(.0,.48,tail);
      mat2 twist=mat2(cos(turn),-sin(turn),sin(turn),cos(turn));
      objectNormal.xz=twist*objectNormal.xz;
      #ifdef USE_TANGENT
        objectTangent.xz=twist*objectTangent.xz;
      #endif
    `).replace('#include <morphtarget_vertex>',`
      #include <morphtarget_vertex>
      transformed.xz=vec2(0.,-.07)+twist*(transformed.xz-vec2(0.,-.07));
      transformed.y-=tail*tail*crosswind*(.39+.11*sin(1.72*capeClock-4.5*tail));
      float fly=1.-crosswind;
      float hem=clamp((position.x+.03)/1.82,0.,1.);
      float fan=sin(16.*position.y+5.4*position.x-.45*sin(capeClock*1.7));
      transformed.x+=fly*tail*(.48+.13*fan);
      transformed.y+=fly*tail*(-.32+.13*fan-.13*sin(6.4*hem));
      transformed.z+=fly*tail*(.15*fan+.055*sin(capeClock*2.14-6.*tail));
      float u=clothCoord.x,t=clothCoord.y;
      vec3 hanging=vec3(u*(.17+.20*t)+.09*t,
        1.223+.021*u*u-1.01*t+.035*t*cos(u*5.),
        -.069-.31*t-.10*sin(t*3.14159)+(.013+.032*t)*sin(u*8.+t*2.-.34*sin(capeClock)));
      // Smooth tangents of the hanging folds avoid triangular bands on the silk.
      float phase=8.*u+2.*t-.34*sin(capeClock);
      float slope=(.013+.032*t)*cos(phase);
      vec3 alongU=vec3(.17+.20*t,.042*u-.175*t*sin(5.*u),8.*slope);
      vec3 alongT=vec3(.20*u+.09+2.*gateTurn*t,-1.01+.035*cos(5.*u),
        -.31-.314159*cos(3.14159*t)+.032*sin(phase)+2.*slope);
      // Narrow secondary pleats start below the fastening and soften at the hem.
      float pleat=17.*u-3.*t+.52*sin(4.*t-capeClock);
      float depth=.0065*smoothstep(.02,.28,t)*(1.-.54*t);
      hanging.z+=depth*sin(pleat);
      alongU.z+=17.*depth*cos(pleat);
      // Keep the collar pinned while the hem settles behind the back.
      hanging.x+=gateTurn*t*t;
      ${hemLift?`
      float pulse=sin(16.*capeClock-6.*t+2.3*u);
      float lift=max(0.,hemLift+.12*abs(gateTurn))*t*t;
      hanging.x+=lift*.22*pulse;
      hanging.z-=lift*(1.14+.25*pulse);
      hanging.y+=lift*(.63+.17*cos(12.*capeClock-5.*t+u));`:''}
      ${fold?`
      // The loose hem curls back over the hip during shoulder contact.
      // Keep the collar and the two sides of the brocade continuous.
      float arc=t*3.65;
      vec3 tucked=vec3(u*(.17+.14*t)+.14*t,
        1.223+.021*u*u-.43*sin(arc*.77)-.09*t,
        -.069-.156*sin(arc)-.072*t+.021*sin(8.*u+arc));
      hanging=mix(hanging,tucked,capeFold.x*smoothstep(0.,.24,t));
      // On the belly, local -Z points up. Settle the cloth over the back,
      // allowing the hem to catch up later than the pinned shoulder seam.
      vec3 draped=vec3(u*(.17+.19*t)+.08*t,
        1.223+.021*u*u-1.04*t+.028*t*cos(u*5.),
        -.083-.094*sin(3.14*t)-.137*t*t+.018*sin(8.*u+3.*t));
      hanging=mix(hanging,draped,smoothstep(.08*t,1.,capeFold.y)*smoothstep(0.,.18,t));`:''}
      silkNormal=normalMatrix*normalize(cross(alongU,alongT));
      transformed=mix(transformed,hanging,crosswind*smoothstep(0.,.19,t));
      ${airstream?`
      // The cloth follows the relative wind rather than the inclination
      // of the shoulders. The lag grows toward the unsupported hem.
      float falling=airstream.y;
      // The upright ascent sends the hem below the collar. It trails out
      // behind the body as the shoulders roll forward into level flight.
      float rising=smoothstep(-.52,.17,airstream.w)*(1.-smoothstep(.27,.55,crosswind));
      float pitch=airstream.w+mix(.12,1.16,falling)-rising*(.81+.31*t);
      float wave=8.6*t-10.5*capeClock+1.8*u;
      float ripple=.085*sin(wave)+.038*sin(wave*1.71-u*4.1);
      float fold=(.042+.055*t)*sin(9.*u+2.8*t-.87*capeClock);
      float forward=1.56*t-.14*t*t+.05*t*cos(wave+u);
      float across=t*(.41+.36*airstream.z+.35*smoothstep(.45,.95,-airstream.w)+.21*sin(.79*capeClock-t*2.1));
      across+=rising*t*(.20+.09*cos(5.7*capeClock-4.*t));
      vec3 flowing=vec3(
        across+u*(.17+.27*t+.08*t*sin(2.82*capeClock-t))+.12*t*sin(wave*.67),
        1.223+forward*sin(pitch)+cos(pitch)*(ripple*t+fold),
        -.095-forward*cos(pitch)+sin(pitch)*(ripple*t+fold));
      float pull=mix(airstream.x,smoothstep(.0,.65,airstream.x),rising);
      transformed=mix(transformed,flowing,pull*smoothstep(.015,.19,t));` : ''}
      ${clearance?clearanceGLSL:''}

    `);
  };
}
