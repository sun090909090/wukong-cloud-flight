import * as T from 'three';
import {createEffects} from './combat/arena.js';
import {encounterDistance} from './heaven-gate.js';

const strikeStart=.17,strikeEnd=.35,swingDuration=.59;
const startDepth=-38,rockSpeed=20;
const mix=T.MathUtils.lerp;

export function createFlightCombat(scene,routeHeight) {
  const effects=createEffects(scene);
  const rockGeometry=new T.IcosahedronGeometry(1,1);
  const positions=rockGeometry.attributes.position;
  const point=new T.Vector3();
  for(let i=0;i<positions.count;i++){
    point.fromBufferAttribute(positions,i);
    point.multiplyScalar(.94+.12*Math.sin(point.x*17+point.y*11+point.z*13));
    positions.setXYZ(i,point.x,point.y*.91,point.z*.88);
  }
  rockGeometry.computeVertexNormals();
  const stone=new T.MeshStandardMaterial({color:0x282832,roughness:.69,metalness:.34,flatShading:true});
  stone.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 rockLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nrockLocal=position;');
    shader.fragmentShader='varying vec3 rockLocal;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 p=rockLocal;
      float fault=sin(11.*p.y+3.*p.z+2.5*sin(6.*p.x+2.*p.y))+sin(12.*p.x+5.*p.z)+.22*cos(32.*p.z-20.*p.x);
      float lava=exp(-abs(fault)*9.)*smoothstep(-.35,.84,sin(4.*p.z+1.2*p.x));
      float rim=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
      outgoingLight+=vec3(4.,.86,.08)*lava+vec3(.92,.24,.064)*rim;
      #include <opaque_fragment>`);
  };
  const makeRock=()=>{
    const mesh=new T.Mesh(rockGeometry,stone);
    mesh.visible=false;scene.add(mesh);
    return mesh;
  };
  const rocks=Array.from({length:4},()=>({mesh:makeRock(),previous:new T.Vector3()}));
  const fragments=Array.from({length:32},()=>({mesh:makeRock(),life:0,velocity:new T.Vector3()}));
  const previousTip=new T.Vector3(),previousHeel=new T.Vector3(),previousBody=new T.Vector3();
  const end=new T.Vector3(),base=new T.Vector3(),center=new T.Vector3(),bodyAt=new T.Vector3(),nearest=new T.Vector3();
  const segment=new T.Line3(base,end);
  let time=null,previousTime=null,hasSample=false,wave=0,nextRock=20;

  function spawn(body) {
    const rock=rocks.find(rock=>!rock.mesh.visible);
    if(!rock)return;
    const angle=wave*2.39;
    rock.targetX=body.x+(wave?Math.sin(angle)*.62:0);
    // Aim for the height of the route at interception. Lock the target
    // on spawn, so steering still evades the incoming rock.
    rock.targetY=body.y+routeHeight(nextRock+15)-routeHeight(nextRock)+(wave?Math.cos(angle)*.47:0);
    rock.offsetX=(Math.cos(angle)>=0?1:-1)*(2.7+wave%3);
    rock.offsetY=1.3+Math.sin(angle)*1.2;
    rock.radius=1.02+(wave%3)*.09;
    rock.mesh.scale.setScalar(rock.radius);
    rock.mesh.rotation.set(angle,angle*.79,angle*.44);
    rock.mesh.position.set(rock.targetX+rock.offsetX,rock.targetY+rock.offsetY,startDepth);
    rock.previous.copy(rock.mesh.position);
    rock.mesh.visible=true;
    rock.warned=false;
    nextRock+=29.4;
    wave++;
  }

  function breakRock(rock) {
    effects.impact(center);
    for(let i=0;i<11;i++){
      const piece=fragments.find(piece=>!piece.life);
      if(!piece)break;
      const angle=i*2.39;
      const spread=rock.radius*(.28+i%3*.17);
      piece.mesh.position.copy(center);
      piece.mesh.position.x+=Math.cos(angle)*spread;
      piece.mesh.position.y+=Math.sin(angle)*spread;
      piece.mesh.position.z+=(i%4-1.5)*.22;
      piece.mesh.scale.setScalar(rock.radius*(.15+i%4*.040));
      piece.mesh.rotation.set(i,i*.9,i*.56);
      piece.mesh.visible=true;
      piece.life=.45+i%5*.083;
      piece.velocity.set(Math.cos(angle)*(4+i%4),Math.sin(angle)*(4+i%3)+1.2,6+i%5*2);
    }
  }

  return {
    contact:center,
    get swingTime(){return time;},
    attack(){
      if(time!==null)return false;
      time=0;
      return true;
    },
    advance(dt){
      previousTime=time;
      if(time!==null)time=Math.min(time+dt,swingDuration);
    },
    reset(){
      time=previousTime=null;hasSample=false;wave=0;nextRock=20;
      for(const rock of rocks)rock.mesh.visible=false;
      for(const piece of fragments){piece.life=0;piece.mesh.visible=false;}
      effects.reset();
    },
    step(dt,distance,body,tip,heel) {
      const result={crushed:0,hits:0,warning:false};
      if(!hasSample){previousTip.copy(tip);previousHeel.copy(heel);previousBody.copy(body);hasSample=true;}
      if(distance>=nextRock&&distance<encounterDistance)spawn(body);
      const slices=Math.max(1,Math.ceil(dt*180));
      for(const rock of rocks){
        const {mesh,radius}=rock;
        if(!mesh.visible)continue;
        rock.previous.copy(mesh.position);
        mesh.position.z+=dt*rockSpeed;
        const approach=1-T.MathUtils.smoothstep(mesh.position.z,startDepth,-4);
        mesh.position.x=rock.targetX+rock.offsetX*approach;
        mesh.position.y=rock.targetY+rock.offsetY*approach;
        mesh.rotation.x+=dt*.88;mesh.rotation.y+=dt*1.17;
        if(!rock.warned&&mesh.position.z>body.z-10){
          rock.warned=true;
          result.warning ||= Math.hypot(body.x-mesh.position.x,body.y-mesh.position.y)<3;
        }
        if(mesh.position.z>body.z+4){mesh.visible=false;continue;}
        if(mesh.position.z<body.z-6)continue;
        for(let i=0;i<=slices;i++){
          const sample=i/slices;
          center.lerpVectors(rock.previous,mesh.position,sample);
          if(time!==null){
            const swing=mix(previousTime,time,sample);
            if(swing>=strikeStart&&swing<=strikeEnd){
              base.lerpVectors(previousHeel,heel,sample);
              end.lerpVectors(previousTip,tip,sample);
              segment.closestPointToPoint(center,true,nearest);
              if(nearest.distanceToSquared(center)<(radius+.24)**2){
                breakRock(rock);mesh.visible=false;result.crushed++;break;
              }
            }
          }
          bodyAt.lerpVectors(previousBody,body,sample);
          if(center.distanceToSquared(bodyAt)<(radius+.65)**2){
            mesh.visible=false;result.hits++;break;
          }
        }
      }
      for(const piece of fragments){
        if(!piece.life)continue;
        piece.life=Math.max(0,piece.life-dt);
        piece.mesh.visible=piece.life>0;
        piece.velocity.y-=dt*8;
        piece.mesh.position.addScaledVector(piece.velocity,dt);
        piece.mesh.rotation.x+=dt*5;piece.mesh.rotation.z-=dt*4;
        piece.mesh.scale.multiplyScalar(Math.exp(-dt*1.5));
      }
      effects.step(dt,time!==null&&time>=strikeStart&&time<=strikeEnd,tip,heel,.22);
      previousTip.copy(tip);previousHeel.copy(heel);previousBody.copy(body);
      if(time===swingDuration)time=null;
      return result;
    }
  };
}
