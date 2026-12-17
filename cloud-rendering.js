import {openingCloudColorGLSL} from './opening-cloud-color.js';
import {warmFlight} from './flight-warmup.js';
import {createCloudHistory,rayGridGLSL} from './cloud-history.js?v=pacing';
import {createGateFilm} from './gate-film.js?v=detail';
import {encounterDistance} from './heaven-gate.js';
import {duelArena} from './gate-arena.js';
import {weatherGLSL} from './duel-weather.js';
import {gateCloudGLSL} from './gate-cloud-ground.js?v=duel-weather';
import * as T from 'three';
import {shelfMap,sampleShelfGLSL} from './army-terraces.js';
import {makeCloudDensityTexture} from './cloud-density.js?v=grid';
import {makeMidCloudParticles} from './mid-cloud-particles.js';
import {foregroundCloudGLSL,loadForegroundCloud,loadGateBillows} from './foreground-clouds.js?v=storm-billows';

export const cloudQuality=Object.freeze({
  low:Object.freeze({scale:.36,steps:36,particles:36,maxPixels:210000}),
  medium:Object.freeze({scale:.60,steps:54,particles:76,maxPixels:530000}),
  high:Object.freeze({scale:.86,steps:72,particles:96,maxPixels:1250000})
});

const screenVertex=`varying vec2 coord;
  void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const volumeFragment=`
  precision highp sampler3D;
  varying vec2 coord;
  uniform sampler3D densityMap;
  uniform sampler2D depthMap,armyShelves,wakeMap;
  uniform mat4 invProj,camWorld;
  uniform float travel,wind,stepCount,duel,gateLight,deckEnd;
  uniform vec3 sunDirection;
  uniform vec4 sweepWave,axeWave;
  uniform bool sageStrike;
  uniform vec4 gathering;
  uniform vec4 actors[9],impact;
  #ifdef AT_GATE
    uniform bool movingDeck;
    uniform sampler2D deckMotion;
  #endif
  uniform float prone;
  uniform vec4 dragonGlow;
  uniform vec2 dragonAxis;
  uniform float dragonFire;

  uniform bool highQuality,terrainReady,gateBanksReady;
  #ifdef TEMPORAL
    ${rayGridGLSL}
  #endif
  float distanceSum=0.;
  uint rayLane(uvec2 pixel){
    uint lane=(pixel.x&1u)|((pixel.y&1u)<<1u);
    #ifdef TEMPORAL
      // Orthogonal sub-step phases over both space and time.
      lane^=uint(phase.x+2*phase.y)&3u;
    #endif
    return lane;
  }
  ${sampleShelfGLSL}
  ${foregroundCloudGLSL}
  ${gateCloudGLSL}

  vec2 intersectBox(vec3 eye,vec3 dir,float top) {
    vec3 safeDir=mix(vec3(-1.),vec3(1.),step(vec3(0.),dir))*max(abs(dir),vec3(.00004));
    vec3 a=(vec3(-115.,-20.,-204.)-eye)/safeDir;
    vec3 b=(vec3(115.,top,29.)-eye)/safeDir;
    vec3 lo=min(a,b),hi=max(a,b);
    return vec2(max(max(lo.x,lo.y),lo.z),min(min(hi.x,hi.y),hi.z));
  }

  float bank(vec3 p,vec3 center,vec3 radii) {
    vec3 q=(p-center)/radii;
    return max(0.,1.-dot(q,q));
  }

  vec3 cloudFooting(vec3 p) {
    return terrainReady?shelfAt(p.x,-p.z):vec3(0.);
  }

  float foregroundReplacement(vec3 p) {
    float along=-p.z;
    float width=1.-smoothstep(27.,58.,abs(p.x));
    return foregroundStrength*width*smoothstep(-30.,-11.,along)*(1.-smoothstep(19.,47.,along));
  }

  float sampleDensity(vec3 p, vec3 footing, bool viewRay, bool detailShadow) {
    // Even the tallest flight bank plus erosion and shelf falloff fits
    // below this plane. The wake is confined to the main view ray.
    if(p.y>34.)return 0.;
    float along=-p.z;
    float encounter=smoothstep(55.,77.,along);
    float wings=smoothstep(9.,27.,abs(p.x));
    // Beyond the last terrace the floor is at most 17.05 + 7*wings.
    // Even unit noise plus the shelf falloff cannot extend it by 10 m.
    if(along>=77.&&p.y>27.1+7.*wings)return 0.;
    float floorHeight=-6.9+along*.105+wings*2.6;
    float arrivalOffset=(along-77.)/7.;
    floorHeight=mix(floorHeight,15.05+2.0*exp(-arrivalOffset*arrivalOffset)+wings*7.,encounter);
    float footprint=footing.y*(1.-smoothstep(46.,77.,along));
    floorHeight=mix(floorHeight,footing.x-3.8,footprint);
    floorHeight-=5.5*smoothstep(12.,39.,along)*(1.-smoothstep(38.,67.,travel));

    // Broad overlapping shapes constrain the density without imposing a
    // spherical visible edge. The finer Worley field erodes that boundary.
    float crossWind=wind*.27;
    vec3 advected=p-vec3(crossWind,wind*.046,wind*.078);
    vec3 noiseUV=advected*vec3(.021,.036,.023);
    vec2 low=texture(densityMap,noiseUV).rg;
    float landscape=(low.x-.49)*8.8+(low.y-.43)*5.9;
    float top=floorHeight+mix(landscape,clamp(landscape,-1.65,2.45),footprint);
    float clearingOffset=(along-76.)/12.;
    float clearing=encounter*(1.-smoothstep(8.,32.,abs(p.x)))*exp(-clearingOffset*clearingOffset);
    top=mix(top,16.75+(low.x-.50)*2.0,clearing);
    float shelf=(top-p.y)*.23+.12;

    vec3 shaped=p+vec3((low.y-.43)*5.5,(low.x-.50)*3.5,(low.y-.43)*7.6);
    float bankDepth=-shaped.z;
    float m=0.;
    if(bankDepth<41.){
      m=max(m,bank(shaped,vec3(-11.,-3.15,-1.),vec3(20.,5.2,20.)));
      m=max(m,bank(shaped,vec3(15.,-2.5,-12.),vec3(23.,5.8,17.)));
      m=max(m,bank(shaped,vec3(-15.,3.4,-27.),vec3(14.,4.2,14.)));
    }
    if(bankDepth>27.8&&bankDepth<52.4){
      m=max(m,bank(shaped,vec3(-5.,5.8,-36.5),vec3(8.6,4.5,8.7)));
      m=max(m,bank(shaped,vec3(14.,7.4,-43.),vec3(9.5,4.6,9.4)));
    }
    if(bankDepth>44.&&bankDepth<92.){
      m=max(m,bank(shaped,vec3(20.,14.,-59.),vec3(16.,6.1,15.)));
      m=max(m,bank(shaped,vec3(-21.,15.,-70.),vec3(16.,7.5,16.)));
      m=max(m,bank(shaped,vec3(-4.5,14.8,-76.),vec3(14.,3.3,13.3)));
      m=max(m,bank(shaped,vec3(12.8,15.0,-81.),vec3(16.,3.5,11.)));
    }
    float wake=0.;
    float since=travel-along;
    if(viewRay&&since>.08&&since<8.5&&along>=0.&&travel<73.){
      vec4 path=texture2D(wakeMap,vec2((along+.5)/96.,.5));
      vec2 feet=path.rg*48.-vec2(24.,8.);
      vec2 offset=p.xy-feet;
      offset.y+=.18+since*.14;
      offset.x-=.11*since;
      float trailing=exp(-dot(offset,offset)/(.11+since*.14));
      wake=path.a*trailing*smoothstep(.05,.75,since)*(1.-smoothstep(2.8,8.5,since));
    }
    if(m<.006&&shelf<-.33&&wake<.012)return 0.;
    // Ease density over metres of cloud rather than a thin binary shell.
    float largeShape=max(shelf,m*.96-.29);
    float eroded=largeShape+(low.x-.55)*.53+(low.y-.48)*.47;
    // Fine erosion affects the visible surface and nearby shadows. At longer
    // light distances the broader field is enough to estimate occlusion.
    if(viewRay||detailShadow){
      vec2 detail=texture(densityMap,noiseUV*2.85+vec3(low.y*.19,.27,.63)).rg;
      eroded+=(detail.x-.53)*.47+(detail.y-.43)*.37;
    }
    // The eroded surface has a short, soft falloff into a much denser core.
    float envelope=smoothstep(-.10,.88,eroded);
    float density=envelope*(.13+.48*max(0.,eroded))+.17*smoothstep(.9,2.4,shelf);
    // The banks stand to either side of the flight line; keep the centre
    // translucent at the height of the rings.
    float lane=1.-smoothstep(2.5,14.,abs(p.x));
    float flyHeight=3.+14.5*smoothstep(7.,78.,along);
    density*=1.-.73*lane*smoothstep(flyHeight-6.,flyHeight+1.,p.y);
    density*=smoothstep(-20.,-13.,p.y)*(1.-smoothstep(101.,113.,abs(p.x)));
    density*=1.-foregroundReplacement(p);
    return max(density,.37*wake);
  }

  float shadowDensity(vec3 p,bool detail) {
    if(p.y>34.)return 0.;
    // Shadows never use the foot-contact channel and the terrain weight
    // is exactly zero once we pass the final terrace.
    return sampleDensity(p,p.z<=-77.?vec3(0.):cloudFooting(p),false,detail);
  }

  // The takeoff bank wraps the pole in world space. Sample it on the
  // flight path too, keeping the centre below the rings and the camera.
  vec4 ascentMist(vec3 eye,vec3 dir,float hit,float jitter){
    float end=min(hit,65.);
    float top=4.4+14.5*smoothstep(7.,78.,-eye.z+end);
    if(dir.y>=0.&&eye.y>top)return vec4(0.);
    if(dir.y>.001)end=min(end,(top-eye.y)/dir.y);
    float start=dir.y<-.001?max(0.,(eye.y-top)/-dir.y):0.;
    if(end<=start)return vec4(0.);
    // Bound the actual rising deck before distributing samples. The
    // steepest part of the smoothstep ramp rises by 1.5 * 14.5 / 71.
    // A single step spanning several vertical voxels printed bands
    // into the lit surface when the camera pitched down at takeoff.
    if(dir.y<-.01){
      float floorAtEye=-1.45+14.5*smoothstep(7.,78.,-eye.z);
      float height=eye.y-floorAtEye;
      start=max(start,(height-6.)/(-dir.y+.307*max(0.,-dir.z)));
      float nearestFloor=-1.45+14.5*smoothstep(7.,78.,-eye.z-dir.z*(dir.z<0.?start:end));
      end=min(end,(eye.y-nearestFloor+4.6)/-dir.y);
    }
    if(end<=start)return vec4(0.);
    float count=highQuality?stepCount:ceil(stepCount*.82);
    float dt=(end-start)/count;
    // The baked cells are ~9 cm. Match the mip footprint to the
    // integration interval, including on the lower quality settings.
    float lod=clamp(log2(max(1.,dt*4.25)),.12,1.84);
    // Each 2x2 block of rays visits all four quarters of a step. Randomise
    // the permutation and the offset per step with a PCG hash. Arithmetic
    // screen-space gradients here caused visible diagonal interference.
    uvec2 px=uvec2(gl_FragCoord.xy);
    uint seed=(px.x>>1u)+((px.y>>1u)<<16u);
    uint lane=rayLane(px);
    float drift=smoothstep(0.,12.,travel);
    float rush=smoothstep(.0,3.,travel)*(1.-smoothstep(52.,75.,travel));
    vec4 result=vec4(0.);
    for(int i=0;i<72;i++){
      if(float(i)>=count||result.a>.985)break;
      seed=seed*747796405u+2891336453u;
      uint bits=((seed>>((seed>>28u)+4u))^seed)*277803737u;
      bits=(bits>>22u)^bits;
      float quarter=float((bits^lane)&3u);
      float phase=(quarter+.32+.36*fract(float(bits>>8u)*(1./16777216.)+.20*jitter))*.25;
      float dist=start+(float(i)+phase)*dt;
      // Outside this window the extinction mask is identically zero.
      if(dist>=64.)break;
      if(dist<=1.8)continue;
      vec3 p=eye+dir*dist;
      float wings=smoothstep(3.5,15.,abs(p.x));
      float ground=-1.45+14.5*smoothstep(7.,78.,-p.z);
      ground-=rush*(4.7*smoothstep(14.,52.,-p.z));
      float h=p.y-ground;
      // Slopes are bounded by the maximum derivative of the rising deck.
      if(h>5.+4.*wings||(wings==0.&&h>=3.55)){
        if(h>9.&&dir.y>=.307*max(0.,-dir.z))break;
        continue;
      }
      vec3 stream=p-vec3(.49,.016,.075)*wind;
      vec2 curl=texture(densityMap,stream*.019+vec3(.16,.48,.4)).rg-.51;
      vec2 eddy=texture(densityMap,stream*.061+curl.x*.13-vec3(.0,.02,.0)*wind).rg-.5;
      float ridge=1.78*wings+3.45*curl.x+1.62*curl.y+.82*eddy.x+.56*eddy.y;
      ridge*=1.-.52*rush;
      float mask=(1.-smoothstep(36.,64.,dist))*smoothstep(1.8,6.,dist);
      mask*=1.-smoothstep(.6,3.55,h)*(1.-wings);
      vec2 flow=stream.xz+curl*1.3+eddy*.53;
      flow+=drift*(curl*1.8+vec2(-curl.y,curl.x)*.85+eddy*.28);
      vec3 uv=vec3(flow/23.,.5+(h-ridge)/6.1);
      vec3 cloud=textureLod(billowMap,uv,max(lod,.12+.014*dist)).rgb;
      float veil=.027*(1.-smoothstep(-1.5,3.8,h-ridge))*(.72+curl.y);
      float mass=cloud.r*.96+veil;
      if(mass*mask<.001)continue;
      vec2 light=cloud.gb/max(.002,cloud.r);
      float beam=light.x*(.78+curl.x+.56*eddy.y);
      // The same break in the upper cloud bank lights the ascent and the gate.
      float gap=p.x*.82+p.z*.57+14.+curl.x*5.;
      float shaft=exp(-.015*gap*gap);
      vec3 col=vec3(.024,.046,.083)+vec3(.076,.115,.17)*light.y
              +vec3(1.28,1.52,1.81)*beam*beam*(.89+.74*shaft+.44*beam*beam);
      // Only the sun-facing fringes catch the cool, high-intensity light.
      float silver=smoothstep(.53,.88,beam)*smoothstep(-.2,1.5,h-ridge);
      col+=vec3(1.35,1.82,2.56)*silver*(.77+shaft)*drift;
      vec3 pearl=vec3(.111,.146,.211)+vec3(.18,.21,.27)*light.y
        +vec3(.38,.44,.58)*smoothstep(.17,.92,beam+.11*eddy.x+.12*curl.y);
      pearl+=vec3(.072,.085,.11)*smoothstep(.28,.72,light.y+.18*curl.x+.24*eddy.y);
      pearl=mix(pearl,vec3(.249,.339,.51),smoothstep(24.,61.,dist)*.69);
      col=mix(col,pearl,rush);
      vec3 mist=vec3(.124,.185,.258)*(.84+curl.y+.45*shaft);
      col=mix(col,mist,veil/mass);
      float alpha=(1.-result.a)*(1.-exp(-mass*mask*dt));
      distanceSum+=dist*alpha;
      result+=vec4(col,1.)*alpha;
    }
    return result;
  }
  void main(){
    #ifdef TEMPORAL
      vec2 rayCoord=rayUV();
    #else
      vec2 rayCoord=coord;
    #endif
    float depth=texture2D(depthMap,rayCoord).r;
    vec4 end=invProj*vec4(rayCoord*2.-1.,depth*2.-1.,1.);
    vec3 viewEnd=end.xyz/end.w;
    vec3 dir=mat3(camWorld)*normalize(viewEnd);
    vec3 eye=camWorld[3].xyz-vec3(0.,0.,travel);
    #if defined(AT_GATE)
      const float gate=1.;
    #elif defined(FLYING) || defined(LAUNCH)
      const float gate=0.;
    #else
      float gate=terrainReady?smoothstep(${encounterDistance-26}.,${encounterDistance-12}.,travel):0.;
    #endif
    float cloudCeiling=mix(34.,56.,gate);
    vec2 interval=intersectBox(eye,dir,cloudCeiling);
    float start=max(0.,interval.x);
    float rayEnd=min(interval.y,123.);
    #ifdef NO_WAVE
      const float axeAge=1.;
    #else
      float axeAge=axeWave.w;
    #endif
    float axeFade=1.-smoothstep(.39,1.,axeAge);
    float axeRadius=15.6*(1.-pow(1.-axeAge,4.1));
    float axeImpulse=smoothstep(0.,.044,axeAge)*axeFade;
    float axeFlash=1.-smoothstep(.008,.18,axeAge);
    vec2 axeToEye=normalize(eye.xz-axeWave.xz+vec2(.001,0.));
    // Concentrate the samples on the close cloud shelf. Preserve the far
    // banks on rays that reach the horizon, including the boss entrance.
    float closeDeck=gate*smoothstep(59.,70.,travel)*(1.-smoothstep(-.11,-.028,dir.y));
    if(closeDeck>0.){
      float endOfDeck=(eye.y-15.1)/(-dir.y);
      rayEnd=mix(rayEnd,min(rayEnd,max(endOfDeck,1.)),closeDeck);
      // Above the arena the far bank rises above the deck. Include its
      // sunlit top on long rays, or the cut through its interior looks black.
      float ceiling=axeFade>0.?22.4:sweepWave.w<1.?20.6:19.35;
      float range=max(0.,eye.y-ceiling)/(-dir.y);
      start=max(start,closeDeck*range*(1.-smoothstep(13.,25.,range)));
    }
    float hit=min(length(viewEnd),rayEnd);
    if(hit<=start){
      gl_FragColor=vec4(0.);
      return;
    }
    // A fixed PCG phase avoids coherent diagonal lines as the cloud moves.
    uvec2 pixel=uvec2(gl_FragCoord.xy);
    uint seed=((pixel.x>>1u)+((pixel.y>>1u)<<16u))*747796405u+2891336453u;
    uint bits=((seed>>((seed>>28u)+4u))^seed)*277803737u;
    bits=(bits>>22u)^bits;
    uint lane=rayLane(pixel);
    float jitter=float(bits>>8u)*(1./16777216.);
    float quarter=float((bits^lane)&3u)*.25;
    vec4 air=vec4(0.);
    #ifdef LAUNCH
      gl_FragColor=ascentMist(eye,dir,hit,jitter);
      #ifdef TEMPORAL
        rayData.y=distanceSum;
      #endif
      return;
    #endif
    if(gate<1.&&billowsReady&&travel<66.){
      air=ascentMist(eye,dir,hit,jitter)*(1.-smoothstep(52.,66.,travel));
      distanceSum*=1.-smoothstep(52.,66.,travel);
      if(travel<=4.){
        #ifdef TEMPORAL
          rayData.y=distanceSum;
        #endif
        gl_FragColor=air;
        return;
      }
    }
    float flightDeck=smoothstep(5.,24.,travel)*(1.-smoothstep(56.,78.,travel));
    float extinction=terrainReady?mix(.44,.065,flightDeck)*smoothstep(4.,29.,travel):.65;
    float forwardLight=.60+.40*pow(max(0.,dot(dir,sunDirection)),3.1);
    float daylight=1.-smoothstep(34.,62.,travel);
    extinction=mix(extinction,1.18,gate);
    #ifdef NO_WAVE
      const float sweepAge=1.;
    #else
      float sweepAge=sweepWave.w;
    #endif
    float sweepRadius=0.,sweepFade=0.,sweepCore=0.;
    if(sweepAge<1.){
      sweepRadius=mix(2.5,15.,1.-pow(1.-sweepAge,2.2));
      sweepFade=1.-smoothstep(.52,1.,sweepAge);
      sweepCore=1.-smoothstep(.032,.17,sweepAge);
      if(sageStrike){
        sweepRadius=.18+8.6*(1.-pow(1.-sweepAge,3.45));
        sweepFade=1.-smoothstep(.55,1.,sweepAge);
        sweepCore=1.-smoothstep(.01,.12,sweepAge);
      }
    }


    #ifdef FOREGROUND
    ForegroundRay left=foregroundRay(eye,dir,foregroundOrigins[0],vec3(1.47,1.45,1.72),.22,hit);
    ForegroundRay right=foregroundRay(eye,dir,foregroundOrigins[1],vec3(1.78,1.64,1.58),-.36,hit);
    bool foregroundVisible=foregroundStrength>0.&&(left.bounds.y>left.bounds.x||right.bounds.y>right.bounds.x);
    #endif
    // Project each moving contact into the vapour under the cast, once per
    // ray rather than once per step. Lifted and falling bodies fade out.
    float shadow=0.;
    vec2 lowerWake=vec2(0.),upperWake=vec2(0.);
    if(duel>.001&&dir.y<-.04){
      vec2 floorXZ=eye.xz+dir.xz*((16.88-eye.y)/dir.y)+vec2(0.,${encounterDistance.toFixed(1)});
      #ifdef AT_GATE
      // Interpolate between two heights through the rolling surface. The
      // number of texture lookups stays fixed even during a full thunder wave.
      if(movingDeck){
        vec2 uv=(floorXZ+vec2(20.,26.))*.025;
        vec2 slope=.025*dir.xz/dir.y;
        lowerWake=textureLod(deckMotion,uv-.22*slope,0.).rg;
        upperWake=textureLod(deckMotion,uv+.43*slope,0.).rg;
      }
      #endif
      for(int j=0;j<9;j++){
        vec2 sep=floorXZ-actors[j].xz;
        vec2 shade=(sep-vec2(-.11,.29))*vec2(1.,.69);
        shadow+=actors[j].w*(.65*exp(-dot(shade,shade)*1.72)+.45*exp(-dot(sep,sep)*6.4));
      }
      shadow=min(1.,shadow)*duel;
    }
    float remain=1.-air.a;
    vec3 rgb=air.rgb;
    // A steep ray crosses only the thin local shelf. Retain the full count
    // on grazing rays and on the moving crest of a shock wave.
    float steep=closeDeck*smoothstep(.26,.65,-dir.y)*(1.-max(sweepFade,axeFade));
    float steps=stepCount*(1.-(highQuality?.32:.17)*steep);
    float lattice=mix(.24,.13+.76*closeDeck,gate);
    float focus=gate*(1.-closeDeck)*(1.-smoothstep(.06,.26,dir.y));
    float gateOffset=3.7*(1.-smoothstep(52.,70.,travel));
    float nextDepth=start;
    for(int i=0;i<72;i++){
      if(float(i)>=steps||remain<.025)break;
      float v=(float(i)+1.)/steps;
      // Keep the sample lattice fixed when closer opaque geometry clips
      // the ray. This preserves the same cloud density on both sides of its edge.
      float a=nextDepth;
      if(a>=hit)break;
      nextDepth=mix(start,rayEnd,v*mix(lattice,1.,mix(v,v*v,focus)));
      float b=min(hit,nextDepth);
      #ifdef FOREGROUND
      if(foregroundVisible){
        marchForeground(a,b,left,right,rgb,remain);
        if(remain<.025)break;
      }
      #endif
      // Four adjacent rays cover complementary parts of each interval.
      // Rotate their order for each layer so no row favours a bright crest.
      float phase=fract(quarter+jitter+float(i)*.61803399);
      float spread=mix(.04,.22+.78*smoothstep(.08,.26,b-a),gate);
      float sampleDepth=mix(a,b,.5+spread*(phase-.5));
      vec3 p=eye+dir*sampleDepth;
      if(p.y>cloudCeiling||p.y<-20.)continue;
      vec3 footing=vec3(0.);
      float density=0.;
      bool pastFlight=flightDeck==1.&&sampleDepth>=48.;
      if(gate==0.&&pastFlight)break;
      if(gate<1.&&!pastFlight&&p.y<=34.){
        footing=cloudFooting(p);
        density=sampleDensity(p,footing,true,false)*(1.-smoothstep(63.,123.,sampleDepth));
        density*=mix(1.,1.-smoothstep(10.,48.,sampleDepth),flightDeck);
      }
      vec3 gatePoint=p+vec3(0.,0.,${encounterDistance.toFixed(1)});
      // Bring the storm deck up underneath the final climb. The ring is
      // still playable while the camera is lower than the landing shelf.
      gatePoint.y+=gateOffset;
      // Wind carries a backlit bank across the ranks behind Wukong.
      // The ray ends at scene depth, so the bank never veils the hero.
      if(gate>0.&&gateLight>.001&&gatePoint.z< -5.&&gatePoint.z> -27.&&gatePoint.y<28.){
        vec3 flow=gatePoint*vec3(.037,.064,.017)-wind*vec3(.013,.004,.003);
        vec2 curl=texture(densityMap,flow).rg-.5;
        float wisp=texture(densityMap,flow*2.17+curl.x*.21).r-.5;
        float top=21.9+8.4*curl.x+3.2*curl.y+4.2*wisp;
        float bank=smoothstep(5.,10.,-gatePoint.z)*(1.-smoothstep(18.,27.,-gatePoint.z));
        float veil=bank*(1.-smoothstep(top-3.,top+2.,gatePoint.y));
        float alpha=1.-exp(-.22*veil*gateLight*(b-a));
        float lit=clamp(.44+1.4*curl.y+2.1*wisp+.11*(gatePoint.y-19.),0.,1.);
        vec3 scatter=vec3(.026,.147,.312)+vec3(.21,.33,.436)*lit;
        distanceSum+=sampleDepth*alpha*remain;
        rgb+=scatter*alpha*remain;
        remain*=1.-alpha;
      }
      vec2 vapour=vec2(0.),plume=vec2(0.);
      vec3 axeDelta=p-axeWave.xyz;
      bool onAxeWave=axeFade>0.&&dot(axeDelta.xz,axeDelta.xz)<370.&&axeDelta.y<5.55;
      // The protected near field is transparent above the boots. Skip the
      // density and shadow lookups, except when a wave can displace it.
      if(gate>=1.&&gatePoint.z>-23.&&gatePoint.z<20.&&abs(gatePoint.x)<17.){
        float ceiling=onAxeWave?22.3:sweepFade>0.?20.1:17.82+.64*(1.-duel)+1.30*smoothstep(9.,16.,sampleDepth);
        if(gatePoint.y>ceiling)continue;
      }
      // Deform the whole density field at the wake. A second, slower
      // compression follows the leading crest, with clear air between them.
      float deckMix=0.,rise=0.,roll=0.,heat=0.,core=0.,foam=0.,lee=0.,scatter=0.;
      float axeClear=0.,axeRim=0.;
      vec3 billow=vec3(0.);
      float bankLift=(1.-duel)*smoothstep(1.2,4.,-gatePoint.x)*smoothstep(2.,5.,gatePoint.z);
      if(gate>0.){
        // Neither the impact nor the deck can reach the far upper sky.
        // 39.5 + 4.6 + 3.92 + 6 bounds the highest shroud in gateCloud.
        if(gate==1.&&gatePoint.y>54.1&&dir.y>=0.)break;
        float clear=1.-smoothstep(deckEnd-11.,deckEnd,-gatePoint.z);
        deckMix=billowsReady?clear*(1.-smoothstep(17.,32.,abs(gatePoint.x))):0.;
        if(sweepFade>0.){
          vec3 delta=p-sweepWave.xyz;
          float r=length(delta.xz);
          if(r<18.&&abs(delta.y)<5.){
            vec2 eddy=texture(densityMap,delta*.097-vec3(.12,.35,.21)*sweepAge).rg-.52;
            float fray=texture(densityMap,delta*.38+eddy.x*.22).g-.5;
            // The front folds along a different streamline at each azimuth.
            // A compressed inner wake runs more slowly than the shock itself.
            vec2 radial=delta.xz/max(r,.01);
            float fold=texture(densityMap,vec3(radial*1.32+.022*delta.xz,delta.y*.11+sweepAge*.26)).r-.50;
            float radius=r+(.50+1.7*sweepAge)*(1.57*eddy.x+.85*eddy.y+.43*fray+1.10*fold);
            float crest=radius-sweepRadius;
            float back=radius-.715*sweepRadius-1.42*eddy.y;
            float inner=radius-.45*sweepRadius-1.1*fold;
            float ridge=exp(-crest*crest/(.67+1.32*sweepAge));
            float echo=exp(-back*back/.94)*smoothstep(3.,8.,sweepRadius);
            float curl=exp(-inner*inner/.58)*smoothstep(6.,10.,sweepRadius);
            float trough=crest+1.95;
            lee=(exp(-trough*trough)+.47*exp(-abs(back+1.7)*2.))*sweepFade;
            roll=(ridge+.83*echo+.54*curl)*sweepFade;
            float tuft=clamp(.68+1.86*eddy.y+1.18*eddy.x+1.76*fray,.05,1.3);
            float erupt=mix(.43,1.,smoothstep(.035,.205,sweepAge));
            // A low camera looks through the advancing edge. Leave a gap in
            // the nearest spray so the silhouette reads inside the shell.
            float front=duel*(1.-smoothstep(19.,23.,eye.y))*(1.-smoothstep(.17,.26,sweepAge))
              *smoothstep(.48,.94,dot(radial,normalize(eye.xz-sweepWave.xz+vec2(.001))));
            erupt*=1.-.78*front;
            rise=erupt*roll*(.54+1.34*tuft+.64*fold)-.51*lee;
            scatter=sweepFade*(1.-smoothstep(-1.,2.3,crest))*smoothstep(.04,.27,sweepAge);
            foam=erupt*roll*(.18+.96*tuft)*smoothstep(-.42,1.82,delta.y)*mix(.46,1.,duel);
            core=exp(-r*r*.22)*(1.-smoothstep(.29,.82,sweepAge));
            heat=(.19*roll+.36*scatter)*(.49+tuft)*smoothstep(.1,.22,sweepAge)*(1.-smoothstep(.4,.87,sweepAge));
            if(sageStrike){
              // The staff evacuates the centre, then the displaced density
              // piles into a turbulent rim with a slower, darker inner wake.
              float edge=r-sweepRadius+(.48+2.35*sweepAge)*(eddy.x+fold+.85*fray);
              float cavity=1.-smoothstep(-2.1,-.2,edge);
              edge+=sweepFade*smoothstep(.04,.25,sweepAge)*(.38*sin(7.*atan(radial.y,radial.x+.00001)+eddy.x*6.)+1.55*fray);
              float crestMass=exp(-edge*edge/(1.18+.72*tuft));
              float lip=exp(-abs(edge+1.6)*1.24);
              float impulse=smoothstep(0.,.095,sweepAge)*sweepFade;
              roll=impulse*min(1.,crestMass+.36*lip);
              rise=roll*(.52+1.83*tuft+1.25*fold)-cavity*impulse*(1.18+.65*eddy.y);
              lee=impulse*(.63*cavity+.52*lip);
              float burnt=1.-smoothstep(.08,.56,sweepAge);
              scatter=0.;
              foam=.31*roll*tuft;
              heat=(.58*cavity+1.11*crestMass+.53*lip)*burnt*(.52+.62*tuft);
              core=exp(-r*r*.62)*sweepFade*(1.-smoothstep(.38,.83,sweepAge));
              gatePoint.xz-=radial*impulse*(.76*crestMass+1.4*cavity);
            }
            float flash=exp(-r*r*.228-delta.y*delta.y*1.04)*sweepCore;
            rgb+=vec3(1.,.77,.47)*flash*2.45*(1.-exp(-.78*(b-a)))*remain;
          }
        }
        if(onAxeWave){
          float r=length(axeDelta.xz);
          vec2 radial=axeDelta.xz/max(r,.01);
          vec2 eddy=texture(densityMap,vec3(radial*.83,axeDelta.y*.083)+vec3(axeDelta.xz*.031,.26)).rg-.5;
          float fray=texture(densityMap,axeDelta*.28-vec3(0.,.44,0.)*axeAge).g-.5;
          float ragged=1.6*eddy.x+1.09*fray;
          float edge=r-axeRadius+ragged*smoothstep(.4,3.8,axeRadius);
          float crest=(edge-.38)/(1.12+.54*axeAge);
          float inner=(edge+1.38)/.76;
          float lip=exp(-crest*crest);
          float curl=exp(-inner*inner);
          float cavity=1.-smoothstep(-2.2,-.25,edge);
          float bunch=clamp(.86+1.65*eddy.y+.9*fray,.23,1.55);
          float pressure=axeImpulse*(lip+.31*curl);
          float foreground=(1.-smoothstep(.075,.18,axeAge))*smoothstep(.13,.86,dot(radial,axeToEye));
          // Sample the deck from inside the advancing front, raising the
          // displaced cloud at the lip. Retain a deep veil in the cleared
          // area so the arena still feels suspended above the cloud sea.
          gatePoint.xz-=radial*axeImpulse*(lip*(1.68+.62*eddy.x)+.78*cavity);
          float loft=pressure*(1.-.66*foreground);
          rise+=loft*(2.1+1.5*bunch)-axeImpulse*cavity*.57;
          roll=max(roll,min(1.,loft*1.28));
          axeClear=axeImpulse*cavity*smoothstep(-1.68,-.69,axeDelta.y);
          axeRim=pressure*bunch;
        }
        #ifdef AT_GATE
        vec2 pressure=mix(lowerWake,upperWake,clamp((gatePoint.y-16.66)/.65,0.,1.));
        rise+=.92*pressure.g-1.05*pressure.r;
        roll=max(roll,.72*pressure.g);
        #endif
        // The local atlas is empty at its upper edge. Even at unit
        // noise, swell + curl + tuft + half the atlas fit under 22.0 m
        // before displacement. Keep all samples on the advancing wave.
        if(deckMix>0.&&(gatePoint.y<22.0+.87*bankLift||sweepFade>0.||onAxeWave))
          billow=stormDeck(gatePoint,sampleDepth,b-a,rise+.87*bankLift,roll);
        if(deckMix<1.){
          vapour=gateCloud(gatePoint-vec3(0.,rise,0.),true);
          if(gateBanksReady)plume=gateBanks(gatePoint)*.74;
        }
        float mass=mix(vapour.x+plume.x,billow.x,deckMix);
        density=mix(density,mass*(1.-.97*axeClear)*(1.-smoothstep(96.,123.,sampleDepth)),gate);
      }
      if(gate>0.&&gathering.w>.001){
        vec3 foot=p-gathering.xyz;
        float edge=length(foot.xz)-mix(1.6,.64,gathering.w);
        density+=.22*gathering.w*exp(-edge*edge*6.-foot.y*foot.y*11.);
      }
      float protectedZone=0.;
      if(gate>0.){
        // Keep ground mist around the boots throughout the playable area.
        // Include the chase camera's side of the arena so banks off the path
        // cannot drift into the foreground and cover both fighters.
        float across=1.-smoothstep(18.,34.,abs(gatePoint.x));
        float along=smoothstep(-39.,-23.,gatePoint.z)*(1.-smoothstep(20.,32.,gatePoint.z));
        float behind=smoothstep(9.,16.,sampleDepth);
        float aboveBoots=smoothstep(17.04,17.81,gatePoint.y-1.30*behind-.64*bankLift);
        protectedZone=gate*across*along;
        density*=1.-protectedZone*aboveBoots*(1.-.94*min(1.,roll));
        // The prone hands and horizontal staff lie below the usual boot
        // mist. Displace only the surface vapour around the impact.
        if(prone>0.){
          vec3 offset=gatePoint-actors[0].xyz;
          float pocket=1.-smoothstep(2.45,4.1,length(offset.xz));
          density*=1.-.81*prone*pocket*smoothstep(.01,.29,offset.y);
        }
        density*=1.-protectedZone*(1.-smoothstep(.7,2.5,sampleDepth));
      }
      if(density<.012)continue;
      vec3 color=vec3(0.);
      if(gate<1.){
        float nearLight=shadowDensity(p+sunDirection*2.4,true);
        float farLight=shadowDensity(p+sunDirection*7.,false);
        float tau=.35*density+2.5*nearLight+3.1*farLight;
        float direct=exp(-tau);
        float scattered=exp(-.28*tau);
        float body=texture(densityMap,p*.037+vec3(.2,.37,.41)).g;
        float slope=clamp(.48+1.4*(density-nearLight),.04,1.);
        vec3 ambient=mix(vec3(.079,.107,.16),vec3(.26,.33,.42),scattered);
        ambient*=.77+.21*slope+.25*body;
        color=ambient+mix(vec3(.32,.36,.41),vec3(1.05,.77,.50),daylight)
                           *(.15*scattered+.85*direct)*(.36+.64*slope)*forwardLight;
        color*=mix(.93,1.12,daylight);
        if(terrainReady){
          float heightAboveFooting=p.y-footing.x+.4;
          float dark=footing.z*exp(-1.1*heightAboveFooting*heightAboveFooting);
          color*=1.-mix(.43,.25,daylight)*dark;
        }
      }
      if(gate>0.){
        float beam=billow.y*billow.y,fill=billow.z*billow.z;
        vec3 layer=vec3(.027,.048,.081)+vec3(.114,.168,.225)*fill;
        // Forward-scattered silver light in thin vapour. Light the wave
        // from inside the cloud, leaving the sheltered face much darker.
        float gap=dot(gatePoint.xz,vec2(.82,.57))+.78;
        float shaft=exp(-.095*gap*gap);
        layer+=(vec3(.43,.50,.64)+vec3(.52,.53,.56)*beam)*beam*(.74+.71*shaft);
        layer*=1.-.36*smoothstep(3.,19.,-gatePoint.z);
        layer=mix(layer,vec3(.48,.55,.73),.26*(1.-duel)*(1.-smoothstep(4.,11.,sampleDepth)));
        // Silver near crests are lit separately from the blue mid-distance
        // bank. Preserve relief on the deck and colour in the troughs.
        float frontLight=gateLight*(1.-smoothstep(6.,15.,sampleDepth));
        layer=mix(layer,vec3(.37,.409,.599)+layer*.35+fill*vec3(.12,.14,.16),frontLight);
        if(deckMix<1.){
          float ratio=plume.x/max(.001,plume.x+vapour.x);
          float edge=plume.y/max(.001,plume.x);
          // A pure atlas plume already carries its integrated shadow.
          if(ratio<1.){
            vec3 lightDir=vec3(.53,.42,-.74);
            float nearCover=gateCloud(gatePoint+lightDir*1.6,false).x;
            float farCover=gateCloud(gatePoint+lightDir*5.2,false).x;
            float transmit=exp(-1.85*nearCover-2.2*farCover);
            edge=mix(transmit,edge,ratio);
          }
          float veil=smoothstep(.03,.31,plume.x+vapour.x);
          vec3 wall=mix(vec3(.026,.054,.092),vec3(.68,.82,1.02),edge*edge);
          wall=mix(vec3(.069,.125,.192),wall,.14+.86*veil);
          wall+=vec3(.21,.23,.27)*edge*(.18+.82*shaft);
          // A second, higher bank shades the bases of the distant billows.
          float shelf=smoothstep(16.,33.,-gatePoint.z)*(1.-smoothstep(19.,36.,gatePoint.y));
          wall*=1.-vec3(.49,.41,.31)*shelf*(1.-.48*shaft);
          layer=mix(wall,layer,deckMix);
        }
        // Broad skylight reaches the sheltered folds of the arena. Keep
        // the break in the clouds fixed in the world as the camera turns.
        float floorLight=duel*protectedZone*(1.-smoothstep(18.,24.,gatePoint.y));
        if(floorLight>.001){
          vec2 toSun=(gatePoint.xz-vec2(7.4,-6.5))*vec2(.16,.19);
          float sunPatch=exp(-dot(toSun,toSun));
          vec3 sky=vec3(.16,.209,.295)+vec3(.20,.21,.24)*billow.z;
          vec3 silver=vec3(.30,.32,.36)*billow.y+vec3(.18,.18,.20)*beam;
          vec3 sun=vec3(.74,.47,.29)*sunPatch*(.42+1.13*billow.y);
          vec3 lit=mix(vec3(.215,.26,.35)+.49*layer,sky+silver,deckMix)+sun;
          layer=mix(layer,lit,floorLight);
        }
        // Ivory light catches the aerated tops, blue skylight reaches the
        // troughs. A landing kicks up a cold wake. A sweep also lights it
        // from below with the residual heat of the arc.
        #ifdef AT_GATE
        // Occlude skylight inside the depression and let the raised lip
        // catch more of the existing light without tinting the vapour.
        layer*=1.+floorLight*(upperWake.g*(.10+.32*billow.y)-.39*lowerWake.r);
        #endif
        layer*=1.-shadow*mix(.81*deckMix,.63,floorLight);
        layer*=1.-.49*lee;
        layer*=mix(1.,.39+.61*duel,sweepFade*(1.-scatter));
        layer+=vec3(.81,.89,1.15)*foam*(.29+.25*fill+.41*beam)
              +vec3(.14,.17,.24)*scatter*(.28+.64*fill+.76*beam)
              +vec3(1.,.53,.36)*heat*duel*(.26+.69*fill+.47*beam)
              +vec3(1.,.74,.53)*core*(1.08+2.75*duel)*(.36+.64*smoothstep(.11,.25,sweepAge));
        if(sageStrike&&sweepFade>0.){
          layer*=1.-.72*lee;
          layer+=vec3(1.,.135,.006)*heat*(.47+beam)+vec3(.8,.24,.03)*core;
        }
        layer+=axeRim*(vec3(.26,.34,.53)*(.64+.40*fill)
                      +vec3(.91,.51,.20)*axeFlash)*(.38+.73*beam);
        if(duel<.5&&sweepAge<1.){
          float afterglow=smoothstep(.39,.55,sweepAge)*(1.-smoothstep(.61,.86,sweepAge));
          vec2 d=p.xz-sweepWave.xz;
          layer+=vec3(2.75,1.35,.49)*afterglow*exp(-.36*dot(d,d));
        }
        if(impact.w>.001){
          vec3 d=gatePoint-impact.xyz;
          layer+=vec3(1.,.29,.044)*exp(-dot(d,d)*.27)*impact.w;
        }
        if(dragonGlow.w>.001){
          vec3 d=gatePoint-dragonGlow.xyz;
          float along=clamp(dot(d.xz,dragonAxis),-1.15,8.8);
          vec2 across=d.xz-dragonAxis*along;
          float falloff=dot(across,across)+1.3*d.y*d.y;
          float taper=1.-.44*smoothstep(1.,8.8,along);
          vec3 halo=vec3(.94,.38,.075)*exp(-.18*falloff);
          vec3 brightFold=vec3(.60,.43,.22)*exp(-.64*falloff)*billow.y;
          layer+=(halo+brightFold)*dragonGlow.w*taper;
          if(dragonFire>.01){
            float jet=clamp(-dot(d.xz,dragonAxis)-1.09,0.,dragonFire);
            vec2 spill=d.xz+dragonAxis*(jet+1.09);
            float heat=exp(-.59*dot(spill,spill)-.84*d.y*d.y);
            layer+=vec3(2.24,.36,.016)*heat*smoothstep(0.,4.,jet)*(.65+.7*billow.y);
          }
        }
        color=mix(color,layer,gate);
      }
      float local=1.+.24*bank(p,vec3(2.,8.8,-37.),vec3(12.,6.4,13.4));
      float opacity=1.-exp(-density*(b-a)*extinction*local);
      distanceSum+=sampleDepth*opacity*remain;
      rgb+=color*opacity*remain;
      remain*=1.-opacity;
    }
    #ifdef TEMPORAL
      rayData.y=distanceSum;
    #endif
    if(remain>.997&&max(rgb.r,max(rgb.g,rgb.b))<.003){
      gl_FragColor=vec4(0.);
      return;
    }
    gl_FragColor=vec4(rgb,1.-remain);
  }`;

const depthGLSL=`
  uniform sampler2D depthMap;
  uniform vec2 nearFar,targetSize;
  float eyeDepth(vec2 uv){
    float d=texture2D(depthMap,uv).r;
    return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));
  }
  float depthWeight(vec2 uv,float surface){
    float crossEdge=abs(eyeDepth(uv)-surface)/max(surface,.5);
    return 1.-smoothstep(.015,.095,crossEdge);
  }`;

// Resolve the four complementary ray phases in the volume buffer, before
// adding the scene or any emissive effects. No temporal history on camera cuts.
const denoiseFragment=`
  varying vec2 coord;
  uniform sampler2D cloudMap;
  uniform vec2 axis;
  ${depthGLSL}
  void main(){
    float surface=eyeDepth(coord);
    vec4 sum=texture2D(cloudMap,coord)*6.;
    float mass=6.;
    for(int i=-2;i<=2;i++){
      if(i==0)continue;
      vec2 uv=coord+float(i)*axis;
      float weight=(abs(i)==1?4.:1.)*depthWeight(uv,surface);
      sum+=texture2D(cloudMap,uv)*weight;
      mass+=weight;
    }
    gl_FragColor=sum/mass;
  }`;

// One bit per 8x8 tile. The glow kernel reaches 3.3 texels, so the
// padded footprint covers every tap, including partial tiles at the edges.
// Depth can only attenuate emission. A dark tile cannot bloom.
const emissionMaskFragment=`
  uniform sampler2D emission;
  void main(){
    ivec2 corner=ivec2(gl_FragCoord.xy)*8-4;
    ivec2 last=textureSize(emission,0)-1;
    float peak=0.;
    for(int y=0;y<16;y++)for(int x=0;x<16;x++){
      ivec2 p=clamp(corner+ivec2(x,y),ivec2(0),last);
      vec3 c=texelFetch(emission,p,0).rgb;
      peak=max(peak,max(c.r,max(c.g,c.b)));
    }
    gl_FragColor=vec4(step(.53,peak),0.,0.,1.);
  }`;

const compositeFragment=`
  varying vec2 coord;
  uniform sampler2D sceneMap,cloudMap,slashEmission,bossEmission;
  uniform vec2 slashTexel;
  uniform sampler2D slashMask,bossMask;
  uniform float travel,stormScene,gateLight;
  uniform bool openingClouds;
  uniform float eclipseShade;
  uniform vec4 eclipseCenter;
  uniform vec2 eclipsePulse;
  uniform vec4 eyeDisc;
  uniform float eyeOpacity;
  uniform vec4 sealArea;
  uniform vec2 sealPulse;
  uniform vec4 tempest,footprints[6];
  ${weatherGLSL}
  uniform float duel,slashBloom,slashPresent,bossBloom,bossPresent;
  ${depthGLSL}
  ${openingCloudColorGLSL}
  vec3 glowTap(sampler2D map,vec2 uv,float surface){
    vec4 emission=texture2D(map,uv);
    // Reject spread into nearer opaque surfaces, including people and columns.
    float layer=emission.a*32.;
    return emission.rgb*smoothstep(layer-.22,layer-.06,surface);
  }
  vec3 brightTap(sampler2D map,vec2 uv,float surface){
    vec3 light=glowTap(map,uv,surface);
    return light*smoothstep(.54,1.25,dot(light,vec3(.2126,.7152,.0722)));
  }
  bool mayGlow(sampler2D mask){
    return texelFetch(mask,ivec2(coord/slashTexel)/8,0).r>.5;
  }
  vec3 weaponGlow(sampler2D map,float surface,float intensity){
    vec2 spread=slashTexel*1.65;
    vec3 glow=brightTap(map,coord,surface)*.20;
    for(int i=0;i<8;i++){
      float angle=float(i)*.78539816;
      vec2 direction=vec2(cos(angle),sin(angle))*spread;
      glow+=brightTap(map,coord+direction,surface)*.075;
      glow+=brightTap(map,coord+direction*2.,surface)*.025;
    }
    // Shoulder the local HDR values before compositing over the opaque pass.
    return 1.-exp(-glow*intensity);
  }
  void main(){
    float surface=eyeDepth(coord);
    // At full resolution only reconstruct the four closest filtered
    // samples. Match each to its original depth to preserve silhouettes.
    vec2 pixel=coord*targetSize-.5,base=floor(pixel)+.5,frac=fract(pixel);
    vec4 clouds=vec4(0.);
    float mass=0.;
    for(int y=0;y<=1;y++)for(int x=0;x<=1;x++){
      vec2 corner=vec2(x,y),uv=(base+corner)/targetSize;
      vec2 f=mix(1.-frac,frac,corner);
      float w=f.x*f.y*depthWeight(uv,surface);
      clouds+=texture2D(cloudMap,uv)*w;
      mass+=w;
    }
    // A sub-pixel banner can be missing from all four low-resolution
    // depth samples. Retain the bank in front of the distant ranks.
    if(mass<.001&&surface>16.)clouds=texture2D(cloudMap,coord);
    else clouds/=max(mass,.00001);
    vec3 background=texture2D(sceneMap,coord).rgb;
    if(gateLight>.001&&surface<15.){
      float silk=smoothstep(.06,.27,background.r-max(background.g,background.b));
      vec3 lit=background*(1.06+.82*smoothstep(.32,.85,background.g));
      lit*=mix(vec3(1.),vec3(1.16+.36*smoothstep(.16,.53,background.r),.76,.86),silk);
      background=mix(background,lit,gateLight*(1.-smoothstep(11.,15.,surface)));
    }
    // Cool only the distant sky. Keep a linear path for the key light,
    // the sunlit gate and warm metal, including during the combat cut.
    float skyWeight=(1.-smoothstep(55.,76.,travel))*stormScene*smoothstep(22.,140.,surface);
    if(skyWeight>0.){
      float luma=dot(background,vec3(.213,.715,.072));
      float warm=smoothstep(.045,.46,background.r-background.b);
      vec3 silver=mix(vec3(.55,.80,1.16),vec3(1.,1.08,1.16),smoothstep(.20,.85,luma));
      vec3 cool=mix(background,luma*silver,.76)+vec3(.008,.019,.036);
      background=mix(background,mix(cool,background,warm)*(.94+.48*smoothstep(.49,1.,luma)),skyWeight);
    }
    // Grade unpremultiplied scattered light separately from the sky and
    // actors. Preserve narrow silver edges instead of lifting the whole deck.
    if(stormScene>.5&&clouds.a>.01){
      vec3 c=clouds.rgb/clouds.a;
      float L=dot(c,vec3(.213,.715,.072));
      float warm=smoothstep(.008,.19,c.r-c.b);
      float flight=1.-smoothstep(46.,72.,travel);
      float edge=smoothstep(.38,.96,L);
      float shade=.56-.1*flight;
      vec3 silver=mix(vec3(.56,.99,1.34),vec3(.84,1.,1.29),smoothstep(.10,.42,L));
      vec3 storm=mix(c,L*silver,.57)*(shade+.97*edge+.35*smoothstep(.79,1.6,L));
      float lowFog=(1.-smoothstep(0.,4.,travel))*(1.-smoothstep(.10,.38,coord.y));
      storm=mix(storm,vec3(.073,.142,.226)+.31*storm,.60*lowFog);
      // Combat clouds already carry their cool fill and warm crest light.
      float rush=smoothstep(.0,3.,travel)*(1.-smoothstep(52.,75.,travel));
      c=mix(c,vec3(.11,.145,.203)+c*.81,rush*smoothstep(37.,56.,travel));
      vec3 shaded=mix(storm,c,max(rush,max(warm,.88*duel)));
      if(openingClouds)shaded=openingCloudColor(shaded,.77);
      clouds.rgb=shaded*clouds.a;
    }
    vec3 result=background*(1.-clouds.a)+clouds.rgb;
    if(duelSky.x+duelSky.y>.001)result=lightBattlefield(result,surface,clouds.a);
    // Camera-facing occultation behind the binding seal or star core.
    // Match the emitting mesh in view space, respecting nearer silhouettes.
    if(eyeOpacity>0.&&surface>=-eyeDisc.z){
      vec2 ray=(invProj*vec4(coord*2.-1.,1.,1.)).xy;
      float r=length(ray*(-eyeDisc.z)-eyeDisc.xy)/eyeDisc.w;
      float mask=1.-smoothstep(.53,.97,r);
      result=mix(result,result*vec3(.095,.033,.041)+vec3(.022,.004,.002),mask*eyeOpacity);
    }
    // Shade the cloud surface beneath the warning, leaving opaque actors
    // and the center of the annular safe zone in their original light.
    if(sealPulse.y>0.&&clouds.a>.01){
      vec3 ray=mat3(camWorld)*(invProj*vec4(coord*2.-1.,1.,1.)).xyz;
      float z=(camWorld[3].y-sealArea.y)/max(.001,-ray.y);
      if(z>0.&&z<surface+.16){
        float r=length(camWorld[3].xz+ray.xz*z-sealArea.xz)/sealArea.w;
        float band=(1.-smoothstep(.98,1.29,r))*smoothstep(sealPulse.x-.11,sealPulse.x+.015,r);
        float cover=band*sealPulse.y*clouds.a;
        if(sealPulse.x>0.){
          vec3 tint=vec3(.052,.15,.27);
          result=mix(result,result*tint+.018*tint,cover*.93);
        }else{
          float core=1.-smoothstep(.12,1.,r);
          vec3 amber=result*vec3(.85,.38,.16)+vec3(.18,.046,.008)+core*vec3(.18,.085,.022);
          result=mix(result,amber,cover*.78);
        }
      }
    }
    if(tempest.x>0.){
      // Let the sky and mist lose their warm fill during the windup.
      // Keep nearby opaque armor and the red cape in the key light.
      float air=max(clouds.a,smoothstep(15.,32.,surface));
      float luma=dot(result,vec3(.213,.715,.072));
      vec3 bank=mix(result,luma*vec3(.36,.64,1.08),.76);
      result=mix(result,bank*(.18+.19*smoothstep(.25,1.5,luma)),tempest.x*air);
      if(tempest.w>=0.&&clouds.a>.01){
        // Intersect the view ray with the strike plane in eye-depth units.
        vec3 ray=mat3(camWorld)*(invProj*vec4(coord*2.-1.,1.,1.)).xyz;
        float z=(camWorld[3].y-tempest.y)/max(.001,-ray.y);
        if(z>0.&&z<min(36.,surface+.45)){
          vec2 hit=camWorld[3].xz+ray.xz*z;
          float scatter=0.,wake=0.;
          for(int i=0;i<6;i++){
            if(float(i)>=tempest.z)break;
            vec4 site=footprints[i];
            float age=tempest.w-site.w;
            if(age<0.)continue;
            vec2 d=(hit-site.xy)/site.z;
            float r2=dot(d,d);
            if(r2>9.)continue;
            float r=sqrt(r2);
            float front=.12+1.78*(1.-exp(-age*5.));
            float delta=(r-front)*5.;
            wake+=exp(-delta*delta)*(1.-smoothstep(.06,.52,age));
            scatter+=exp(-1.18*r2-6.*age)*(i==0?1.:.62);
          }
          float textureLight=.34+.66*smoothstep(.08,1.15,luma);
          result*=1.-.42*min(wake,1.)*clouds.a;
          result+=vec3(.085,.44,1.28)*scatter*textureLight*clouds.a;
        }
      }
    }
    if(eclipseShade>0.){
      float mistOrSky=max(clouds.a,smoothstep(19.,34.,surface));
      float dusk=mix(.44,.975,mistOrSky);
      float light=dot(result,vec3(.213,.715,.072));
      vec3 night=light*vec3(.13,.245,.425)+vec3(.003,.010,.021);
      result=mix(result,night,eclipseShade*dusk);
      if(eclipseCenter.w>0.){
        // Reflected lightning rolls across the distant army and cloud banks.
        float core=eclipsePulse.x,ring=eclipsePulse.y;
        float flash=exp(-abs(core)*9.)+.83*exp(-abs(ring)*7.);
        result+=vec3(.19,.46,.86)*flash*mistOrSky*(.14+.56*light);
        vec3 ray=mat3(camWorld)*(invProj*vec4(coord*2.-1.,1.,1.)).xyz;
        float z=(camWorld[3].y-eclipseCenter.y)/max(.001,-ray.y);
        if(clouds.a>.01&&z>0.&&z<surface+.12){
          vec2 p=camWorld[3].xz+ray.xz*z-eclipseCenter.xz;
          float r=length(p),a=atan(p.y,p.x+.0001);
          float curl=6.*a+1.37*r+5.*core+.56*sin(4.*a+.79*r);
          float strands=pow(.5+.5*cos(curl),5.)*(.66+.34*cos(17.*a+r));
          float pull=smoothstep(1.4,4.,r)*(1.-smoothstep(7.,15.,r))*(1.-smoothstep(-.2,.48,core));
          float t=ring>=0.?ring:core;
          float edge=r-16.*max(t,0.)+.36*sin(7.*a)+.24*sin(13.*a);
          float wave=exp(-abs(edge)*1.6)*smoothstep(0.,.12,t)*(1.-smoothstep(.45,.96,t));
          vec3 crest=ring>=0.?vec3(.34,.68,1.):vec3(1.,.55,.17);
          result+=(vec3(.09,.38,.81)*pull*strands+crest*wave)*clouds.a*eclipseShade*(.19+.53*light);
        }
      }
    }
    if(slashPresent>.5){
      // The cloud pass marches to opaque depth. Restore the local trail where
      // it is in front of those distant clouds, without covering opaque actors.
      vec3 gold=glowTap(slashEmission,coord,surface);
      // Composite only local emission. Compress the hottest channels before
      // adding the warm penumbra so fine threads survive on bright clouds.
      vec3 radiance=1.-exp(-gold*vec3(1.08,.84,.60));
      result+=radiance*(1.-clamp(result,0.,1.))*(.72+.23*clouds.a);
      result+=gold*vec3(.79,.47,.21);
      if(slashBloom>0.&&mayGlow(slashMask))result+=weaponGlow(slashEmission,surface,slashBloom)*vec3(.91,.39,.085);
    }
    if(bossPresent>.5){
      result+=(1.-exp(-glowTap(bossEmission,coord,surface)))*.84;
      if(bossBloom>0.&&mayGlow(bossMask))result+=weaponGlow(bossEmission,surface,bossBloom)*vec3(.44,.74,1.);
    }
    // A degenerate normal in imported geometry must not poison an HDR tile.
    if(any(isnan(result))||any(isinf(result)))result=clouds.rgb;
    gl_FragColor=vec4(clamp(result,vec3(0.),vec3(32.)),1.);
    #include <colorspace_fragment>
  }`;

export function createCloudRenderer(renderer,{terrain=false,middle=true,foreground=false,weather=null}={}){
  const flightLight=new T.Scene();
  const depth=new T.DepthTexture(1,1,T.UnsignedIntType);
  depth.minFilter=depth.magFilter=T.NearestFilter;
  const type=terrain&&renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
  const gl=renderer.getContext();
  const supported=format=>gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES);
  const colorSamples=supported(type===T.HalfFloatType?gl.RGBA16F:gl.SRGB8_ALPHA8);
  const depthSamples=supported(gl.DEPTH_COMPONENT24);
  const samples=[2,4].find(n=>colorSamples?.includes(n)&&depthSamples?.includes(n))||0;
  const beauty=new T.WebGLRenderTarget(1,1,{depthTexture:depth,type});
  beauty.texture.name='Opaque Scene and Geometry Depth';
  if(type===T.UnsignedByteType)beauty.texture.colorSpace=T.SRGBColorSpace;
  const clouds=new T.WebGLRenderTarget(1,1,{depthBuffer:false,type});
  clouds.texture.name='Cloud Scattering';
  clouds.texture.minFilter=clouds.texture.magFilter=T.LinearFilter;
  const bufferSize=new T.Vector2();
  let emissionTarget,bossTarget;
  const slashEmission={value:null},slashBloom={value:0},slashPresent={value:0},slashTexel={value:new T.Vector2()};
  const eyeDisc={value:new T.Vector4()},eyeOpacity={value:0};
  const sealArea={value:new T.Vector4()},sealPulse={value:new T.Vector2()};
  const eclipseCenter={value:new T.Vector4(0,0,0,0)},eclipsePulse={value:new T.Vector2()};
  const eclipseShade={value:0},tempest={value:new T.Vector4()};
  const footprints={value:Array.from({length:6},()=>new T.Vector4())};
  const bossEmission={value:null},bossBloom={value:0},bossPresent={value:0};
  const common={
    duelSky:{value:weather?.sky??new T.Vector4(0,0,0,0)},
    duelAir:{value:weather?.air??new T.Vector4(0,0,0,0)},
    duel:{value:0},gateLight:{value:0},
    depthMap:{value:depth},targetSize:{value:new T.Vector2(1,1)},nearFar:{value:new T.Vector2()},
    wind:{value:0},travel:{value:0}
  };
  const wakeBytes=new Uint8Array(96*4);
  const wakeMap=new T.DataTexture(wakeBytes,96,1);
  wakeMap.minFilter=wakeMap.magFilter=T.LinearFilter;
  wakeMap.needsUpdate=true;
  let previousDistance=-1,previousX=0,previousY=0;
  function emit(distance,feet){
    if(!feet||distance<previousDistance){
      wakeBytes.fill(0);
      wakeMap.needsUpdate=true;
      previousDistance=-1;
    }
    if(!feet)return;
    const end=Math.min(95,Math.floor(distance));
    for(let i=Math.max(0,Math.ceil(previousDistance));i<=end;i++){
      const t=previousDistance<0?1:T.MathUtils.clamp((i-previousDistance)/Math.max(.001,distance-previousDistance),0,1);
      wakeBytes[i*4]=Math.round(T.MathUtils.clamp((T.MathUtils.lerp(previousX,feet.x,t)+24)/48,0,1)*255);
      wakeBytes[i*4+1]=Math.round(T.MathUtils.clamp((T.MathUtils.lerp(previousY,feet.y,t)+8)/48,0,1)*255);
      wakeBytes[i*4+3]=255;
      wakeMap.needsUpdate=true;
    }
    previousDistance=distance;previousX=feet.x;previousY=feet.y;
  }
  const uniforms={
    movingDeck:{value:false},deckMotion:{value:null},
    ...common,deckEnd:{value:22},wakeMap:{value:wakeMap},densityMap:{value:makeCloudDensityTexture()},armyShelves:{value:shelfMap},
    invProj:{value:new T.Matrix4()},camWorld:{value:new T.Matrix4()},stepCount:{value:cloudQuality.medium.steps},
    highQuality:{value:false},terrainReady:{value:false},gateBanksReady:{value:false},
    billowMap:{value:null},billowsReady:{value:false},foregroundMap:{value:null},foregroundStrength:{value:0},foregroundStep:{value:.28},
    sweepWave:{value:new T.Vector4(0,0,0,1)},axeWave:{value:new T.Vector4(0,0,0,1)},sageStrike:{value:false},
    actors:{value:Array.from({length:9},()=>new T.Vector4(0,0,0,0))},prone:{value:0},
    impact:{value:new T.Vector4(0,0,0,0)},
    dragonGlow:{value:new T.Vector4()},
    dragonAxis:{value:new T.Vector2(0,1)},
    dragonFire:{value:0},
    gathering:{value:new T.Vector4()},
    foregroundOrigins:{value:[new T.Vector3(),new T.Vector3()]},
    sunDirection:{value:new T.Vector3(.13,.55,-.83).normalize()}
  };
  if(terrain){
    loadGateBillows().then(texture=>{
      uniforms.billowMap.value=texture;
      uniforms.billowsReady.value=true;
      temporal?.reset();
    }).catch(error=>console.warn('南天门使用程序云层',error));
  }
  if(foreground||terrain){
    loadForegroundCloud().then(texture=>{
      if(terrain){
        texture.generateMipmaps=true;
        texture.minFilter=T.LinearMipmapLinearFilter;
      }
      uniforms.foregroundMap.value=texture;
      uniforms.gateBanksReady.value=true;
      temporal?.reset();
    })
      .catch(error=>console.warn('近景云加载失败',error));
  }
  // Compile out whole cloud fields when their blend weight is zero.
  // The general shader handles transitions and the standalone cloud lab.
  const temporal=terrain&&!middle&&!foreground&&type===T.HalfFloatType
    ?createCloudHistory(renderer,screenVertex,uniforms):null;
  function volumePass(defines={}){
    if(temporal)defines.TEMPORAL=1;
    if(foreground)defines.FOREGROUND=1;
    return new T.ShaderMaterial({
      defines,uniforms,vertexShader:screenVertex,fragmentShader:volumeFragment,
      depthTest:false,depthWrite:false,transparent:middle,premultipliedAlpha:middle
    });
  }
  const volumeMaterial=volumePass();
  const launchPass=terrain?volumePass({LAUNCH:1}):null;
  const cruisePass=terrain?volumePass({FLYING:1,NO_WAVE:1}):null;
  const arrivalPass=terrain?volumePass({NO_WAVE:1}):null;
  const deckPass=terrain?volumePass({AT_GATE:1,NO_WAVE:1}):null;
  const wavePass=terrain?volumePass({AT_GATE:1}):null;
  function selectVolume(distance,waveActive){
    if(!terrain)return volumeMaterial;
    if(distance<=4&&uniforms.billowsReady.value)return launchPass;
    if(distance>=encounterDistance-12)return waveActive?wavePass:deckPass;
    if(waveActive)return volumeMaterial;
    return distance<=encounterDistance-26?cruisePass:arrivalPass;
  }
  const filtered=terrain&&!temporal?new T.WebGLRenderTarget(1,1,{depthBuffer:false,type}):null;
  const denoise=filtered?new T.ShaderMaterial({
    uniforms:{...common,cloudMap:{value:clouds.texture},axis:{value:new T.Vector2()}},
    vertexShader:screenVertex,fragmentShader:denoiseFragment,depthTest:false,depthWrite:false
  }):null;
  const maskTarget=()=>new T.WebGLRenderTarget(1,1,{
    format:T.RedFormat,depthBuffer:false,magFilter:T.NearestFilter,minFilter:T.NearestFilter
  });
  const slashTiles=maskTarget(),bossTiles=maskTarget();
  const maskPass=new T.ShaderMaterial({
    uniforms:{emission:{value:null}},vertexShader:screenVertex,fragmentShader:emissionMaskFragment,
    depthTest:false,depthWrite:false
  });
  function buildMask(target,tile){
    tile.setSize(Math.ceil(target.width/8),Math.ceil(target.height/8));
    maskPass.uniforms.emission.value=target.texture;
    quad.material=maskPass;
    renderer.setRenderTarget(tile);
    renderer.render(screen,flatCamera);
  }
  const compositeMaterial=new T.ShaderMaterial({
    uniforms:{...common,invProj:uniforms.invProj,camWorld:uniforms.camWorld,slashMask:{value:slashTiles.texture},bossMask:{value:bossTiles.texture},
      stormScene:{value:terrain?1:0},openingClouds:{value:false},sceneMap:{value:beauty.texture},cloudMap:{value:clouds.texture},
      slashEmission,slashBloom,slashPresent,slashTexel,bossEmission,bossBloom,bossPresent,eclipseShade,eclipseCenter,eclipsePulse,tempest,footprints,sealArea,sealPulse,eyeDisc,eyeOpacity},
    vertexShader:screenVertex,fragmentShader:compositeFragment,depthTest:false,depthWrite:false
  });
  const film=terrain?createGateFilm(renderer,screenVertex,depth,common,type):null;
  const screen=new T.Scene(),particleScene=new T.Scene(),flatCamera=new T.Camera();
  function warmEffects(scene,camera,sweep){
    const volume=new T.WebGLRenderTarget(2,2,{type,depthBuffer:false,count:temporal?2:1});
    if(temporal)volume.textures[1].format=T.RGFormat;
    const material=quad.material;
    try{
      warmFlight(renderer,scene,camera,sweep,beauty,emission=>{
        buildMask(emission,slashTiles);
        renderer.setRenderTarget(volume);
        for(const pass of [cruisePass,arrivalPass,deckPass,wavePass]){
          quad.material=pass;
          renderer.render(screen,flatCamera);
        }
      });
    }finally{volume.dispose();quad.material=material}
  }
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),volumeMaterial);
  quad.frustumCulled=false;
  screen.add(quad);
  // Submit each program once while models are being fetched. Compiling
  // against a linear target here avoids a synchronous link on the first
  // frame of a flight, transition or shock wave.
  if(terrain&&renderer.extensions.has('KHR_parallel_shader_compile')){
    const previous=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(clouds);
      const warmup=new T.Mesh(quad.geometry,[cruisePass,arrivalPass,deckPass,wavePass]);
      renderer.compile(warmup,flatCamera,screen);
    }finally{
      renderer.setRenderTarget(previous);
    }
  }
  const particles=middle?makeMidCloudParticles(common):null;
  if(particles)particleScene.add(particles.mesh);
  const lastClear=new T.Color();
  let qualityName='medium',quality=cloudQuality.medium;
  // Only adjust the volume pass. The character, emission and final image
  // stay at full drawing-buffer resolution. Long frames during a tab change
  // or a single asset upload cannot trigger a resize on their own.
  let level=0,frames=0,late=0,steady=0;
  // Keep each preset in its own range even under sustained GPU pressure.
  const budgets={high:[cloudQuality.high.maxPixels,960000,720000],
    medium:[cloudQuality.medium.maxPixels,390000,295000],low:[cloudQuality.low.maxPixels]};
  function updateVolumeBudget(dt,active){
    if(!terrain||qualityName==='low'||dt<=0||dt>.051)return;
    frames++;
    if(dt>(qualityName==='high' ? .031 : .021))late++;
    if(frames<24)return;
    if(late>=5){
      const cost=clouds.width*clouds.height;
      const limits=budgets[qualityName];
      while(level<limits.length-1&&limits[level]>cost*.86)level++;
      steady=0;
    }else{
      steady=late?0:steady+frames;
      if(steady>=(active?360:180)&&level>0){level--;steady=0}
    }
    frames=late=0;
  }
  function setQuality(name){
    if(!Object.hasOwn(cloudQuality,name))return false;
    temporal?.reset();
    qualityName=name;quality=cloudQuality[name];
    level=frames=late=steady=0;
    uniforms.stepCount.value=quality.steps;
    uniforms.highQuality.value=name==='high';
    uniforms.foregroundStep.value={low:.43,medium:.28,high:.22}[name];
    return true;
  }
  let lastWind=0;
  function renderEmission(effect,camera,target){
    target??=new T.WebGLRenderTarget(1,1,{
      type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
      minFilter:T.NearestFilter,magFilter:T.NearestFilter
    });
    const w=Math.max(1,Math.floor(bufferSize.x*.70)),h=Math.max(1,Math.floor(bufferSize.y*.70));
    if(target.width!==w||target.height!==h)target.setSize(w,h);
    effect.trackDepth(depth,w,h);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0,0);
    renderer.render(effect.emissionScene,camera);
    slashTexel.value.set(1/w,1/h);
    return target;
  }
  function render(scene,camera,distance,time,sweep,boss,waitingAtGate=false,intro=false){
    compositeMaterial.uniforms.openingClouds.value=intro;
    // Keep the textured cloud shelf beneath the far corners of the duel.
    uniforms.deckEnd.value=boss?8-duelArena.minZ:22;
    if(!temporal&&(distance>4||uniforms.billowsReady.value))updateVolumeBudget(time-lastWind,sweep?.active);
    common.duel.value=T.MathUtils.damp(common.duel.value,sweep?.active?1:0,4,
      T.MathUtils.clamp(time-lastWind,0,.1));
    // Let the illuminated mist clear as soon as the army moves in.
    common.gateLight.value=distance<encounterDistance?0:T.MathUtils.damp(
      common.gateLight.value,waitingAtGate?1:0,waitingAtGate?5:9,T.MathUtils.clamp(time-lastWind,0,.1));
    lastWind=time;
    renderer.getDrawingBufferSize(bufferSize);
    const sage=!!sweep?.sageActive;
    // Upscale the cinematic as a single image so its scene, depth and
    // emission textures stay aligned. Keep the HUD at native resolution.
    if(sage){
      const pixels=bufferSize.x*bufferSize.y;
      const scale=Math.min(.73,Math.sqrt(370000/pixels));
      bufferSize.set(Math.max(1,Math.round(bufferSize.x*scale)),Math.max(1,Math.round(bufferSize.y*scale)));
    }
    // Only multisample geometry. Budget the extra colour/depth storage on
    // large displays where native 2x pixel density already smooths edges.
    const aa=!sage&&terrain&&qualityName==='high'&&bufferSize.x*bufferSize.y<=2800000?samples:0;
    if(beauty.samples!==aa){beauty.dispose();beauty.samples=aa}
    if(beauty.width!==bufferSize.x||beauty.height!==bufferSize.y)beauty.setSize(bufferSize.x,bufferSize.y);
    let limit=budgets[qualityName][level];
    const steps=quality.steps-level*4;
    // The cinematic foreground has its own mist. Spend fewer samples on
    // the battlefield behind it, including during the landing shock wave.
    if(sage)limit=Math.min(limit,115000);
    uniforms.stepCount.value=sage?Math.min(steps,25):steps;
    const scale=Math.min(quality.scale,Math.sqrt(limit/(bufferSize.x*bufferSize.y)));
    const w=Math.max(1,Math.floor(scale*bufferSize.x)),h=Math.max(1,Math.floor(scale*bufferSize.y));
    if(!temporal)clouds.setSize(w,h);
    common.targetSize.value.set(w,h);
    common.nearFar.value.set(camera.near,camera.far);
    common.travel.value=distance;
    common.wind.value=time;
    const wave=uniforms.sweepWave.value,axe=uniforms.axeWave.value,mist=uniforms.gathering.value;
    uniforms.sageStrike.value=!!sweep?.active&&sweep.sageWave?.w<1;
    uniforms.prone.value=sweep?.active?(sweep.prone??0):0;
    uniforms.movingDeck.value=!!(sweep?.active&&sweep.cloudMotion?.active);
    uniforms.deckMotion.value=sweep?.cloudMotion?.map??null;
    if(sweep){
      uniforms.actors.value=sweep.actors;
      uniforms.impact.value.copy(sweep.impactGlow);
    }else uniforms.impact.value.w=0;
    if(sweep?.dragonGlow){
      uniforms.dragonGlow.value.copy(sweep.dragonGlow);
      uniforms.dragonAxis.value.copy(sweep.dragonAxis);
      uniforms.dragonFire.value=sweep.dragonFire??0;
    }else uniforms.dragonGlow.value.w=0;
    if(sweep){
      wave.copy(uniforms.sageStrike.value?sweep.sageWave:sweep.wave);wave.z-=distance;
      mist.copy(sweep.gathering);mist.z-=distance;
    }else{wave.w=1;mist.w=0;}
    if(sweep?.axeWave){axe.copy(sweep.axeWave);axe.z-=distance}
    else axe.w=1;
    uniforms.terrainReady.value=terrain;
    uniforms.foregroundStrength.value=foreground&&uniforms.foregroundMap.value?1-T.MathUtils.smoothstep(distance,24,39):0;
    if(uniforms.foregroundStrength.value>0){
      const fit=T.MathUtils.lerp(.6,1,T.MathUtils.smoothstep(camera.aspect,.55,1.65));
      const drift=.30*Math.sin(time*.10);
      const [left,right]=uniforms.foregroundOrigins.value;
      left.set(-23.5*fit+drift,-9.6,-10.9);
      right.set(25.8*fit+drift,-9.1,-8.3);
    }
    const previousTarget=renderer.getRenderTarget();
    const autoClear=renderer.autoClear;
    const alpha=renderer.getClearAlpha();
    renderer.getClearColor(lastClear);
    renderer.autoClear=true;
    renderer.setRenderTarget(beauty);
    if(sage)sweep.renderSageCloud();
    renderer.render(scene,camera);
    const slash=sweep?.slash;
    slashPresent.value=slash?.visible?1:0;
    if(slashPresent.value){
      emissionTarget=renderEmission(slash,camera,emissionTarget);
      slashEmission.value=emissionTarget.texture;slashBloom.value=slash.tune.bloom;
    }
    eclipseShade.value=Math.max(boss?.eclipse?.shade??0,boss?.novaShade??0);
    const eclipse=boss?.eclipse;
    eclipseCenter.value.w=0;
    if(eclipse?.active&&eclipse.pulse){
      const {x,y,z}=eclipse.target;
      eclipseCenter.value.set(x,y,z,1);
      eclipsePulse.value.copy(eclipse.pulse);
    }
    const disc=boss?.eyeBackdrop;
    eyeOpacity.value=disc?.opacity??0;
    if(disc){
      const {x,y,z}=disc.center;
      eyeDisc.value.set(x,y,z,1).applyMatrix4(camera.matrixWorldInverse);
      eyeDisc.value.w=disc.radius;
    }
    if(boss?.array?.visible){
      sealArea.value.copy(boss.array.footprint);
      sealPulse.value.copy(boss.array.pulse);
    }else sealPulse.value.set(0,0);
    tempest.value.set(0,0,0,0);
    if(boss?.field?.active){
      boss.field.atmosphere(tempest.value);
      footprints.value=boss.field.footprints;
    }
    bossPresent.value=boss?.visible?1:0;
    if(bossPresent.value){
      bossTarget=renderEmission(boss,camera,bossTarget);
      bossEmission.value=bossTarget.texture;bossBloom.value=boss.tune.bloom;
    }
    if(slashPresent.value&&slashBloom.value>0)buildMask(emissionTarget,slashTiles);
    if(bossPresent.value&&bossBloom.value>0)buildMask(bossTarget,bossTiles);
    uniforms.invProj.value.copy(camera.projectionMatrixInverse);
    uniforms.camWorld.value.copy(camera.matrixWorld);
    renderer.autoClear=false;
    const drawClouds=!terrain||distance>4||uniforms.billowsReady.value;
    if(temporal&&drawClouds)temporal.begin(camera,time,distance);
    else {
      temporal?.reset();
      renderer.setRenderTarget(clouds);
      compositeMaterial.uniforms.cloudMap.value=clouds.texture;
    }
    renderer.setClearColor(0,0);
    renderer.clear(true,false,false);
    if(particles){
      particles.update(camera,distance,quality);
      if(particles.mesh.count)renderer.render(particleScene,camera);
    }
    quad.material=selectVolume(distance,wave.w<1||axe.w<1);
    if(drawClouds){
      renderer.render(screen,flatCamera);
      if(temporal)compositeMaterial.uniforms.cloudMap.value=temporal.resolve(screen,quad,flatCamera);
      if(denoise){
        filtered.setSize(w,h);
        quad.material=denoise;
        denoise.uniforms.cloudMap.value=clouds.texture;
        denoise.uniforms.axis.value.set(1/w,0);
        renderer.setRenderTarget(filtered);
        renderer.render(screen,flatCamera);
        denoise.uniforms.cloudMap.value=filtered.texture;
        denoise.uniforms.axis.value.set(0,1/h);
        renderer.setRenderTarget(clouds);
        renderer.render(screen,flatCamera);
      }
    }
    if(film)film.begin(bufferSize.x,bufferSize.y);
    else renderer.setRenderTarget(previousTarget);
    quad.material=compositeMaterial;
    renderer.render(screen,flatCamera);
    // Flight light is nearer than the volumetric deck. Composite it against
    // opaque scene depth before the film pass spreads the hot highlights.
    if(distance>0&&distance<70)renderer.render(flightLight,camera);
    const layer=sweep?.layer;
    if(layer&&layer.scene.children.some(item=>item.visible)){
      layer.depth.value=depth;
      renderer.render(layer.scene,camera);
    }
    if(film)film.finish(screen,quad,flatCamera,previousTarget,camera,time,
      .68+(slashPresent.value?slashBloom.value*.34:0),sweep);
    renderer.setClearColor(lastClear,alpha);
    renderer.autoClear=autoClear;
  }
  function stats(){
    return {quality:qualityName,steps:uniforms.stepCount.value,width:common.targetSize.value.x,height:common.targetSize.value.y,samples:beauty.samples,
      particles:particles?.mesh.count??0,deviceWidth:beauty.width,deviceHeight:beauty.height};
  }
  return {flightLight,depth,render,setQuality,stats,emit,warmEffects,densityMap:uniforms.densityMap.value};
}
