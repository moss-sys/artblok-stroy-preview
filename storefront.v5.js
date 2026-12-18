'use strict';
const $ = id => document.getElementById(id);
const fmt = n => new Intl.NumberFormat('ru-RU').format(n);
const money = n => fmt(n)+' ₽';
const dimensions = p => [p.w,p.d,p.h].join(' × ')+' мм';
const kind = p => p.id===6871656 ? 'Вставка для «Гальки»' : p.span ? 'Межстолбовой блок' : 'Блок для столба';
const newRelief=i=>i===1||i===3||i===6||i===7;
const backupIllustration=i=>i===5?'images/vosmigrannik.jpg':newRelief(i)?'images/block-'+i+'-v5.jpg':'images/model-'+i+'.jpg';
const unavailable=new Set();
const illustration = p => {
  const i=products.indexOf(p);
  return unavailable.has(i)?backupIllustration(i):'images/block-'+i+(newRelief(i)?'-v5.webp':'-v4.webp');
};
// JPEG fallback for devices that cannot decode WebP.
document.addEventListener('error',event=>{
  const image=event.target;
  if(!(image instanceof HTMLImageElement))return;
  const match=image.getAttribute('src')?.match(/^images\/block-(\d)-v[45]\.webp$/);
  if(match){
    const index=Number(match[1]);
    unavailable.add(index);
    image.src=backupIllustration(index);
  }
},true);
const pair = (key,value,cls='') => '<div class="pair '+cls+'"><span>'+key+'</span><b>'+value+'</b></div>';

function menu(open) {
  $('nav').classList.toggle('open',open);
  $('menu').setAttribute('aria-expanded',String(open));
  $('menu').querySelector('use').setAttribute('href',open?'#i-x':'#i-menu');
}
$('menu').onclick=()=>menu(!$('nav').classList.contains('open'));
document.addEventListener('click',e=>{if(!e.target.closest('#menu')) menu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape') menu(false)});
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('.close').onclick=()=>d.close();
  d.addEventListener('click',e=>{
    if(e.target!==d) return;
    const r=d.getBoundingClientRect();
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) d.close();
  });
});

let filter='all', allShown=false;
function renderCards(){
  $('caps').hidden=!['all','caps'].includes(filter);
  $('items').hidden=filter==='caps';
  const entries=filter==='caps'?[]:products.filter(p=>filter==='all'||(filter==='span')===p.span);
  $('items').replaceChildren();
  for(const p of entries.slice(0,allShown?entries.length:4)){
    const card=document.createElement('button');
    card.className='card';
    card.innerHTML='<span class="render"><img src="'+illustration(p)+'" alt=""></span>'+
      '<span class="kind">'+kind(p)+'</span><strong>'+p.name+'</strong><span class="dim">'+dimensions(p)+'</span>'+
      '<span class="price"><span>'+money(p.price)+' <small>/ шт.</small></span><span class="plus" aria-hidden="true">+</span></span>';
    card.onclick=()=>openProduct(p);
    $('items').append(card);
  }
  $('more').hidden=entries.length<=4;
  $('more').textContent=allShown?'Свернуть каталог':'Показать все ('+entries.length+')';
}
document.querySelectorAll('[data-filter]').forEach(button=>button.onclick=()=>{
  filter=button.dataset.filter;
  allShown=filter!=='all';
  document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  renderCards();
});
$('more').onclick=()=>{
  allShown=!allShown;
  renderCards();
  if(!allShown) $('catalog').scrollIntoView();
};
renderCards();

