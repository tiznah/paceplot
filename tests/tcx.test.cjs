const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../dist/tcx.js');
const {stringify} = window.PaceTCX;
const activity = {
  name: 'Riverside', sport: 'run', meters: 5000.5, seconds: 1500,
  start: new Date('2024-02-29T23:50:00Z')
};

test('TCX v2 gives a single manual lap with exactly two cumulative readings', () => {
  const xml = stringify(activity);
  assert.match(xml, /xmlns="http:\/\/www.garmin.com\/xmlschemas\/TrainingCenterDatabase\/v2"/);
  assert.match(xml, /<Activity Sport="Running">/);
  assert.match(xml, /<Id>2024-02-29T23:50:00.000Z<\/Id>/);
  assert.match(xml, /<Lap StartTime="2024-02-29T23:50:00.000Z">/);
  assert.match(xml, /<TotalTimeSeconds>1500<\/TotalTimeSeconds>/);
  assert.match(xml, /<Calories>0<\/Calories>/);
  assert.match(xml, /<TriggerMethod>Manual<\/TriggerMethod>/);
  assert.match(xml, /<Notes>Run — Riverside. Manually reported in Paceplot. No GPS recording./);
  assert.equal(xml.match(/<Trackpoint>/g).length, 2);
  assert.deepEqual([...xml.matchAll(/<DistanceMeters>(.*?)</g)].map(v => v[1]), ['5000.5', '0', '5000.5']);
  assert.deepEqual([...xml.matchAll(/<Time>(.*?)</g)].map(v => v[1]),
    ['2024-02-29T23:50:00.000Z', '2024-03-01T00:15:00.000Z']);
  assert.doesNotMatch(xml, /<(Position|Latitude|Longitude|Altitude|HeartRate|Speed|Creator|Cadence|SensorState)/);
});

test('walks preserve their label in Notes and rides use Biking', () => {
  const walk = stringify({...activity, sport: 'walk'});
  assert.match(walk, /<Activity Sport="Other">/);
  assert.match(walk, /<Notes>Walk — Riverside/);
  assert.match(stringify({...activity, sport: 'ride'}), /<Activity Sport="Biking">/);
});

test('titles preserve Unicode, remove invalid XML characters and escape markup', () => {
  const name = 'A & “B” 🏃 \0</Notes><Track>\uD800\uFFFF';
  const xml = stringify({...activity, name});
  assert.match(xml, /A &amp; “B” 🏃 &lt;\/Notes&gt;&lt;Track&gt;/);
  assert.doesNotMatch(xml, /[\0\uD800\uFFFF]/u);
  assert.equal(xml.match(/<Track>/g).length, 1);
});

test('elapsed time uses absolute milliseconds across timezone transitions', () => {
  const start = new Date('2024-03-10T01:59:59.900-08:00');
  const xml = stringify({...activity, start, seconds: 60.1234});
  assert.match(xml, /<TotalTimeSeconds>60.123<\/TotalTimeSeconds>/);
  assert.match(xml, /<Time>2024-03-10T10:01:00.023Z<\/Time>/);
});

test('exactly completed workouts are permitted, future finishes are rejected', t => {
  t.mock.method(Date, 'now', () => activity.start.getTime() + 1500000);
  assert.doesNotThrow(() => stringify(activity));
  assert.throws(() => stringify({...activity, seconds: 1500.001}), /finished/);
});

test('bad measurements, invalid timestamps and unsupported sports are rejected', () => {
  for (const value of [0, -1, Infinity, NaN, '42', null, undefined]) {
    assert.throws(() => stringify({...activity, meters: value}), /distance/);
    assert.throws(() => stringify({...activity, seconds: value}), /duration/);
  }
  for (const start of [new Date('bad date'), '2024-01-01', null, new Date('0000-01-01')])
    assert.throws(() => stringify({...activity, start}), /date/);
  for (const sport of ['ski', 'constructor', ['ride']])
    assert.throws(() => stringify({...activity, sport}), /Select/);
});
