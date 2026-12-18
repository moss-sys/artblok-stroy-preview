'use strict';
let materialTask,chippedTask,reliefTask;
const meshes=new Map(), readyModels=new Map();

function decodeMaterial(name){
  const [file,aspect]={
    Material:['material-v4',1],Chipped:['chipped-v4',2],Relief:['relief-v5',2/3]
  }[name];
  return new Promise((resolve,reject)=>{
    const image=new Image();
    const timeout=setTimeout(()=>reject(new Error('Время загрузки фактуры истекло')),12000);
    image.onload=()=>{
      clearTimeout(timeout);
      try{
        const cv=document.createElement('canvas');
        cv.width=image.naturalWidth;
        cv.height=image.naturalHeight;
        if(cv.width!==cv.height*aspect||cv.width<512)throw Error('Размер фактуры');
        const ctx=cv.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        resolve(Masonry.material(ctx.getImageData(0,0,cv.width,cv.height)));
      }catch(err){reject(err)}
    };
    image.onerror=()=>{clearTimeout(timeout);reject(new Error('Фактура недоступна'))};
    image.src=window['offline'+name]||'images/'+file+'.webp';
  }).catch(()=>name==='Material'?Masonry.material(null):null);
}
async function loadMaterial(id){
  if(!materialTask)materialTask=decodeMaterial('Material');
  if(id===1||id===3||id===6||id===7){
    if(!reliefTask)reliefTask=decodeMaterial('Relief');
    const [main,relief]=await Promise.all([materialTask,reliefTask]);
    // A flat cube would misrepresent the product. If the shape data is
    // missing, use the matching pre-rendered picture and retry on selection.
    if(!relief){reliefTask=null;throw Error('Не загружена форма блока')}
    return {...main,relief};
  }
  if(id!==4)return materialTask;
  if(!chippedTask)chippedTask=decodeMaterial('Chipped');
  const [main,chips]=await Promise.all([materialTask,chippedTask]);
  return {...main,chips,fallback:main.fallback||!chips};
}
function getMesh(id,capWidth=0){
  const key=id===9?'cap'+capWidth:id;
  if(!meshes.has(key))meshes.set(key,loadMaterial(id).then(material=>{
    const p=id===9?{w:capWidth,d:capWidth,h:capWidth*.19}:products[id];
    const mesh=Masonry.model(p,id,material);
    readyModels.set(key,mesh);
    return mesh;
  }).catch(error=>{meshes.delete(key);throw error}));
  return meshes.get(key);
}

// A dimension belongs to an edge in 3D space. Pick the edge that faces the
// viewer, keeping the longer side readable a little longer on a wide fence.
function measureEdges(scene,yaw,previous){
  const W=scene.masonryWidth,D=scene.masonryDepth;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const a=Math.abs(s)*Math.sqrt(D),b=Math.abs(c)*Math.sqrt(W);
  const end=a>b*(previous===undefined?1:previous ? 0.93:1.07);
  const sx=s<0?-1:1,sz=c<0?-1:1;
  const near=end?[[sx*W/2,D/2],[sx*W/2,-D/2]]:[[-W/2,sz*D/2],[W/2,sz*D/2]];
  const right=near[(near[0][0]*c-near[0][1]*s)>(near[1][0]*c-near[1][1]*s)?0:1];
  return {end,near,right,length:end?D:W};
}