const lionBlock=products[6],pebbles=products[3];
// A device may have canvas disabled or run out of rendering resources.
// The price, product selector and request must remain usable in that case.
function mountViewer(canvas,preview=false){
  const stage=canvas.parentElement;
  const notice=stage.querySelector('.sceneError');
  let photo;
  function fallback(s){
    if(!photo){
      photo=document.createElement('img');
      photo.className='fallback-product';
      canvas.after(photo);
    }
    const product=s.lion?lionBlock:s.post||s.span;
    photo.src=illustration(product);
    photo.alt=product.name;
    stage.classList.add('still');
    notice.classList.remove('simple');
    notice.hidden=false;
    notice.textContent='3D недоступно · показан один блок';
  }
  try{
    if(typeof createTower==='function'&&canvas.getContext('2d'))return createTower(canvas,preview,fallback);
  }catch{}
  const noop=()=>{};
  return {set:fallback,refresh:noop,restoreScale:noop,replay:noop,reset:noop,dispose:noop};
}
const tower=mountViewer($('tower'));
let productViewer;
function openProduct(p){
  $('product').innerHTML='<div class="detailLeft"><div class="viewport"><canvas id="unitView" tabindex="0" role="img" aria-label="Вращаемая 3D-модель"></canvas><p class="sceneError" hidden>Не удалось загрузить модель. Обновите страницу.</p><div class="camera"><button data-camera="out" aria-label="Отдалить">−</button><button data-camera="in" aria-label="Приблизить">+</button><button data-camera="reset" aria-label="Исходный ракурс" title="Исходный ракурс"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9V3m0 6h6M3 9a9 9 0 1 1 0 6"/></svg></button></div></div>'+
    '<div class="render" id="original" hidden><img id="productImg" src="images/'+p.id+'.jpg" alt="Фото изделия '+p.name+'"></div>'+
    '<button class="switch" id="togglePhoto">Показать фото изделия</button></div>'+
    '<div><span class="kind">'+kind(p)+'</span><h3 id="productTitle">'+p.name+'</h3>'+
    pair('Длина',p.w+' мм')+pair('Ширина',p.d+' мм')+pair('Высота',p.h+' мм')+pair('Вес',p.kg+' кг')+
    (p===lionBlock?'<p class="lionNote">Декоративная вставка заменяет один блок «Гальки» на выбранной высоте.</p>':'')+
    pair('За штуку',money(p.price),'total')+
    '<button class="btn" id="useProduct">'+(p===lionBlock?'Добавить к «Гальке»':p.span?'Рассчитать пролёты':'Рассчитать стоимость')+'</button>'+
    '<a class="source" href="'+p.url+'" target="_blank" rel="noopener">Карточка товара в ВК</a></div>';
  $('detail').showModal();
  productViewer?.dispose();
  productViewer=mountViewer($('unitView'),true);
  productViewer.set({post:p,rows:1});
  $('togglePhoto').onclick=()=>{
    const photo=$('original').hidden;
    $('unitView').parentNode.hidden=photo;
    $('original').hidden=!photo;
    $('togglePhoto').textContent=photo?'Повернуть в 3D':'Показать фото изделия';
    if(!photo)productViewer.refresh();
  };
  $('useProduct').onclick=()=>{
    if(p.span){
      if(!$('withSpan').checked)$('onlySpan').checked=true;
      $('spanModel').value=p.id;
    }else{
      if($('onlySpan').checked)$('postsOnly').checked=true;
      $('model').value=(p===lionBlock?pebbles:p).id;
      $('withLion').checked=p===lionBlock;
      lionPosition=1;
    }
    calculate('catalog');
    $('detail').close();
    goToCalc();
  };
}
$('detail').addEventListener('close',()=>{
  if(!$('detail').open){productViewer?.dispose();productViewer=null}
});
function goToCalc(){
  tower.reset();
  location.hash='calc';
  $('calc').scrollIntoView();
}
// The catalogue and both pickers share a single source for products and prices.
const postChoices=products.filter(p=>!p.span&&p!==lionBlock);
const spanChoices=products.filter(p=>p.span);
for(const p of spanChoices)$('spanModel').add(new Option(p.name+' · '+money(p.price),p.id));
const selected=id=>products.find(p=>p.id===Number($(id).value));
const num=id=>$(id).valueAsNumber;
const fieldValue=(id,lo,hi)=>Math.max(lo,Math.min(hi,Math.round(num(id)||lo)));
const mode=()=>$('onlySpan').checked?'onlySpan':$('withSpan').checked?'withSpan':'postsOnly';
const word=(n,one,few,many)=>n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many;
const blocks=n=>fmt(n)+' '+word(n,'блок','блока','блоков');
const dimensionsCm=(width,height)=>fmt(width/10)+' × '+fmt(height/10)+' см';

let desired=200, lionPosition=1, requestedLions=null, requestedCaps=null, customBays=false;
let currentMessage='', timer, hintTimer, heightTimer;
let byPiece=false, pieceCountEdited=false, standaloneStarted=false, lastMode;

