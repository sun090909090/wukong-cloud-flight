// Pose times are authored in seconds. Change the four boundaries to retime the
// pose tracks, planted steps, contact window and camera together.
export const sweepingStrike={
  windup:.32, drive:.43, release:1.08, duration:1.78,
  cooldown:14,
  contactMargin:.08, multiplier:3, knockback:6, bossScale:.42,
  hitstop:.05, shake:.075, fov:2.4, strength:1.15
};
export function strikeTime(t){
  const s=sweepingStrike;
  if(t<=.38)return t/.38*s.windup;
  if(t<=.55)return s.windup+(t-.38)/.17*(s.drive-s.windup);
  if(t<=.98)return s.drive+(t-.55)/.43*(s.release-s.drive);
  return s.release+(t-.98)/.62*(s.duration-s.release);
}
export function strikePhase(t){
  const s=sweepingStrike;
  return t<s.windup?'Windup':t<s.release?'Attack':t<s.duration?'Recovery':'Idle';
}
