import * as T from 'three';

// Tileable volume. Bake the octaves once, so the clouds can
// self-shadow without evaluating procedural noise for every march step.
function cloudVolume(){
  const n=64,field=new Float32Array(n**3);
  let seed=9307;
  const mix=T.MathUtils.lerp;
  for(let cells=4;cells<=n;cells*=2){
    const values=Float32Array.from({length:cells**3},()=>{
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      return seed/4294967296-.5;
    });
    const mask=cells-1;
    const at=(x,y,z)=>values[(x&mask)+cells*((y&mask)+cells*(z&mask))];
    const blend=t=>t*t*(3-2*t);
    const amp=.58*Math.pow(4/cells,.86);
    for(let i=0;i<field.length;i++){
      const a=(i%n)*cells/n,b=((i>>6)%n)*cells/n,c=(i>>12)*cells/n;
      const x=a|0,y=b|0,z=c|0,u=blend(a-x),v=blend(b-y),w=blend(c-z);
      field[i]+=amp*mix(
        mix(mix(at(x,y,z),at(x+1,y,z),u),mix(at(x,y+1,z),at(x+1,y+1,z),u),v),
        mix(mix(at(x,y,z+1),at(x+1,y,z+1),u),mix(at(x,y+1,z+1),at(x+1,y+1,z+1),u),v),w);
    }
  }
  const voxels=Uint8Array.from(field,x=>Math.round(255*T.MathUtils.clamp(.5+x,0,1)));
  const volume=new T.Data3DTexture(voxels,n,n,n);
  volume.format=T.RedFormat;
  volume.wrapS=volume.wrapT=volume.wrapR=T.RepeatWrapping;
  volume.minFilter=volume.magFilter=T.LinearFilter;
  volume.needsUpdate=true;
  return volume;
}