function showSelection(product){
  const sections=product.span;
  const kind=sections?'span':'post';
  if($('modelOptions').dataset.kind!==kind){
    $('modelOptions').dataset.kind=kind;
    $('modelOptions').replaceChildren();
    $('modelLabel').textContent=sections?'Блок для пролёта':'Блок для столба';
    $('modelsTitle').textContent=sections?'Выберите блок для пролёта':'Выберите блок для столба';
    for(const p of sections?spanChoices:postChoices){
      const button=document.createElement('button');
      button.type='button';
      button.value=p.id;
      button.innerHTML='<img src="'+illustration(p)+'" alt=""><strong>'+p.name+'</strong>'+
        '<span>'+money(p.price)+' за блок</span><svg class="icon" aria-hidden="true"><use href="#i-tick"/></svg>';
      button.onclick=()=>{
        const field=$(p.span?'spanModel':'model');
        field.value=button.value;
        field.dispatchEvent(new Event('change'));
        $('modelsDialog').close();
      };
      $('modelOptions').append(button);
    }
  }
  if($('modelThumb').getAttribute('src')!==illustration(product))$('modelThumb').src=illustration(product);
  $('modelName').textContent=product.name;
  $('modelPrice').textContent=money(product.price)+' за блок';
  for(const button of $('modelOptions').children)button.setAttribute('aria-pressed',String(Number(button.value)===product.id));
}
$('model').onclick=()=>{
  $('modelsDialog').showModal();
  $('modelOptions').querySelector('[aria-pressed=true]').focus();
};
function showRounding(actual){
  clearTimeout(hintTimer);
  const rounded=desired!==actual;
  $('rotateHint').hidden=rounded;
  $('heightNote').hidden=!rounded;
  if(!rounded)return;
  $('heightNote').textContent='Из целых блоков получится '+fmt(actual)+' см';
  hintTimer=setTimeout(()=>{
    $('rotateHint').hidden=false;
    $('heightNote').hidden=true;
  },4500);
}
function reportError(message){
  currentMessage='';
  $('inputError').textContent=message;
  $('inputError').hidden=false;
  $('cost').textContent='—';
  $('prepare').disabled=$('showBill').disabled=true;
}
function item(title,n,price,kg=0){
  return {title,n,price,sum:n*price,weight:n*kg};
}
function finishQuote({lines,totalBlocks,details,description,spec,title},commit){
  const cost=lines.reduce((sum,l)=>sum+l.sum,0);
  const weight=lines.reduce((sum,l)=>sum+l.weight,0);
  $('viewTitle').textContent=title;
  $('estimate').innerHTML='<div class="bill">'+lines.map(l=>'<div class="billLine"><div>'+l.title+'<small>'+fmt(l.n)+' шт. × '+money(l.price)+'</small></div><b>'+money(l.sum)+'</b></div>').join('')+'</div>'+
    details+pair('Всего блоков',fmt(totalBlocks)+' шт.')+pair('Вес блоков',fmt(weight)+' кг')+pair('Итого',money(cost),'total');
  $('billInfo').textContent=spec.onlySpan?'Доставка и монтаж считаются отдельно.':'Размеры указаны без крышек и швов. Доставка, заполнение и монтаж считаются отдельно.';
  $('prepare').disabled=$('showBill').disabled=false;
  $('cost').textContent=money(cost);
  $('cost').classList.toggle('long-price',cost>=1000000);
  $('cost').classList.toggle('extra-long',cost>=100000000000);
  $('estimate').classList.toggle('wide-sum',cost>=100000000000);
  currentMessage=['Здравствуйте! Прошу рассчитать заказ.',...description,
    ...lines.map(l=>l.title+' — '+l.n+' шт. × '+money(l.price)+' = '+money(l.sum)),
    'Ориентировочная сумма — '+money(cost)+'. Вес блоков — '+fmt(weight)+' кг.',
    'Подскажите, пожалуйста, наличие, актуальную цену и сроки отгрузки.'].filter(Boolean).join('\n');
  if(!commit)timer=setTimeout(()=>tower.set(spec),160);
  else tower.set(spec);
}

