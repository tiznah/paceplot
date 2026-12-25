const assert = require('node:assert/strict');
const test = require('node:test');
global.window = {};
require('../dist/routing.js');
const {atFraction, cumulative, closed, connect, direct, loop, point} = window.routeEngine;
const signal = new AbortController().signal;

function circuit() {
  const points = [[51,1],[51,1.003],[51,1.01],[51.005,1.009],[51.01,1.01],
    [51.011,1.006],[51.01,1],[51.008,1.001],[51.003,1.001],[51,1]];
  return {points, stops:[0,2,4,6,9].map(idx=>({...point(points[idx]),idx}))};
}

function checkIndices(route, indices) {
  assert.deepEqual(route.stops.map(s=>s.idx),indices);
  assert.deepEqual(route.stops.map(s=>s.pos),indices.map(i=>route.points[i]));
}

test('distance and interpolation take the short path across the antimeridian', () => {
  const path = [[0,179.99],[0,179.995],[0,-179.99]];
  const cum = cumulative(path);
  assert.ok(Math.abs(cum.at(-1)-2223.90)<0.1);
  assert.ok(Math.abs(Math.abs(atFraction(path,cum,.5)[1])-180)<1e-8);
  assert.ok(!closed(direct(path.map(pos=>point(pos)))));
});

test('removing an interior waypoint keeps untouched bends and renumbers the finish',async()=>{
  const route = circuit();
  const before = structuredClone(route);
  const result = await connect(route,route.stops.filter((_,i)=>i!==2),'walk',false,signal);
  assert.deepEqual(result.points,[...route.points.slice(0,3),...route.points.slice(6)]);
  checkIndices(result,[0,2,3,6]);
  assert.ok(closed(result));
  assert.deepEqual(route,before);
});

test('trimming either end of a loop opens it without straightening the remaining legs',async()=>{
  const route = circuit();
  const fromNext = await connect(route,route.stops.slice(1),'run',false,signal);
  const untilLast = await connect(route,route.stops.slice(0,-1),'run',false,signal);
  assert.deepEqual(fromNext.points,route.points.slice(2));
  assert.deepEqual(untilLast.points,route.points.slice(0,7));
  checkIndices(fromNext,[0,2,4,7]);
  checkIndices(untilLast,[0,2,4,6]);
  assert.equal(closed(fromNext),false);
  assert.equal(closed(untilLast),false);
});

test('snapped insertion requests only changed legs and shifts all following indices',async t=>{
  const route = circuit();
  const stops = route.stops.slice();
  stops.splice(2,0,point([51.004,1.013],'Bridge'));
  const middle = [route.points[2],[51.001,1.011],[51.0041,1.013],[51.009,1.012],route.points[4]];
  const request = t.mock.method(global,'fetch',async url=>{
    assert.match(url,/routed-bike.*\/1\.010000,51\.000000;1\.013000,51\.004000;1\.010000,51\.010000\?/);
    const coordinates = middle.map(([lat,lon])=>[lon,lat]);
    return Response.json({code:'Ok',routes:[{geometry:{coordinates}}],
      waypoints:[0,2,4].map(i=>({location:coordinates[i]}))});
  });
  const result = await connect(route,stops,'ride',true,signal);
  assert.equal(request.mock.callCount(),1);
  assert.deepEqual(result.points,[...route.points.slice(0,2),...middle,...route.points.slice(5)]);
  checkIndices(result,[0,2,4,6,8,11]);
  assert.equal(result.stops[2].name,'Bridge');
  assert.ok(closed(result));
});

test('loop generation propagates a rate limit without inventing a course or retrying',async t=>{
  const request = t.mock.method(global,'fetch',async()=>new Response(null,{status:429}));
  await assert.rejects(loop(point([51,1]),5000,90,'run',signal),/busy/);
  assert.equal(request.mock.callCount(),1);
});
