import * as T from 'three';
import {openingCloudColorGLSL} from './opening-cloud-color.js';

// Cloud tops are a single curved mesh. Both their depth and their colour
// are authored in the opening lens, and stay in world space during an orbit.
export function makeOpeningCloudSurface(plate){
  const vertices=[],indices=[],cols=192,rows=80;
  for(let j=0;j<=rows;j++){
    const elevation=T.MathUtils.lerp(-Math.PI*.5,.20,j/rows);
    const y=Math.sin(elevation),h=Math.cos(elevation);
    for(let i=0;i<=cols;i++){
      const yaw=2*Math.PI*i/cols;
      const ray=new T.Vector3(h*Math.sin(yaw),y,-h*Math.cos(yaw));
      // A curved horizon keeps grazing views well conditioned. Beneath the
      // hero the cloud floor stays well below the camera's normal orbit.
      const radius=23+130*Math.exp(-Math.pow((elevation-.20)/.42,2));
      const swell=1+.041*Math.sin(ray.x*11+ray.z*8)*Math.cos(y*13-ray.x*5);
      vertices.push(...ray.multiplyScalar(radius*swell).toArray());
      if(i&&j){let a=j*(cols+1)+i;indices.push(a-cols-2,a-1,a,a-cols-2,a,a-cols-1)}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);g.computeBoundingSphere();
  const continuation=new T.TextureLoader().load('./assets/opening-cloud-bank.webp');
  continuation.colorSpace=T.SRGBColorSpace;
  continuation.wrapS=continuation.wrapT=T.RepeatWrapping;continuation.anisotropy=8;
  const uniforms={plate,continuation:{value:continuation},clock:{value:0},opacity:{value:1},openingClouds:{value:false}};
  const mat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`varying vec3 rest;uniform float clock;uniform sampler2D plate;
      void main(){
        rest=position;
        vec3 ray=normalize(rest);
        float d=dot(ray,vec3(0.,.09758,-.99523));
        vec2 uv=.5+vec2(ray.x/1.77577,dot(ray,vec3(0.,.99523,.09758)))/(1.041134*max(.01,d));
        vec3 sampleCol=texture2D(plate,clamp(uv,0.,1.)).rgb;
        vec2 border=min(uv,1.-uv);
        float weight=smoothstep(.0,.13,min(border.x,border.y))*step(.01,d);
        float relief=(dot(sampleCol,vec3(.21,.72,.07))-.26)*2.25*weight;
        vec3 p=rest-ray*relief;
        p.y+=.12*sin(.16*rest.x+.11*rest.z-.23*clock)+.055*sin(.19*rest.z+.16*clock);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`uniform sampler2D plate,continuation;uniform float opacity;
      varying vec3 rest;uniform bool openingClouds;
      ${openingCloudColorGLSL}
      // Continue the lower cloud bank around the sides and under the camera.
      // Three angular projections keep the texture scale finite at the poles.
      vec3 bank(vec2 p,vec2 origin){
        vec2 uv=origin+p*vec2(1.42,2.7);
        return texture2D(continuation,uv).rgb;
      }
      void main(){
        vec3 ray=normalize(rest);
        float depth=dot(ray,vec3(0.,.09758,-.99523));
        vec2 art=.5+vec2(ray.x/1.77577,dot(ray,vec3(0.,.99523,.09758)))/(max(depth,.01)*1.041134);
        // Away from the hero's starting view sample only the cloud bank of
        // the surrounding sky. Angular UVs avoid streaks at grazing angles.
        vec3 w=pow(abs(ray),vec3(5.));
        w/=max(.001,w.x+w.y+w.z);
        vec3 banks=w.x*bank(vec2(ray.z*.94,ray.y+.36),vec2(.38,.23))
                  +w.y*bank(vec2(ray.x*.92,ray.z*.89),vec2(.68,.24))
                  +w.z*bank(vec2(ray.x,ray.y*.91+.28),vec2(.27,.18));
        vec2 border=min(art,1.-art);
        float match=smoothstep(-.015,.12,border.x)*smoothstep(-.01,.14,art.y)*step(.01,depth);
        vec3 rgb=mix(banks,texture2D(plate,clamp(art,0.,1.)).rgb,match);
        if(openingClouds)rgb=openingCloudColor(rgb,.70);
        float coverage=opacity*(1.-smoothstep(.026,.165,ray.y));
        if(coverage<.002)discard;
        gl_FragColor=vec4(rgb,coverage);
        #include <colorspace_fragment>
      }`});
  const mesh=new T.Mesh(g,mat);mesh.name='开场连续云顶';mesh.renderOrder=-3;
  mesh.position.set(-.64,4.82,22.8);
  return {mesh,update(time,distance,intro){
    uniforms.openingClouds.value=!!intro;
    // Retain the distant rolling cloud field behind the traversable mist.
    // Increase its radius during launch so the camera never crosses the shell.
    const lift=T.MathUtils.smoothstep(distance,3,30);
    uniforms.clock.value=time;uniforms.opacity.value=1-T.MathUtils.smoothstep(distance,48,76);
    mesh.visible=!!plate.value&&uniforms.opacity.value>.001;
    mesh.scale.setScalar(1+1.8*lift);
    mesh.position.set(-.64,4.82+7.*lift,22.8+distance*(1.-.65*lift));
  }};
}
