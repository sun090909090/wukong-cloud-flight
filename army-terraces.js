import * as T from 'three';

const mapWidth=512,mapDepth=320,worldWidth=320,worldDepth=160,nearEdge=-12;
const pixels=new Uint8Array(mapWidth*mapDepth*4);
export const shelfMap=new T.DataTexture(pixels,mapWidth,mapDepth);
shelfMap.minFilter=shelfMap.magFilter=T.LinearFilter;
shelfMap.needsUpdate=true;

export const sampleShelfGLSL=`
  vec3 shelfAt(float x,float along){
    vec2 uv=vec2(x/320.+.5,(along+12.)/160.);
    if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec3(0.);
    vec3 terrain=texture2D(armyShelves,uv).rgb;
    return vec3(terrain.r*64.-16.,terrain.g,terrain.b);
  }`;

function cloudHeight(x,depth,advance,width){
  const wing=T.MathUtils.smoothstep(Math.abs(x)/width,8,35);
  const drift=Math.sin(x/width*.137+depth*.13)*.52+Math.sin(x/width*.29-depth*.15)*.25;
  return 4.35+16.9*advance+3.5*advance*advance+wing*(1.3+drift*.42)+drift*.46;
}

export function buildArmyGround(aspect,settings){
  const fit=Math.min(1,aspect/1.78)*settings.armyWidth;
  const startDepth=29;
  const depthSpan=settings.armyDepth;
  const surface=(x,depth)=>cloudHeight(x,depth,(depth-startDepth)/depthSpan,fit);
  // A continuous sea underneath both flanks, sampled by the volume shader.
  // Marching through the unoccupied gaps reveals the same density field.
  for(let j=0;j<mapDepth;j++){
    const depth=nearEdge+(j+.5)*worldDepth/mapDepth;
    const depthWeight=T.MathUtils.smoothstep(depth,8,24)*(1-T.MathUtils.smoothstep(depth,depthSpan+34,depthSpan+63));
    for(let i=0;i<mapWidth;i++){
      const x=((i+.5)/mapWidth-.5)*worldWidth,xx=Math.abs(x)/fit;
      const weight=depthWeight*T.MathUtils.smoothstep(xx,6,20)*(1-T.MathUtils.smoothstep(xx,114,140));
      const p=(j*mapWidth+i)*4;
      pixels[p]=Math.round(255*T.MathUtils.clamp((surface(x,depth)+16)/64,0,1));
      pixels[p+1]=Math.round(255*weight);
      pixels[p+2]=0;
    }
  }
  return {fit,startDepth,depthSpan,surface};
}

// Accumulate local reductions in in-scattered light below the planted feet.
// A low-resolution map merges many tiny shadows into one soft mass per file.
export function shadeFooting(position,strength){
  const u=(position.x/worldWidth+.5)*mapWidth-.5;
  const v=(-position.z-nearEdge)*mapDepth/worldDepth-.5;
  for(let j=Math.max(0,Math.ceil(v-2));j<=Math.min(mapDepth-1,Math.floor(v+2));j++){
    for(let i=Math.max(0,Math.ceil(u-2));i<=Math.min(mapWidth-1,Math.floor(u+2));i++){
      const channel=(j*mapWidth+i)*4+2;
      const weight=Math.exp(-.83*((i-u)**2+(j-v)**2));
      pixels[channel]=Math.min(255,pixels[channel]+Math.round(255*strength*weight));
    }
  }
}
export function uploadFooting(){shelfMap.needsUpdate=true;}
