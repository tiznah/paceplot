(() => {
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const icon=n=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round">'+(window.icons[n]||'')+'</svg>';
const esc=t=>String(t).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
$$('i[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
const {dist,cumulative,coords,point,atFraction,closed,same,connect,loop,profile,direct}=routeEngine;
const mobile=matchMedia('(max-width:760px)');
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('paceplot.'+key))??fallback}catch{return fallback}};
const write=(key,value)=>{try{localStorage.setItem('paceplot.'+key,JSON.stringify(value));return true}catch{return false}};
let route=window.starter, past=[],future=[],units=read('units','km'),pace=read('paces',{run:360,walk:720,ride:180});
let curD=[],length=0,heights=[],chartVersion=0,toastTimer,job,drawMode=true,searchPin,chosen,dragIndex;
const step=()=>units==='km'?1000:1609.344, altUnit=()=>units==='km'?'m':'ft',alt=n=>Math.round(n*(units==='km'?1:3.28084));
const fmt=(m,precision=2)=>Number(m/step()).toFixed(precision)+' '+units;
const {displayTime,paceText,parsePace,duration,localDate,parseStart}=ActivityMath;
function toast(msg,ms=3100){
  clearTimeout(toastTimer);$('#toast').textContent=msg;$('#toast').hidden=false;
  toastTimer=setTimeout(()=>$('#toast').hidden=true,ms);
}
function popup(title,body){
  hideMenus();$('#modalTitle').textContent=title;$('#modalBody').innerHTML=body;
  $('#dialog').setAttribute('aria-labelledby','modalTitle');
  if(!$('#dialog').open)$('#dialog').showModal();
  $('#dialog').scrollTop=0;
}
function dismiss(){$('#dialog').close()}
$('#close').onclick=dismiss;
$('#dialog').onclick=e=>{if(e.target===$('#dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()}};
function confirmAction(title,body,action,callback){
  popup(title,'<p>'+body+'</p><div class="actions"><button class="btn light" id="cancel">Cancel</button><button class="btn danger" id="confirm">'+action+'</button></div>');
  $('#cancel').onclick=dismiss;$('#confirm').onclick=()=>{dismiss();callback()};
}

const map=L.map('map',{zoomControl:false,attributionControl:false,zoomSnap:.05,zoomDelta:.8,minZoom:3,maxZoom:19,zoomAnimation:false,markerZoomAnimation:false,doubleClickZoom:false,maxBounds:[[-85,-180],[85,180]],maxBoundsViscosity:1,preferCanvas:false});
const base=streetLayer().addTo(map);
const course=L.layerGroup().addTo(map),directions=L.layerGroup().addTo(map);
function fit(){
  if(!route.points.length)return;
  if(route.points.length===1){map.setView(route.points[0],16,{animate:false});return}
  const size=map.getSize(), narrow=size.x<640, small=mobile.matches;
  const x=Math.max(28,Math.min(size.x*.135,172)), y=Math.max(small?68:88,size.y*.155);
  map.fitBounds(L.latLngBounds(route.points),{paddingTopLeft:[narrow?32:x,y],paddingBottomRight:[narrow?62:x,Math.max(y+12,small?107:95)],maxZoom:18,animate:false});
}
map.setView([51.5075,-.169],15);
function badge(idx,count){
  return '<span class="badge '+(idx===0?'start':idx===count-1?'finish':'')+'">'+(idx&&idx<count-1?idx:'')+'</span>'
}
function arrows(){
  directions.clearLayers();
  if(!$('#arrows').checked||!length)return;
  const pixels=length/40075016.686*256*2**map.getZoom()/Math.cos(map.getCenter().lat*Math.PI/180);
  const count=Math.min(90,Math.floor(pixels/144));
  for(let i=0;i<count;i++){
    const f=(i+.5)/count;
    const pos=atFraction(route.points,curD,f);
    if(!map.getBounds().contains(pos))continue;
    const q=map.latLngToLayerPoint(pos);
    if(route.stops.some(s=>map.latLngToLayerPoint(s.pos).distanceTo(q)<38))continue;
    const margin=6/pixels,a=map.latLngToLayerPoint(atFraction(route.points,curD,Math.max(0,f-margin)));
    const b=map.latLngToLayerPoint(atFraction(route.points,curD,Math.min(1,f+margin)));
    const rot=Math.atan2(b.y-a.y,b.x-a.x);
    const html='<svg viewBox="0 0 18 18" style="transform:rotate('+rot+'rad)"><path d="m6 5 5 4-5 4" fill="none" stroke="#fff" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    L.marker(pos,{icon:L.divIcon({className:'arrow-icon',html,iconSize:[18,18]}),interactive:false,keyboard:false,zIndexOffset:-1000}).addTo(directions);
  }
}
map.on('moveend',arrows);
function renderMap(){
  course.clearLayers();map.closePopup();
  if(route.points.length>1){
    const opts={interactive:false,lineCap:'round',lineJoin:'round',smoothFactor:.55};
    L.polyline(route.points,{...opts,weight:10.5,color:'white',opacity:.97,className:'route-halo'}).addTo(course);
    L.polyline(route.points,{...opts,weight:6.6,color:'#ff5015'}).addTo(course);
  }
  route.stops.forEach(({pos,name},idx)=>{
    if(idx===route.stops.length-1&&closed(route))return;
    const w=idx===0||idx===route.stops.length-1?32:29;
    const pin=L.marker(pos,{draggable:true,bubblingMouseEvents:false,autoPan:true,title:name,icon:L.divIcon({className:'route-stop',html:badge(idx,route.stops.length),iconSize:[w,w]})}).addTo(course);
    pin.on('dragend',()=>{
      const at=pin.getLatLng();pin.setLatLng(pos);
      let p=point([at.lat,at.lng]),stops=[...route.stops];
      stops[idx]=p;
      if(idx===0&&closed(route))stops[stops.length-1]={...p};
      edit(stops);
    });
    pin.on('click',()=>openStop(idx));
  });
  arrows();
}
function renderStops(){
  let count=route.stops.length;
  $('#stopCount').textContent=count;
  $('#stopList').innerHTML=route.stops.map((s,i)=>
    '<div class="wayline" data-index="'+i+'" draggable="true"><button class="rowmain" title="Edit '+esc(s.name)+'">'+badge(i,count)+'<span class="rowname">'+esc(s.name)+'</span><span class="waykm">'+fmt(curD[s.idx]||0,1)+'</span></button><button aria-label="Edit or reorder waypoint '+(i+1)+'" class="grip" title="Drag to reorder or click to edit">'+icon('grip-vertical')+'</button></div>'
  ).join('')||(count===0?'<div class="empty">Click the map to set your start, or search for a place to begin.</div>':'');
  $$('.wayline').forEach((el,i)=>{
    el.querySelectorAll('button').forEach(b=>b.onclick=()=>openStop(i));
    el.ondragstart=e=>{dragIndex=i;e.dataTransfer.setData('text/plain',i);el.classList.add('dragging')};
    el.ondragend=()=>{dragIndex=null;el.classList.remove('dragging');$$('.over').forEach(v=>v.classList.remove('over'))};
    el.ondragover=e=>{if(dragIndex!=null){e.preventDefault();el.classList.add('over')}};
    el.ondragleave=()=>el.classList.remove('over');
    el.ondrop=e=>{e.preventDefault();el.classList.remove('over');if(dragIndex!=null)reorder(dragIndex,i)};
  });
  $('#closeLoop').hidden=count<2||closed(route)||!!route.major;
}
function updateTitle(){
  const preset=Marathons.find(route.major);
  $('#raceInfo').hidden=!preset;
  $('#defaultPlace').hidden=!!preset;
  $('#edition').textContent=preset?preset.edition+' course':'';
  $('#routeName').title=route.name;
  $('#sidebar').classList.toggle('marathon-active',!!preset);
  $('#routeName').textContent=route.name;$('#place').textContent=route.place|| (route.stops.length?coords(route.stops[0].pos):'Choose a starting point');
  const saved=route.id&&read('routes',[]).some(r=>r.id===route.id&&r.version===route.version);
  $('#save').classList.toggle('saved',!!saved);$('#save').innerHTML=icon(saved?'bookmark-check':'bookmark');
  $('#save').title=saved?'Saved in My routes':route.id?'Update saved route':'Save to My routes';
  $('#save').setAttribute('aria-label',$('#save').title);
}
function renderStats(){
  $('#distance').innerHTML=(length/step()).toFixed(route.major&&units==='km'?3:2)+' <small>'+units+'</small>';
  const cycling=route.sport==='ride';
  $('#paceLabel').innerHTML=(cycling?'Speed':'Pace')+icon('pencil');
  $('#paceBtn').title=$('#durationBtn').title=cycling?'Set cycling speed':'Set your pace';
  $('#paceOutput').innerHTML=defaultPace()+' <small>'+(cycling?units+'/h':'/'+units)+'</small>';
  $('#duration').textContent=displayTime(length/1000*pace[route.sport]);
  $('#duration').classList.toggle('long', $('#duration').textContent.length>6);
  const ascent=heights.reduce((up,h,i)=>up+(i?Math.max(0,h-heights[i-1]):0),0);
  $('#gain').innerHTML=(heights.length?alt(ascent):length?'–':0)+' <small>'+altUnit()+'</small>';
  $('#chartLabels').innerHTML=Array.from({length:5},(_,i)=>'<span>'+(i?Number((length*i/step()/4).toFixed(1)):0)+(i===4?' '+units:'')+'</span>').join('');
}
async function chart(){
  const id=++chartVersion;heights=[];renderStats();endHover();
  $('#chartMsg').hidden=false;$('#chartMsg').textContent=length?'Loading elevation…':'Add two points for elevation';
  $('#chart').innerHTML='';
  if(!length)return;
  try{
    const data=await profile(route.points,curD);
    if(id!==chartVersion)return;
    heights=data;renderStats();
    const lo=Math.min(...data),hi=Math.max(...data),span=Math.max(hi-lo,4);
    const path=data.map((v,i)=>(i?'L':'M')+(i*330/(data.length-1)).toFixed(1)+' '+(67-61*(v-lo)/span).toFixed(1)).join(' ');
    $('#chartMsg').hidden=true;
    $('#chart').innerHTML='<defs><linearGradient id="shine" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ff6425" stop-opacity=".32"/><stop offset="1" stop-color="#ff7f36" stop-opacity=".055"/></linearGradient></defs><path d="M0 14H330M0 44H330M0 77H330" fill="none" stroke="#e7e7e7" stroke-dasharray="3 3"/><path fill="url(#shine)" d="'+path+' L330 78H0Z"/><path fill="none" stroke="#fa591d" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" d="'+path+'"/>';
  }catch{if(id===chartVersion)$('#chartMsg').textContent='Elevation unavailable'}
}
let hover;
function endHover(){
  $('#chartCursor').hidden=true;if(hover){hover.remove();hover=null}
}
$('#profile').onpointermove=e=>{
  if(!heights.length)return;
  const box=$('#profile').getBoundingClientRect(),f=Math.max(0,Math.min(1,(e.clientX-box.left)/box.width));
  const p=atFraction(route.points,curD,f);
  if(!hover)hover=L.circleMarker(p,{radius:6,fillColor:'#20242b',color:'white',weight:2,fillOpacity:1,interactive:false}).addTo(map);
  hover.setLatLng(p);
  const t=$('#chartCursor');t.hidden=false;t.style.left=f*100+'%';t.firstChild.style.transform='translateX(-'+f*100+'%)';
  t.firstChild.textContent=fmt(length*f,1)+' · '+alt(heights[Math.round(f*(heights.length-1))])+' '+altUnit();
};
$('#profile').onpointerleave=endHover;
function render(refit=false){
  curD=Marathons.distances(route);length=curD.at(-1)||0;
  updateTitle();renderStops();renderMap();chart();
  $$('[data-sport]').forEach(el=>{const active=el.dataset.sport===route.sport;el.classList.toggle('selected',active);el.setAttribute('aria-pressed',active)});
  $('#snap').setAttribute('aria-checked',route.snap);
  $('#mi').checked=units==='mi';
  $('#reverse').disabled=!length;$('#clear').disabled=!route.stops.length;
  $('#undo').disabled=!past.length;$('#redo').disabled=!future.length;
  $('#save').disabled=$('#export').disabled=$('#strava').disabled=!length||!!job;
  if(refit)fit()
}
function stopWork(){
  if(job)job.abort();
  job=null;$('#busy').hidden=true;
  $('#save').disabled=$('#export').disabled=$('#strava').disabled=!length;
}
$('#cancelWork').onclick=stopWork;
function commit(next,refit=false,replace=false){
  stopWork();
  past.push(route);if(past.length>50)past.shift();future=[];
  route=replace?next:{...Marathons.changed(route,next),version:Date.now()};
  render(refit);
}
async function run(msg,fn){
  stopWork();
  const controller=job=new AbortController();
  $('#busyMsg').textContent=msg;$('#busy').hidden=false;$('#toast').hidden=true;
  $('#save').disabled=$('#export').disabled=$('#strava').disabled=true;
  try{await fn(controller.signal)}
  catch(e){
    if(controller.signal.aborted)return;
    const text=e.name==='TimeoutError'||e.name==='TypeError'?'The routing service isn’t responding. Retry or turn off Snap to roads to draw straight lines.':e.message;
    toast(text,5400);
  }finally{if(controller===job)stopWork()}
}
function edit(stops,opts={}){
  const {sport=route.sport,snap=route.snap,reroute=false,refit=false}=opts;
  return run('Finding paths…',async signal=>{
    const shape=await connect(route,stops,sport,snap,signal,reroute);
    if(signal.aborted)return;
    let place=route.place;
    if(!same(stops[0]?.pos,route.stops[0]?.pos))place=opts.place||'';
    commit({...route,...shape,sport,snap,place},refit);
    if(stops.length>5)$('#stopList').scrollTop=$('#stopList').scrollHeight;
  });
}
function history(from,to){
  if(!from.length)return;
  stopWork();to.push(route);route=from.pop();render(true);
}
$('#undo').onclick=()=>history(past,future);
$('#redo').onclick=()=>history(future,past);
function reset(){
  commit({name:'Untitled route',place:'',sport:route.sport,snap:route.snap,stops:[],points:[]},false,true);
  setDraw(true);collapse();clearPin();toast('Choose a starting point on the map.');
}
$('#newRoute').onclick=reset;$('#clear').onclick=reset;
$('#closeLoop').onclick=()=>edit([...route.stops,{...route.stops[0]}],{refit:true});
$('#reverse').onclick=()=>{
  if(route.sport==='ride'&&route.snap){
    edit([...route.stops].reverse(),{reroute:true,refit:true});
    return;
  }
  const points=[...route.points].reverse();
  const stops=route.stops.slice().reverse().map(s=>({...s,idx:points.length-1-s.idx}));
  commit({...route,points,stops,place:closed(route)?route.place:''});toast('Route reversed');
};
$('#snap').onclick=()=>{
  const snap=!route.snap;
  commit({...route,snap});toast(snap?'New segments will follow roads and paths.':'New segments will be straight lines.');
};
function reorder(from,to){
  if(from===to)return;
  const stops=route.stops.slice();stops.splice(to,0,stops.splice(from,1)[0]);edit(stops,{refit:true});
}
function openStop(i){
  const s=route.stops[i],count=route.stops.length;
  popup(i===0?'Start point':i===count-1?'Finish point':'Waypoint '+i,
    '<form id="stopForm"><label class="field">Name<input class="textbox" id="stopText" maxlength="80" required value="'+esc(s.name)+'"></label><p>'+coords(s.pos)+'</p><div class="between"><button class="btn light" type="button" id="zoomStop">'+icon('locate')+'Show on map</button><select aria-label="Move waypoint to position" id="moveStop">'+route.stops.map((_,j)=>'<option value="'+j+'" '+(j===i?'selected':'')+'>'+(j===0?'Start':j===count-1?'Finish':'Waypoint '+j)+'</option>').join('')+'</select></div><div class="actions"><button type="button" id="removeStop" class="btn delete">Remove</button><button type="submit" class="btn dark">Done</button></div></form>');
  $('#zoomStop').onclick=()=>{dismiss();collapse();map.setView(s.pos,Math.max(16,map.getZoom()))};
  $('#removeStop').onclick=()=>{dismiss();if(count===1)return reset();edit(route.stops.filter((_,j)=>j!==i))};
  $('#stopForm').onsubmit=e=>{
    e.preventDefault();const j=Number($('#moveStop').value),name=$('#stopText').value.trim()||s.name;dismiss();
    if(name!==s.name){
      const stops=route.stops.map((v,k)=>k===i||closed(route)&&(i===0||i===count-1)&&(k===0||k===count-1)?{...v,name}:v);
      commit({...route,stops});
    }
    if(i!==j)reorder(i,j);
  };
}
function setDraw(enable){
  drawMode=enable;$('#draw').setAttribute('aria-pressed',enable);$('#draw').classList.toggle('selected',enable);
  $('#map').classList.toggle('pan',!enable);
}
$('#draw').onclick=()=>{
  setDraw(!drawMode);toast(drawMode?'Click the map to add a waypoint.':'Drawing paused. Drag the map to explore.');
};
function addStop(pos,name,place){
  if(job){toast('Finishing the previous route change…',1400);return}
  let stops=route.stops.slice(),target=point(pos,name);
  if(closed(route)){
    let distance=Infinity,k=0;
    const v=map.project(pos);
    for(let i=1;i<route.points.length;i++){
      const delta=L.LineUtil.pointToSegmentDistance(v,map.project(route.points[i-1]),map.project(route.points[i]));
      if(delta<distance){distance=delta;k=i}
    }
    stops.splice(stops.findIndex(s=>s.idx>=k),0,target);
  }else stops.push(target);
  edit(stops,{place});
}
map.on('click',e=>{
  hideMenus();clearPin();
  if($('#sidebar').classList.contains('expanded')){collapse();return}
  if(drawMode)addStop([e.latlng.lat,e.latlng.lng]);
});
$('#fit').onclick=()=>{if(length||route.points.length)fit();else toast('Add a waypoint to center the route.')};
$('#plus').onclick=()=>map.zoomIn(.8);
$('#minus').onclick=()=>map.zoomOut(.8);
$('#tileNotice').onclick=()=>{$('#tileNotice').hidden=true;base.redraw()};
$('#plannerTab').onclick=()=>{collapse();fit()};
$$('[data-sport]').forEach(b=>b.onclick=()=>{
  const sport=b.dataset.sport;
  if(sport===route.sport)return;
  if(route.snap&&length&&[route.sport,sport].includes('ride'))edit(route.stops,{sport,reroute:true,refit:true});
  else commit({...route,sport});
});
function changeUnits(){
  units=units==='km'?'mi':'km';write('units',units);$('#mi').checked=units==='mi';renderStats();renderStops()
}
$('#unitBtn').onclick=changeUnits;
$('#mi').onchange=changeUnits;
$('#gainBtn').onclick=()=>{
  const description=heights.length?'Estimated elevation ranges from '+alt(Math.min(...heights))+' to '+alt(Math.max(...heights))+' '+altUnit()+'. Terrain samples are smoothed, so actual ascent may differ.':'Elevation estimates need at least two points and available terrain data.';
  popup('Elevation profile','<p>'+description+'</p><p class="note">Move over the chart to see the corresponding point along your route.</p><p class="note"><a target="_blank" rel="noopener" href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain Tiles</a> · <a target="_blank" rel="noopener" href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Elevation data credits</a></p>');
};
function paceCaption(){
  return route.sport==='ride'?'Speed ('+units+'/h)':'Pace (min/'+units+')';
}
function speedInput(value){
  const ride=route.sport==='ride';
  return '<label class="field">'+paceCaption()+'<input class="textbox" id="paceVal" autocomplete="off" '+(ride?'inputmode="decimal"':'')+' required maxlength="7" value="'+esc(value)+'" placeholder="'+(ride?'24.5':'5:30')+'"></label>';
}
function storePace(perKm){
  pace[route.sport]=perKm;write('paces',pace);renderStats();
}
function defaultPace(){return paceText(pace[route.sport],route.sport,units)}
function readPace(){
  const value=$('#paceVal').value.trim();
  return value===defaultPace()?pace[route.sport]:parsePace(value,route.sport,units);
}
function paceEditor(backToPlan=false){
  const ride=route.sport==='ride';
  popup(ride?'Set cycling speed':'Set your pace',
    '<form id="paceForm">'+speedInput(defaultPace())+
    '<p class="note">'+(ride?'Enter your average cycling speed.':'Use minutes and seconds, such as 5:30.')+' Saved for this sport in this browser.</p>'+
    '<div class="timing"><span>'+fmt(length,route.major&&units==='km'?3:2)+' · Estimated time</span><b id="timeLive"></b></div>'+
    '<button class="btn primary wide">Save '+(ride?'speed':'pace')+'</button></form>');
  const update=()=>{
    try{
      const perKm=readPace();
      $('#timeLive').textContent=displayTime(length?duration(length,perKm):0,true);
      $('#paceVal').setCustomValidity('');
    }catch(e){
      $('#timeLive').textContent='—';$('#paceVal').setCustomValidity(e.message);
    }
  };
  $('#paceVal').oninput=update;
  $('#paceVal').select();update();
  $('#paceForm').onsubmit=e=>{e.preventDefault();storePace(readPace());if(backToPlan===true)racePlan();else dismiss()};
}
$('#paceBtn').onclick=paceEditor;
$('#durationBtn').onclick=paceEditor;

function hideMenus(){
  $('#results').hidden=true;$('#layerChoices').hidden=true;
}
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.search-area'))$('#results').hidden=true;
  if(!e.target.closest('.toggles'))$('#layerChoices').hidden=true;
});
$('#layers').onclick=()=>$('#layerChoices').hidden=!$('#layerChoices').hidden;
$$('[data-mode]').forEach(el=>el.onclick=()=>{
  base.change(el.dataset.mode);$$('[data-mode]').forEach(b=>b.classList.toggle('selected',b===el))
});
$('#arrows').onchange=arrows;
$('#about').onclick=()=>popup('Planning a route',
  '<p>Select <b>Marathons</b> for a race preset, or select <b>New route</b> and click the map to add points. Drag a marker to move it, or select a waypoint to name, reorder or remove it. Click near a segment of a loop to add a stop.</p><p><b>Generate loop</b> finds a circuit near your chosen distance. Tap Distance to switch units or Pace to change your estimate. After a workout, select Upload to Strava and choose Activity to log your time and distance.</p><p>Review access, crossings and surface conditions before setting out. Routes and terrain are estimates.</p><p class="note">Saved routes stay in this browser. Online searches go to Photon. OpenFreeMap receives map tile requests, Mapzen terrain tiles are served by AWS, and routing sends waypoints to <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">FOSSGIS / OSRM</a>. Turn snapping off for straight segments.</p><p class="note"><a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain credits</a> · <a href="https://leafletjs.com/" target="_blank" rel="noopener">Leaflet</a></p>');
function collapse(){
  if(!$('#sidebar').classList.contains('expanded'))return;
  $('#sidebar').classList.remove('expanded');$('#expand').setAttribute('aria-expanded','false');
  $('#expand').setAttribute('aria-label','Expand route details');
  map.invalidateSize({animate:false});if(length)fit()
}
$('#expand').onclick=()=>{
  if($('#sidebar').classList.contains('expanded'))return collapse();
  $('#sidebar').classList.add('expanded');$('#expand').setAttribute('aria-expanded','true');$('#expand').setAttribute('aria-label','Collapse route details');
  map.invalidateSize({animate:false})
};
function clearPin(){
  if(searchPin)searchPin.remove();searchPin=null;chosen=null;
}
function showPin(info){
  hideMenus();clearPin();collapse();chosen=info;
  map.setView(info.pos,15.5,{animate:false});
  const box=document.createElement('div');
  const far=route.stops.length&&dist(info.pos,route.stops.at(-1).pos)>200000;
  box.innerHTML='<strong>'+esc(info.name)+'</strong><button class="btn '+(far?'':'primary')+'" id="useHere">'+(route.stops.length?'Add waypoint':'Start here')+'</button>'+(route.stops.length?'<br><button class="'+(far?'btn primary':'')+'" id="newHere">Start a new route here</button>':'');
  const start=()=>{
    commit({name:info.name+' route',place:info.place||'',sport:route.sport,snap:route.snap,...direct([point(info.pos,info.name)])},false,true);
    clearPin();setDraw(true);$('#search').value='';
  };
  box.querySelector('#useHere').onclick=()=>{
    if(!route.stops.length)return start();
    addStop(info.pos,info.name,info.place);clearPin();$('#search').value=''
  };
  const button=box.querySelector('#newHere');if(button)button.onclick=start;
  searchPin=L.popup({autoClose:true,closeOnClick:true}).setLatLng(info.pos).setContent(box).openOn(map)
}
const examplePlaces=[
  ['Hyde Park','London, United Kingdom',51.5077,-.1657],['London','United Kingdom',51.5072,-.1276],
  ['Central Park','New York, United States',40.7825,-73.965],['San Francisco','California, United States',37.773,-122.431],['Paris','France',48.8566,2.3522],
  ['Amsterdam','Netherlands',52.3702,4.8952],['Jakarta','Indonesia',-6.1754,106.8272],['Singapore','Singapore',1.29,103.851],
  ['Berlin','Germany',52.52,13.405],['Tokyo','Japan',35.68,139.767],['Sydney','Australia',-33.86,151.21]
].map(([name,place,lat,lon])=>({name,place,pos:[lat,lon]}));
const results=$('#results'),query=$('#search');let searchController;
function listPlaces(places,more=false){
  results.innerHTML=places.map((p,i)=>'<button type="button" data-p="'+i+'">'+icon('map-pin')+'<span>'+esc(p.name)+'<small>'+esc(p.place||coords(p.pos))+'</small></span></button>').join('')+(more?'<button id="moreSearch">'+icon('search')+'Search all locations</button>':'');
  results.querySelectorAll('[data-p]').forEach((el,i)=>el.onclick=()=>{query.value=places[i].name;showPin(places[i])});
  if(more)$('#moreSearch').onclick=search;
  results.hidden=false;
}
async function search(){
  const q=query.value.trim();if(!q)return;
  const match=q.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if(match&&Math.abs(+match[1])<=85&&Math.abs(+match[2])<=180)return showPin({name:q,pos:[+match[1],+match[2]]});
  searchController?.abort();const ctrl=searchController=new AbortController();
  results.hidden=false;results.innerHTML='<p>Searching…</p>';
  try{
    const res=await fetch('https://photon.komoot.io/api/?limit=6&lang=en&q='+encodeURIComponent(q),{signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(8000)])});
    const data=await res.json();
    if(ctrl.signal.aborted||results.hidden)return;
    const places=data.features.map(({geometry:g,properties:p})=>{
      const name=p.name||[p.housenumber,p.street].filter(Boolean).join(' ')||q;
      return {pos:g.coordinates.slice(0,2).reverse(),name,place:[p.city||p.state,p.country].filter(c=>c&&c!==name).join(', ')}
    }).filter(p=>Math.abs(p.pos[0])<85);
    if(!places.length)results.innerHTML='<p>No matches. Try a city or coordinates.</p>';
    else listPlaces(places);
  }catch{
    if(ctrl.signal.aborted||results.hidden)return;
    const fallback=examplePlaces.filter(p=>(p.name+' '+p.place).toLowerCase().includes(q.toLowerCase()));
    if(fallback.length)listPlaces(fallback);
    else results.innerHTML='<p>Search unavailable. Pan the map or enter latitude, longitude.</p>'
  }
}
$('#searchForm').onsubmit=e=>{e.preventDefault();search()};
query.oninput=()=>{
  searchController?.abort();
  if(!query.value.trim()){results.hidden=true;return}
  const list=examplePlaces.filter(p=>(p.name+' '+p.place).toLowerCase().includes(query.value.trim().toLowerCase())).slice(0,4);
  listPlaces(list,true)
};
query.onfocus=()=>{if(query.value)query.select()};
$('#locate').onclick=()=>{
  if(!navigator.geolocation)return toast('Location unavailable. Search for a starting point instead.');
  toast('Finding your location…');
  navigator.geolocation.getCurrentPosition(({coords:c})=>{
    $('#toast').hidden=true;showPin({name:'My location',pos:[c.latitude,c.longitude]});
  },()=>toast('Location unavailable. Search for a place or allow location access.'),{timeout:10000});
};
$('#generate').onclick=()=>{
  const pos=map.getCenter(),opts=[];
  if(chosen&&searchPin&&map.hasLayer(searchPin))opts.push(chosen);
  if(route.stops.length&&map.getBounds().contains(route.stops[0].pos))opts.push({...route.stops[0],place:route.place});
  opts.push({name:'Map center',pos:[pos.lat,pos.lng]});
  const ride=route.sport==='ride',value=ride?(units==='km'?20:12):(units==='km'?5:3);
  popup('Generate a loop','<form id="generateForm"><label class="field">Start and finish<select id="origin">'+opts.map((s,i)=>'<option value="'+i+'">'+esc(s.name)+'</option>').join('')+'</select></label><label class="field">Target distance ('+units+')<input id="goal" class="textbox" type="number" min="0.5" max="'+(units==='km'?150:93)+'" step="0.1" value="'+value+'" required></label><div id="presets" class="seg">'+(ride?[10,20,40,60]:[3,5,10,15]).map(n=>'<button type="button" data-goal="'+n+'" class="'+(n===value?'selected':'')+'">'+n+' '+units+'</button>').join('')+'</div><label class="field">Direction<select id="bearing"><option value="auto">Any direction</option><option value="0">North</option><option value="90">East</option><option value="180">South</option><option value="270">West</option></select></label><p class="note">The loop will follow '+(ride?'cycling routes':'walkable paths')+'. Actual distance depends on the local network. Undo restores your previous route.</p><button class="btn primary wide">'+icon('wand-sparkles')+'Generate loop</button></form>');
  $('#goal').oninput=()=>$$('[data-goal]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.goal)===Number($('#goal').value)));
  $$('[data-goal]').forEach(b=>b.onclick=()=>{$('#goal').value=b.dataset.goal;$('#goal').oninput()});
  $('#generateForm').onsubmit=e=>{
    e.preventDefault();
    const start=opts[Number($('#origin').value)],meters=$('#goal').valueAsNumber*step(),bearing=$('#bearing').value==='auto'?Math.random()*360:+$('#bearing').value;
    dismiss();collapse();clearPin();
    run('Finding a loop near '+fmt(meters,1)+'…',async signal=>{
      const result=await loop(point(start.pos,start.name),meters,bearing,route.sport,signal);
      if(signal.aborted)return;
      const name=start.name.length>16||start.name==='Map center'||start.name==='My location'||start.name.includes(',')?({run:'Running',ride:'Cycling',walk:'Walking'})[route.sport]+' loop':start.name+' loop';
      commit({name,place:start.place||'',sport:route.sport,snap:true,...result},true,true);
      toast('Generated a '+fmt(length,2)+' loop. Review the route before you go.',4200)
    })
  };
};
function nameDialog(save){
  popup(save?'Save route':'Rename route','<form id="nameForm"><label class="field">Route name<input class="textbox" required maxlength="90" id="newName" value="'+esc(route.name)+'"></label>'+(save?'<p class="note">Saved in My routes on this browser only.</p>':'')+'<div class="actions"><button type="button" class="btn light" id="cancel">Cancel</button><button class="btn primary">'+(save?'Save route':'Rename')+'</button></div></form>');
  $('#newName').select();$('#cancel').onclick=dismiss;
  $('#nameForm').onsubmit=e=>{
    e.preventDefault();const name=$('#newName').value.trim();if(!name){$('#newName').value='';$('#newName').reportValidity();return}
    if(name!==route.name)commit({...route,name});
    if(save){
      const item={...route,id:route.id||crypto.randomUUID(),version:Date.now()},all=read('routes',[]).filter(r=>r.id!==item.id);
      if(!write('routes',[item,...all])){dismiss();return toast('Browser storage is full or unavailable. Export GPX to keep your route.',5000)}
      route=item;updateTitle();toast('Saved to My routes');
    }
    dismiss()
  }
}
$('#rename').onclick=()=>nameDialog(false);
$('#save').onclick=()=>nameDialog(true);
function miniature(r){
  if(!r.points.length)return icon('medal');
  const ps=r.points.filter((_,i)=>i===r.points.length-1||!(i%Math.max(1,Math.floor(r.points.length/500)))).map(p=>map.project(p,12));
  const bounds=L.bounds(ps),size=bounds.getSize(),scale=46/Math.max(size.x,size.y,.0001),center=bounds.getCenter();
  const coords=ps.map(p=>[(p.x-center.x)*scale+26,(p.y-center.y)*scale+26].join(',')).join(' ');
  return '<svg viewBox="0 0 52 52" class="mini"><polyline points="'+coords+'" fill="none" stroke="#f95116" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/></svg>'
}
function marathonLibrary(){
  const rows=Marathons.races.map(r=>
    '<button class="major-card" data-major="'+r.id+'" aria-label="Load '+esc(r.city)+' Marathon">'+
      miniature(r)+'<span class="major-caption"><strong>'+esc(r.city)+'</strong><small>'+esc(r.country)+' · '+esc(r.edition)+'</small></span>'+
      (route.major===r.id?icon('check'):icon('chevron-right'))+
    '</button>').join('');
  const perKm=pace.run;
  popup('World Marathon Majors',
    '<div id="marathonLibrary"><div class="race-summary">'+
    '<span>'+icon('route')+'42.195 km <small>26.22 mi</small></span>'+
    '<span>'+icon('timer')+displayTime(Marathons.meters/1000*perKm,true)+' <small>at '+paceText(perKm,'run',units)+' /'+units+'</small></span></div>'+
    '<div class="major-grid">'+rows+'</div>'+
    '<p class="note">Choose a course and supply a GPX reference track for that edition. The track stays in your browser. Check the organizer’s current route before race day.</p></div>');
  $$('[data-major]').forEach(el=>el.onclick=()=>loadMarathon(el.dataset.major));
}
function loadMarathon(id){
  const race=Marathons.find(id);
  if(!race)return;
  if(!race.points.length){
    popup(esc(race.city)+' Marathon',
      '<p>Use a course GPX you have permission to load. A personal activity file is not required.</p>'+
      '<p><a target="_blank" rel="noopener noreferrer" href="'+esc(race.official)+'">Organizer’s map</a> · <a target="_blank" rel="noopener noreferrer" href="'+esc(race.source)+'">'+esc(race.sourceName)+' reference</a></p>'+
      '<label>Course GPX <input id="courseTrack" type="file" accept=".gpx,application/gpx+xml"></label>'+
      '<p id="courseError" role="status" class="note"></p>');
    const message=$('#courseError');
    $('#courseTrack').onchange=async event=>{
      const file=event.target.files[0];
      if(!file)return;
      try{
        if(file.size>8*1024*1024)throw Error('Choose a GPX file under 8 MB.');
        const {points}=PaceGPX.parse(await file.text());
        const meters=cumulative(points).at(-1);
        if(points.some(p=>Math.abs(p[0])>85)||!Number.isFinite(meters)||Math.abs(meters-Marathons.meters)>500)
          throw Error('Choose a marathon GPX within 500 m of 42.195 km.');
        if(!message.isConnected||!$('#dialog').open)return;
        race.points=points;
        loadMarathon(id);
      }catch(error){message.textContent=error.message}
    };
    return;
  }
  const next=Marathons.load(id);
  dismiss();collapse();clearPin();hideMenus();query.value='';
  setDraw(true);
  commit(next,true,true);
  $('#stopList').scrollTop=0;
}
function racePlan(){
  const race=Marathons.find(route.major);
  if(!race)return;
  const data=Marathons.splits(pace[route.sport],units);
  const lines=data.map(({d,label,seconds})=>
    '<tr class="'+(d===Marathons.meters||d===Marathons.meters/2?'milestone':'')+'"><td>'+label+'</td><td>'+displayTime(seconds,true)+'</td></tr>').join('');
  const raw=cumulative(route.points).at(-1);
  const speed=route.sport==='ride';
  popup('Race splits',
    '<div class="plan-title"><b>'+esc(race.city)+' Marathon</b><span>'+race.edition+' course</span></div>'+
    '<button id="adjustRacePace" class="timing">'+
      '<span>'+icon('pencil')+(speed?'Speed':'Pace')+'</span><b>'+defaultPace()+(speed?' '+units+'/h':' /'+units)+'</b></button>'+
    '<table class="race-table"><thead><tr><th>Checkpoint</th><th>Elapsed time</th></tr></thead><tbody>'+lines+'</tbody></table>'+
    '<p class="note">Splits use the full marathon distance of 42.195 km. The reference GPX measures '+(raw/1000).toFixed(3)+' km. Checkpoints are approximate, and some roads may only be open to runners on race day.</p>'+
    '<div class="race-credit"><a target="_blank" rel="noopener noreferrer" href="'+esc(race.official)+'">Organizer’s map</a><a target="_blank" rel="noopener noreferrer" href="'+esc(race.source)+'">'+esc(race.sourceName)+' track</a></div>');
  $('#adjustRacePace').onclick=()=>paceEditor(true);
}
$('#majorsBtn').onclick=marathonLibrary;
$('#raceInfo').onclick=racePlan;

function library(){
  const data=read('routes',[]);
  popup('My routes','<p class="note">Saved on this browser.</p>'+(!data.length?'<div class="empty">'+icon('bookmark')+'<p>Use the bookmark next to a route name to save it here.</p></div>':'')+data.map((r,i)=>'<div class="saved-row"><button data-open="'+i+'">'+miniature(r)+'<span><strong>'+esc(r.name)+'</strong><small>'+fmt(Marathons.distances(r).at(-1),r.major&&units==='km'?3:2)+' · '+({run:'Run',ride:'Ride',walk:'Walk'})[r.sport]+'</small></span></button><button data-del="'+i+'" class="square" aria-label="Delete saved route">'+icon('trash-2')+'</button></div>').join('')+'<button class="btn light wide" id="openMajors">'+icon('medal')+'World Marathon Majors</button><button class="btn light wide" id="example">'+icon('route')+'Open Hyde Park example</button>');
  const load=r=>{dismiss();collapse();clearPin();commit(r,true,true)};
  $('#openMajors').onclick=marathonLibrary;
  $('#example').onclick=()=>load(window.starter);
  $$('[data-open]').forEach(b=>b.onclick=()=>load(data[+b.dataset.open]));
  $$('[data-del]').forEach(b=>b.onclick=()=>{
    const r=data[+b.dataset.del];
    confirmAction('Delete saved route?','Remove <b>'+esc(r.name)+'</b> from My routes on this browser?','Delete',()=>{
      if(!write('routes',read('routes',[]).filter(s=>s.id!==r.id)))return toast('Browser storage unavailable.');
      updateTitle();library()
    })
  })
}
$('#library').onclick=library;
$('#importBtn').onclick=()=>$('#importFile').click();
async function importFile(file){
  if(!file)return;
  if(file.size>8*1024*1024)return toast('Choose a GPX file under 8 MB.');
  try{
    const {points,name,sport}=PaceGPX.parse(await file.text());
    if(points.some(p=>Math.abs(p[0])>85))throw Error('This route is outside the map’s latitude range.');
    const indices=[0,points.length-1];
    if(same(points[0],points.at(-1))&&points.length>3)indices.splice(1,0,Math.floor(points.length/2));
    const stops=indices.map((idx,i)=>({pos:points[idx],idx,name:i===0?'Start':i===indices.length-1?'Finish':'Midpoint'}));
    collapse();clearPin();
    commit({points,name,sport:sport||'run',stops,place:'Imported GPX',snap:false},true,true);
    toast('Imported the route geometry. Snap to roads is off.');
  }catch(e){toast(e.message,4800)}
}
$('#importFile').onchange=e=>{importFile(e.target.files[0]);e.target.value=''};
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
document.addEventListener('drop',e=>{
  if(e.dataTransfer.files.length){e.preventDefault();if(!$('#dialog').open)importFile(e.dataTransfer.files[0])}
});
function saveFile(data,mime,filename){
  const url=URL.createObjectURL(new Blob([data],{type:mime+';charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=filename;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function download(){
  if(job||!length)return false;
  try{
    saveFile(PaceGPX.stringify(route),'application/gpx+xml',PaceGPX.filename(route.name));
    return true;
  }catch(e){toast(e.message);return false}
}
$('#export').onclick=()=>{if(download())toast('GPX download started')};
const stravaFiles='https://www.strava.com/upload/select';
const stravaManual='https://www.strava.com/upload/manual';
const activityLabel=()=>({run:'Run',ride:'Ride',walk:'Walk'})[route.sport];
function activityDetails(){
  const date=new Date();
  return {date:localDate(date),time:'',amount:String(Math.max(.001,Number((length/step()).toFixed(3)))),pace:defaultPace()};
}
function fieldValues(){
  return {amount:$('#actualDistance').value,pace:$('#paceVal').value,date:$('#startDate').value,time:$('#startTime').value};
}
function stravaDialog(mode='activity',draft=activityDetails()){
  const activity=mode==='activity';
  const tabs='<div class="seg strava-tabs" role="group" aria-label="Strava upload type">'+
    '<button id="activityTab" class="'+(activity?'selected':'')+'" aria-pressed="'+activity+'">'+icon('timer')+'Activity</button>'+
    '<button id="routeTab" class="'+(!activity?'selected':'')+'" aria-pressed="'+(!activity)+'">'+icon('route')+'Route</button></div>';
  const top='<div class="activity-heading"><strong>'+esc(route.name)+'</strong><span>'+activityLabel()+'</span></div>';
  const form='<form id="workout" autocomplete="off">'+
    '<p class="note">Log a completed '+activityLabel().toLowerCase()+' with a free Strava account. Check your actual distance and '+(route.sport==='ride'?'speed':'pace')+'.</p>'+
    '<div class="activity-fields"><label class="field">Distance ('+units+')<input class="textbox" id="actualDistance" type="number" inputmode="decimal" min="0.001" step="any" required value="'+esc(draft.amount)+'"></label>'+speedInput(draft.pace)+'</div>'+
    '<div class="activity-fields"><label class="field">Date<input class="textbox" id="startDate" required type="date" max="'+localDate(new Date())+'" value="'+esc(draft.date)+'"></label>'+
    '<label class="field">Local start time<input class="textbox" id="startTime" type="time" required value="'+esc(draft.time)+'"></label></div>'+
    '<div class="timing"><span>'+icon('clock-3')+'Elapsed time</span><b id="timeLive" aria-live="polite"></b></div>'+
    '<p class="labelerror" id="activityError" role="alert" hidden></p>'+
    '<p class="note">The TCX file includes distance and time. There’s no GPS map or segment data.</p>'+
    '<button type="submit" class="btn primary wide">'+icon('download')+'Download activity (.tcx)</button>'+
    '<a class="btn light wide" href="'+stravaFiles+'" target="_blank" rel="noopener noreferrer">Open Strava upload '+icon('external-link')+'</a>'+
    '<p class="note alt">You can also <a href="'+stravaManual+'" target="_blank" rel="noopener noreferrer">enter these totals manually</a>.</p></form>';
  const instructions='<p class="statline">'+fmt(length,route.major&&units==='km'?3:2)+' · Planned route</p><ol><li>Download your GPX.</li><li>On Strava, select <b>My Routes</b> and <b>Create New Route</b>.</li><li>Upload the GPX, review the map and save.</li></ol>'+
    '<p class="note">Saving a planned route in Strava requires a subscription. For completed workouts, use Activity. <a href="https://support.strava.com/en-us/articles/15402061-how-do-i-create-a-route-from-a-gpx-file" target="_blank" rel="noopener">Strava guide</a></p>'+
    '<button class="btn primary wide" id="stravaDownload">'+icon('download')+'Download route (.gpx)</button><a class="btn light wide" href="https://www.strava.com/athlete/routes" target="_blank" rel="noopener noreferrer">Open Strava My Routes '+icon('external-link')+'</a>';
  popup('Upload to Strava',tabs+top+(activity?form:instructions));
  $('#activityTab').onclick=()=>{if(!activity)stravaDialog('activity',draft)};
  $('#routeTab').onclick=()=>{if(activity)stravaDialog('route',fieldValues())};
  if(!activity){
    $('#stravaDownload').onclick=()=>{if(download())$('#stravaDownload').innerHTML=icon('check')+'Download started'};
    return;
  }
  const showError=message=>{
    $('#activityError').hidden=!message;
    $('#activityError').textContent=message;
  };
  function totals(){
    const meters=Math.round($('#actualDistance').valueAsNumber*step()*1000)/1000;
    const perKm=readPace();
    return {meters,perKm,seconds:duration(meters,perKm)};
  }
  const preview=()=>{
    showError('');
    try{
      const {seconds}=totals();
      $('#timeLive').textContent=displayTime(seconds,true);
    }catch{$('#timeLive').textContent='—'}
  };
  $('#workout').oninput=preview;
  $('#workout').onsubmit=e=>{
    e.preventDefault();
    try{
      const draft=fieldValues(),{meters,seconds,perKm}=totals();
      const start=parseStart(draft.date,draft.time,seconds);
      const xml=PaceTCX.stringify({name:route.name,sport:route.sport,meters,seconds,start});
      const filename=PaceGPX.filename(route.name).replace(/\.gpx$/i,'-'+draft.date+'-'+draft.time.replaceAll(':','')+'.tcx');
      const save=()=>saveFile(xml,'application/vnd.garmin.tcx+xml',filename);
      save();storePace(perKm);
      const walk=route.sport==='walk'?' Choose <b>Walk</b> if the sport appears as Other.':'';
      popup('Finish on Strava',
        '<div class="activity-heading">'+icon('circle-check')+'<strong>Download started</strong></div>'+
        '<p class="note file-name">'+esc(filename)+'</p>'+
        '<div class="timing"><span>'+activityLabel()+' · '+esc(draft.amount)+' '+units+'</span><b>'+displayTime(seconds,true)+'</b></div>'+
        '<p>Open Strava, choose your <b>.tcx</b> file, check the details and save.'+walk+'</p>'+
        '<a class="btn primary wide" href="'+stravaFiles+'" target="_blank" rel="noopener noreferrer">Open Strava upload '+icon('external-link')+'</a>'+
        '<div class="between again"><button id="editDetails">Edit details</button><button id="saveAgain">'+icon('download')+'Download again</button></div>'+
        '<p class="note">If Strava can’t read the file, <a href="'+stravaManual+'" target="_blank" rel="noopener noreferrer">add a manual activity</a> using the totals above. Start time was '+esc(draft.date)+' at '+esc(draft.time)+' local time.</p>');
      $('#editDetails').onclick=()=>stravaDialog('activity',draft);
      $('#saveAgain').onclick=save;
    }catch(error){showError(error.message)}
  };
  preview();
}
$('#strava').onclick=()=>stravaDialog();

document.addEventListener('keydown',e=>{
  if($('#dialog').open)return;
  if(e.key==='Escape'){hideMenus();clearPin();query.blur();if(job)stopWork();return}
  if(e.target.matches('input,textarea,select'))return;
  if(e.key==='/'){e.preventDefault();query.focus()}
  if((e.metaKey||e.ctrlKey)&&['z','y'].includes(e.key.toLowerCase())){
    e.preventDefault();$(e.shiftKey||e.key.toLowerCase()==='y'?'#redo':'#undo').click()
  }
});
let lastWidth=0;
new ResizeObserver(()=>{
  map.invalidateSize({animate:false});
  const w=map.getSize().x;
  if(w!==lastWidth&&length&&!$('#sidebar').classList.contains('expanded'))fit();
  lastWidth=w;
}).observe($('#map'));
render(true);
const parameters=new URLSearchParams(location.search);
if(Marathons.find(parameters.get('marathon')))loadMarathon(parameters.get('marathon'));
else if(parameters.has('marathons'))marathonLibrary();
})();