// Model-space coordinates in mm. One representative bay shares its end posts
// with adjacent bays; the invoice always uses the specified total post count.
function layoutFence(s){
  const pieces=[];
  const height=s.onlySpan?s.tiers*s.span.h:s.rows*s.post.h;
  const bay=s.span?s.span.w*s.columns:0;
  const pitch=bay+(s.post?.w||0);
  const postIndex=products.indexOf(s.post);
  const addPost=(n,x)=>{
    for(let i=0;i<s.rows;i++){
      const lion=s.lion&&n<(s.lionCount??2)&&i===s.rows-s.lionAt;
      pieces.push({id:lion?6:postIndex,key:'p'+n+'-'+i,x,y:(i+.5)*s.post.h,order:i,side:n});
    }
    if(s.cover&&n<(s.capCount??2))pieces.push({id:9,key:'c'+n,x,y:height+s.capWidth*.095,order:s.rows,side:n});
  };
  if(s.span){
    if(!s.onlySpan){addPost(0,-pitch/2);addPost(1,pitch/2)}
    for(let j=0;j<s.tiers;j++)for(let i=0;i<s.columns;i++)
      pieces.push({id:products.indexOf(s.span),key:'w'+j+'-'+i,x:(i+.5-s.columns/2)*s.span.w,y:(j+.5)*s.span.h,order:j,wall:true,column:i});
  }else addPost(0,0);
  // Measure masonry to the outside of its blocks. Caps count for framing only.
  if(s.onlySpan)return {pieces,height,fullHeight:height,width:bay,depth:s.span.d,bay,
    masonryWidth:bay,masonryDepth:s.span.d};
  const edge=s.cover?s.capWidth:s.post.w;
  return {pieces,height,fullHeight:height+(s.cover?s.capWidth*.19:0),width:edge+(s.span?pitch:0),depth:s.cover?s.capWidth:s.post.d,bay,
    masonryWidth:s.post.w+(s.span?pitch:0),masonryDepth:s.post.d};
}

