import * as T from 'three';

// The capsule is expressed in cape coordinates after the wrists have been solved.
export function capeClearance(cape,tip,heel){
  const start={value:new T.Vector3()},end={value:new T.Vector3()};
  const direction=new T.Vector3(),sample=new T.Vector3(),delta=new T.Vector3();
  const escape={value:new T.Vector3(0,0,-1)},contact={value:0};
  const smooth=T.MathUtils.smoothstep;
  const section=new T.Vector3();
  let side=1;
  // Sample the fixed shoulder seam where cloth displacement would pull it off its fasteners.
  const collar=[];
  for(const y of [1.15,1.21,1.26]){
    for(const x of [-.20,-.10,0,.10,.20]){
      for(const z of [-.19,-.10])collar.push(new T.Vector3(x,y,z));
    }
  }
  function sampleShaft(){
    cape.worldToLocal(tip.getWorldPosition(start.value));
    cape.worldToLocal(heel.getWorldPosition(end.value));
  }
  return {
    uniforms:{staffStart:start,staffEnd:end,capeEscape:escape,capeContact:contact},
    advanceRear(weapon){
      sampleShaft();
      const length=direction.subVectors(start.value,end.value).length();
      direction.divideScalar(length);
      let step=0;
      for(const point of collar){
        delta.subVectors(point,end.value);
        const along=delta.dot(direction);
        if(along<-.09||along>.40)continue;
        sample.copy(delta).addScaledVector(direction,-along);
        const lateral=sample.length();
        if(lateral>=.103)continue;
        const fade=1-T.MathUtils.smoothstep(lateral,.055,.103);
        step=Math.max(step,Math.max(0,along+.076)*fade);
      }
      // Slide the short end past the seam without changing the wrist or strike direction.
      weapon.position.y-=Math.min(.29,step);
    },
    update(time=0,turn=0,lift=0,fold=0,prone=0){
      sampleShaft();
      direction.subVectors(end.value,start.value);
      const length=direction.length();
      if(length<.001){contact.value=0;return}
      direction.divideScalar(length);
      // Bend perpendicular to the shaft. For a staff almost parallel to
      // the cape's depth axis, the cloth can yield vertically instead.
      section.set(0,0,-1).addScaledVector(direction,direction.z);
      if(section.lengthSq()<.12)section.set(0,-1,0).addScaledVector(direction,direction.y);
      section.normalize();
      let closest=Infinity,backCost=0,frontCost=0;
      // Sample the hanging silhouette to choose which side needs less cloth
      // movement. The GPU applies that single choice to every render vertex.
      const hem=Math.max(0,lift+.12*Math.abs(turn));
      for(let row=0;row<=10;row++){
        const t=.035+row*.094,arc=t*3.65,span=t*t;
        const tuck=fold*smooth(t,0,.24),down=smooth(prone,.08*t,1)*smooth(t,0,.18);
        for(let col=0;col<=8;col++){
          const u=-1+col*.25,pulse=Math.sin(16*time-6*t+2.3*u);
          sample.set(
            u*(.17+.20*t)+.09*t+turn*span+.22*hem*span*pulse,
            1.223+.021*u*u-1.01*t+.035*t*Math.cos(5*u)+hem*span*(.63+.17*Math.cos(12*time-5*t+u)),
            -.069-.31*t-.10*Math.sin(Math.PI*t)+(.013+.032*t)*Math.sin(8*u+2*t-.34*Math.sin(time))-
              hem*span*(1.14+.25*pulse));
          if(tuck)sample.lerp(delta.set(u*(.17+.14*t)+.14*t,
            1.223+.021*u*u-.43*Math.sin(.77*arc)-.09*t,
            -.069-.156*Math.sin(arc)-.072*t+.021*Math.sin(8*u+arc)),tuck);
          if(down)sample.lerp(delta.set(u*(.17+.19*t)+.08*t,1.223+.021*u*u-1.04*t+.028*t*Math.cos(5*u),
            -.083-.094*Math.sin(Math.PI*t)-.137*span+.018*Math.sin(8*u+3*t)),down);
          delta.subVectors(sample,start.value);
          delta.addScaledVector(direction,-T.MathUtils.clamp(delta.dot(direction),0,length));
          const dist=delta.length(),depth=delta.dot(section);
          const across=Math.sqrt(Math.max(0,dist*dist-depth*depth));
          const influence=1-smooth(across,.06,.14);
          const reach=Math.sqrt(Math.max(0,.14**2-across**2));
          backCost+=influence*Math.max(0,reach-depth)**2;
          frontCost+=influence*Math.max(0,reach+depth)**2;
          closest=Math.min(closest,dist);
        }
      }
      // Resist flipping the fold when both sides are nearly equivalent.
      if(closest>.072||frontCost<.56*backCost||backCost<.56*frontCost)
        side=frontCost<backCost?-1:1;
      escape.value.copy(section).multiplyScalar(side);
      contact.value=1-smooth(closest,.115,.196);
    }
  };
}

export const clearanceGLSL=`
if(capeContact>.001){
  vec3 shaft=staffEnd-staffStart;
  float shaftLength2=max(dot(shaft,shaft),.00001);
  float along=clamp(dot(transformed-staffStart,shaft)/shaftLength2,0.,1.);
  vec3 offset=transformed-(staffStart+shaft*along);
  float depth=dot(offset,capeEscape);
  float across2=max(0.,dot(offset,offset)-depth*depth);
  float across=sqrt(across2);
  // Bend a band wider than the metal. Adjacent triangles stay on the
  // same side of the rod and the fabric stays opaque all the way across.
  float radius=.14;
  float feather=1.-smoothstep(.065,radius,across);
  float wrap=sqrt(max(0.,radius*radius-across2));
  transformed+=capeEscape*max(0.,wrap-depth)*feather*capeContact;
}
`;
