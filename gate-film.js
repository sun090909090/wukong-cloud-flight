import * as T from 'three';

// Linear HDR downsampling. Keep the sharp source separate so large glints
// can scatter without blurring cloth, skin or the centre of the arc.
const downsample=`
  varying vec2 coord;
  uniform sampler2D source;
  uniform vec2 texel;
  uniform float threshold;
  vec3 tap(vec2 uv){
    vec3 c=texture2D(source,uv).rgb;
    if(any(isnan(c))||any(isinf(c)))return vec3(0.);
    float peak=max(c.r,max(c.g,c.b));
    // Keep the soft spill from moonlit mist separate from very hot sparks.
    float knee=smoothstep(.58,1.84,peak);
    return c*mix(1.,knee*min(1.,3.4/max(peak,.01)),threshold);
  }
  void main(){
    // Once the threshold has been applied, combine adjacent taps with
    // hardware linear filtering. Keep the exact tent at odd sizes too.
    if(threshold==0.){
      vec2 f=fract(coord/texel-.5);
      vec2 right=.25+.5*f;
      vec2 a=coord-texel*(f+.25*(1.-f)/(1.-right));
      vec2 b=coord+texel*(1.-f+.25*f/right);
      vec3 lo=mix(texture2D(source,a).rgb,texture2D(source,vec2(b.x,a.y)).rgb,right.x);
      vec3 hi=mix(texture2D(source,vec2(a.x,b.y)).rgb,texture2D(source,b).rgb,right.x);
      gl_FragColor=vec4(mix(lo,hi,right.y),1.);
      return;
    }
    // A tent filter prevents bright silhouettes printing a grid into the glow.
    vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
    vec3 sum=tap(coord)*4.;
    sum+=(tap(coord+dx)+tap(coord-dx)+tap(coord+dy)+tap(coord-dy))*2.;
    sum+=tap(coord+dx+dy)+tap(coord-dx-dy)+tap(coord+dx-dy)+tap(coord-dx+dy);
    gl_FragColor=vec4(sum*.0625,1.);
  }`;

const resolve=`
  uniform sampler2D source,nearGlow,farGlow,hazeGlow,depthMap;
  uniform vec2 px,nearFar;
  uniform mat4 prevClip;
  uniform float shutter,duel,glowPower;
  uniform vec4 shock;
  varying vec2 coord;
  float linearZ(float d){return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));}
  float luma(vec3 c){return dot(c,vec3(.213,.715,.072));}
  vec3 sampleEdge(vec2 uv){
    return texture2D(source,uv).rgb;
  }
  vec3 curve(vec3 c){
    // Non-zero slope at black retains detail in the unlit side of a face.
    return c*(2.48*c+.105)/(c*(2.32*c+.79)+.384);
  }
  vec3 film(vec3 c){
    c=clamp(c,vec3(0.),vec3(32.));
    float peak=max(.001,max(c.r,max(c.g,c.b)));
    vec3 rich=c*(curve(vec3(peak)).r/peak);
    // Preserve red fabric and only soften saturation on the brightest metal.
    return mix(rich,curve(c),.34+.48*smoothstep(.86,3.5,peak));
  }
  void main(){
    vec2 uv=coord;
    float z=texture2D(depthMap,uv).r;
    float dist=linearZ(z);
    vec3 base=sampleEdge(uv);
    vec3 col=base;
    if(dist<28.){
      vec3 n=sampleEdge(uv+vec2(0.,px.y)),s=sampleEdge(uv-vec2(0.,px.y));
      vec3 e=sampleEdge(uv+vec2(px.x,0.)),w=sampleEdge(uv-vec2(px.x,0.));
      float centre=luma(base);
      float detail=centre-luma(n+s+e+w)*.25;
      // Recover fine engravings. Limit contrast at silhouettes and hot highlights.
      float strength=.34*(1.-smoothstep(.09,.38,abs(detail)/(.08+centre)));
      col*=1.+strength*detail/(.04+centre)*(1.-smoothstep(10.,28.,dist));
    }
    // Reproject against the previous *camera*, without blending past frames.
    // Fast foreground silhouettes must not leave trails on the sky.
    vec2 move=vec2(0.);
    // Camera motion doesn't describe the rider travelling with the lens,
    // or clouds composited over the infinitely distant backdrop.
    float scenery=smoothstep(10.,22.,dist)*(1.-smoothstep(72.,145.,dist));
    if(scenery*shutter>0.){
      vec4 old=prevClip*vec4(uv*2.-1.,z*2.-1.,1.);
      move=(old.xy/max(old.w,.02)*.5+.5-uv)/px;
      float speed=length(move);
      move*=scenery*shutter*min(1.,6./max(1.,speed))*(1.-smoothstep(40.,100.,speed));
    }
    vec2 outward=uv-shock.xy;
    vec2 offset=outward*vec2(px.y/px.x,1.);
    float radius=length(offset);
    float pulse=shock.z*(1.-smoothstep(.01,.135,shock.w));
    move+=outward*px.y/px*32.*pulse*smoothstep(.07,.34,radius)*smoothstep(4.,11.,dist);
    // The cloud surface is closer than the sky stored in the depth buffer.
    float blur=scenery*smoothstep(18.,55.,dist)*(.16+.25*duel);
    if(dot(move,move)>.75||blur>.16){
      vec3 sum=col*2.0;
      float weight=2.;
      for(int i=0;i<6;i++){
        float k=float(i);
        float a=k*2.4;
        vec2 off=move*((k-2.5)*.20)+blur*vec2(cos(a),sin(a))*(1.2+.34*k);
        vec2 loc=uv+off*px;
        float tapDepth=linearZ(texture2D(depthMap,loc).r);
        float valid=1.-smoothstep(.035,.145,abs(tapDepth-dist)/max(dist,.1));
        sum+=sampleEdge(loc)*valid;
        weight+=valid;
      }
      col=sum/weight;
    }
    vec3 bloom=texture2D(nearGlow,uv).rgb*.19+texture2D(farGlow,uv).rgb*.17
              +texture2D(hazeGlow,uv).rgb*.15;
    col+=bloom*(glowPower+.64*pulse);
    if(pulse>.001){
      float halo=exp(-radius*5.);
      float glare=exp(-abs(offset.y)*93.-abs(offset.x)*4.);
      col+=pulse*vec3(1.,.78,.48)*(.67*halo+.44*glare);
    }
    float brightness=luma(col);
    col=mix(vec3(brightness),col,1.045);
    col*=mix(vec3(.94,.986,1.025),vec3(1.05,1.012,.99),smoothstep(.10,.78,brightness));
    vec2 screen=uv*2.-1.;
    col*=1.-.105*smoothstep(.24,1.87,dot(screen,screen));
    gl_FragColor=vec4(film(col+vec3(.005,.007,.010)),1.);
    #include <colorspace_fragment>
    // Sub-LSB dither keeps shallow gradients smooth on an 8-bit display.
    gl_FragColor.rgb+=(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5)/255.;
  }`;