function spanDescription(span,columns,tiers,bays){
  return 'Пролётов — '+bays+', ярусов в каждом — '+tiers+', блоков в ряду — '+columns+'. Размер пролёта '+columns*span.w/10+' × '+tiers*span.h/10+' см.';
}
function quoteSpans(source,commit){
  const span=selected('spanModel');
  showSelection(span);
  $('onlyRows').hidden=byPiece;
  $('onlyQuantity').hidden=!byPiece;
  $('spanModeTitle').textContent=byPiece?'Сколько блоков':'По рядам';
  $('switchMethod').textContent=byPiece?'Указать ряды':'Ввести поштучно';
  const columns=byPiece?1:fieldValue('onlyColumns',1,50);
  const tiers=byPiece?1:fieldValue('onlyTiers',1,50);
  const bays=byPiece?1:fieldValue('onlyBays',1,9999);
  const totalBlocks=byPiece?fieldValue('pieceCount',1,Number($('pieceCount').max)):columns*tiers*bays;
  if(commit){
    if(byPiece)$('pieceCount').value=totalBlocks;
    else{
      $('onlyColumns').value=columns;
      $('onlyTiers').value=tiers;
      $('onlyBays').value=bays;
    }
  }
  if(source==='pieceCount')pieceCountEdited=true;
  const size=dimensionsCm(columns*span.w,tiers*span.h);
  $('onlyHint').textContent='Пролёт '+size+' · всего '+blocks(totalBlocks);
  const details=byPiece?pair('Размер блока',dimensions(span)):pair('Размер пролёта',size)+
    pair('Пролётов',fmt(bays)+' шт.')+pair('Блоков в пролёте',fmt(columns*tiers)+' шт.');
  finishQuote({
    lines:[item(span.name+' · пролёт',totalBlocks,span.price,span.kg)],totalBlocks,details,
    title:byPiece?(totalBlocks===1?'Один блок':'1 блок из '+fmt(totalBlocks)):(bays===1?'Один пролёт':'1 пролёт из '+fmt(bays)),
    description:['Нужны только блоки для пролётов.',byPiece?'':spanDescription(span,columns,tiers,bays)],
    spec:{onlySpan:true,byPiece,span,columns,tiers,rows:tiers}
  },commit);
}

