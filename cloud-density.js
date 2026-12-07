import * as T from 'three';

function randomGenerator(seed) {
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

const mix=T.MathUtils.lerp;
const fade=t=>t*t*t*(t*(t*6-15)+10);

function perlinGrid(period,random) {
  const gradients=new Float32Array(period**3*3);
  for(let i=0;i<gradients.length;i+=3) {
    const z=random()*2-1,azimuth=random()*Math.PI*2;
    const r=Math.sqrt(1-z*z);
    gradients.set([r*Math.cos(azimuth),r*Math.sin(azimuth),z],i);
  }
  const index=(x,y,z)=>3*((x%period)+period*((y%period)+period*(z%period)));
  return (x,y,z)=>{
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
    const a=x-i,b=y-j,c=z-k;
    const u=fade(a),v=fade(b),w=fade(c);
    function gradient(dx,dy,dz) {
      const p=index(i+dx,j+dy,k+dz);
      return gradients[p]*(a-dx)+gradients[p+1]*(b-dy)+gradients[p+2]*(c-dz);
    }
    const lo=mix(mix(gradient(0,0,0),gradient(1,0,0),u),mix(gradient(0,1,0),gradient(1,1,0),u),v);
    const hi=mix(mix(gradient(0,0,1),gradient(1,0,1),u),mix(gradient(0,1,1),gradient(1,1,1),u),v);
    return mix(lo,hi,w)*.81+.5;
  };
}

function worleyGrid(period,random) {
  const seeds=Float32Array.from({length:period**3*3},()=>.13+.74*random());
  const index=(x,y,z)=>3*(((x+period)%period)+period*(((y+period)%period)+period*((z+period)%period)));
  return (x,y,z)=>{
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
    let closest=3;
    for(let c=k-1;c<=k+1;c++)for(let b=j-1;b<=j+1;b++)for(let a=i-1;a<=i+1;a++){
      const p=index(a,b,c);
      const dx=x-a-seeds[p],dy=y-b-seeds[p+1],dz=z-c-seeds[p+2];
      closest=Math.min(closest,dx*dx+dy*dy+dz*dz);
    }
    return 1-Math.min(1,Math.sqrt(closest));
  };
}

export function makeCloudDensityTexture() {
  const resolution=64,periods=[4,8,16];
  const random=randomGenerator(20703221);
  const perlin=periods.map(size=>perlinGrid(size,random));
  const worley=worleyGrid(8,random);
  const data=new Uint8Array(resolution**3*2);
  let index=0;
  for(let z=0;z<resolution;z++)for(let y=0;y<resolution;y++)for(let x=0;x<resolution;x++){
    const u=x/resolution,v=y/resolution,w=z/resolution;
    let field=0;
    for(const [i,period] of periods.entries())
      field+=[.57,.29,.14][i]*perlin[i](u*period,v*period,w*period);
    const cells=worley(u*8,v*8,w*8);
    data[index++]=Math.round(255*T.MathUtils.clamp(mix(field,Math.max(field,cells),.46),0,1));
    data[index++]=Math.round(255*cells);
  }
  const map=new T.Data3DTexture(data,resolution,resolution,resolution);
  map.name='Periodic Perlin–Worley Cloud Density';
  map.format=T.RGFormat;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping;
  map.unpackAlignment=1;
  map.needsUpdate=true;
  return map;
}
