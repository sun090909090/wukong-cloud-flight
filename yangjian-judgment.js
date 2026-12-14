import * as T from 'three';

const {smoothstep:ease,clamp}=T.MathUtils;

// The ground warning, beam tip and contact sweep all use this same fixed ray.
export function judgmentFront(move,time){
  const [start,end]=move.active;
  return move.reach*clamp((time-start)/(end-start),0,1);
}

export function judgmentCrosses(g,move,before,hero){
  const x=hero.x-g.anchor.position.x,z=hero.z-g.anchor.position.z;
  const along=x*g.aimX+z*g.aimZ;
  return Math.abs(x*g.aimZ-z*g.aimX)<=move.halfWidth &&
    along>=judgmentFront(move,before) && along<=judgmentFront(move,g.lunge);
}

export function createJudgment(layer,depth,emission){
  const root=new T.Group(),plane=new T.PlaneGeometry(2,2);
  root.name='天眼·破界';root.visible=false;layer.add(root);
  const clock={value:0},charge={value:0},front={value:0},power={value:0};
  function panel(name,fragment){
    const mesh=new T.Mesh(plane,new T.ShaderMaterial({
      uniforms:{...depth,clock,charge,front,power},side:T.DoubleSide,
      // The beam crosses both the iris and the lane. Keep the brightest
      // stroke there, with depth in alpha for the cloud compositor.
      transparent:true,forceSinglePass:true,depthWrite:false,depthTest:false,
      blending:T.CustomBlending,blendEquation:T.MaxEquation,
      blendSrc:T.OneFactor,blendDst:T.OneFactor,
      blendEquationAlpha:T.AddEquation,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor,
      vertexShader:`
        varying vec2 p;
        varying float eyeDepth;
        void main(){
          p=uv*2.-1.;
          vec4 v=modelViewMatrix*vec4(position,1.);
          eyeDepth=-v.z;
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader:`
        ${emission}
        varying vec2 p;
        uniform float clock,charge,front,power;
        const vec3 fire=vec3(1.,.24,.034),gold=vec3(1.,.63,.20),white=vec3(1.,.94,.67);
        float stroke(float d,float k){return exp(-abs(d)*k);}
        void main(){${fragment}}`
    }));
    mesh.name=name;root.add(mesh);return mesh;
  }

  const halo=panel('天眼法相',`
    float r=length(p),a=atan(p.y,p.x);
    float arc=a+clock*.43;
    float ticks=pow(max(0.,cos(arc*48.)),6.);
    float rays=pow(max(0.,cos(arc*12.)),24.);
    float rim=stroke(r-.62,130.)+.52*stroke(r-.68,170.);
    float dial=ticks*smoothstep(.65,.69,r)*(1.-smoothstep(.72,.76+.14*rays,r));
    float petals=stroke(r-.49-.07*cos(8.*a-clock*2.),104.);
    vec3 glow=gold*(rim+.85*dial+.45*petals)+fire*(.45*stroke(r-.64,12.)+rays*stroke(r-.67,9.));
    // The lids unfold around a narrow vertical pupil as the charge builds.
    vec2 q=abs(p);
    float lid=abs(q.y-(.06+.18*charge)*(1.-pow(q.x/.56,2.)));
    float iris=length(p*vec2(1.,1.4-.4*charge));
    float pupil=length(p*vec2(3.4,1.));
    float edge=stroke(lid,88.)*(1.-smoothstep(.53,.59,q.x));
    float ring=stroke(iris-.184,93.)+stroke(iris-.153,75.)*.56;
    float veins=(.6+.4*sin(36.*a+sin(a*17.)*3.))*stroke(iris-.13,15.);
    glow+=white*(1.68*edge+ring*charge)+fire*(stroke(lid,19.)+veins*charge);
    glow+=gold*stroke(pupil-.106,86.)*charge;
    glow+=white*power*2.6*exp(-r*r*28.)+gold*stroke(p.y,76.)*stroke(r,3.)*charge;
    emit(glow*1.55*(1.-smoothstep(.88,1.,r))*smoothstep(0.,.32,clock)*(1.-smoothstep(1.70,2.18,clock)));
  `);
  const lane=panel('破界·锁定云路',`
    float x=abs(p.x)*1.16,u=.5-.5*p.y;
    float band=1.-smoothstep(.97,1.,x);
    float edge=stroke(x-1.,43.);
    float chevron=stroke(fract(7.*u+.31*x-clock*1.6)-.5,21.);
    float warning=(1.-smoothstep(.0,.035,front-u))*smoothstep(.0,.19,clock);
    float tip=stroke(u-front,52.)*power;
    float trail=step(u,front)*stroke(x,.9)*stroke(u-front,4.)*step(.001,front);
    vec3 mark=(fire*(.18+.26*charge+1.22*chevron)*band+gold*edge*2.1)*warning;
    vec3 flash=(white*tip*2.6+gold*trail*(.59+stroke(x,13.)*2.))*band;
    emit((mark+flash)*(1.-smoothstep(1.68,2.18,clock)));
  `);
  const ray=panel('破界·天光',`
    float x=abs(p.x),y=p.y;
    float strands=stroke(x-.34-.084*sin(y*21.-clock*41.),36.);
    float flare=stroke(x,4.5)+.4*strands;
    float core=stroke(x,10.)*3.4;
    emit((white*core+fire*flare*2.5+gold*.31*stroke(x,2.))*power*(1.-smoothstep(.75,1.,x))*(1.-smoothstep(.95,1.,abs(y))));
  `);
  const axis=new T.Vector3(),side=new T.Vector3(),normal=new T.Vector3(),basis=new T.Matrix4();
  function draw(g,camera,move){
    const t=clock.value=g.lunge,[start,end]=move.active;
    root.visible=t>0&&t<end+.50;
    if(!root.visible)return;
    charge.value=ease(t,.17,start);
    power.value=ease(t,start-.06,start)*(1-ease(t,end,end+.14));
    const distance=judgmentFront(move,t),p=g.anchor.position;
    front.value=distance/move.reach;
    lane.position.set(p.x+g.aimX*move.reach*.5,p.y+.38,p.z+g.aimZ*move.reach*.5);
    lane.rotation.set(-Math.PI/2,Math.atan2(g.aimX,g.aimZ),0,'YXZ');
    lane.scale.set(move.halfWidth*1.16,move.reach*.5,1);
    halo.position.set(p.x,p.y+2.85+.68*charge.value,p.z);
    halo.quaternion.copy(camera.quaternion);
    halo.scale.setScalar(.56+1.03*ease(t,.05,.88));
    ray.visible=power.value>0;
    if(!ray.visible)return;
    const tip=g.impact.set(p.x+g.aimX*distance,p.y+.38,p.z+g.aimZ*distance);
    ray.position.lerpVectors(tip,halo.position,.5);
    axis.subVectors(tip,halo.position);
    ray.scale.set(.73,axis.length()*.5,1);
    axis.normalize();
    normal.subVectors(camera.position,ray.position).projectOnPlane(axis).normalize();
    side.crossVectors(axis,normal);
    ray.quaternion.setFromRotationMatrix(basis.makeBasis(side,axis,normal));
  }
  return {root,draw};
}
