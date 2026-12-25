(() => {
  const radians=Math.PI/180, earth=6371008.8;
  const dist=([a,b],[c,d])=>2*earth*Math.asin(Math.min(1,Math.hypot(Math.sin((a-c)*radians/2),Math.cos(a*radians)**.5*Math.cos(c*radians)**.5*Math.sin((b-d)*radians/2))));
  const cumulative=pts=>{
    let distance=0;
    return pts.map((p,i)=>i?distance+=dist(pts[i-1],p):0);
  };
  const same=(a,b)=>a&&b&&dist(a,b)<.8;
  const closed=r=>r.stops.length>2&&same(r.stops[0].pos,r.stops.at(-1).pos);
  const coords=p=>p.map(n=>n.toFixed(5)).join(', ');
  const point=(pos,name='')=>({pos,name:name||coords(pos)});
  function direct(stops){
    return {stops:stops.map((s,i)=>({...s,idx:i})),points:stops.map(s=>s.pos)};
  }
  function atFraction(points,cum,f){
    const target=f*cum.at(-1);
    let low=0,high=points.length-1;
    while(low+1<high){let mid=(low+high)>>1;if(cum[mid]<=target)low=mid;else high=mid}
    const frac=(target-cum[low])/(cum[high]-cum[low]||1);
    const [a,b]=points[low],[c,d]=points[high];
    return [a+(c-a)*frac,((b+(((d-b+540)%360)-180)*frac+540)%360)-180];
  }
  const delay=ms=>new Promise(done=>setTimeout(done,ms));
  let nextRequest=0;
  async function network(stops,sport,signal,viaTolerance=450){
    if(stops.length>80)throw Error('Use up to 80 waypoints when snapping to roads.');
    while(Date.now()<nextRequest){await delay(nextRequest-Date.now());signal.throwIfAborted()}
    nextRequest=Date.now()+1100;
    const path=stops.map(({pos:[lat,lon]})=>lon.toFixed(6)+','+lat.toFixed(6)).join(';');
    const url='https://routing.openstreetmap.de/routed-'+(sport==='ride'?'bike':'foot')+'/route/v1/driving/'+path+'?overview=full&geometries=geojson&steps=false';
    const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(13000)])});
    if(response.status===429)throw Error('The route service is busy. Try again in a moment.');
    if(response.status>=500)throw Error('The route service is unavailable. Try again later or turn off Snap to roads.');
    const json=await response.json();
    if(json.code!=='Ok'||!json.routes?.[0])throw Error('No connected path found. Try moving your waypoints closer to a road or trail.');
    const points=json.routes[0].geometry.coordinates.map(([x,y])=>[y,x]);
    if(points.length<2||points.length>50000)throw Error('Try a shorter route or move the points farther apart.');
    let idx=0;
    const via=stops.map((s,i)=>{
      const loc=json.waypoints[i].location.slice().reverse();
      if(dist(loc,s.pos)>(i===0||i===stops.length-1?450:viaTolerance))throw Error('A waypoint is too far from a mapped path. Move it closer and try again.');
      if(i===stops.length-1)idx=points.length-1;
      else if(i){
        const start=idx+1;
        let min=Infinity;
        for(let k=start;k<points.length;k++){
          const d=dist(loc,points[k]);
          if(d<min){min=d;idx=k}
          if(d<.5)break;
        }
        if(min>5)throw Error('Two waypoints could not be connected. Try different locations.');
      }
      if(i&&idx===0||i<stops.length-1&&idx>=points.length-1)throw Error('Place the waypoints farther apart.');
      const pos=points[idx];
      const label=json.waypoints[i].name?.trim();
      const name=s.name===coords(s.pos)?(label||coords(pos)):/^Waypoint [0-9]+$/.test(s.name)&&label?label:s.name;
      return {pos,name,idx};
    });
    if(via.some((s,i)=>i&&s.idx===via[i-1].idx))throw Error('These waypoints are too close on the road network.');
    return {stops:via,points};
  }
  // Preserve previously drawn or imported legs on either side of an edit.
  async function connect(prev,stops,sport,snap,signal,all=false){
    if(stops.length<2)return direct(stops);
    if(stops.some((s,i)=>i&&dist(stops[i-1].pos,s.pos)<1.5))throw Error('Place waypoints farther apart.');
    let left=0,right=0;
    if(!all){
      while(left+1<stops.length&&stops[left]===prev.stops[left]&&stops[left+1]===prev.stops[left+1])left++;
      while(right+left+1<stops.length&&stops.at(-right-1)===prev.stops.at(-right-1)&&stops.at(-right-2)===prev.stops.at(-right-2))right++;
    }
    const sub=stops.slice(left,stops.length-right);
    let mid=snap&&sub.length>1?await network(sub,sport,signal):direct(sub);
    const prefix=left?prev.points.slice(0,stops[left].idx):[];
    const suffix=right?prev.points.slice(stops.at(-right-1).idx+1):[];
    const offset=right?prefix.length+mid.points.length-1-stops.at(-right-1).idx:0;
    const joined=[...stops.slice(0,left),...mid.stops.map(s=>({...s,idx:s.idx+prefix.length})),...stops.slice(stops.length-right).map(s=>({...s,idx:s.idx+offset}))];
    return {stops:joined,points:prefix.concat(mid.points,suffix)};
  }
  const offset=(origin,bearing,m)=>{
    const [lat,lon]=origin.map(n=>n*radians),a=bearing*radians,d=m/earth;
    const y=Math.asin(Math.sin(lat)*Math.cos(d)+Math.cos(lat)*Math.sin(d)*Math.cos(a));
    const x=lon+Math.atan2(Math.sin(a)*Math.sin(d)*Math.cos(lat),Math.cos(d)-Math.sin(lat)*Math.sin(y));
    return [y/radians,((x/radians+540)%360)-180];
  };
  async function loop(start,meters,bearing,sport,signal){
    let radius=meters/6.75;
    let best=null,score=Infinity,lastError;
    const direction=Math.random()>.5?1:-1;
    for(let i=0;i<3;i++){
      signal.throwIfAborted();
      const center=offset(start.pos,bearing,radius);
      const stops=[start,...[1,2,3,4].map((n)=>point(offset(center,bearing+180+direction*72*n,radius),'Waypoint '+n)),{...start}];
      try{
        const result=await network(stops,sport,signal,Math.max(450,radius*.78));
        const length=cumulative(result.points).at(-1);
        const error=Math.abs(1-length/meters);
        if(error<score){best=result;score=error}
        if(error<.07)break;
        radius*=Math.min(1.4,Math.max(.55,meters/length));
      }catch(e){
        signal.throwIfAborted();
        lastError=e;
        if(e.name==='TypeError'||e.name==='TimeoutError'||/busy|unavailable/.test(e.message))break;
        // Constrain the next attempt instead of jumping to the opposite shore.
        radius*=.8;
        bearing+=direction*(i===0?22:-48);
      }
    }
    if(!best||score>.24)throw best?Error('No loop close to that distance was found. Try another direction or starting point.'):lastError;
    return best;
  }
  const grids=new Map();
  function terrain(z,x,y){
    const src='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+z+'/'+x+'/'+y+'.png';
    if(!grids.has(src)){
      if(grids.size>=32)grids.delete(grids.keys().next().value);
      grids.set(src,(async()=>{
        const response=await fetch(src,{signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw Error('Terrain unavailable');
        const img=await createImageBitmap(await response.blob());
        const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
        const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);img.close();
        return ctx.getImageData(0,0,256,256).data;
      })().catch(e=>{grids.delete(src);throw e}));
    }
    return grids.get(src)
  }
  async function profile(points,cum){
    const length=cum.at(-1);
    const z=length>250000?8:length>75000?10:length>25000?11:12;
    const samples=Math.max(35,Math.min(180,Math.round(length/38))),count=2**z;
    const pixels=Array.from({length:samples+1},(_,i)=>{
      let [lat,lon]=atFraction(points,cum,i/samples);
      const u=(lon+180)/360*count,v=(1-Math.asinh(Math.tan(lat*radians))/Math.PI)/2*count;
      let x=Math.floor(u),y=Math.floor(v);
      return {x,y,px:(u-x)*256-.5,py:(v-y)*256-.5};
    });
    if(new Set(pixels.map(p=>p.x+','+p.y)).size>20)throw Error('Route too large');
    const raw=await Promise.all(pixels.map(async({x,y,px,py})=>{
      const data=await terrain(z,x,y);
      const sample=(a,b)=>{
        const idx=4*(Math.min(255,Math.max(0,b))*256+Math.min(255,Math.max(0,a)));
        return data[idx]*256+data[idx+1]+data[idx+2]/256-32768;
      };
      const a=Math.floor(px),b=Math.floor(py),fx=px-a,fy=py-b;
      return (sample(a,b)*(1-fx)+sample(a+1,b)*fx)*(1-fy)+(sample(a,b+1)*(1-fx)+sample(a+1,b+1)*fx)*fy;
    }));
    return raw.map((v,i)=>((raw[i-1]??v)+2*v+(raw[i+1]??v))/4);
  }
  window.routeEngine={dist,cumulative,coords,point,atFraction,closed,same,connect,loop,profile,direct};
})();
