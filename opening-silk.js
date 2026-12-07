// The imported cape has a separate UV island for each face. Paint in cloth
// coordinates so the border follows the rolled hem through both wind targets.
import * as T from 'three';
export function brocade(){
  const c=document.createElement('canvas'); c.width=768;c.height=1024;
  const g=c.getContext('2d');g.lineCap='round';g.lineJoin='round';
  function curl(x,y,r,angle,flip){
    g.save();g.translate(x,y);g.rotate(angle);g.scale(flip*r,r);
    g.beginPath();g.moveTo(-1.35,.45);g.bezierCurveTo(-.7,.42,-.88,-.65,-.27,-.81);
    g.bezierCurveTo(-.04,-1.27,.48,-1.1,.55,-.74);g.bezierCurveTo(1.06,-.85,1.27,-.23,.9,.03);
    g.bezierCurveTo(.7,.22,.34,.11,.39,-.11);g.bezierCurveTo(.48,-.38,.76,-.29,.68,-.16);
    g.moveTo(-1.03,.34);g.bezierCurveTo(-.62,.31,-.38,-.41,.02,-.43);
    g.bezierCurveTo(.28,-.44,.26,-.2,.1,-.13);
    g.lineWidth=.075;g.stroke();g.restore();
  }
  g.strokeStyle='#fff';g.lineWidth=3;
  for(const inset of [7,17]){
    g.beginPath();g.moveTo(inset,0);g.lineTo(inset,1024-inset);g.lineTo(768-inset,1024-inset);g.lineTo(768-inset,0);g.stroke();
  }
  for(let i=0;i<7;i++)curl(62+i*108,958+(i%2)*11,43,-.12,1);
  for(const side of [-1,1]){
    for(let i=0;i<5;i++)curl(side<0?40:728,875-i*99,28+i*-.9,side*1.23,side);
    curl(side<0?112:656,868,72,side*.5,side);
  }
  const t=new T.CanvasTexture(c);t.anisotropy=4;return t;
}
