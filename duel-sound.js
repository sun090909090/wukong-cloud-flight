// Short synthesized metal, impact and resonance cues. Unlock audio on a
// deliberate game input. Browsers without Web Audio still show the cues.
let audio;
export function enableDuelSound(){
  if(!window.AudioContext)return;
  audio??=new AudioContext();
  if(audio.state==='suspended')audio.resume().catch(()=>{});
}
const notes={
  guard:[[1120,820,.13,.046],[1940,1820,.18,.028]],
  tap:[[174,68,.132,.083],[736,222,.054,.026]],
  thunder:[[104,31,.86,.15],[158,53,.25,.081]],
  hit:[[147,48,.21,.11],[520,122,.08,.035]],
  break:[[2130,1400,.35,.048],[1190,620,.53,.06],[192,48,.63,.11]],
  summon:[[287,581,.66,.042],[578,1168,.57,.019],[1066,1784,.53,.014]],
  sundering:[[128,32,.84,.21],[182,46,.32,.11],[1127,578,.29,.044],[2010,1786,.58,.025],[346,89,.12,.038]],
  rise:[[94,212,.86,.084],[295,592,.68,.043]]
};
// A short crack followed by two low, diffuse reflections. Reuse one
// noise buffer so a storm never allocates a sample array per discharge.
let noise;
function thunder(t){
  if(!noise){
    noise=audio.createBuffer(1,Math.ceil(audio.sampleRate*1.4),audio.sampleRate);
    const samples=noise.getChannelData(0);
    let seed=6257;
    for(let i=0;i<samples.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      samples[i]=seed/2147483648-1;
    }
  }
  for(const [delay,hz,end,level,duration] of [[0,5100,420,.24,.24],[.04,560,130,.54,1.13],[.29,340,80,.36,1.22]]){
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    const at=t+delay;
    source.buffer=noise;
    filter.type='lowpass';filter.frequency.setValueAtTime(hz,at);
    filter.frequency.exponentialRampToValueAtTime(end,at+duration*.53);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(level,at+(delay?.08:.006));
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start(at);source.stop(at+duration);
  }
}
export function sound(id){
  if(audio?.state!=='running')return;
  const t=audio.currentTime;
  if(id==='thunder')thunder(t);
  for(const [from,to,length,volume] of notes[id]){
    const o=audio.createOscillator(),gain=audio.createGain();
    o.type=from<200?'triangle':'sine';
    o.frequency.setValueAtTime(from,t);
    o.frequency.exponentialRampToValueAtTime(to,t+length);
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(volume,t+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    o.connect(gain).connect(audio.destination);
    o.start(t);o.stop(t+length);
  }
}