function updateQuote(source,commit){
  const next=mode();
  const only=next==='onlySpan';
  if(lastMode!==next){
    // A customer can remove posts from an existing estimate without retyping the bays.
    if(only&&!standaloneStarted&&lastMode==='withSpan'){
      $('onlyColumns').value=$('columns').value;
      $('onlyTiers').value=$('tiers').value;
      $('onlyBays').value=$('bays').value;
    }
    if(only)standaloneStarted=true;
    $('postConfig').hidden=only;
    $('spanConfig').hidden=!only;
    $('spanFields').hidden=next!=='withSpan';
    showRounding(desired);
    lastMode=next;
  }
  $('inputError').hidden=true;
  if(only)return quoteSpans(source,commit);

  const post=selected('model'),span=next==='withSpan'?selected('spanModel'):null;
  const canLion=post===pebbles, lion=canLion&&$('withLion').checked;
  const small=post===products[2],capPrice=small?450:650,capWidth=small?300:post.w+70;
  $('capFields').hidden=!$('withCap').checked;
  showSelection(post);
  $('capPrice').textContent=money(capPrice)+' за штуку';
  $('lionPrice').textContent='+'+money(lionBlock.price-pebbles.price)+' за столб';
  $('lionChoice').hidden=!canLion;
  $('lionFields').hidden=!lion;
  $('amount').min=span?2:1;
  $('height').max=Math.ceil(1000/(post.h/10))*(post.h/10);

  // The queried height stays independent from rounding when changing the block.
  if(source==='height')desired=fieldValue('height',1,Number($('height').max));
  const rows=Math.min(Math.ceil(10000/post.h),Math.ceil(desired*10/post.h));
  const actual=rows*post.h/10;
  if(commit||source!=='height')$('height').value=actual;
  if(['model','catalog','height'].includes(source)&&commit)showRounding(actual);
  const amount=fieldValue('amount',span?2:1,10000);
  if(commit||source!=='amount')$('amount').value=amount;

  if(source==='capCount')requestedCaps=fieldValue('capCount',0,Number($('capCount').max));
  const capCount=$('withCap').checked?(requestedCaps??amount):0;
  const cover=capCount>0;
  if(commit||source!=='capCount')$('capCount').value=requestedCaps??amount;
  $('capAuto').disabled=requestedCaps===null;
  $('capAuto').textContent=requestedCaps===null?'По одной на столб':'Вернуть '+fmt(amount)+' шт.';
  $('capAuto').title=requestedCaps===null?'':'Вернуть количество по числу столбов';

  // A null requested count follows the post count until the user sets a specific quantity.
  $('lionCount').max=amount;
  if(source==='lionCount')requestedLions=fieldValue('lionCount',1,amount);
  const lionCount=lion?Math.min(requestedLions??amount,amount):0;
  if(source==='lionAt')lionPosition=Number($('lionAt').value);
  // A partial number typed on the phone must not erase the selected row.
  const lionAt=Math.min(lionPosition,rows);
  if(commit)lionPosition=lionAt;
  if(lion){
    if(commit||source!=='lionCount')$('lionCount').value=lionCount;
    $('lionOf').textContent='из '+fmt(amount);
    if($('lionAt').options.length!==rows){
      $('lionAt').replaceChildren();
      for(let i=1;i<=rows;i++)$('lionAt').add(new Option(i===1?'Сверху':i===2?'На ряд ниже':i+'-й сверху',i));
    }
    $('lionAt').value=lionAt;
    const bottom=actual-lionAt*lionBlock.h/10;
    $('lionHint').textContent='Вместо «Гальки» на высоте '+fmt(bottom)+'–'+fmt(bottom+lionBlock.h/10)+' см.';
  }

  const tiersMax=span?Math.floor(actual*10/span.h):1;
  $('tiers').max=Math.max(1,tiersMax);
  $('bays').max=Math.max(1,amount-1);
  if(source==='bays')customBays=num('bays')!==amount-1;
  if(!customBays)$('bays').value=amount-1;
  const columns=fieldValue('columns',1,50);
  const bays=span?fieldValue('bays',1,amount-1):0;
  const tiers=span?fieldValue('tiers',1,Math.max(1,tiersMax)):0;
  if(span){
    if($('spanThumb').getAttribute('src')!==illustration(span))$('spanThumb').src=illustration(span);
    if(commit){
      $('columns').value=columns;
      $('tiers').value=tiers;
      $('bays').value=bays;
    }
    $('spanHint').textContent='Между столбами — '+dimensionsCm(columns*span.w,tiers*span.h);
  }
  if(span&&tiersMax<1){
    $('spanFields').append($('inputError'));
    $('spanHint').textContent='';
    reportError('Для одного яруса «'+span.name+'» нужно хотя бы '+span.h/10+' см. Увеличьте высоту столба.');
    tower.set({post,rows,cover,capWidth,lion,lionAt});
    $('viewTitle').textContent='Один столб';
    return;
  }
  const lines=[];
  const plainBlocks=amount*rows-lionCount;
  if(plainBlocks)lines.push(item(post.name,plainBlocks,post.price,post.kg));
  if(lion)lines.push(item('Лев',lionCount,lionBlock.price,lionBlock.kg));
  if(span)lines.push(item(span.name+' · пролёт',bays*columns*tiers,span.price,span.kg));
  if(cover)lines.push(item(small?'Малая крышка':'Большая крышка',capCount,capPrice));
  const partial=lion&&lionCount<amount;
  const lionText=partial?'По одной вставке «Лев» вместо «Гальки» на '+lionCount+' из '+amount+' столбов, ряд сверху — '+lionAt+'. Остальные столбы без вставки — '+(amount-lionCount)+' шт.':
    '«Лев» вместо одного блока «Гальки» в каждом столбе, ряд сверху — '+lionAt+'.';
  const width=span?2*post.w+span.w*columns:post.w;
  const details=pair('Высота кладки',fmt(actual)+' см')+pair(span?'Ширина секции':'Ширина столба',fmt(width/10)+' см')+
    pair('Блоков в столбе',fmt(rows)+' шт.')+pair('Столбов',fmt(amount)+' шт.')+
    (lion?pair('Со «Львом»',fmt(lionCount)+' из '+fmt(amount)):'')+
    (span?pair('Пролётов',fmt(bays)+' шт.')+pair('Между столбами',fmt(columns*span.w/10)+' см'):'');
  const title=span?(bays===1?'Один пролёт':'1 пролёт из '+fmt(bays)):(partial?'Столб со «Львом»':amount===1?'Один столб':'1 столб из '+fmt(amount));
  const spec={post,rows,cover,capWidth,span,columns,tiers,lion,lionAt};
  if(partial)spec.lionCount=lionCount;
  if(cover&&capCount!==amount)spec.capCount=capCount;
  finishQuote({
    lines,totalBlocks:amount*rows+bays*columns*tiers,details,title,spec,
    description:['Столбы «'+post.name+'» — '+amount+' шт., высота кладки '+actual+' см, по '+blocks(rows)+'.',
      lion?lionText:'',span?spanDescription(span,columns,tiers,bays):'']
  },commit);
}

