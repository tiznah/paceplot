const assert=require('node:assert/strict');
const {test}=require('node:test');
global.window={};
require('../dist/routing.js');
require('../dist/area/majors.js');
require('../dist/marathons.js');
require('../dist/gpx.js');
const {Marathons:M,routeEngine:geo,PaceGPX}=window;
test('the eight races each appear once',()=>{
  assert.deepEqual(M.races.map(r=>r.id),['tokyo','boston','london','capetown','sydney','berlin','chicago','newyork']);
});
for(const race of M.races){
  // The published source carries event references without third-party GPS tracks.
  // Exercise the same subdivision and distance logic on a synthetic equatorial course.
  if(!race.points.length)race.points=[[0,0],[0,0.19],[0,0.37945]];
  test(race.city+' geometry, nominal pace distance, editable copy and GPX',()=>{
    const route=M.load(race.id),d=M.distances(route);
    assert.equal(route.sport,'run');
    assert.equal(route.snap,false);
    assert.match(race.official,/^https:\/\//);
    assert.match(race.source,/^https:\/\//);
    assert.match(race.edition,/^20\d\d$/);
    const actual=geo.cumulative(route.points);
    assert.ok(Math.abs(actual.at(-1)-42195)<500, actual.at(-1));
    assert.ok(actual.every((value,i)=>!i || (value>actual[i-1]&&value-actual[i-1]<150.1)));
    assert.ok(Math.abs(actual.at(-1)-geo.cumulative(race.points).at(-1))<0.1);
    assert.deepEqual(route.points[0],race.points[0]);
    assert.deepEqual(route.points.at(-1),race.points.at(-1));
    assert.equal(d.at(-1),42195);
    assert.equal(route.stops.length,5);
    route.stops.forEach(({pos,idx},i)=>{
      assert.equal(route.points[idx],pos);
      assert.ok(Math.abs(d[idx]-[0,10000,21097.5,30000,42195][i])<.04);
    });
    const xml=PaceGPX.stringify(route);
    assert.equal((xml.match(/<trkpt /g)||[]).length,route.points.length);
    assert.ok(!xml.includes('<time>'));
    const original=race.points[0][0];route.points[0][0]+=1;
    assert.equal(M.load(race.id).points[0][0],original);
    const edited=M.changed(route,{...route,points:route.points.slice(2)});
    assert.equal(edited.major,undefined);
    assert.deepEqual(M.distances(edited),geo.cumulative(edited.points));
    assert.equal(M.changed(route,{...route,name:'My race'}).major,race.id)
  });
}
test('5:00/km has the same race time in both unit modes',()=>{
  for(const unit of ['km','mi']){
    const splits=M.splits(300,unit);
    assert.equal(splits.at(-1).seconds,12659);
    assert.equal(splits.find(s=>s.label==='Halfway').seconds,6329);
    assert.ok(splits.every((s,i)=>!i||s.seconds>splits[i-1].seconds));
  }
});
