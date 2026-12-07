import * as T from 'three';

// Each wing has its own pockets of troops. Lateral positions are relative to
// the opening frame and advance is measured along the shared cloud surface.
const detachments=[
  // side, lateral center, advance, width, depth, slant, density, officer, standard
  [-1,.30,.49,.107,.084,-.33,.86,true,false],
  [-1,.54,.365,.142,.088,.30,1.06,false,true],
  [-1,.77,.50,.141,.117,-.12,1.17,true,true],
  [-1,.99,.36,.140,.092,-.26,.77,false,false],
  [-1,.41,.74,.188,.137,.22,1.12,false,true],
  [-1,.71,.83,.135,.097,-.24,1.02,false,false],
  [-1,1.01,.68,.154,.140,.18,1.16,false,true],
  [-1,.20,.91,.103,.075,-.17,.76,false,false],
  [1,.24,.68,.105,.108,.30,1.02,true,false],
  [1,.41,.395,.149,.104,-.27,1.12,false,true],
  [1,.67,.51,.109,.103,.11,.90,true,false],
  [1,.92,.43,.177,.150,.15,.96,false,true],
  [1,.55,.77,.166,.111,-.27,1.23,false,true],
  [1,.84,.86,.143,.105,-.32,1.05,false,false],
  [1,1.03,.65,.131,.131,.20,.87,false,true],
  [1,.27,.955,.149,.080,.14,.75,false,false]
];

function seededRandom(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

export function placeArmyDetachments(ground,settings,sizeFit,add){
  const {fit,startDepth,depthSpan,surface}=ground;
  const minAdvance=.295;
  const cellSize=.62*sizeFit*settings.armySpacing;
  const occupied=new Map();

  function point(side,lateral,advance){
    if(advance<minAdvance)return null;
    const inner=T.MathUtils.lerp(.207,.104,T.MathUtils.smoothstep(advance,.30,.92));
    if(lateral<inner)return null;
    const depth=startDepth+advance*depthSpan;
    const reach=(settings.cameraDistance+depth)*.935*fit;
    const x=side*lateral*reach;
    return new T.Vector3(x,surface(x,depth),-depth);
  }

  function claim(p){
    if(!p)return false;
    const col=Math.floor(p.x/cellSize),row=Math.floor(p.z/cellSize);
    for(let y=row-1;y<=row+1;y++)for(let x=col-1;x<=col+1;x++){
      const bucket=occupied.get(`${x},${y}`);
      if(bucket?.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<cellSize**2))return false;
    }
    const key=`${col},${row}`;
    if(!occupied.has(key))occupied.set(key,[]);
    occupied.get(key).push(p);
    return true;
  }

  for(const [id,unit] of detachments.entries()){
    const [side,lateral,advance,width,depth,slant,density,officer,standard]=unit;
    const random=seededRandom(10913+id*8641);
    const reach=(settings.cameraDistance+startDepth+advance*depthSpan)*.935*fit;
    const area=Math.PI*width*reach*depth*depthSpan;
    const desired=Math.max(8,Math.min(142,Math.round(area*density/(.95+settings.armySpacing**2))));
    const height=T.MathUtils.lerp(1.68,1.39,T.MathUtils.smoothstep(advance,.29,.98));
    // Officers and standards occupy different parts of each cluster.
    // Reserve these locations before filling the troop footprint.
    if(officer){
      const p=point(side,lateral+(id%2?-.06:.04),advance-depth*.64);
      if(claim(p))add('general',p,height*1.39,random(),side);
    }
    if(standard){
      const p=point(side,lateral+width*(id%2?.25:-.31),advance+depth*.21);
      if(claim(p))add('banner',p,height*(2.28+.41*random()),random(),side);
    }

    let placed=0;
    for(let attempt=0;attempt<desired*10&&placed<desired;attempt++){
      const angle=random()*Math.PI*2;
      const radius=Math.sqrt(random());
      const across=Math.cos(angle)*radius;
      const along=Math.sin(angle)*radius;
      // Unequal density, curved ends and small breaks avoid a visible grid.
      const bump=.89+.10*Math.sin(angle*3+id*.71)+.07*Math.cos(angle*5-id);
      if(radius>bump||random()<.11+.22*along*along+.10*Math.sin(across*5+id))continue;
      const u=lateral+width*(across+.18*along);
      const d=advance+depth*(along+slant*across+.26*(across*across-.3));
      const p=point(side,u,d);
      if(!claim(p))continue;
      add('soldier',p,height,random(),side);
      placed++;
    }
  }
}