function createTower(canvas,preview=false,fallback=()=>{}){
  const ctx=canvas.getContext('2d');
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')||{matches:false};
  const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
  const ease=t=>t*t*(3-2*t);
  const cache=new Map(),used=new Set();
  function releaseSurfaces(){
    for(const [key,item] of cache)if(!used.has(key)){
      item.off.width=0;item.off.height=0;
      cache.delete(key);
    }
  }
  let scene=null, token=0, yaw=.34, tilt=.25, zoom=1, active=null, state=null;
  let lastEnd,intersection,disposed=false;
  let raf=0, transition=null, visible=preview, observer,dragging=false,prevKey='';
  const stage=canvas.parentElement;
  const readout=stage.querySelector('.sceneError');
  function failed(spec){
    prevKey='';transition=null;scene=null;used.clear();releaseSurfaces();
    fallback(spec);
  }
  const request=()=>{
    if(!raf&&visible&&!disposed)raf=requestAnimationFrame(now=>{
      try{draw(now)}catch(error){
        if(state)failed(state);
        console.warn('Предпросмотр модели недоступен',error);
      }
    });
  };
  function sprite(id,capWidth,scale,turned){
    const key=id===9?'cap'+capWidth:id;
    const mesh=readyModels.get(key);
    const slot=turned?key+'-back':key;
    const moving=dragging&&!!mesh.shellCount;
    used.add(slot);
    const den=Math.min(dragging?336:1440,Math.max(96,Math.ceil(scale*mesh.w*(dragging?1:1.4)/48)*48))/mesh.w;
    const item=cache.get(slot);
    if(item&&item.yaw===yaw&&item.tilt===tilt&&item.den===den&&item.moving===moving)return item;
    const r=Masonry.render(mesh,turned?yaw+Math.PI:yaw,tilt,den,moving);
    const off=item?.off||document.createElement('canvas');
    off.width=r.width;off.height=r.height;
    const target=off.getContext('2d');
    if(!target)throw Error("Невозможно создать буфер");
    const data=target.createImageData(r.width,r.height);
    data.data.set(r.pixels);
    target.putImageData(data,0,0);
    const entry={off,yaw,tilt,den,moving,w:r.width/r.scale,h:r.height/r.scale};
    cache.set(slot,entry);
    return entry;
  }
  function fit(layout,width,height){
    const sy=Math.sin(tilt),cy=Math.cos(tilt);
    const projectedWidth=layout.width*Math.abs(Math.cos(yaw))+layout.depth*Math.abs(Math.sin(yaw));
    const projectedHeight=layout.fullHeight*cy+sy*(layout.depth*Math.abs(Math.cos(yaw))+layout.width*Math.abs(Math.sin(yaw)));
    const clearance=preview?0:Math.min(68,width*.24);
    return Math.min((width-clearance)*.88/projectedWidth,height*.84/projectedHeight)*zoom;
  }

  function draw(now){
    raf=0;
    if(!scene||!visible||!canvas.clientWidth||!canvas.clientHeight||disposed)return;
    const ratio=Math.min(2.5,window.devicePixelRatio||1.5,4096/Math.max(canvas.clientWidth,canvas.clientHeight));
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    if(transition&&transition.begin==null)transition.begin=now;
    const anim=transition;
    const ms=anim?now-anim.begin:100000;
    const mix=anim?ease(clamp(ms/anim.slide)):1;
    const before=anim?.before||scene;
    const measure=!preview&&zoom<=1.04;
    const availableHeight=Math.max(1,h-(measure?30:0));
    const scale=fit(before,w,availableHeight)*(1-mix)+fit(scene,w,availableHeight)*mix;
    const mid=(before.fullHeight*(1-mix)+scene.fullHeight*mix)/2;
    const focus=state.lion&&zoom>1 ? (state.rows-state.lionAt+.5)*state.post.h : mid;
    const aim=mid+(focus-mid)*Math.max(0,1-1/zoom);
    const cx=w/2-(preview?0:20),cy=availableHeight/2+aim*scale*Math.cos(tilt);
    const project=Masonry.project(yaw,tilt);
    const xy=(x,y,z=0)=>{const a=project(x,y,z);return [cx+a[0]*scale,cy+a[1]*scale]};
    const order=[];
    let unfinished=false;
    for(const obj of anim?.list||scene.pieces){
      let alpha=1,x=obj.x,y=obj.y;
      if(anim){
        const t=clamp((ms-obj.start)/obj.duration);
        if(t<1||mix<1)unfinished=true;
        const blend=ease(t);
        if(obj.from){
          x=obj.from.x+(x-obj.from.x)*mix;
          y=obj.from.y+(y-obj.from.y)*mix;
          if(obj.out||obj.from.id!==obj.id)alpha=obj.out?1-blend:blend;
          if(obj.id===9&&obj.from.y!==obj.y)y+=Math.sin(Math.PI*mix)*175;
        }else{
          const progress=obj.out?1-t:t;
          alpha=clamp(progress*2);
          const delta=(1-progress)**2;
          if(obj.wall)x+=delta*state.spanWidth*.72;
          else if(obj.side===1&&anim.split){x*=mix;alpha=mix}
          if(!anim.split||obj.wall)y+=delta*(obj.wall?55:Math.min(240,110/scale));
        }
      }
      if(alpha>.001)order.push({...obj,x,y,alpha});
    }
    order.sort((a,b)=>Math.sign(Math.sin(yaw))*(a.x-b.x)||a.y-b.y);
    // Project every contact shadow onto the same XZ ground plane as its
    // block. In an end view, the long axis foreshortens with the model.
    const C=Math.cos(yaw),S=Math.sin(yaw),T=Math.sin(tilt);
    function cast(x,radiusX,radiusZ,opacity){
      const [u,v]=xy(x,0);
      const rx=radiusX*scale,rz=radiusZ*scale;
      ctx.save();
      ctx.transform(C*rx,S*T*rx,-S*rz,C*T*rz,u,v);
      const g=ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,'rgba(39,31,20,'+opacity+')');
      g.addColorStop(.55,'rgba(39,31,20,'+(opacity*.49)+')');
      g.addColorStop(1,'rgba(39,31,20,0)');
      ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    }
    let from=Infinity,to=-Infinity,depth=0,opacity=0;
    for(const obj of order){
      if(obj.order!==0||obj.id===9)continue;
      const block=products[obj.id];
      if(!obj.wall){
        cast(obj.x,block.w*.95,block.d*.95,.4*obj.alpha);
        continue;
      }
      const radius=block.w*obj.alpha/2;
      from=Math.min(from,obj.x-radius);
      to=Math.max(to,obj.x+radius);
      opacity=Math.max(opacity,obj.alpha);
      depth=block.d;
    }
    if(to>from)cast((to+from)/2,(to-from)*.55+depth*.37,depth*.94,.29*opacity);
    used.clear();
    // On a change of height, use one resolution until assembly finishes.
    // This avoids rebuilding every detailed mesh on each intermediate frame.
    const qualityScale=anim?fit(scene,w,availableHeight):scale;
    for(const o of order){
      // The opposite faces of a relief block are interchangeable. Alternate
      // them through the wall, keeping each stone in place as the camera moves.
      const turn=(o.id===1||o.id===3||o.id===7)&&
        ((o.order*7+(o.column||0)*3+(o.side||0)*2)%5>=3);
      const unit=sprite(o.id,o.capWidth||state.capWidth,qualityScale*ratio,turn);
      const [x,y]=xy(o.x,o.y);
      ctx.globalAlpha=o.alpha;
      ctx.drawImage(unit.off,x-unit.w*scale/2,y-unit.h*scale/2,unit.w*scale,unit.h*scale);
    }
    ctx.globalAlpha=1;
    if(measure&&mix>.55){
      const edge=measureEdges(scene,yaw,lastEnd);
      lastEnd=edge.end;
      const [A,B]=edge.near.map(([x,z])=>xy(x,0,z));
      const [rx,rz]=edge.right;
      const y0=xy(rx,0,rz)[1];
      const len=scene.height*scale*Math.cos(tilt);
      const off=scale*(scene.width*Math.abs(Math.cos(yaw))+scene.depth*Math.abs(Math.sin(yaw)))/2;
      const x=Math.min(w-33,cx+off+22);
      const labelX=clamp((A[0]+B[0])/2,34,w-34);
      // The text stays horizontal below the projected endpoints, including
      // when the user turns a long bay exactly end-on.
      const base=Math.max(A[1],B[1]);
      ctx.save();
      ctx.globalAlpha=ease((mix-.55)/.45);
      ctx.strokeStyle='#878f8b';ctx.lineWidth=1;
      ctx.beginPath();
      ctx.moveTo(x,y0);ctx.lineTo(x,y0-len);
      for(const tick of [y0,y0-len]){ctx.moveTo(x-3.5,tick);ctx.lineTo(x+3.5,tick)}
      const distance=Math.max(1,Math.hypot(B[0]-A[0],B[1]-A[1]));
      const dx=(B[1]-A[1])/distance*3.5,dy=(A[0]-B[0])/distance*3.5;
      ctx.moveTo(A[0],A[1]+11);ctx.lineTo(B[0],B[1]+11);
      for(const [u,v] of [A,B]){ctx.moveTo(u-dx,v+11-dy);ctx.lineTo(u+dx,v+11+dy)}
      ctx.stroke();
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#404543';
      ctx.font='600 13px Montserrat, Arial';
      ctx.fillText(edge.length/10+' см',labelX,Math.min(h-11,base+26));
      ctx.translate(x+16,clamp(y0-len/2,34,h-34));ctx.rotate(-Math.PI/2);
      ctx.fillText(scene.height/10+' см',0,0);
      ctx.restore();
    }
    if(unfinished)request();
    else{transition=null;releaseSurfaces()}
  }

  function animate(before,after,force){
    if(reduced.matches||preview)return null;
    const old=new Map((force?[]:before.pieces).map(o=>[o.key,o]));
    const split=!force&&!before.bay&&after.bay;
    const delay=Math.min(135,1280/(state.rows+1));
    const blockHeight=(state.post||state.span).h;
    const slide=split||before.bay!==after.bay?540:420;
    const list=[];
    for(const p of after.pieces){
      const from=old.get(p.key);
      old.delete(p.key);
      const start=from||split&&!p.wall?0:p.wall?(split?300:0)+Math.min(1150,p.order*95+p.column*48):force?p.order*delay:Math.max(0,p.order-before.height/blockHeight)*delay;
      const entry={...p,from,start,duration:from?slide:p.wall?350:390};
      if(from&&from.id!==p.id)list.push({...entry,id:from.id,out:true});
      list.push(entry);
    }
    for(const p of old.values())list.push({...p,out:true,start:Math.min(500,Math.max(0,before.height/blockHeight-p.order-1)*90),duration:260});
    return {before:force?after:before,list,split,slide,begin:null};
  }
  async function set(s,force=false){
    const layout=layoutFence(s);
    const key=[s.post?.id,s.rows,s.cover,s.lion,s.lionAt,s.span?.id,s.columns,s.tiers,
      s.onlySpan,s.byPiece,s.lion&&s.lionCount===1,s.cover&&s.capCount===1].join('|');
    if(disposed||(!force&&key===prevKey))return;
    prevKey=key;
    const serial=++token;
    for(const o of layout.pieces)if(o.id===9)o.capWidth=s.capWidth;
    const ids=[...new Set(layout.pieces.map(o=>o.id))];
    try{
      await Promise.all(ids.map(i=>getMesh(i,s.capWidth)));
      if(token!==serial)return;
      stage.classList.remove('still');
      const simple=ids.some(id=>readyModels.get(id===9?'cap'+s.capWidth:id).mat.fallback);
      if(readout){
        readout.hidden=!simple;
        readout.classList.toggle("simple",simple);
        if(simple)readout.textContent="Упрощённая фактура";
      }
      lastEnd=undefined;
      const old=scene;
      const reset=force||!old||state.post?.id!==s.post?.id;
      state={...s,spanWidth:s.span?.w||state?.spanWidth||400};
      scene=layout;
      transition=animate(old||scene,scene,reset);
      const label=preview?(s.post.span?'Блок для пролёта':s.post===products[6]?'Вставка':'Блок для столба'):
        s.onlySpan?(s.byPiece?'Блок для пролёта':'Пролёт'):s.span?'Два столба и пролёт':'Столб';
      canvas.setAttribute('aria-label',label+' — '+(s.post||s.span).name+', высота '+layout.height/10+
        ' см, ширина '+layout.masonryWidth/10+' см, глубина '+layout.masonryDepth/10+' см. Для поворота перетащите модель или используйте клавиши со стрелками.');
      request();
    }catch(error){
      if(serial!==token)return;
      failed(s);
      console.warn('Ошибка загрузки 3D-модели',error);
    }
  }
  function reset(){
    yaw=.34;tilt=.25;zoom=1;lastEnd=undefined;request();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(active||e.button!==0)return;
    try{canvas.setPointerCapture(e.pointerId)}catch{return}
    active={x:e.clientX,y:e.clientY,id:e.pointerId};
  });
  canvas.addEventListener('pointermove',e=>{
    if(!active||active.id!==e.pointerId)return;
    yaw-=(e.clientX-active.x)*.012;
    tilt=clamp(tilt+(e.clientY-active.y)*.007,.035,1.3);
    active.x=e.clientX;active.y=e.clientY;
    dragging=true;request();
  });
  function release(e){
    if(active?.id!==e.pointerId)return;
    active=null;dragging=false;request();
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,release);
  canvas.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;
    e.preventDefault();
    if(e.key==='Home')reset();
    else if(e.key==='ArrowLeft'||e.key==='ArrowRight')yaw+=e.key==='ArrowLeft' ? 0.3:-.3;
    else tilt=clamp(tilt+(e.key==='ArrowUp' ? 0.12:-.12),.035,1.3);
    request();
  });
  canvas.ondblclick=reset;
  stage.querySelectorAll('[data-camera]').forEach(button=>button.onclick=()=>{
    if(button.dataset.camera==='reset')reset();
    else zoom=clamp(zoom*(button.dataset.camera==='in'?1.25:.8),.6,3);
    request();
  });
  if('ResizeObserver'in window){observer=new ResizeObserver(request);observer.observe(canvas)}
  else window.addEventListener('resize',request);
  if('IntersectionObserver'in window&&!preview){
    intersection=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      if(visible)request();
    });
    intersection.observe(canvas);
  }else visible=true;
  function dispose(){
    token++;disposed=true;visible=false;
    cancelAnimationFrame(raf);
    observer?.disconnect();intersection?.disconnect();
    window.removeEventListener('resize',request);
    used.clear();releaseSurfaces();
    canvas.width=0;canvas.height=0;
  }
  return {set,reset,refresh:request,restoreScale(){zoom=1;request()},dispose,replay(){if(state)set(state,true)}};
}
