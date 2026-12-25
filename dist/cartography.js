// Vector cartography from OpenFreeMap / OpenMapTiles / OpenStreetMap.
(() => {
  const tileCache=new Map();
  let manifest;
  async function tileUrl(){
    if (!manifest) manifest=fetch('https://tiles.openfreemap.org/planet',{signal:AbortSignal.timeout(8000)})
      .then(r=>r.json()).then(json=>json.tiles[0]).catch(e=>{manifest=null;throw e});
    return manifest;
  }
  async function readTile(z,x,y){
    const local=z===14 && window.londonTiles?.[x+'-'+y];
    if(local && window.DecompressionStream){
      const stream=new Blob([Uint8Array.from(atob(local),s=>s.charCodeAt(0))]).stream()
        .pipeThrough(new DecompressionStream('gzip'));
      return new Response(stream).json();
    }
    const url=(await tileUrl()).replace('{x}',x).replace('{y}',y).replace('{z}',z);
    const res=await fetch(url,{signal:AbortSignal.timeout(12000)});
    if(res.status===204||res.status===404)return {paths:{water:[[0,0,4096,0,4096,4096,0,4096,0,0]]},labels:[]};
    if(!res.ok)throw Error('No map');
    return VectorReader.decode(new Uint8Array(await res.arrayBuffer()));
  }
  function obtain(z,x,y){
    const id=z+'/'+x+'/'+y;
    if(!tileCache.has(id)){
      if(tileCache.size>65)tileCache.delete(tileCache.keys().next().value)
      const entry={};
      entry.promise=readTile(z,x,y).then(data=>entry.data=data).catch(()=>{tileCache.delete(id);entry.failed=true});
      tileCache.set(id,entry);
    }
    return tileCache.get(id);
  }

  const palettes={
    day:{base:'#eeede9',campus:'#eae7e3',building:'#e4e2de',grass:'#c6e5bb',wood:'#b0d8a8',water:'#9ccfe8',sand:'#f5edce',border:'#d6d4cd',road:'#fff',path:'#fffef3',rail:'#cacac7',label:'#676970',outline:'#ffffffea',place:'#565b62',tree:'#56835b',lake:'#337fa6',spot:'#747982'},
    quiet:{base:'#f3f3f2',campus:'#edeeec',building:'#e9eae9',grass:'#d7e7de',wood:'#c8dcd0',water:'#b2d6e6',sand:'#ecece6',border:'#dedfde',road:'#fff',path:'#fafafa',rail:'#d7dad9',label:'#737777',outline:'#ffffffea',place:'#4e575b',tree:'#688274',lake:'#558ba7',spot:'#878989'},
    night:{base:'#253344',campus:'#2e3c4e',building:'#2a3849',grass:'#245346',wood:'#23473f',water:'#16334d',sand:'#4c473d',border:'#182431',road:'#47566a',path:'#59746b',rail:'#1a2433',label:'#b4becd',outline:'#223141',place:'#ecf1f8',tree:'#afdaba',lake:'#8bc3ed',spot:'#bdc7d0'}
  };
  const importance={country:1,state:2,continent:0,city:2,town:3,village:3,suburb:3,quarter:4,park:5,lake:5,island:5,station:8,poi:9,neighbourhood:7,main:6,minor:12,path:13,service:14};
  function labelInfo(t,z){
    if(t==='continent'&&z>3||t==='country'&&z>7||t==='state'&&z>9||t==='city'&&z>13||t==='town'&&z>15||t==='quarter'&&z<13||t==='neighbourhood'&&z<16||t==='village'&&z<11||t==='suburb'&&z<11||t==='poi'&&z<15.6||t==='station'&&z<14.7||t==='park'&&z<13||t==='main'&&z<11||t==='minor'&&z<15.1||t==='path'&&z<15.6||t==='service'&&z<16.8)return null;
    if(['suburb','quarter','state','country','neighbourhood'].includes(t))return ['place', t==='quarter'?13:14,620,1.7];
    if(t==='park')return ['tree',14,560,0];
    if(t==='lake')return ['lake',13,500,0];
    if(['main','minor','path','service'].includes(t))return ['label',t==='main'?12.5:11.5,470,0];
    if(['poi','station'].includes(t))return ['spot',12,540,0];
    return ['place',t==='city'?16:13,600,0];
  }
  const special=[
    [51.50785,-0.16325,'Hyde Park','tree',19,0],
    [51.5074,-0.17925,'Kensington\nGardens','tree',16,0],
    [51.50554,-0.1639,'The Serpentine','lake',13,0.32],
    [51.5138,-0.148,'MAYFAIR','place',14,0],
    [51.4998,-0.162,'KNIGHTSBRIDGE','place',14,0],
    [51.5153,-0.1791,'BAYSWATER','place',14,0],
    [51.50095,-0.1773,'Royal Albert Hall','spot',12,0],
    [51.5052,-0.1887,'Kensington Palace','spot',12,0],
    [51.508,-0.1729,'The Long Water','lake',11.5,-1.08],
    [51.5033,-0.1503,'Wellington Arch','spot',12,0],
    [51.5156,-0.1746,'Lancaster Gate','spot',12,0],
  ];
  function drawLabels(ctx,tiles,z,p,map,offset,total){
    const candidates=[],occupied=[],seen=new Map(),specialNames=new Set();
    if(z>=13){
      for(let [lat,lng,n,key,size,angle] of special){
        const pt=map.latLngToContainerPoint([lat,lng]).add(offset);
        specialNames.add(n.replace('\n',' ').toLowerCase());
        if(z<14.6&&(size<13||key==='spot'))continue
        if(z<14.25){
          if(key!=='tree')continue;
          size=13;
        }
        candidates.push({n,x:pt.x,y:pt.y,key,size,weight:key==='tree'?620:550,spacing:key==='place'?1.8:0,angle,rank:-1});
      }
    }
    for(let tile of tiles){
      if(!tile.entry.data)continue;
      const u=tile.side/4096;
      for(let [t,n,g] of tile.entry.data.labels){
        const info=labelInfo(t,z);
        if(!info||n.length>33||specialNames.has(n.toLowerCase()))continue;
        if(z>=13.8&&n==='City of Westminster')continue;
        let [key,size,weight,spacing]=info;
        let x=g[0],y=g[1],angle=0;
        if(g.length>2){
          let len=0;const need=n.length*size*.49;
          for(let i=2;i<g.length;i+=2)len+=Math.hypot(g[i]-g[i-2],g[i+1]-g[i-1]);
          if(len*u<need+10)continue;
          let d=len*.5;
          for(let i=2;i<g.length;i+=2){
            const dx=g[i]-g[i-2],dy=g[i+1]-g[i-1],part=Math.hypot(dx,dy);
            if(d<=part&&part){
              angle=Math.atan2(dy,dx);
              if(angle>Math.PI/2)angle-=Math.PI;
              if(angle< -Math.PI/2)angle+=Math.PI;
              x=g[i-2]+d*dx/part;y=g[i-1]+d*dy/part;break;
            }
            d-=part;
          }
        }
        if(x<0||x>=4096||y<0||y>=4096)continue;
        candidates.push({n:spacing?n.toUpperCase():n,x:tile.x+x*u,y:tile.y+y*u,key,size,weight,spacing,angle,rank:importance[t]||10});
      }
    }
    candidates.sort((a,b)=>a.rank-b.rank);
    for(const {n,x,y,key,size,weight,spacing,angle,rank} of candidates){
      if(x<0||x>total.x||y<0||y>total.y)continue;
      if(seen.get(n)?.some(v=>Math.hypot(x-v.x,y-v.y)<400))continue;
      const rows=n.split('\n');
      const len=Math.max(...rows.map(row=>row.length))*(size*.56+spacing),h=size*rows.length;
      const w1=(Math.abs(len*Math.cos(angle))+Math.abs(h*Math.sin(angle)))*.5+9;
      const h1=(Math.abs(len*Math.sin(angle))+Math.abs(h*Math.cos(angle)))*.5+6;
      if(occupied.some(o=>Math.abs(o.x-x)<w1+o.w&&Math.abs(o.y-y)<h1+o.h))continue;
      occupied.push({x,y,w:w1,h:h1});
      if(!seen.has(n))seen.set(n,[]);
      seen.get(n).push({x,y});
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font=(key==='lake'?'italic ':'')+weight+' '+size+'px Inter, Arial, sans-serif';
      ctx.letterSpacing=spacing+'px';
      ctx.lineJoin='round';ctx.fillStyle=p[key];ctx.strokeStyle=p.outline;
      ctx.lineWidth=key==='tree'||key==='lake'?2.4:3;
      rows.forEach((str,i)=>{
        let a=(i-(rows.length-1)/2)*(size+2);
        ctx.globalAlpha=key==='tree'||key==='lake'?.52:.94;ctx.strokeText(str,0,a);
        ctx.globalAlpha=1;ctx.fillText(str,0,a);
      });
      ctx.restore();
    }
  }
  function render(ctx,g,side,z,p){
    const v=side/4096;
    const scale=Math.min(5,Math.max(.4,Math.pow(2,(z-15)*.63)));
    function draw(name,color,width=0,opacity=1){
      if(!g[name])return;
      ctx.globalAlpha=opacity;ctx.beginPath();
      for(let a of g[name]){
        ctx.moveTo(a[0]*v,a[1]*v);
        for(let i=2;i<a.length;i+=2)ctx.lineTo(a[i]*v,a[i+1]*v);
      }
      if(width>0){ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()}
      else{ctx.fillStyle=color;ctx.fill()}
      ctx.globalAlpha=1;
    }
    draw('campus',p.campus);draw('grass',p.grass);draw('wood',p.wood);draw('sand',p.sand);
    draw('water',p.water);draw('river',p.water,Math.max(1,3*scale));
    if(z>=14.25)draw('bld',p.building,0,Math.min(1,(z-14.2)*.88));
    draw('pave',p.road,0,.83);draw('rail',p.rail,2*scale);
    if(z>13)draw('path',p.path,1.6*scale,.92);
    if(z>13.6)draw('service',p.road,3*scale,.9);
    const roads=[['road',5.2],['street',7.6],['main',9.4]];
    for(const [type,width] of roads)draw(type,p.border,width*scale+1.45,.88);
    for(const [type,width] of roads)draw(type,p.road,width*scale);
  }
  const Layer=L.Layer.extend({
    onAdd(map){
      this.mode='day';
      this.canvas=L.DomUtil.create('canvas','leaflet-layer cartography leaflet-zoom-hide',map.getPane('tilePane'));
      this.canvas.style.pointerEvents='none';
      this.redraw();
      document.fonts.ready.then(()=>this.redraw());
    },
    onRemove(){this.canvas.remove();this.pass++},
    getEvents(){return {moveend:this.redraw,resize:this.redraw}},
    change(mode){this.mode=mode;this.redraw()},
    pass:0,
    redraw(){
      const map=this._map;
      if(!map||!map._loaded)return;
      const pass=++this.pass,z=map.getZoom(),p=palettes[this.mode];
      const zoom=Math.min(14,Math.max(0,Math.floor(z-.15)));
      const side=256*Math.pow(2,z-zoom),count=2**zoom;
      const offset=L.point(110,110),total=map.getSize().add(offset.multiplyBy(2));
      const start=map.getPixelBounds().min.subtract(offset);
      const tiles=[];
      for(let y=Math.max(0,Math.floor(start.y/side));y<Math.min(count,Math.ceil((start.y+total.y)/side));y++)
        for(let x=Math.floor(start.x/side);x<Math.ceil((start.x+total.x)/side);x++)
          tiles.push({entry:obtain(zoom,(x%count+count)%count,y),x:x*side-start.x,y:y*side-start.y,side});
      const canvas=this.canvas;
      const paint=()=>{
        if(pass!==this.pass||!this._map)return;
        const dpr=Math.min(window.devicePixelRatio||1,2);
        L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint(offset.multiplyBy(-1)));
        canvas.width=total.x*dpr;canvas.height=total.y*dpr;canvas.style.width=total.x+'px';canvas.style.height=total.y+'px';
        const ctx=canvas.getContext('2d',{alpha:false});
        ctx.scale(dpr,dpr);ctx.fillStyle=p.base;ctx.fillRect(0,0,total.x,total.y);
        for(let tile of tiles){
          if(!tile.entry.data)continue;
          ctx.save();ctx.translate(tile.x,tile.y);ctx.beginPath();ctx.rect(-.3,-.3,side+.6,side+.6);ctx.clip();
          render(ctx,tile.entry.data.paths,side,z,p);ctx.restore();
        }
        drawLabels(ctx,tiles,z,p,map,offset,total)
      };
      if(tiles.some(t=>t.entry.data))paint();
      let scheduled=false;
      for(let {entry} of tiles)if(!entry.data)entry.promise.then(()=>{
        if(pass!==this.pass||scheduled)return;
        scheduled=true;requestAnimationFrame(()=>{scheduled=false;paint()});
      });
      Promise.all(tiles.map(t=>t.entry.promise)).then(()=>{
        if(pass===this.pass)document.querySelector('#tileNotice').hidden=!tiles.some(t=>t.entry.failed&&t.x+side>offset.x&&t.x<total.x-offset.x&&t.y+side>offset.y&&t.y<total.y-offset.y);
      });
    }
  });
  window.streetLayer=()=>new Layer();
})();
