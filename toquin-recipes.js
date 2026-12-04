/* TOQUIN APP · Recetas compartidas desde Juan Beltran. Crear recetas, añadir MP, editar cantidades y precios. */
(() => {
  'use strict';
  const FUNCTION_URL='https://sopvoedhxwuwbmvkysua.supabase.co/functions/v1/toquin-recipes';
  const FUNCTION_KEY='sb_publishable_KMKqGqxC27pXxKSufAf8QA_g5dqFKoH';
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n=v=>{const x=Number(v);return Number.isFinite(x)?x:0};
  const money=v=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(n(v));
  const pct=v=>(n(v)*100).toFixed(1).replace('.',',')+'%';
  let formOpen=false;
  let data=null, role='', selected=null, query='', category='all', timer=null, busy=false, root=null, lastError='', getAccessToken=null;
  const unitCost=i=>{const q=n(i.pack)*(n(i.yield||100)/100);return q>0?n(i.price)/q:0};
  const recipeById=(R,id)=>(R.recipes||[]).find(r=>r.id===id);
  const recipeCostPerPortion=(rec,R,path=new Set())=>{
    if(!rec||path.has(rec.id))return 0;
    const next=new Set(path);next.add(rec.id);
    const ings=Object.fromEntries((R.ingredients||[]).map(i=>[i.id,i]));
    const base=(rec.items||[]).reduce((sum,it)=>{
      const ing=ings[it.ing];
      if(ing)return sum+unitCost(ing)*n(it.qty);
      const sub=recipeById(R,it.ing);
      return sum+(sub?recipeCostPerPortion(sub,R,next)*n(it.qty):0);
    },0);
    return base*(1+n(rec.error??R.settings?.error)/100)/Math.max(n(rec.portions)||1,1);
  };
  const calc=(rec,R)=>{
    const ings=Object.fromEntries((R.ingredients||[]).map(i=>[i.id,i]));
    const lines=(rec.items||[]).map(it=>{
      const mp=ings[it.ing],sub=!mp&&(it.type==='recipe'||recipeById(R,it.ing)),subRec=sub?recipeById(R,it.ing):null;
      const uc=mp?unitCost(mp):subRec?recipeCostPerPortion(subRec,R,new Set([rec.id])):0;
      const ing=mp||(subRec?{id:subRec.id,name:subRec.name,unit:subRec.portionUnit||'porción',price:uc,pack:1,yield:100,subrecipe:true}:null);
      return {it,ing,uc,cost:uc*n(it.qty),subrecipe:!!subRec};
    });
    const base=lines.reduce((a,l)=>a+l.cost,0),err=n(rec.error??R.settings?.error)/100,total=base*(1+err);
    const portions=Math.max(n(rec.portions)||1,1),per=total/portions,price=n(rec.price);
    const target=n(rec.target??R.settings?.target)/100,opex=n(rec.opex??R.settings?.opex??0)/100;
    const opexAmt=price*opex,gross=price-per,net=gross-opexAmt,margin=price>0?net/price:0;
    const foodCost=price>0?per/price:0;
    lines.forEach(l=>l.share=base>0?l.cost/base:0);
    const missing=lines.filter(l=>!l.ing||(!l.subrecipe&&!(n(l.ing.price)>0))).map(l=>l.ing?.name||'Ingrediente eliminado');
    const den=1-target-opex;
    return {lines,base,err,total,portions,perPortion:per,price,margin,foodCost,opex,opexAmt,net,netTotal:net*portions,target,suggested:den>0?per/den:0,missing};
  };
  const catName=(R,id)=>R.categories?.find(c=>c.id===id)?.name||'Sin categoría';
  async function request(payload){
    const token=await getAccessToken?.();
    if(!token)throw new Error('No se encontró una sesión activa de TOQUIN.');
    const response=await fetch(FUNCTION_URL,{
      method:'POST',
      headers:{'Content-Type':'application/json',apikey:FUNCTION_KEY,Authorization:'Bearer '+token},
      body:JSON.stringify(payload)
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'Error al consultar las recetas.');
    return result;
  }
  async function pull(){
    if(!getAccessToken||busy||document.visibilityState==='hidden')return;
    busy=true;
    try{
      data=await request({action:'get'});
      if(selected)selected=(data.recipes||[]).find(r=>r.id===selected.id)||null;
      lastError='';
      const ae=document.activeElement,editing=formOpen||(!!ae&&!!ae.closest?.('#root')&&/^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName));
      if(!editing&&document.querySelector('#root .tr-wrap')){if(root?.dataset.view==='list')renderList();else if(root?.dataset.view==='detail'&&selected)renderDetail();else if(root?.dataset.view==='mp')renderMP();}
      const stamp=$('recipeSyncStamp');if(stamp)stamp.textContent='Sincronizado '+new Date().toLocaleTimeString('es-CO');
    }catch(e){lastError=e.message;const el=$('recipeError');if(el)el.textContent='No se pudo actualizar: '+e.message}
    finally{busy=false}
  }
  function shell(content){
    const app=$('root');app.innerHTML='<style>'+
      '.tr-wrap{max-width:1000px;margin:0 auto;padding:14px;color:#39251c}.tr-top{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}.tr-card{background:#fffaf1;border:1px solid #ead9c6;border-radius:16px;padding:15px;margin:12px 0}.tr-muted{color:#907b6d;font-size:13px}.tr-tabs{display:flex;gap:7px;overflow:auto;padding:8px 0}.tr-tab{border:1px solid #ead9c6;border-radius:99px;background:#fffaf1;padding:8px 13px;white-space:nowrap}.tr-tab[aria-selected=true]{background:#39251c;color:white}.tr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px}.tr-kpi{background:#fff3df;border-radius:12px;padding:12px}.tr-kpi small{display:block;color:#907b6d}.tr-kpi b{font-size:18px}.tr-input{padding:10px;border:1px solid #d8c6b4;border-radius:9px;max-width:120px;width:100%}.tr-btn{border:0;border-radius:10px;background:#f47721;color:#fff;padding:10px 14px;font-weight:800}.tr-btn.alt{background:#39251c}.tr-table{width:100%;border-collapse:collapse;min-width:680px}.tr-table th,.tr-table td{padding:10px 8px;border-bottom:1px solid #ead9c6;text-align:left}.tr-scroll{overflow:auto}.tr-row{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}.tr-error{color:#a22}.tr-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}.tr-recipe{width:100%;text-align:left;background:#fffaf1;border:1px solid #ead9c6;border-radius:15px;padding:15px;color:inherit}.tr-recipe h3{margin:0 0 7px}.tr-actions{display:flex;gap:8px;flex-wrap:wrap}.tr-profit{margin:12px 0;border:3px solid #1f7a3a;background:linear-gradient(135deg,#e9f9ee,#c9f0d5);border-radius:18px;padding:18px;display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap;box-shadow:0 6px 18px rgba(31,122,58,.18)}.tr-profit small{display:block;font-weight:900;letter-spacing:.08em;color:#1f7a3a}.tr-profit b{font-size:34px;color:#145228}.tr-profit.neg{border-color:#b3261e;background:linear-gradient(135deg,#fdecea,#f8d0cc)}.tr-profit.neg small,.tr-profit.neg b{color:#b3261e}.tr-opex{background:#fde7d3!important;border:1px dashed #f47721}.tr-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;align-items:end}.tr-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;color:#907b6d;font-weight:700}.tr-form .tr-input{max-width:none}.tr-x{border:0;background:#fdecea;color:#b3261e;border-radius:8px;padding:6px 10px;font-weight:900}.tr-ok{color:#1f7a3a}@media(max-width:600px){.tr-wrap{padding:10px}.tr-table{font-size:13px}}'+
      '</style><div class="tr-wrap">'+content+'</div>';
    root=$('root');
  }
  function goBack(){selected=null;renderList()}
  let lastOkMsg='';
  const showMsg=(t,ok)=>{lastError=t;lastOkMsg=ok?t:'';const m=$('recipeError');if(m){m.textContent=t;m.className=ok?'tr-ok':'tr-error'}};
  const numIn=id=>{const v=String($(id)?.value??'').replace(',','.').trim();return v===''?NaN:Number(v)};
  async function act(btn,payload,okMsg){
    if(btn)btn.disabled=true;
    try{const r=await request(payload);formOpen=false;lastError='';while(busy)await new Promise(ok=>setTimeout(ok,80));await pull();showMsg(okMsg,true);return r}
    catch(e){showMsg(e.message);if(btn)btn.disabled=false;return null}
  }
  function renderList(){
    if(!data)return;
    (root=$('root')).dataset.view='list';
    const R=data, cats=R.categories||[], recs=R.recipes||[];
    const list=recs.filter(r=>(category==='all'||r.cat===category)&&(!query||String(r.name||'').toLowerCase().includes(query.toLowerCase())||catName(R,r.cat).toLowerCase().includes(query.toLowerCase())));
    shell('<div class="tr-top"><div><div class="tr-muted">TOQUÍN · RECETAS COMPARTIDAS</div><h1>Recetas</h1><div class="tr-muted">Datos sincronizados desde Juan Beltran</div></div><div class="tr-actions"><button class="tr-btn" id="trNewRec">+ Nueva receta</button><button class="tr-btn alt" id="trExit">← Volver a operación</button></div></div>'+
      (formOpen==='recipe'?'<div class="tr-card"><h2>Nueva receta</h2><div class="tr-form"><label>Nombre<input class="tr-input" id="nrName" placeholder="Ej: Burger doble"></label><label>Categoría<select class="tr-input" id="nrCat">'+cats.map(c=>'<option value="'+esc(c.id)+'"'+(category===c.id?' selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select></label><label>Porciones que rinde<input class="tr-input" id="nrPor" inputmode="decimal" value="1"></label><label>Precio de venta<input class="tr-input" id="nrPrice" inputmode="numeric" placeholder="0"></label><button class="tr-btn" id="nrSave">Crear receta</button><button class="tr-btn alt" id="nrCancel">Cancelar</button></div><p class="tr-muted">Después de crearla le agregas los ingredientes. Se guarda también en tu app Juan Beltran.</p></div>':'')+
      '<div class="tr-grid"><div class="tr-kpi"><small>Recetas</small><b>'+recs.length+'</b></div><div class="tr-kpi"><small>Categorías</small><b>'+cats.length+'</b></div><div class="tr-kpi"><small>Materias primas</small><b>'+(R.ingredients||[]).length+'</b></div></div>'+
      '<div class="tr-tabs"><button class="tr-tab" data-cat="all" aria-selected="'+(category==='all')+'">Todas</button>'+cats.map(c=>'<button class="tr-tab" data-cat="'+esc(c.id)+'" aria-selected="'+(category===c.id)+'">'+esc(c.name)+'</button>').join('')+'</div>'+
      '<input class="tr-input" id="trSearch" type="search" placeholder="Buscar receta…" value="'+esc(query)+'" style="max-width:100%;width:100%">'+
      '<div class="tr-list">'+list.map(r=>{const c=calc(r,R);return '<button class="tr-recipe" data-recipe="'+esc(r.id)+'"><h3>'+esc(r.name)+'</h3><div class="tr-muted">'+esc(catName(R,r.cat))+' · '+c.portions+' porciones · '+(r.items||[]).length+' ingredientes</div><div class="tr-grid" style="margin-top:10px"><div class="tr-kpi"><small>Costo/porción</small><b>'+money(c.perPortion)+'</b></div><div class="tr-kpi"><small>Precio</small><b>'+money(c.price)+'</b></div><div class="tr-kpi"><small>Food cost</small><b>'+pct(c.foodCost)+'</b></div></div></button>'}).join('')+'</div>'+
      '<p class="tr-muted" id="recipeSyncStamp"></p><p class="'+(lastError&&lastError===lastOkMsg?'tr-ok':'tr-error')+'" id="recipeError">'+esc(lastError)+'</p>');
    $('trExit').onclick=()=>window.TOQUIN_RETURN_STAFF?.();
    $('trSearch').oninput=e=>{query=e.target.value;renderList();const x=$('trSearch');x.focus();x.setSelectionRange(query.length,query.length)};
    root.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{category=b.dataset.cat;renderList()});
    root.querySelectorAll('[data-recipe]').forEach(b=>b.onclick=()=>{selected=recs.find(r=>r.id===b.dataset.recipe);renderDetail()});
    $('trNewRec').onclick=()=>{formOpen='recipe';renderList();$('nrName')?.focus()};
    if(formOpen==='recipe'){
      $('nrCancel').onclick=()=>{formOpen=false;renderList()};
      $('nrSave').onclick=async()=>{
        const name=$('nrName').value.trim(),portions=numIn('nrPor'),price=numIn('nrPrice')||0;
        if(!name)return showMsg('Escribe el nombre de la receta.');
        if(!(portions>0))return showMsg('Las porciones deben ser mayores a cero.');
        const r=await act($('nrSave'),{action:'create_recipe',name,cat:$('nrCat').value,portions,price},'Receta creada. Agrégale los ingredientes.');
        if(r?.id){selected=(data.recipes||[]).find(x=>x.id===r.id)||null;if(selected)renderDetail();else renderList()}
      };
    }
  }
  let mpQuery='';
  function renderMP(){
    if(!data)return;
    (root=$('root')).dataset.view='mp';
    const ings=(data.ingredients||[]).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'es'));
    const q=mpQuery.toLowerCase(),list=ings.filter(i=>!q||String(i.name||'').toLowerCase().includes(q));
    shell('<div class="tr-top"><div><div class="tr-muted">TOQUÍN · MATERIA PRIMA</div><h1>MP</h1><div class="tr-muted">Conectado con Juan Beltran · puedes cambiar precios y agregar materias primas</div></div><div class="tr-actions"><button class="tr-btn" id="mpNew">+ Agregar materia prima</button><button class="tr-btn alt" id="trExit">← Volver a operación</button></div></div>'+
      (formOpen==='mp'?'<div class="tr-card"><h2>Nueva materia prima</h2><div class="tr-form"><label>Nombre<input class="tr-input" id="nmName" placeholder="Ej: Queso parmesano"></label><label>Presentación (cantidad)<input class="tr-input" id="nmPack" inputmode="decimal" placeholder="Ej: 1000"></label><label>Unidad<input class="tr-input" id="nmUnit" list="nmUnits" value="g"><datalist id="nmUnits"><option value="g"><option value="ml"><option value="und"></datalist></label><label>Precio de la presentación<input class="tr-input" id="nmPrice" inputmode="numeric" placeholder="Ej: 25000"></label><label>Rendimiento %<input class="tr-input" id="nmYield" inputmode="decimal" value="100"></label><button class="tr-btn" id="nmSave">Guardar</button><button class="tr-btn alt" id="nmCancel">Cancelar</button></div><p class="tr-muted">Ej: bolsa de 1000 g a $25.000 con 100% de rendimiento. Se guarda también en tu app Juan Beltran.</p></div>':'')+
      '<input class="tr-input" id="mpSearch" type="search" placeholder="Buscar materia prima…" value="'+esc(mpQuery)+'" style="max-width:100%;width:100%;margin:10px 0">'+
      '<div class="tr-card"><div class="tr-scroll"><table class="tr-table" style="min-width:560px"><thead><tr><th>Materia prima</th><th>Presentación</th><th>Rend.</th><th>Precio</th><th>Costo/unidad</th></tr></thead><tbody>'+
      list.map(i=>'<tr><td><b>'+esc(i.name)+'</b></td><td>'+esc(n(i.pack))+' '+esc(i.unit||'')+'</td><td>'+esc(n(i.yield||100))+'%</td><td><input class="tr-input" inputmode="numeric" type="number" min="0" step="any" data-price="'+esc(i.id)+'" value="'+esc(n(i.price))+'" style="width:120px"></td><td>'+money(unitCost(i))+' / '+esc(i.unit||'u')+'</td></tr>').join('')+
      '</tbody></table></div><p class="tr-muted">'+list.length+' de '+ings.length+' materias primas. Al cambiar un precio se recalculan las recetas aquí y en tu app.</p></div>'+
      '<p class="tr-muted" id="recipeSyncStamp"></p><p class="'+(lastError&&lastError===lastOkMsg?'tr-ok':'tr-error')+'" id="recipeError">'+esc(lastError)+'</p>');
    $('trExit').onclick=()=>window.TOQUIN_RETURN_STAFF?.();
    $('mpNew').onclick=()=>{formOpen='mp';renderMP();$('nmName')?.focus()};
    if(formOpen==='mp'){
      $('nmCancel').onclick=()=>{formOpen=false;renderMP()};
      $('nmSave').onclick=async()=>{
        const name=$('nmName').value.trim(),pack=numIn('nmPack'),price=numIn('nmPrice'),yld=numIn('nmYield'),unit=$('nmUnit').value.trim()||'g';
        if(!name)return showMsg('Escribe el nombre de la materia prima.');
        if(!(pack>0))return showMsg('La presentación debe ser mayor a cero.');
        if(!(price>=0))return showMsg('Escribe el precio.');
        if(!(yld>0&&yld<=100))return showMsg('El rendimiento va de 1 a 100.');
        const r=await act($('nmSave'),{action:'add_ingredient',name,pack,unit,price,yield:yld},'Materia prima agregada.');
        if(r){mpQuery=name;renderMP();showMsg('Materia prima agregada.',true)}
      };
    }
    $('mpSearch').oninput=e=>{mpQuery=e.target.value;renderMP();const x=$('mpSearch');x.focus();x.setSelectionRange(mpQuery.length,mpQuery.length)};
    root.querySelectorAll('[data-price]').forEach(input=>input.addEventListener('change',async()=>{
      const price=Number(input.value);
      if(!Number.isFinite(price)||price<0){const m=$('recipeError');if(m)m.textContent='El precio debe ser un número mayor o igual a cero.';return;}
      input.disabled=true;
      try{await request({action:'set_price',ing_id:input.dataset.price,price});await pull();lastError='Precio actualizado.';renderMP()}
      catch(e){lastError=e.message;input.disabled=false;const m=$('recipeError');if(m)m.textContent=e.message}
    }));
  }
  async function saveQty(recipeId,ingId,value){
    const qty=Number(value);
    if(!Number.isFinite(qty)||qty<0)throw new Error('La cantidad debe ser un número mayor o igual a cero.');
    await request({action:'set_qty',recipe_id:recipeId,ing_id:ingId,qty});
    await pull();
  }
  function renderDetail(){
    if(!data||!selected)return renderList();
    (root=$('root')).dataset.view='detail';
    const R=data,r=selected,c=calc(r,R);
    const rows=c.lines.map((l,i)=>{
      const ing=l.ing||{},qty=l.it.qty??0,unit=ing.unit||'';
      return '<tr><td><b>'+esc(ing.name||'Ingrediente eliminado')+'</b>'+(l.subrecipe?'<div class="tr-muted">Subreceta</div>':'')+'</td>'+
        '<td><input class="tr-input" inputmode="decimal" type="number" min="0" step="any" data-qty="'+i+'" value="'+esc(qty)+'" style="width:105px"></td>'+
        '<td>'+esc(unit)+'</td><td>'+(l.ing&&!l.subrecipe?'<input class="tr-input" inputmode="numeric" type="number" min="0" step="any" data-ingprice="'+esc(ing.id)+'" value="'+esc(n(ing.price))+'" style="width:110px"><div class="tr-muted">por '+esc(n(ing.pack))+' '+esc(unit)+'</div>':'<span class="tr-muted">—</span>')+'</td><td>'+money(l.uc)+'</td><td><b>'+money(l.cost)+'</b></td><td>'+pct(l.share)+'</td><td><button class="tr-x" title="Quitar de la receta" data-rm="'+i+'">×</button></td></tr>';
    }).join('');
    shell('<div class="tr-top"><div><button class="tr-btn alt" id="trBack">← Recetas</button><h1>'+esc(r.name)+'</h1><div class="tr-muted">'+esc(catName(R,r.cat))+' · '+c.portions+' porciones</div></div><div class="tr-actions"><button class="tr-btn" id="trExport">Exportar imagen PNG</button></div></div>'+
      '<div class="tr-grid"><div class="tr-kpi"><small>Costo ingredientes</small><b>'+money(c.base)+'</b></div><div class="tr-kpi"><small>Margen de error</small><b>'+pct(c.err)+'</b></div><div class="tr-kpi"><small>Costo total con error</small><b>'+money(c.total)+'</b></div><div class="tr-kpi"><small>Costo por porción</small><b>'+money(c.perPortion)+'</b></div><div class="tr-kpi" style="border:2px solid #f47721"><small>Precio de venta ✏️</small><input class="tr-input" id="rPrice" inputmode="numeric" value="'+esc(n(r.price))+'" style="width:100%;font-size:18px;font-weight:800"><button class="tr-btn" id="rPriceSave" style="margin-top:6px;width:100%;padding:7px">Guardar precio</button></div><div class="tr-kpi"><small>Food cost</small><b>'+pct(c.foodCost)+'</b></div><div class="tr-kpi"><small>Margen de ganancia</small><b>'+pct(c.margin)+'</b></div><div class="tr-kpi tr-opex"><small>Gasto operativo ('+pct(c.opex)+' del precio)</small><b>'+money(c.opexAmt)+'</b></div><div class="tr-kpi"><small>Precio sugerido</small><b>'+money(c.suggested)+'</b></div></div>'+'<div class="tr-profit'+(c.net<0?' neg':'')+'"><div><small>GANANCIA POR PORCIÓN</small><b>'+money(c.net)+'</b></div><div class="tr-muted" style="text-align:right">Precio '+money(c.price)+'<br>− Costo '+money(c.perPortion)+'<br>− Gasto operativo '+money(c.opexAmt)+'<br><b style="font-size:15px">'+pct(c.margin)+' del precio</b></div></div>'+
      '<div class="tr-card"><div class="tr-row"><h2>Ingredientes</h2><span class="tr-muted">Cambia cantidades y precios, agrega o quita ingredientes. Se guarda en la nube.</span></div><div class="tr-scroll"><table class="tr-table"><thead><tr><th>Ingrediente</th><th>Cantidad</th><th>Unidad</th><th>Precio MP</th><th>Costo/unidad</th><th>Costo ingrediente</th><th>% participación</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
      '<div class="tr-form" style="margin-top:12px"><label>Agregar ingrediente<input class="tr-input" id="aiName" list="aiList" placeholder="Busca materia prima o subreceta"><datalist id="aiList">'+(R.ingredients||[]).filter(i=>!(r.items||[]).some(it=>it.ing===i.id)).map(i=>'<option value="'+esc(i.name)+'">').join('')+(R.recipes||[]).filter(x=>x.id!==r.id&&!(r.items||[]).some(it=>it.ing===x.id)).map(x=>'<option value="'+esc(x.name)+' (subreceta)">').join('')+'</datalist></label><label>Cantidad<input class="tr-input" id="aiQty" inputmode="decimal" placeholder="Ej: 80"></label><button class="tr-btn" id="aiAdd">+ Agregar</button></div>'+
      '<p class="tr-muted">Cambiar el <b>Precio MP</b> aquí cambia el precio de esa materia prima en todas las recetas (y en tu app Juan Beltran).</p></div>'+
      '<p class="tr-muted" id="recipeSyncStamp"></p><p class="'+(lastError&&lastError===lastOkMsg?'tr-ok':'tr-error')+'" id="recipeError">'+esc(lastError)+'</p>');
    $('trBack').onclick=goBack;
    $('rPriceSave').onclick=()=>$('rPrice').dispatchEvent(new Event('change'));
    $('rPrice').addEventListener('change',async()=>{
      const el=$('rPrice'),price=Number(String(el.value).replace(/[^0-9]/g,''));
      if(!Number.isFinite(price)||price<0||String(el.value).trim()==='')return showMsg('Escribe el precio de venta.');
      el.disabled=true;
      if(await act(null,{action:'set_recipe_price',recipe_id:r.id,price},'Precio de venta actualizado. Ya aparece en tu app Juan Beltran.'))renderDetail();else el.disabled=false;
    });
    $('trExport').onclick=()=>exportPng(r,R);
    root.querySelectorAll('[data-qty]').forEach(input=>{
      input.addEventListener('change',async()=>{
        const line=c.lines[Number(input.dataset.qty)];
        input.disabled=true;
        try{await saveQty(r.id,line.it.ing,input.value);lastError='Cantidad actualizada.';renderDetail()}
        catch(e){lastError=e.message;input.disabled=false;const msg=$('recipeError');if(msg)msg.textContent=e.message}
      });
    });
    root.querySelectorAll('[data-ingprice]').forEach(input=>input.addEventListener('change',async()=>{
      const price=Number(input.value);
      if(!Number.isFinite(price)||price<0)return showMsg('El precio debe ser un número mayor o igual a cero.');
      input.disabled=true;
      if(await act(null,{action:'set_price',ing_id:input.dataset.ingprice,price},'Precio actualizado.'))renderDetail();else input.disabled=false;
    }));
    root.querySelectorAll('[data-rm]').forEach(b=>b.onclick=async()=>{
      const line=c.lines[Number(b.dataset.rm)];
      if(!confirm('¿Quitar '+(line.ing?.name||'este ingrediente')+' de la receta?'))return;
      if(await act(b,{action:'remove_item',recipe_id:r.id,ing_id:line.it.ing},'Ingrediente quitado.'))renderDetail();
    });
    $('aiAdd').onclick=async()=>{
      const raw=$('aiName').value.trim(),qty=numIn('aiQty');
      const sub=raw.endsWith(' (subreceta)')?raw.slice(0,-12).trim():null;
      const low=x=>String(x||'').trim().toLowerCase();
      const hit=sub!==null?(R.recipes||[]).find(x=>low(x.name)===low(sub)):(R.ingredients||[]).find(i=>low(i.name)===low(raw))||(R.recipes||[]).find(x=>low(x.name)===low(raw));
      if(!hit)return showMsg('Elige un ingrediente de la lista. Si no existe, agrégalo primero en MP.');
      if(!(qty>=0)||$('aiQty').value.trim()==='')return showMsg('Escribe la cantidad.');
      if(await act($('aiAdd'),{action:'add_item',recipe_id:r.id,ing_id:hit.id,qty},'Ingrediente agregado.'))renderDetail();
    };
  }
  async function exportPng(r,R){
    if(document.fonts?.ready)await document.fonts.ready;
    const lines=(r.items||[]).map(it=>{
      const ing=(R.ingredients||[]).find(x=>x.id===it.ing),sub=!ing?recipeById(R,it.ing):null;
      let qty=n(it.qty),unit=ing?.unit||(sub?(sub.portionUnit||'porción'):'');
      if(unit.toLowerCase()==='ml'){qty=qty/30;unit='oz'}
      return {name:ing?.name||sub?.name||'Ingrediente eliminado',amount:it.top?'Top':it.show?it.show:(qty.toFixed(2).replace(/\.00$/,'')+' '+unit).trim()};
    });
    const w=1200,pad=78,rowH=88,headH=270,foot=64,h=headH+lines.length*rowH+foot,canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;const c=canvas.getContext('2d');
    const accent='#f47721',ink='#fff3df';
    let logo=await new Promise(resolve=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>resolve(null);im.src='./logo-toquin.jpg'});
    const contain=(im,x,y,mw,mh)=>{if(!im)return;const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,s=Math.min(mw/iw,mh/ih),dw=iw*s,dh=ih*s;c.drawImage(im,x+(mw-dw)/2,y+(mh-dh)/2,dw,dh)};
    c.fillStyle='#FBF8F2';c.fillRect(0,0,w,h);c.fillStyle=accent;c.fillRect(0,0,w,238);c.fillRect(0,0,22,h);
    if(logo){c.fillStyle='rgba(255,255,255,.94)';c.beginPath();c.roundRect(pad,42,150,150,24);c.fill();contain(logo,pad+12,54,126,126)}
    const titleX=logo?pad+188:pad;c.fillStyle=ink;c.font='700 50px sans-serif';c.fillText(r.name||'Receta',titleX,103,w-titleX-pad);c.font='700 23px sans-serif';c.fillText('TOQUÍN',titleX,151,w-titleX-pad);
    c.fillStyle=accent;c.fillRect(pad,238,w-pad*2,8);
    c.save();c.globalAlpha=.055;if(logo)contain(logo,w/2-190,headH+(lines.length*rowH)/2-190,380,380);c.restore();
    const startY=headH+20;c.font='800 22px sans-serif';c.fillStyle=accent;c.fillText('INGREDIENTE',pad,startY);c.textAlign='right';c.fillText('CANTIDAD',w-pad,startY);c.textAlign='left';
    c.font='500 29px sans-serif';c.fillStyle='#0E0E0C';lines.forEach((line,i)=>{const y=startY+54+i*rowH;c.fillText(line.name,pad,y,w-pad*2-220);c.textAlign='right';c.fillText(line.amount,w-pad,y);c.textAlign='left';c.strokeStyle='rgba(23,60,50,.18)';c.lineWidth=2;c.beginPath();c.moveTo(pad,y+24);c.lineTo(w-pad,y+24);c.stroke()});
    c.fillStyle=accent;c.fillRect(22,h-foot,w-22,foot);if(logo){c.save();c.globalAlpha=.92;contain(logo,pad,h-foot+7,50,50);c.restore()}
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw new Error('No se pudo generar la imagen.');
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(r.name||'receta').replace(/[\\/:*?"<>|]/g,'')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  async function init(opts={}){
    role=opts.role||'';
    getAccessToken=opts.getAccessToken;
    if(!['admin','toquijefa','toquijefe'].includes(role))return false;
    if(typeof getAccessToken!=='function'){lastError='No hay una sesión activa de TOQUIN.';return false;}
    try{await pull();clearInterval(timer);timer=setInterval(pull,4000);return !!data}
    catch(e){lastError=e.message;data=null;return false}
  }
  window.TOQUIN_RECIPES={
    init,logout:async()=>{clearInterval(timer);data=null;selected=null;getAccessToken=null;},
    getData:()=>data,calc:(rec,R)=>calc(rec,R||data),openRecipe:id=>{if(!data)return;selected=(data.recipes||[]).find(r=>r.id===id)||null;if(selected)renderDetail();else renderList()},
    open:()=>{if(data)renderList();else alert(lastError||'Recetas no disponibles.')},
    openMP:()=>{if(data)renderMP();else alert(lastError||'MP no disponible.')}
  };
})();