// Uses the renderer's full-screen triangle/quad and depth texture. No history
// textures and no allocations as the player changes skills or camera angle.
export function createGateFilm(renderer,vertexShader,depth,common,type){
  function target(){
    return new T.WebGLRenderTarget(1,1,{type,depthBuffer:false});
  }
  const frame=target(),small=target(),medium=target(),broad=target(),wide=target(),haze=target();
  function pass(fragmentShader,uniforms){
    return new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,depthWrite:false,depthTest:false});
  }
  const filter=pass(downsample,{source:{value:null},texel:{value:new T.Vector2()},threshold:{value:0}});
  const final=pass(resolve,{
    source:{value:frame.texture},nearGlow:{value:medium.texture},farGlow:{value:broad.texture},hazeGlow:{value:haze.texture},
    depthMap:{value:depth},px:{value:new T.Vector2()},nearFar:common.nearFar,
    prevClip:{value:new T.Matrix4()},shutter:{value:0},duel:common.duel,glowPower:{value:0},
    shock:{value:new T.Vector4(0,0,0,1)}
  });
  const focus=new T.Vector3();
  const previous=new T.Matrix4();
  let last=-1;
  function reduce(input,output,bright,screen,quad,flat){
    output.setSize(Math.max(1,input.width>>1),Math.max(1,input.height>>1));
    filter.uniforms.texel.value.set(1/input.width,1/input.height);
    filter.uniforms.source.value=input.texture;
    filter.uniforms.threshold.value=bright;
    quad.material=filter;
    renderer.setRenderTarget(output);
    renderer.render(screen,flat);
  }
  return {
    begin(w,h){
      frame.setSize(w,h);
      renderer.setRenderTarget(frame);
    },
    finish(screen,quad,flat,output,camera,time,power,effects){
      reduce(frame,small,1,screen,quad,flat);
      reduce(small,medium,0,screen,quad,flat);
      reduce(medium,broad,0,screen,quad,flat);
      reduce(broad,wide,0,screen,quad,flat);
      reduce(wide,haze,0,screen,quad,flat);
      const u=final.uniforms;
      u.px.value.set(1/frame.width,1/frame.height);
      u.glowPower.value=power;
      const wave=effects?.wave;
      const flash=effects?.impactGlow;
      const centre=wave?.w<.135?wave:flash;
      const kick=centre===wave?1:Math.min(.44,(flash?.w||0)*.17);
      if(centre&&kick>.002){
        focus.copy(centre);if(centre===wave)focus.y+=.86;
        focus.project(camera);
        // The ground contact can be well below the frame in the giant
        // close-up. Avoid streaking his face away from an offscreen point.
        const visible=effects.sageWave?.w<1?1-T.MathUtils.smoothstep(Math.max(Math.abs(focus.x),Math.abs(focus.y)),1,1.4):1;
        u.shock.value.set(focus.x*.5+.5,focus.y*.5+.5,focus.z<1?kick*visible:0,centre===wave?wave.w:0);
      }else u.shock.value.z=0;
      const dt=time-last;
      u.shutter.value=dt>0&&dt<.08?Math.min(.50,.007/dt):0;
      u.prevClip.value.copy(previous).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
      previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      last=time;
      quad.material=final;
      renderer.setRenderTarget(output);
      renderer.render(screen,flat);
    }
  };
}
