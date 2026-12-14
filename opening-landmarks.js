import * as T from 'three';
import {openingCloudColorGLSL} from './opening-cloud-color.js';

// Painted into the gate beam in its own perspective UVs, so orbit, zoom,
// occlusion by the kings and the gate's atmospheric fade all apply to the sign.
function gateInscription(){
  const c=document.createElement('canvas');c.width=512;c.height=144;
  const g=c.getContext('2d'),bg=g.createLinearGradient(0,0,0,144);
  bg.addColorStop(0,'#172126');bg.addColorStop(.55,'#283334');bg.addColorStop(1,'#172324');
  g.fillStyle=bg;g.fillRect(0,0,512,144);
  g.strokeStyle='#795538';g.lineWidth=10;g.strokeRect(5,5,502,134);
  g.strokeStyle='#ca9e59';g.lineWidth=3;g.strokeRect(13,13,486,118);
  g.strokeStyle='#957342';g.lineWidth=2;g.strokeRect(19,19,474,106);
  for(const x of [25,487])for(const y of [26,118]){
    g.fillStyle='#c8a462';g.beginPath();g.arc(x,y,3,0,Math.PI*2);g.fill();
  }
  g.textAlign='center';g.textBaseline='middle';
  g.font='bold 101px "Songti SC","STSong","Noto Serif CJK SC",serif';
  const gold=g.createLinearGradient(0,22,0,126);gold.addColorStop(0,'#ffe6a6');gold.addColorStop(.62,'#eab971');gold.addColorStop(1,'#ac793f');
  g.fillStyle=gold;g.shadowColor='#101214';g.shadowBlur=2;g.shadowOffsetY=3;
  Array.from('南天门').forEach((ch,i)=>g.fillText(ch,144+112*i,77));
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex;
}
export function createOpeningSky(camera){
  const material=new T.ShaderMaterial({
    uniforms:{cruise:{value:0},inscription:{value:gateInscription()},panorama:{value:null},backdrop:{value:null},cloudLayer:{value:null},portrait:{value:0},approach:{value:0},openingClouds:{value:false}},
    vertexShader:`varying vec3 skyDirection;
      void main(){
        skyDirection=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`uniform sampler2D panorama,backdrop,cloudLayer,inscription;
      uniform float portrait,approach,cruise;varying vec3 skyDirection;
      uniform bool openingClouds;
      ${openingCloudColorGLSL}
      const float PI=3.141592653589793;
      vec3 cloudSphere(vec3 direction){
        vec2 uv=vec2(atan(direction.x,-direction.z)/(2.*PI)+.5,asin(clamp(direction.y,-1.,1.))/PI+.5);
        // The longitude wraps from 1 to 0. Use the shorter derivative there
        // so a column of coarse mip levels cannot appear behind the hero.
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        dx.x-=round(dx.x);
        dy.x-=round(dy.x);
        vec3 color=textureGrad(panorama,uv,dx,dy).rgb;
        float seam=1.-smoothstep(0.,.055,min(uv.x,1.-uv.x));
        if(seam>0.)color=mix(color,textureGrad(panorama,vec2(1.-uv.x,uv.y),dx,dy).rgb,.5*seam);
        float pole=smoothstep(.974,1.,abs(direction.y));
        if(pole>0.){
          float cap=direction.y>0.?.965:.035;
          vec3 poleColor=(texture2D(panorama,vec2(.125,cap)).rgb+texture2D(panorama,vec2(.375,cap)).rgb+
            texture2D(panorama,vec2(.625,cap)).rgb+texture2D(panorama,vec2(.875,cap)).rgb)*.25;
          color=mix(color,poleColor,pole);
        }
        return color;
      }
      void main(){
        vec3 direction=normalize(skyDirection);
        vec3 color=cloudSphere(direction);
        if(openingClouds)color=openingCloudColor(color,.67);
        // The original cloud canyon occupies its own fixed direction on the sphere.
        // Fade its edges into the panorama when the camera turns away from it.
        if(direction.z<-.05){
          // Project the 16:9 environment through the opening camera's 55-degree lens.
          // Keep the plate fixed in world space so orbit reveals the surrounding panorama.
          float tilt=radians(5.6);
          float depth=dot(direction,vec3(0.,sin(tilt),-cos(tilt)));
          vec2 art=.5+vec2(direction.x/1.77577,dot(direction,vec3(0.,cos(tilt),sin(tilt))))/(max(.001,depth)*1.041134);
          art.x+=.035*portrait;
          vec2 border=min(art,1.-art);
          // Compress just the outer cloud banks into a wider field of view.
          // The extension then dissolves into the sphere, without reflecting
          // the bright cloud contours about a vertical or horizontal axis.
          vec2 d=art-.5;
          vec2 start=vec2(.35,.42),room=.5-start;
          vec2 over=max(abs(d)-start,vec2(0.));
          vec2 exterior=.5+sign(d)*(min(abs(d),start)+room*(1.-exp(-over/room)));
          float front=smoothstep(-.26,.035,border.x)*smoothstep(-.20,.015,border.y);
          if(front>0.){
            vec3 clouds=approach>0.?texture2D(cloudLayer,exterior).rgb:vec3(0.);
            vec3 palace=approach<1.?texture2D(backdrop,exterior).rgb:vec3(0.);
            if(openingClouds){
              // The gate is painted into this plate. Grade the cloud banks
              // around it and protect the stonework along the upper centre.
              float architecture=(1.-smoothstep(.22,.30,abs(art.x-.54)))
                *smoothstep(.65,.76,art.y)*(1.-smoothstep(.92,.98,art.y));
              palace=mix(openingCloudColor(palace,.67),palace,architecture);
            }
            vec2 signUV=(art-vec2(.544,.891))/vec2(.071,.021)+.5;
            if(all(greaterThanEqual(signUV,vec2(0.)))&&all(lessThanEqual(signUV,vec2(1.))))
              palace=texture2D(inscription,signUV).rgb;
            float gate=1.-approach;
            color=mix(color,mix(clouds,palace,gate),front);
          }
        }
        if(cruise>0.){
          vec3 upper=cloudSphere(normalize(vec3(-direction.z,1.52*direction.y+.13,.55*direction.x+.22)));
          float light=dot(upper,vec3(.2126,.7152,.0722));
          float horizon=exp(-abs(direction.y-.021)*8.);
          vec3 twilight=mix(vec3(.060,.105,.17),vec3(.008,.016,.033),smoothstep(.0,.45,direction.y));
          twilight+=vec3(.29,.48,.76)*horizon*(.58+.29*direction.x);
          twilight+=vec3(.11,.16,.21)*light*(.86+.36*direction.x);
          color=mix(color,twilight,cruise);
        }
        if(approach<=0.){
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
          return;
        }
        // Silvery break in the storm deck behind the right-hand crown.
        // Tie it to world space so the light stays put when orbiting.
        vec3 under=cloudSphere(normalize(vec3(-direction.z,direction.y*.76+.08,direction.x)));
        float luma=dot(mix(under,color,.42*approach),vec3(.2126,.7152,.0722));
        float gap=max(0.,dot(direction,normalize(vec3(.29,.58,-.84))));
        vec3 shade=mix(vec3(.046,.095,.159),vec3(.009,.021,.046),smoothstep(-.08,.90,direction.y));
        shade+=vec3(.13,.19,.25)*luma;
        // Keep the sky between the crowns deep blue. Only the edges of
        // the cloud break pick up the warmer light behind the guardians.
        shade+=vec3(.58,.75,1.)*(.018+.32*luma)*pow(gap,13.);
        shade+=vec3(1.,.83,.65)*(.034+1.13*luma*luma)*pow(gap,68.);
        float sunset=max(0.,dot(direction,normalize(vec3(-.13,.52,-1.))));
        shade+=vec3(1.,.49,.17)*pow(sunset,34.)*(.025+.83*luma*luma);
        // Backlight the cloud wall seen through the reverse angle during
        // freefall. Project the billows onto the dome in world space.
        if(direction.z>.04){
          float rear=smoothstep(.04,.62,direction.z);
          vec3 sky=cloudSphere(normalize(vec3(.68*direction.x+.2,.44*direction.y-.17,-1.)));
          float edge=dot(sky,vec3(.213,.715,.072));
          float shafts=pow(max(0.,dot(direction,normalize(vec3(.43,.17,1.)))),10.);
          float crown=pow(max(0.,dot(direction,normalize(vec3(-.28,.44,1.)))),6.);
          float rim=smoothstep(.45,.99,edge);
          vec3 bank=vec3(.006,.015,.023)+vec3(.09,.16,.23)*(.5*luma+.74*edge)
              +vec3(.85,1.07,1.36)*(.038+.52*edge+rim*.44)*(.72*shafts+.22*crown);
          bank*=vec3(.78,.89,.99)*(.72+.57*shafts);
          bank+=vec3(.35,.74,1.36)*pow(shafts,2.6)*(.24+.79*rim);
          shade=mix(shade,bank,rear);
        }
        color=mix(color,shade,approach);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,side:T.BackSide,depthWrite:false
  });
  const sky=new T.Mesh(new T.SphereGeometry(350,56,32),material);
  sky.name='Celestial Storm Backdrop';
  sky.renderOrder=-5;
  sky.frustumCulled=false;
  sky.visible=false;
  const loader=new T.TextureLoader();
  for(const [slot,file] of Object.entries({panorama:'storm-cloud-panorama.webp',backdrop:'heaven-gate-cloudscape.webp',cloudLayer:'storm-clouds.webp'})){
    const texture=loader.load('./assets/'+file,loaded=>{
      material.uniforms[slot].value=loaded;
      const {panorama,backdrop,cloudLayer}=material.uniforms;
      sky.visible=Boolean(panorama.value && backdrop.value && cloudLayer.value);
    },undefined,error=>console.warn('云海全景载入失败',file,error));
    texture.colorSpace=T.SRGBColorSpace;
    texture.anisotropy=4;
  }
  function resize(aspect){
    material.uniforms.portrait.value=1-T.MathUtils.smoothstep(aspect,.63,1.54);
  }
  function update(distance,cruise,intro){
    material.uniforms.openingClouds.value=!!intro;
    material.uniforms.cruise.value=cruise;
    material.uniforms.approach.value=T.MathUtils.smoothstep(distance,28,67)*(1-cruise);
    sky.position.copy(camera.position);
  }
  return {sky,resize,update,plate:material.uniforms.backdrop};
}

// Shared planes put diffuse contact on the cloud surface and a broken layer of
// cloud in front of the feet, using the same sprite texture as the opening mist.
export function createCloudFooting(texture,capacity,{shadowOpacity,mistOpacity}){
  const group=new T.Group();
  const pose=new T.Object3D();
  function layer(count,color,opacity,sample,renderOrder){
    const material=new T.ShaderMaterial({
      uniforms:{cloudMap:{value:texture},tint:{value:new T.Color(color)},opacity:{value:opacity}},
      vertexShader:`varying vec2 vUv;
        void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform sampler2D cloudMap;uniform vec3 tint;uniform float opacity;varying vec2 vUv;
        void main(){
          vec2 uv=2.*vUv-1.;
          float edge=1.-smoothstep(.06,1.,dot(uv,uv));
          float coverage=${sample};
          gl_FragColor=vec4(tint,opacity*edge*coverage);
          #include <colorspace_fragment>
        }`,transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false
    });
    const mesh=new T.InstancedMesh(new T.PlaneGeometry(),material,count);
    mesh.count=0;
    mesh.renderOrder=renderOrder;
    group.add(mesh);
    return mesh;
  }
  const shadows=layer(capacity,0x34415b,shadowOpacity,'.45+.55*texture2D(cloudMap,vUv).a',2.1);
  const mist=layer(capacity*3,0xbac6d5,mistOpacity,'texture2D(cloudMap,vUv).a',2.65);
  function resize(areas){
    let index=0;
    for(const {x,y,z,width,depth,rise} of areas){
      pose.position.set(x,y,z);
      pose.rotation.set(-Math.PI/2,0,.10);
      pose.scale.set(width,depth,1);
      pose.updateMatrix();
      shadows.setMatrixAt(index,pose.matrix);
      for(let i=0;i<3;i++){
        pose.position.set(x+(i-1)*width*.23,y+rise*(.24+.15*(i%2)),z+depth*(.28+.09*i));
        pose.rotation.set(-.18,0,(i-1)*.19);
        pose.scale.set(width*(.76+.10*i),rise*(.87+.16*i),1);
        pose.updateMatrix();
        mist.setMatrixAt(index*3+i,pose.matrix);
      }
      index++;
    }
    shadows.count=index;
    mist.count=index*3;
    for(const mesh of [shadows,mist]){
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
  }
  return {group,resize};
}
