const root=document.documentElement;
const buttons=document.querySelectorAll('[data-fullscreen-toggle]');
const mobileScreen=matchMedia('(pointer: coarse) and (orientation: landscape)');
const active=()=>Boolean(document.fullscreenElement||document.webkitFullscreenElement);
const request=root.requestFullscreen??root.webkitRequestFullscreen;
const exit=document.exitFullscreen??document.webkitExitFullscreen;
let changing=false;

function notice(message){
  for(const status of document.querySelectorAll('[data-fullscreen-status]'))status.textContent=message;
}

function sync(){
  const fullscreen=active();
  for(const button of buttons){
    button.parentElement.hidden=!mobileScreen.matches&&!fullscreen;
    button.textContent=fullscreen?'退出全屏':'全屏';
  }
}

async function toggle(){
  if(changing)return;
  notice('');
  changing=true;
  const fullscreen=active();
  try{
    if(fullscreen){
      await exit.call(document);
    }else{
      if(!request||!(document.fullscreenEnabled??document.webkitFullscreenEnabled??true)){
        throw new Error('Fullscreen is unavailable');
      }
      // Call from the tap itself. WebKit's legacy method takes no options.
      if(root.requestFullscreen)await request.call(root,{navigationUI:'hide'});
      else await request.call(root);
    }
  }catch{
    notice(fullscreen?'请使用浏览器或系统的返回操作退出全屏。':'当前浏览器无法全屏，请用系统浏览器打开游戏。');
  }finally{
    changing=false;
    sync();
  }
}

function onChange(){
  notice('');
  sync();
}
for(const button of buttons)button.addEventListener('click',toggle);
document.addEventListener('fullscreenchange',onChange);
document.addEventListener('webkitfullscreenchange',onChange);
// The legacy WebKit request can report refusal through an event instead of a promise.
document.addEventListener('webkitfullscreenerror',()=>{
  notice('当前浏览器无法全屏，请用系统浏览器打开游戏。');
});
mobileScreen.addEventListener('change',sync);
sync();