export function createCloudBreak(root,renderer){
  const uniforms={vapor:{value:cloudVolume()},clock:{value:0},frame:{value:1},wide:{value:0},push:{value:0},opening:{value:0},seconds:{value:0},reveal:{value:0}};
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  const pass=new T.Scene(),camera=new T.Camera(),size=new T.Vector2();
  const mat=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,blending:T.NoBlending,
    vertexShader:`
      varying vec2 screen;
      void main(){
        screen=position.xy;
        gl_Position=vec4(position.xy*2.,0.,1.);
      }`,
    fragmentShader:`
      precision highp sampler3D;
      uniform sampler3D vapor;
      uniform float clock,frame,wide,push,opening,seconds,reveal;
      varying vec2 screen;
      void main(){
        vec2 p=screen*vec2(frame,1.);
        // Keep the low deck intact. Loose banks slip past the crown and
        // shoulders at different depths, carrying a little of the backlight.
        float pull=wide*(1.-push);
        float x=abs(p.x);
        float rim=-.401+.109*(1.-smoothstep(3.6,7.2,seconds))-.29*(1.-opening)+.038*smoothstep(.24,.89,x);
        // The left bank rolls back just as the lower end clears the mist.
        rim-=.122*smoothstep(.23,.72,-p.x)*smoothstep(13.46,13.96,seconds)*(1.-smoothstep(15.,15.73,seconds));
        float emerge=smoothstep(1.58,2.52,clock);
        float veil=0.23*opening*(1.-smoothstep(2.15,2.92,clock));
        float blow=smoothstep(4.48,5.22,clock);
        if(p.y>rim+.16 && veil+blow<.001)discard;
        float u=seconds*.44;
        float edge=.07+.54*emerge;
        float flank=smoothstep(edge-.13,edge+.35,x);
        float curl=exp(-8.*abs(x-edge))*(1.-smoothstep(2.22,2.92,clock));
        float drift=sign(p.x)*smoothstep(0.,.25,x)*.24*emerge;
        float tr=1.;
        vec3 sum=vec3(0.);
        float light=exp(-3.5*x*x)*( .28+.72*smoothstep(1.48,2.17,clock));
        float core=exp(-length((p-vec2(0.,-.25))*vec2(7.,9.)));
        float reflectedGlow=reveal*exp(-2.8*x*x-5.6*abs(p.y-rim));
        vec3 goldLight=vec3(1.,.55,.14)*reflectedGlow;
        for(int i=0;i<12;i++){
          float z=(float(i)+.5)/12.;
          vec3 q=vec3(p*vec2(.87,1.54),z*.65)+vec3(-.008*seconds,0.,.005*seconds);
          float n=texture(vapor,q).r-.5;
          n+=.26*(texture(vapor,q*4.7+vec3(0.,.12,.2)).r-.5);
          float d=rim-p.y+n*.32-.4*(z-.55)*(z-.55);
          float opacity=smoothstep(-.064,.091,d)*.60;
          // The foreground bank is cooler and more opaque. Farther back
          // fine strands are drawn upwards in the wake of the armour.
          vec3 w=vec3((p.x-drift*z)*.73,p.y*.88-.11*u-.11*curl,z*.52+.05*u);
          float billow=texture(vapor,w+vec3(.39,.24,.31)).r-.5;
          float fine=texture(vapor,w*3.8+vec3(.02*u,-.12*u,.53)).r-.5;
          float wisps=billow+.27*fine;
          float boundary=-.30-.085*emerge+.10*flank+.09*curl+.46*wisps+.12*p.x;
          float soft=smoothstep(-.29,.25,boundary-p.y)*veil;
          float contact=exp(-6.*abs(p.y+.25))*smoothstep(-.18,.18,wisps+.04);
          float puff=soft*(.135+.15*flank)+contact*(.17*veil+.078*blow);
          float shadow=texture(vapor,q+vec3(-.03,.068,.063)).r-.5;
          float lit=smoothstep(-.11,.2,n-shadow+.035);
          float thin=exp(-5.*max(d,0.));
          // Cool, softly lit cloud mass. Gold only scatters near the caster
          // and in the thin edges through which the apparition shines.
          float diffuse=lit*(.39+.61*thin);
          vec3 color=mix(vec3(.266,.274,.347),vec3(.515,.541,.625),diffuse);
          color+=vec3(.018,.022,.03)*pull*diffuse;
          float nearGlow=exp(-6.8*x*x);
          color+=vec3(.31,.116,.038)*nearGlow*(light*thin*(.12+.39*lit)+.46*core);
          color+=goldLight*thin*(.10+.32*lit);
          vec3 fog=mix(vec3(.23,.244,.305),vec3(.426,.460,.546),
                       smoothstep(-.21,.23,wisps+(.24*p.x+.07*p.y)));
          fog+=vec3(.35,.127,.046)*nearGlow*(.37*core+.06*light*emerge+.23*blow);
          fog+=goldLight*.19;
          color=mix(color,fog,puff/(opacity+puff+.0001));
          opacity=1.-(1.-opacity)*(1.-puff);
          // Scale optical depth to the wider steps in this pass.
          opacity=1.-pow(1.-opacity,1.5);
          sum+=tr*opacity*color;
          tr*=1.-opacity;
          if(tr<.002)break;
        }
        float alpha=1.-tr;
        if(alpha<.003)discard;
        gl_FragColor=vec4(sum,alpha);
      }`
  });
  const geometry=new T.PlaneGeometry(1,1);
  const quad=new T.Mesh(geometry,mat);
  quad.frustumCulled=false;pass.add(quad);
  const resolve=new T.ShaderMaterial({
    uniforms:{cloud:{value:target.texture}},
    transparent:true,depthWrite:true,
    vertexShader:`
      varying vec2 coords;
      void main(){coords=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      uniform sampler2D cloud;
      varying vec2 coords;
      void main(){
        vec4 haze=texture2D(cloud,coords);
        if(haze.a<.008)discard;
        gl_FragColor=vec4(haze.rgb/haze.a,haze.a);
        #include <colorspace_fragment>
      }
    `
  });
  const sheet=new T.Mesh(geometry,resolve);
  sheet.name='法天象地·破云';sheet.visible=false;sheet.renderOrder=6;root.add(sheet);
  // The expensive ray march only runs on drawn frames. The projected
  // plane still uses the main scene depth to clip against hands and staff.
  function render(){
    if(!sheet.visible||!root.visible)return;
    renderer.getDrawingBufferSize(size);
    const scale=Math.min(.44,Math.sqrt(230000/(size.x*size.y)));
    target.setSize(Math.max(1,Math.round(size.x*scale)),Math.max(1,Math.round(size.y*scale)));
    const previous=renderer.getRenderTarget(),autoClear=renderer.autoClear;
    renderer.setRenderTarget(target);
    const color=renderer.getClearColor(clearColor),alpha=renderer.getClearAlpha();
    renderer.setClearColor(0,0);
    renderer.autoClear=true;
    renderer.render(pass,camera);
    renderer.autoClear=autoClear;
    renderer.setClearColor(color,alpha);
    renderer.setRenderTarget(previous);
  }
  const clearColor=new T.Color();
  function place(cam,t,aspect,depth,span,wide,push,opening,seconds,reveal=0){
    uniforms.opening.value=opening;uniforms.seconds.value=seconds;
    uniforms.reveal.value=reveal;
    sheet.visible=true;
    uniforms.clock.value=t;uniforms.frame.value=aspect;
    uniforms.wide.value=wide;uniforms.push.value=push;
    // Behind the foreground caster, in front of the giant. Keep depth testing
    // so that the hands and staff can actually cross through the near edge.
    sheet.quaternion.copy(cam.quaternion);
    sheet.position.set(0,0,-depth*1.23).applyQuaternion(cam.quaternion).add(cam.position);
    sheet.scale.set(span*aspect*1.23,span*1.23,1);
  }
  return {place,render,hide(){sheet.visible=false}};
}
