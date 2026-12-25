(() => {
  'use strict';
  const meters = 42195;
  const races = window.majorTracks;
  const find = id => races.find(race => race.id === id);
  const {cumulative, atFraction, dist} = window.routeEngine;

  // Map progress along the reference file to race distance for pace planning.
  // The GPX follows the original line. No coordinates are stretched or trimmed.
  function distances(route) {
    const track = cumulative(route.points);
    if (!find(route.major) || !track.length) return track;
    const mapped = track.at(-1);
    return track.map((d,i) => i === track.length-1 ? meters : d / mapped * meters);
  }
  function load(id) {
    const race = find(id);
    if (!race) throw Error('Marathon not found');
    // Subdivide long straights for consistent waypoint selection on sparse tracks.
    const points = [race.points[0].slice()];
    for(let i=1;i<race.points.length;i++){
      const [a,b]=race.points[i-1], [c,d]=race.points[i];
      const parts=Math.ceil(dist([a,b],[c,d])/150);
      for(let n=1;n<parts;n++) points.push([a+(c-a)*n/parts,b+(d-b)*n/parts]);
      points.push([c,d]);
    }
    const measured = cumulative(points);
    const full = measured.at(-1);
    const stops = [{pos:points[0],idx:0,name:race.start}];
    for (const [mark,name] of [[10000,'10 km mark'],[meters/2,'Halfway'],[30000,'30 km mark']]) {
      const fraction = mark/meters;
      const at = fraction*full;
      let idx = measured.findIndex(d=>d >= at);
      if (at-measured[idx-1] < .02) idx--;
      else if (measured[idx]-at >= .02) {
        points.splice(idx,0,atFraction(points,measured,fraction));
        measured.splice(idx,0,at);
      }
      stops.push({pos:points[idx],idx,name});
    }
    stops.push({pos:points.at(-1),idx:points.length-1,name:race.finish});
    return {major:id,name:race.city+' Marathon',place:race.city+', '+race.country,sport:'run',snap:false,points,stops};
  }
  function changed(prev,next) {
    if(!next.major||next.points===prev.points) return next;
    const {major,...custom}=next;
    return custom;
  }
  function splits(perKm,unit) {
    const mile = unit==='mi';
    const distances = mile ? [5,10,15,20,25].map(d=>d*1609.344) : [5,10,15,20,25,30,35,40].map(d=>d*1000);
    distances.push(meters/2,meters);
    return distances.sort((a,b)=>a-b).map(d=>({
      d,seconds:Math.round(d/1000*perKm),
      label:d===meters?'Finish':d===meters/2?'Halfway':Math.round(d/(mile?1609.344:1000))+' '+unit
    }));
  }
  window.Marathons = Object.freeze({races,find,meters,distances,load,changed,splits});
})();
