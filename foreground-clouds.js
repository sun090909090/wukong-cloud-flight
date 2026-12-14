import * as T from 'three';

export function loadForegroundCloud(){
  return loadVolume('foreground-cloud-volume.webp',[184,114,138],12);
}

export function loadGateBillows(){
  return loadVolume('gate-billows.webp',[256,256,64],8).then(texture=>{
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.generateMipmaps=true;
    texture.minFilter=T.LinearMipmapLinearFilter;
    return texture;
  });
}

function loadVolume(file,[width,height,depth],tiles){
  return new T.ImageLoader().loadAsync(new URL('./assets/'+file,import.meta.url).href).then(image=>{
    const atlasWidth=width*tiles,atlasHeight=height*Math.ceil(depth/tiles);
    if(image.naturalWidth!==atlasWidth||image.naturalHeight!==atlasHeight){
      throw new Error('Invalid cloud atlas dimensions: '+file);
    }

    // The atlas stores density and two density-weighted lighting channels.
    // Unpack its tiles into slices before any WebGL color conversion.
    const canvas=document.createElement('canvas');
    canvas.width=atlasWidth;
    canvas.height=atlasHeight;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(image,0,0);
    const {data}=context.getImageData(0,0,atlasWidth,atlasHeight);
    const voxels=new Uint8Array(width*height*depth*4);
    for(let z=0;z<depth;z++){
      const tileX=(z%tiles)*width,tileY=Math.floor(z/tiles)*height;
      for(let row=0;row<height;row++){
        const offset=((tileY+row)*atlasWidth+tileX)*4;
        voxels.set(data.subarray(offset,offset+width*4),(z*height+row)*width*4);
      }
    }

    const texture=new T.Data3DTexture(voxels,width,height,depth);
    texture.name=file;
    texture.minFilter=texture.magFilter=T.LinearFilter;
    texture.needsUpdate=true;
    return texture;
  });
}

export const foregroundCloudGLSL=`
  uniform sampler3D foregroundMap;
  uniform vec3 foregroundOrigins[2];
  uniform float foregroundStrength,foregroundStep;
  const vec3 foregroundMin=vec3(-6.8,-3.0,-4.9);
  const vec3 foregroundMax=vec3(6.8,4.6,4.3);
  const vec3 foregroundSun=vec3(.556,.794,-.238);

  struct ForegroundRay {
    vec3 origin;
    vec3 direction;
    vec2 bounds;
    float rate;
    float phase;
  };

  ForegroundRay foregroundRay(vec3 eye,vec3 dir,vec3 center,vec3 scale,float angle,float hit) {
    vec3 relative=eye-center;
    float s=sin(angle),c=cos(angle);
    mat2 rotate=mat2(c,s,-s,c);
    relative.xz=rotate*relative.xz;
    dir.xz=rotate*dir.xz;
    vec3 origin=relative/scale;
    vec3 direction=dir/scale;
    vec3 inverse=mix(vec3(-1.),vec3(1.),step(vec3(0.),direction))/max(abs(direction),vec3(.00001));
    vec3 a=(foregroundMin-origin)*inverse;
    vec3 b=(foregroundMax-origin)*inverse;
    vec3 lo=min(a,b),hi=max(a,b);
    float start=max(0.,max(lo.x,max(lo.y,lo.z)));
    float end=min(hit,min(hi.x,min(hi.y,hi.z)));
    vec2 bounds=end>start?vec2(start,end):vec2(hit,-1.);
    float rate=length(direction);
    float phase=.70+.30*pow(max(0.,dot(direction/rate,foregroundSun)),3.);
    return ForegroundRay(origin,direction,bounds,rate,phase);
  }

  vec4 foregroundSample(ForegroundRay ray,float distance) {
    if(distance<ray.bounds.x||distance>ray.bounds.y)return vec4(0.);
    vec3 p=ray.origin+ray.direction*distance;
    vec3 uvw=(p-foregroundMin)/(foregroundMax-foregroundMin);
    vec3 voxel=texture(foregroundMap,uvw).rgb;
    if(voxel.r<.006)return vec4(0.);
    float exposed=clamp(voxel.g/voxel.r,0.,1.);
    float skyFill=clamp(voxel.b/voxel.r,0.,1.);
    float fill=clamp(.91*skyFill+.16*exposed-.035,0.,1.);
    vec3 silver=mix(vec3(.033,.062,.105),vec3(.41,.53,.66),fill);
    vec3 gold=(vec3(1.08,.59,.22)-vec3(.11,.14,.12)*fill)*pow(exposed,3.5)*ray.phase;
    vec3 color=silver+gold;
    // Match the selected preview material's highlight roll-off.
    color=mix(color,vec3(1.)-.32*exp(-max(color-.68,vec3(0.))/.32),step(vec3(.68),color));
    float density=voxel.r*6.5*ray.rate*foregroundStrength;
    return vec4(color*density,density);
  }

  void marchForeground(float a,float b,ForegroundRay left,ForegroundRay right,inout vec3 rgb,inout float remain) {
    float start=max(a,min(left.bounds.x,right.bounds.x));
    float end=min(b,max(left.bounds.y,right.bounds.y));
    if(end<=start)return;
    float count=clamp(ceil((end-start)/foregroundStep),1.,24.);
    float stepSize=(end-start)/count;
    for(int i=0;i<24;i++){
      if(float(i)>=count||remain<.025)break;
      float distance=start+(float(i)+.5)*stepSize;
      vec4 cloud=foregroundSample(left,distance)+foregroundSample(right,distance);
      if(cloud.a<=.001)continue;
      float opacity=1.-exp(-cloud.a*stepSize);
      rgb+=cloud.rgb/cloud.a*opacity*remain;
      remain*=1.-opacity;
    }
  }
`;
