// Short synthesized metal, impact and resonance cues. Unlock audio on a
// deliberate game input. Browsers without Web Audio still show the cues.
let audio,bus,wind;
let muted=false;
try{muted=localStorage.getItem('wukong-muted')==='1'}catch{}
function mix(){
  if(bus)bus.gain.setTargetAtTime(muted||document.hidden?0:.85,audio.currentTime,.012);
}
document.addEventListener('visibilitychange',mix);
export function enableDuelSound(){
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context)return;
  if(!audio){
    try{audio=new Context()}catch{return}
    bus=audio.createGain();
    bus.gain.value=muted||document.hidden?0:.85;
    const limiter=audio.createDynamicsCompressor();
    limiter.threshold.value=-12;
    limiter.knee.value=8;
    bus.connect(limiter).connect(audio.destination);
  }
  if(audio.state!=='running')audio.resume().catch(()=>{});
}
export function bindSoundButton(button){
  function refresh(){
    button.textContent=muted?'音效 关':'音效 开';
    button.setAttribute('aria-pressed',String(!muted));
  }
  refresh();
  button.onclick=()=>{
    muted=!muted;
    try{localStorage.setItem('wukong-muted',muted?'1':'0')}catch{}
    enableDuelSound();mix();refresh();
    if(!muted)sound('ring');
  };
}
const notes={
  ring:[[784,784,.42,.067],[1175,1175,.65,.035],[2350,2348,.19,.014]],
  rock:[[154,42,.31,.15],[420,85,.12,.066]],
  win:[[392,392,.89,.076],[587,587,1.12,.047],[784,784,1.3,.034]],
  lost:[[196,98,.97,.093],[147,73,.94,.078]],
  clash:[[135,39,.32,.18],[2420,1770,.24,.054],[1650,1530,.46,.041],[490,118,.095,.065]],
  guard:[[1120,820,.13,.046],[1940,1820,.18,.028]],
  evade:[[510,1030,.14,.036],[1130,1720,.22,.028]],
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
function noiseBuffer(){
  if(!noise){
    noise=audio.createBuffer(1,Math.ceil(audio.sampleRate*1.4),audio.sampleRate);
    const samples=noise.getChannelData(0);
    let seed=6257;
    for(let i=0;i<samples.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      samples[i]=seed/2147483648-1;
    }
  }
  return noise;
}
export function flightWind(on){
  if(!audio)return;
  if(on&&!wind){
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter();
    wind=audio.createGain();
    wind.gain.value=0;
    source.buffer=noiseBuffer();source.loop=true;
    filter.frequency.value=440;
    source.connect(filter).connect(wind).connect(bus);
    source.start();
    wind.source=source;
  }
  if(!wind)return;
  wind.gain.setTargetAtTime(on?.14:0,audio.currentTime,on?.45:.06);
  if(!on){wind.source.stop(audio.currentTime+.36);wind=null}
}
const textures={
  thunder:[[0,5100,420,.24,.24],[.04,560,130,.54,1.13],[.29,340,80,.36,1.22]],
  swing:[[0,1700,240,.31,.24]],
  sweep:[[0,1100,135,.44,.42],[.05,2900,460,.16,.28]],
  tap:[[0,3600,460,.17,.09]],
  hit:[[0,4200,360,.3,.16]],
  clash:[[0,6200,650,.26,.19]],
  evade:[[0,2400,540,.19,.22]],
  rock:[[0,5400,320,.39,.25],[.064,3200,780,.22,.27],[.13,4300,980,.12,.26]]
};
const last=new Map();
export function sound(id){
  if(!audio||muted||document.hidden)return;
  const t=audio.currentTime;
  if(t-last.get(id)<.045)return;
  last.set(id,t);
  for(const [delay,hz,end,level,duration] of textures[id]||[]){
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    const at=t+delay;
    source.buffer=noiseBuffer();
    filter.type='lowpass';filter.frequency.setValueAtTime(hz,at);
    filter.frequency.exponentialRampToValueAtTime(end,at+duration*.53);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(level,at+(id==='swing'||id==='sweep'?.052:delay?.08:.006));
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    source.connect(filter).connect(gain).connect(bus);
    source.start(at);source.stop(at+duration);
  }
  for(const [from,to,length,volume] of notes[id]||[]){
    const o=audio.createOscillator(),gain=audio.createGain();
    o.type=from<200?'triangle':'sine';
    o.frequency.setValueAtTime(from,t);
    o.frequency.exponentialRampToValueAtTime(to,t+length);
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(volume,t+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    o.connect(gain).connect(bus);
    o.start(t);o.stop(t+length);
  }
}
