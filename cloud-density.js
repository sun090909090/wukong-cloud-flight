import * as T from 'three';

function randomGenerator(seed) {
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

const mix=T.MathUtils.lerp;
const fade=t=>t*t*t*(t*(t*6-15)+10);

const resolution=64;

// At fixed Y and Z the four corner gradients on each side of the cell
// interpolate to one line in X. Reuse the line at the next cell boundary.
function addPerlin(field,period,amplitude,random){
  const gradients=new Float32Array(period**3*3);
  for(let i=0;i<gradients.length;i+=3){
    const z=random()*2-1,azimuth=random()*Math.PI*2;
    const r=Math.sqrt(1-z*z);
    gradients[i]=r*Math.cos(azimuth);
    gradients[i+1]=r*Math.sin(azimuth);
    gradients[i+2]=z;
  }
  const size=resolution/period,mask=period-1;
  const weights=Float64Array.from({length:size},(_,i)=>fade(i/size));
  let at=0;
  for(let z=0;z<resolution;z++){
    const k=Math.floor(z/size),c=z/size-k,w=weights[z%size];
    const back=k*period,front=((k+1)&mask)*period;
    for(let y=0;y<resolution;y++){
      const j=Math.floor(y/size),b=y/size-j,v=weights[y%size];
      const next=(j+1)&mask;
      const row0=(back+j)*period*3,row1=(back+next)*period*3;
      const row2=(front+j)*period*3,row3=(front+next)*period*3;
      const w0=(1-w)*(1-v),w1=(1-w)*v,w2=w*(1-v),w3=w*v;
      let slope=0,intercept=0;
      for(let x=0;x<=period;x++){
        const a=3*(x&mask);
        const i0=row0+a,i1=row1+a,i2=row2+a,i3=row3+a;
        const m=gradients[i0]*w0+gradients[i1]*w1+gradients[i2]*w2+gradients[i3]*w3;
        const n=(gradients[i0+1]*b+gradients[i0+2]*c)*w0+
          (gradients[i1+1]*(b-1)+gradients[i1+2]*c)*w1+
          (gradients[i2+1]*b+gradients[i2+2]*(c-1))*w2+
          (gradients[i3+1]*(b-1)+gradients[i3+2]*(c-1))*w3;
        if(x>0)for(let dx=0;dx<size;dx++){
          const u=dx/size;
          const noise=mix(slope*u+intercept,m*(u-1)+n,weights[dx]);
          field[at++]+=amplitude*(noise*.81+.5);
        }
        slope=m;intercept=n;
      }
    }
  }
}

// Worley saturates at one cell. Splat each seed into just that sphere
// instead of searching 27 cells at every voxel. Wrap all three axes.
function worleyDistances(random){
  const period=8,size=resolution/period,mask=resolution-1;
  const nearest=new Float64Array(resolution**3).fill(1);
  const jitter=()=>Math.fround(.13+.74*random());
  for(let k=0;k<period;k++)for(let j=0;j<period;j++)for(let i=0;i<period;i++){
    const x=(i+jitter())*size,y=(j+jitter())*size,z=(k+jitter())*size;
    for(let iz=Math.ceil(z-size);iz<z+size;iz++){
      const dz=(iz-z)/size;
      const dyMax=size*Math.sqrt(1-dz*dz);
      for(let iy=Math.ceil(y-dyMax);iy<y+dyMax;iy++){
        const dy=(iy-y)/size,base=dy*dy+dz*dz;
        const dxMax=size*Math.sqrt(1-base);
        const row=((iz&mask)*resolution+(iy&mask))*resolution;
        for(let ix=Math.ceil(x-dxMax);ix<x+dxMax;ix++){
          const dx=(ix-x)/size,p=row+(ix&mask);
          nearest[p]=Math.min(nearest[p],base+dx*dx);
        }
      }
    }
  }
  return nearest;
}

export function makeCloudDensityTexture(){
  const random=randomGenerator(20703221);
  const field=new Float64Array(resolution**3);
  addPerlin(field,4,.57,random);
  addPerlin(field,8,.29,random);
  addPerlin(field,16,.14,random);
  const nearest=worleyDistances(random);
  const data=new Uint8Array(resolution**3*2);
  for(let i=0;i<field.length;i++){
    const cells=1-Math.sqrt(nearest[i]);
    data[2*i]=Math.round(255*T.MathUtils.clamp(mix(field[i],Math.max(field[i],cells),.46),0,1));
    data[2*i+1]=Math.round(255*cells);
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
