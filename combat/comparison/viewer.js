const byId = id => document.getElementById(id);
const slider = byId('frame'), view = byId('view');
const selected = Number(new URLSearchParams(location.search).get('frame'));
let index = Math.min(frames.length - 1, Math.max(0, Math.trunc(selected || 1) - 1));
let playing = false, timer;
const regions = {Head:'头部',Spine:'腰背',Spine1:'胸背',RightArm:'右上臂',LeftArm:'左上臂',LeftForeArm:'左前臂',RightForeArm:'右前臂',LeftShoulder:'左肩',RightShoulder:'右肩'};
const notes = [
  [1,'起势按棍尾、双手、左肘和头肩的位置重新校准。原片左手较松，实机用现有的固定握拳手型。'],
  [27,'起势段可对照棍尾离脸的距离、双腕的高度和披风张开的幅度。'],
  [33,'转棍经过肩旁，随后迅速横置。可对照棍端缩短时的手位和前臂角度。'],
  [39,'横置段棍轴接近水平。可对照双臂伸展量与护腕相对胸口的位置。'],
  [74,'扫出及伸棍段可对照棍身与肩的相对高度。原片弧光掠过腰胸，实机光带位置较低。'],
  [87,'回转段原片有明显的换手、棍端透视缩短和披风滞后。实机继续保持双手约束。'],
  [121,'落棍段原片右手垂棍，左臂放下。实机仍双手合握，末尾已开始过渡回警戒姿势。']
];
function drawStill(id, prefix) {
  const el = byId(id);
  const revision = prefix === 'source' ? '' : '?v=2';
  el.style.backgroundImage = 'url("./comparison/' + prefix + '-' + Math.floor(index / 11) + '.webp' + revision + '")';
  el.style.backgroundPosition = (index % 11 * 10) + '% center';
}
function draw() {
  const f = frames[index], n = index + 1;
  slider.value = n;
  byId('counter').textContent = '第 ' + n + ' / ' + frames.length + ' 帧';
  byId('sourceTime').textContent = f.source.toFixed(3) + ' 秒';
  byId('gameTime').textContent = '出招后 ' + f.game.toFixed(3) + ' 秒';
  byId('gameTitle').textContent = '实机 · ' + view.selectedOptions[0].text;
  drawStill('source','source'); drawStill('render',view.value);
  byId('prev').disabled = index === 0; byId('next').disabled = index === frames.length - 1;
  const angle = f.sourceAngle;
  const error = Math.abs(((f.gameAngle - angle + 270) % 180) - 90);
  byId('angles').textContent = view.value === 'game' ? '正面对齐机位提供棍轴角度测量。' :
    angle == null ? '本帧原片棍轴未人工标注。' :
    '屏幕棍轴　原片 ' + angle.toFixed(1) + '°　实机 ' + f.gameAngle.toFixed(1) + '°　角差 ' + error.toFixed(1) + '°';
  const hits = f.intersections;
  byId('contact').textContent = '棍心线检测　' + (hits == null ? '此逻辑步未检测' :
    hits.length ? '与蒙皮相交 · ' + hits.map(x => regions[x] || x).join('、') : '未检出与角色蒙皮的交点');
  byId('findings').textContent = notes.find(([end]) => n <= end)[1];
  byId('landmark').value = Array.from(byId('landmark').options).some(o=>o.value===String(n)) ? n : '';
}
function stop() { clearTimeout(timer); playing = false; byId('play').textContent = '播放'; }
function seek(value) { stop(); index = Math.max(0, Math.min(frames.length - 1, value)); draw(); }
function advance() {
  if (index === frames.length - 1) { stop(); return; }
  timer = setTimeout(() => { index++; draw(); advance(); }, 1000 * (frames[index + 1].source - frames[index].source));
}
byId('play').onclick = () => {
  if (playing) { stop(); return; }
  if (index === frames.length - 1) seek(0);
  playing = true; byId('play').textContent = '暂停'; advance();
};
byId('prev').onclick = () => seek(index - 1);
byId('next').onclick = () => seek(index + 1);
slider.oninput = () => seek(Number(slider.value) - 1);
view.onchange = draw;
byId('landmark').onchange = e => { if(e.target.value) seek(Number(e.target.value) - 1); };
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'SELECT' || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault(); seek(index + (e.key === 'ArrowLeft' ? -1 : 1));
  }
});
document.addEventListener('visibilitychange', () => { if(document.hidden) stop(); });
draw();