// Manual input, touch controls and the keyboard all use the same pricing path.
// An invalid draft must never turn into a large order by clamping on blur.
const numericFields=[...document.querySelectorAll('#calc input[type=number]')];
const drafts=new Map(), lastValid=new Map();
const validCount=field=>/^\d+$/.test(field.value)&&Number.isSafeInteger(field.valueAsNumber)&&
  field.valueAsNumber>=Number(field.min)&&field.valueAsNumber<=Number(field.max);
const currentNumber=field=>drafts.has(field)?lastValid.get(field.id):field.valueAsNumber;
function syncButtons(){
  for(const field of numericFields){
    const value=currentNumber(field),isHeight=field.id==='height';
    const min=isHeight?selected('model').h/10:Number(field.min);
    const max=Number(field.max);
    field.previousElementSibling.disabled=value<=min;
    field.nextElementSibling.disabled=(isHeight?Math.ceil(value/min)*min:value)>=max;
    field.parentElement.classList.toggle('many-digits',field.value.length>4);
    field.parentElement.classList.toggle('wide-count',field.id==='capCount'&&field.value.length>5);
    if(validCount(field)&&!drafts.has(field))lastValid.set(field.id,field.valueAsNumber);
  }
}
function explainDraft(field){
  const area=field.closest('.num-row,.lion-controls,#onlyQuantity,#capFields');
  area.after($('inputError'));
  field.setAttribute('aria-invalid','true');
  field.setAttribute('aria-errormessage','inputError');
  reportError(field.id==='capCount'?'Укажите количество крышек целым числом от нуля.':
    'Введите целое число от '+field.min+' до '+fmt(Number(field.max))+'.');
}
function calculate(source='init',commit=true){
  clearTimeout(timer);
  clearTimeout(heightTimer);
  // When a different control changes, update dependencies using valid numbers.
  // Leave the customer's draft intact unless its option has been turned off.
  for(const [field] of drafts)field.value=lastValid.get(field.id)??field.defaultValue;
  updateQuote(source,commit);
  for(const [field,draft] of drafts){
    if(field.closest('[hidden]')||(field.id==='capCount'&&source==='capAuto')){
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-errormessage');
      drafts.delete(field);
    }else{
      field.value=draft;
      field.setAttribute('aria-invalid','true');
    }
  }
  if(drafts.size)explainDraft(drafts.keys().next().value);
  syncButtons();
}
function numberChange(id,commit){
  const field=$(id);
  if(!validCount(field)){
    clearTimeout(timer);
    clearTimeout(heightTimer);
    drafts.set(field,field.value);
    explainDraft(field);
    syncButtons();
    return;
  }
  drafts.delete(field);
  field.removeAttribute('aria-invalid');
  field.removeAttribute('aria-errormessage');
  calculate(id,commit);
  if(id==='height'&&!commit){
    // Autofill can fire input without change or blur. While the keyboard is
    // active show the rounded result without replacing a partially typed value.
    heightTimer=setTimeout(()=>{
      if(drafts.size||mode()==='onlySpan')return;
      if(document.activeElement===field){
        const step=selected('model').h/10;
        showRounding(Math.ceil(desired/step)*step);
      }else calculate('height',true);
    },750);
  }
}
function stepNumber(field,direction){
  const step=field.id==='height'?selected('model').h/10:1;
  const min=field.id==='height'?step:Number(field.min);
  const base=Math.ceil((currentNumber(field)??min)/step)*step;
  field.value=Math.max(min,Math.min(Number(field.max),base+direction*step));
  numberChange(field.id,true);
}
for(const field of numericFields){
  const id=field.id;
  let editing=false;
  field.onfocus=()=>field.select();
  field.oninput=()=>{editing=true;numberChange(id,false)};
  field.onchange=()=>{editing=false;numberChange(id,true)};
  field.onblur=()=>{if(editing)field.onchange()};
  field.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();field.onchange();field.blur()}
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      e.preventDefault();
      editing=false;
      stepNumber(field,e.key==='ArrowUp'?1:-1);
    }
  };
  for(const button of field.parentElement.querySelectorAll('[data-step]')){
    button.onclick=()=>stepNumber(field,Number(button.dataset.step));
  }
}
for(const id of ['model','postsOnly','onlySpan','withSpan','spanModel','withLion','lionAt','withCap']){
  $(id).onchange=()=>{
    if(id==='model'&&selected('model')!==pebbles)$('withLion').checked=false;
    if(id==='withLion')lionPosition=1;
    if(id==='withCap'&&$('withCap').checked&&requestedCaps===0)requestedCaps=null;
    calculate(id);
    if((id==='withLion'||id==='withCap')&&$(id).checked){
      $(id).closest('.option').scrollIntoView({block:'nearest'});
    }
  };
}
$('switchMethod').onclick=()=>{
  byPiece=!byPiece;
  if(byPiece&&!pieceCountEdited)$('pieceCount').value=['onlyColumns','onlyTiers','onlyBays'].reduce((n,id)=>n*currentNumber($(id)),1);
  calculate('switchMethod');
};
$('capAuto').onclick=()=>{
  requestedCaps=null;
  calculate('capAuto');
};
$('capsAsk').onclick=()=>{
  if($('onlySpan').checked)$('postsOnly').checked=true;
  if(requestedCaps===0)requestedCaps=null;
  $('withCap').checked=true;calculate();goToCalc();
};
$('play').onclick=tower.replay;

