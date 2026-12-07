export const openingSettings={
  cameraDistance:22.8,
  cameraHeight:4.82,
  cameraPitch:-5.6,
  armyWidth:1,
  armyDepth:52,
  armySpacing:1,
  kings:[
    {x:-68,y:-7,z:-171,height:99},
    {x:-24,y:-4,z:-178,height:99},
    {x:36,y:-9,z:-181,height:115},
    {x:73,y:-6,z:-174,height:103}
  ]
};

export function addOpeningDebug(settings,applyCamera,applyLayout){
  if(new URLSearchParams(location.search).get('debug')!=='1')return;
  const panel=document.createElement('details');
  panel.className='opening-debug';
  const title=document.createElement('summary');
  title.textContent='场景调试';
  panel.append(title);
  function slider(parent,object,key,label,min,max,step,apply){
    const row=document.createElement('label');
    const input=document.createElement('input');
    const output=document.createElement('output');
    input.type='range';
    Object.assign(input,{min,max,step,value:object[key]});
    output.value=input.value;
    row.append(label,input,output);
    input.addEventListener('input',()=>{
      object[key]=input.valueAsNumber;
      output.value=input.value;
      apply();
    });
    parent.append(row);
  }
  slider(panel,settings,'cameraHeight','相机高度',1.5,9,.05,applyCamera);
  slider(panel,settings,'cameraPitch','俯角 °',-8,27,.1,applyCamera);
  slider(panel,settings,'armyWidth','军阵宽度',.65,1.45,.01,applyLayout);
  slider(panel,settings,'armyDepth','军阵纵深',40,110,.5,applyLayout);
  slider(panel,settings,'armySpacing','士兵间距',.75,1.25,.01,applyLayout);
  for(const [index,king] of settings.kings.entries()){
    const field=document.createElement('fieldset');
    const legend=document.createElement('legend');
    legend.textContent=`天王 ${index+1}`;
    field.append(legend);
    slider(field,king,'x','横向 X',-126,126,.5,applyLayout);
    slider(field,king,'y','高度 Y',-12,45,.1,applyLayout);
    slider(field,king,'z','纵深 Z',-192,-65,.5,applyLayout);
    panel.append(field);
  }
  panel.addEventListener('keydown',event=>event.stopPropagation());
  document.body.append(panel);
  return panel;
}
