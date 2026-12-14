// Gate-local coordinates put Wukong's landing at z=0 and the guardians down -Z.
// Return extinction and depth below the soft top; the same field casts shadows.
export const gateCloudGLSL=`
  uniform vec4 duelSky,duelAir;
  uniform sampler3D billowMap;
  uniform bool billowsReady;

  // The deck atlas tiles in XZ. Its vertical axis holds the optical depth
  // profile and two density-weighted lighting integrals, not a height map.
  vec3 stormDeck(vec3 p, float rayDist, float interval, float lift, float roll){
    vec3 q=p-vec3(.26,0.,.061)*wind;
    // Integrate advection over time so phase transitions never jump the cloud atlas.
    float outer=smoothstep(4.,13.,rayDist);
    q.xz-=duelAir.z*vec2(.67,.21);
    vec2 swell=texture(densityMap,q*vec3(.017,.027,.02)).rg-.52;
    vec2 curl=texture(densityMap,q*.083+vec3(.17,.4-wind*.015,.23)+swell.x*.14).rg-.5;
    float squall=duelSky.w*outer;
    lift+=squall*(.44+1.1*curl.y+.65*swell.x);
    roll=max(roll,squall*.78);
    float flank=smoothstep(5.,12.,abs(p.x));
    float lip=smoothstep(5.,16.,-p.z);
    float depth=16.79+1.49*swell.x+.42*swell.y+.39*curl.x+.18*curl.y
        +flank*(.38+swell.x)+lip*(.62+1.72*swell.y)+lift-p.y;
    // Carry the fine curls through the same world-space flow as the
    // illuminated ridges. Attenuate them beyond the ray's sampling limit.
    vec2 tuft=texture(densityMap,q*vec3(.34,.18,.30)+vec3(.2,-.052*wind,.1)+curl.y*.18).rg-.49;
    tuft*=1.-.88*smoothstep(.10,.39,interval);
    float lace=tuft.y;
    depth+=.24*tuft.x+.12*lace;
    vec2 warp=swell*.97+curl*.33+.23*tuft;
    vec3 uv=vec3((q.xz+warp)/11.3,.5-depth/(2.14+.77*lip+.88*roll));
    // The 256 cells cover 11.3 metres. Prefilter along shallow rays
    // that would otherwise step over several bright crests at a time.
    float footprint=clamp(log2(max(1.,interval*8.5)),0.,2.65);
    float lod=max(smoothstep(5.,22.,rayDist)*1.8,footprint);
    vec3 field=textureLod(billowMap,uv,lod).rgb;
    if(field.r<.002)return vec3(0.);
    float d=clamp(field.r+field.r*(1.-field.r)*lace*2.15,0.,1.);
    vec2 lighting=clamp(field.gb/field.r,0.,1.);
    float cover=clamp(.63+1.6*swell.x+.62*swell.y+.42*curl.x,.14,1.);
    float beam=lighting.x*(.34+.88*cover)*(.97+.57*lace);
    float fill=lighting.y*(.76+.33*cover);
    // Reuse the filtered tufts for fine, wind-blown streaks in the skylight.
    fill=mix(fill,clamp(fill+.62*tuft.x+.86*lace,0.,1.),duel);
    return vec3(d*3.3,beam,fill);
  }

  // The RGB volume stores mass, sun transmission and sky exposure. Warp the
  // lookup in world space so crests unravel along the wind as the camera moves.
  vec2 cloudPlume(vec3 p,vec3 center,vec3 scale,float turn,float softness){
    vec3 local=(p-center)/scale;
    float s=sin(turn),c=cos(turn);
    local.xz=mat2(c,-s,s,c)*local.xz;
    vec3 uv=(local-foregroundMin)/(foregroundMax-foregroundMin);
    if(any(lessThan(uv,vec3(-.035)))||any(greaterThan(uv,vec3(1.035))))return vec2(0.);
    vec2 curl=texture(densityMap,p*vec3(.037,.058,.045)-wind*vec3(.011,.014,.007)).rg-.5;
    vec2 ripple=texture(densityMap,p*.086+curl.x*.17-wind*vec3(.021,.022,.007)).rg-.5;
    uv+=vec3(curl.x,.8*curl.y,-curl.x)*.15+vec3(ripple.y,ripple.x,-ripple.y)*.053;
    vec3 voxel=textureLod(foregroundMap,clamp(uv,0.,1.),max(.0,softness-1.9)).rgb;
    return vec2(voxel.r,.43*voxel.g+.57*voxel.b);
  }
  vec2 gateBanks(vec3 p){
    // Bounds of the three rear plumes, including the UV guard band
    // checked by cloudPlume. None of the five shapes extends outside it.
    if(p.y>34.9||p.y<10.9||p.z< -88.||p.z>13.)return vec2(0.);
    p.x-=.66*sin(wind*.28)+.31*sin(wind*.57);
    vec2 aerosol=vec2(0.);
    if(p.z>-11.){
      aerosol+=cloudPlume(p,vec3(-5.35,16.66,5.1),vec3(.83,.67,1.06),.29,2.65);
      aerosol+=cloudPlume(p,vec3(10.3,15.94,-.8),vec3(1.16,.46,1.35),-.78,2.5);
    }
    if(p.z< -9.){
      aerosol+=cloudPlume(p,vec3(3.5,20.6,-48.),vec3(5.8,2.92,3.8),-.62,2.9);
      aerosol+=cloudPlume(p,vec3(-19.,19.1,-25.),vec3(3.14,2.16,3.4),.42,2.9);
      aerosol+=cloudPlume(p,vec3(24.5,19.5,-29.),vec3(3.13,2.28,2.98),1.57,3.);
    }
    return aerosol;
  }
  vec2 gateCloud(vec3 p,bool fine){
    // Conservative heights for the local deck, curtain and distant shroud.
    // Compute neither the incident nor the two shadow samples in empty sky.
    if(p.y>54.1||(p.z>=-35.&&p.y>40.)||(p.z>=-10.&&p.y>25.))return vec2(0.);
    float farBank=smoothstep(20.,69.,-p.z);
    float reach=smoothstep(8.,32.,abs(p.x));
    vec3 stream=p-vec3(wind*.36,wind*.024,wind*.065);
    float localDeck=(1.-smoothstep(12.,31.,-p.z))*(1.-smoothstep(15.,32.,abs(p.x)));
    vec3 baseUV=stream*vec3(.014,.027,.020);
    vec2 base=texture(densityMap,baseUV+vec3(.31,.17,.42)).rg;
    vec3 eddy=vec3(base.y-.52,base.x-.51,base.x-base.y);
    vec2 rolls=texture(densityMap,stream*vec3(.035,.062,.043)+eddy*.39).rg;
    // Slow billows bank up behind the play area. Within reach of the camera
    // the crests are knee high, with a higher curling lip on the left flank.
    vec2 flank=(p.xz-vec2(-4.7,4.1))/vec2(4.2,5.);
    float top=17.73+.54*exp(-dot(flank,flank))+1.9*reach+8.3*farBank;
    top+=(base.x-.54)*mix(4.6,17.,farBank)+(base.y-.51)*mix(1.3,5.,farBank);
    top+=(rolls.y-.51)*mix(.96,4.3,farBank)+(rolls.x-.54)*1.30;
    if(fine){
      vec3 frayUV=stream*vec3(.082,.104,.077)+eddy*.42;
      frayUV.x-=wind*.018;
      top+=(texture(densityMap,frayUV).r-.53)*mix(.48,1.18,farBank);
    }
    // Keep variations in the density surface itself. A single flat height
    // cutoff above a denser field erases the perspective and all self-shadow.
    if(localDeck>0.){
      vec3 flow=stream*vec3(.065,.130,.081)+eddy*.27;
      vec2 foam=texture(densityMap,flow).rg;
      float deck=17.12+2.25*(rolls.x-.54)+.66*(rolls.y-.49)
        +1.65*(foam.x-.53)+.76*(foam.y-.5)+.71*(base.x-.53);
      if(fine){
        vec3 turbulent=flow*2.7+vec3(.1*foam.x,.18*foam.y,wind*.027);
        vec2 curl=texture(densityMap,turbulent).rg;
        deck+=.83*(curl.x-.55)+.42*(curl.y-.52);
        deck+=.27*(texture(densityMap,turbulent*2.63).g-.48);
      }
      float lip=smoothstep(4.,13.,-p.z);
      deck+=lip*(.82+2.24*(rolls.x-.54)+1.72*(rolls.y-.53));
      top=mix(top,deck,localDeck);
    }
    float depth=(top-p.y)/mix(mix(.58,.43,localDeck),2.2,farBank);
    float cloud=smoothstep(-.80,.97,depth)*mix(.74,1.38,smoothstep(.1,2.7,depth));
    // Thin vapour at the far bank softens the transition into the armour.
    float curtain=smoothstep(10.,29.,-p.z)*(1.-smoothstep(65.,98.,-p.z));
    float wisps=clamp(.46+1.35*(base.y-.46)+1.85*(rolls.x-.53),.06,1.);
    float canopy=28.4+9.*(base.x-.53)+6.*(rolls.y-.51)+2.*sin(p.x*.096-p.z*.053);
    float veil=curtain*.10*wisps*(1.-smoothstep(canopy-9.,canopy+1.6,p.y));
    // Wind pushes separate banks up against the guardians' lower armour.
    // Leave air between the banks so individual dark silhouettes read in depth.
    float behind=smoothstep(35.,63.,-p.z)*(1.-smoothstep(100.,117.,-p.z));
    float swell=.5+.5*cos(p.x*.119+p.z*.046+2.3*(rolls.y-.5));
    float crest=23.5+16.*swell+10.*(base.x-.54)+8.*(rolls.y-.51);
    float shroud=behind*(.025+.145*wisps*wisps)*(1.-smoothstep(crest-10.,crest+6.,p.y));
    if(fine&&behind>.001&&p.y>20.&&p.y<48.){
      vec3 curlUV=stream*vec3(.016,.026,.019)+vec3(.29,.18,.06)+eddy*.27;
      float curl=texture(densityMap,curlUV).r;
      float tendril=smoothstep(.48,.73,curl+.09*swell);
      shroud+=behind*.045*tendril*smoothstep(20.,25.,p.y)*(1.-smoothstep(crest-2.,crest+7.,p.y));
    }
    return vec2(cloud+veil+shroud,depth);
  }
`;