// Move the live scene into a native modal so camera state and pointer handlers survive.
$('enlarge').onclick=()=>{
  $('viewDialog').append($('scene'));
  $('viewDialog').showModal();
  tower.refresh();
};
$('viewDialog').addEventListener('close',()=>{
  $('viewSlot').append($('scene'));
  $('enlarge').focus({preventScroll:true});
  tower.restoreScale();
});
$('showBill').onclick=()=>$('billDialog').showModal();
$('billPrepare').onclick=()=>{
  $('billDialog').close();
  $('prepare').click();
};
calculate();
$('prepare').onclick=()=>{
  calculate();
  if(!currentMessage)return;
  $('message').value=currentMessage;
  $('copied').textContent='';
  $('request').showModal();
};
$('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText($('message').value);
    $('copied').textContent='Текст скопирован. Вставьте его в сообщение ВКонтакте.';
  }catch{
    $('message').focus();
    $('message').select();
    $('copied').textContent='Текст выделен. Выберите «Копировать» на устройстве.';
  }
};
$('message').oninput=()=>$('copied').textContent='';

$('capsSee').onclick=()=>viewPhoto(-2);
const photos=[
 ['644-4','Светлые столбы и металлический штакетник'],
 ['642-1','Столбы под кирпич и горизонтальные секции'],
 ['644-1','Рельеф «Лев» с окрашенными деталями'],
 ['644-3','Окрашенные столбы у входа на участок'],
 ['643-6','Белые столбы и тёмные пролёты']
];
let active=0;
function viewPhoto(i){
  active=i;
  const hero=$('viewHero').querySelector('img');
  const [src,text]=i===-1
    ? [hero.currentSrc||hero.src,hero.alt]
    : i===-2
      ? ['images/642-0.jpg','Четырёхскатные крышки и блоки перед отправкой']
      : ['images/'+photos[i][0]+'.jpg',photos[i][1]];
  $('big').src=src;
  $('big').alt=text;
  $('caption').textContent=text;
  if(i===-1){
    const link=document.createElement('a');
    link.href='https://vk.ru/wall-193988286_405';
    link.target='_blank';
    link.rel='noopener';
    link.textContent='Фото из ВКонтакте';
    $('caption').append(' · ',link);
  }
  $('prev').hidden=$('next').hidden=i<0;
  if(!$('lightbox').open)$('lightbox').showModal();
}
photos.forEach(([file,text],i)=>{
  const button=document.createElement('button');
  button.innerHTML='<img loading="lazy" src="images/'+file+'.jpg" alt="'+text+'"><svg class="icon" aria-hidden="true"><use href="#i-expand"/></svg>';
  button.onclick=()=>viewPhoto(i);
  $('photos').append(button);
});
$('viewHero').onclick=()=>viewPhoto(-1);
$('next').onclick=()=>viewPhoto((active+1)%photos.length);
$('prev').onclick=()=>viewPhoto((active+photos.length-1)%photos.length);
$('lightbox').onkeydown=e=>{
  if(active<0)return;
  if(e.key==='ArrowRight')$('next').click();
  if(e.key==='ArrowLeft')$('prev').click();
};
