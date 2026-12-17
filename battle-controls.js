const defaults={block:'l',evade:' ',heavy:'k',recall:'e'};
const reserved=new Set(['w','a','s','d','j','q','g','f','r','h']);
const storageKey='battle-controls';
const changeHint='点右侧按键可修改。';

function validKey(key){
  return typeof key==='string'&&/^[a-z0-9 ]$/.test(key)&&!reserved.has(key);
}

function readSettings(){
  try{
    return JSON.parse(localStorage.getItem(storageKey))??{};
  }catch{
    return {};
  }
}

export function createBattleControls(settings){
  const stored=readSettings();
  let keys={...defaults};
  const saved=Object.fromEntries(Object.entries(defaults).map(([action,key])=>[
    action,validKey(stored.keys?.[action])?stored.keys[action]:key
  ]));
  // Preserve an existing E remap from before the new skill was added.
  if(!stored.keys?.recall)saved.recall=['e','t','y','u'].find(k=>![saved.block,saved.evade,saved.heavy].includes(k));
  if(new Set(Object.values(saved)).size===Object.keys(defaults).length)keys=saved;
  const buttons=[...settings.querySelectorAll('[data-bind-action]')];
  const keyHints=document.querySelectorAll('[data-action-key]');
  const status=settings.querySelector('#keybind-status');
  const touchToggle=settings.querySelector('#show-touch-actions');
  const comboToggle=settings.querySelector('#show-combo-hints');
  const touchActions=document.querySelector('#touch-actions');
  let listening=null;

  const label=action=>keys[action]===' '?'空格':keys[action]?.toUpperCase();
  function renderBindings(){
    for(const button of buttons){
      const action=button.dataset.bindAction;
      const name=button.dataset.actionName;
      const active=listening===button;
      button.textContent=active?'按下新按键':label(action);
      button.setAttribute('aria-label',`更改${name}按键，当前为 ${label(action)}${active?'，等待输入':''}`);
      const control=action==='recall'?document.querySelector('#return-staff'):touchActions.querySelector(`[data-touch-action="${action}"]`);
      control.setAttribute('aria-keyshortcuts',keys[action]===' '?'Space':label(action));
    }
    for(const hint of keyHints)hint.textContent=label(hint.dataset.actionKey);
  }
  function updateTouch(){
    touchActions.hidden=!touchToggle.checked;
  }
  function save(){
    try{
      localStorage.setItem(storageKey,JSON.stringify({keys,showTouch:touchToggle.checked,showCombo:comboToggle.checked}));
    }catch{}
  }
  function cancel(message=changeHint){
    listening=null;
    status.textContent=message;
    renderBindings();
  }
  for(const button of buttons){
    button.addEventListener('click',()=>{
      if(listening===button){cancel();return}
      button.focus();
      listening=button;
      status.textContent='选一个未占用的字母、数字或空格。Esc 取消。';
      renderBindings();
    });
    button.addEventListener('blur',()=>{if(listening===button)cancel()});
  }
  settings.querySelector('#reset-action-keys').addEventListener('click',()=>{
    keys={...defaults};
    cancel('已恢复默认按键。');
    save();
  });
  settings.addEventListener('toggle',()=>{if(!settings.open)cancel()});
  touchToggle.checked=stored.showTouch??matchMedia('(pointer: coarse)').matches;
  comboToggle.checked=stored.showCombo===true;
  touchToggle.addEventListener('change',()=>{updateTouch();save()});
  comboToggle.addEventListener('change',save);
  updateTouch();
  cancel();

  return {
    label,
    get showComboHints(){return comboToggle.checked},
    actionFor(key){return Object.keys(keys).find(action=>keys[action]===key)},
    capture(event){
      if(!listening||event.key==='Tab')return false;
      event.preventDefault();
      if(event.repeat||event.isComposing)return true;
      if(event.key==='Escape'){cancel('已取消改键。');return true}
      const key=event.key.toLowerCase();
      if(event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||!validKey(key)){
        status.textContent=reserved.has(key)?'这个按键已用于游戏操作，请换一个。':'请选择字母、数字或空格。';
        return true;
      }
      const action=listening.dataset.bindAction;
      const conflict=buttons.find(button=>button!==listening&&keys[button.dataset.bindAction]===key);
      if(conflict){
        status.textContent=`这个按键已用于「${conflict.dataset.actionName}」，请换一个。`;
        return true;
      }
      keys[action]=key;
      cancel('按键已保存。');
      save();
      return true;
    }
  };
}
