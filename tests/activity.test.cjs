const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../dist/activity.js');
const {displayTime,paceText,parsePace,duration,localDate,parseStart}=window.ActivityMath;
test('5 km at 5:30 per km yields 27:30',()=>{
  assert.equal(displayTime(duration(5000,parsePace('5:30','run','km'))),'27:30');
});
test('walking and running use minutes per selected distance unit',()=>{
  const pace = parsePace('12:30','walk','mi');
  assert.equal(duration(4828.032,pace),2250);
  assert.equal(paceText(pace,'walk','mi'),'12:30');
  assert.equal(displayTime(duration(16093.44,parsePace('8:00','run','mi'))),'01:20:00');
});
test('cycling uses distance per hour in current units',()=>{
  assert.equal(parsePace('24','ride','km'),150);
  assert.equal(duration(16093.44,parsePace('12.5','ride','mi')),2880);
  assert.equal(paceText(parsePace('19,3','ride','km'),'ride','km'),'19.3');
});
test('invalid and zero inputs do not create activities',()=>{
  for (const text of ['0:00','6:60','2','-2:15','never','']) assert.throws(()=>parsePace(text,'run','km'));
  for (const text of ['0','-1','NaN','']) assert.throws(()=>parsePace(text,'ride','mi'));
  for (const n of [0,-1,NaN,Infinity]) assert.throws(()=>duration(n,310));
});
test('local start and finish are checked across midnight',()=>{
  const now = new Date(2026,2,4,0,30,0).getTime();
  const start=parseStart('2026-03-03','23:45',2700,now);
  assert.equal(localDate(start),'2026-03-03');
  assert.equal(start.getTime()+2700000,now);
  assert.throws(()=>parseStart('2026-03-03','23:45',2701,now),/future/);
  assert.throws(()=>parseStart('2026-02-31','13:00',1800,now),/Check/);
});
