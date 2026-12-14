// Shared gate-local limits for footsteps, combat displacement and telegraphs.
function arena(halfWidth,minZ,maxZ){
  return Object.freeze({
    halfWidth,minZ,maxZ,
    x:value=>Math.max(-halfWidth,Math.min(halfWidth,value)),
    z:value=>Math.max(minZ,Math.min(maxZ,value)),
    contains:(x,z)=>Math.abs(x)<=halfWidth&&z>=minZ&&z<=maxZ,
    confine(p){p.x=this.x(p.x);p.z=this.z(p.z)}
  });
}

export const guardArena=arena(12,-19,6);
export const duelArena=arena(15,-22,9);
