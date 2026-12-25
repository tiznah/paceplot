(() => {
  'use strict';
  const sports = {run: 'Running', ride: 'Biking', walk: 'Other'};
  const labels = {run: 'Run', ride: 'Ride', walk: 'Walk'};
  const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

  // TCX v2 requires Calories even when no value was measured. Use zero as
  // the unknown sentinel. A manual summary contains only the two endpoints.
  function stringify({name, sport, meters, seconds, start}) {
    if (typeof sport !== 'string' || !Object.hasOwn(sports, sport))
      throw new Error('Select a run, ride or walk.');
    if (!Number.isFinite(meters) || meters <= 0)
      throw new Error('Enter a positive distance.');
    const elapsed = Number.isFinite(seconds) ? Math.round(seconds * 1000) : NaN;
    if (!Number.isSafeInteger(elapsed) || elapsed <= 0)
      throw new Error('Enter a valid duration greater than zero.');
    if (!(start instanceof Date) || !Number.isFinite(start.getTime()) || start.getUTCFullYear() < 1)
      throw new Error('Enter a valid start date and time.');
    const finish = new Date(start.getTime() + elapsed);
    if (!Number.isFinite(finish.getTime()) || finish.getTime() > Date.now())
      throw new Error('The activity must have finished by now. Check the start time and duration.');

    const title = String(name ?? '').replace(/[\u0000-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, ' ')
      .replace(/\s+/g, ' ').trim();
    const notes = labels[sport] + (title ? ' — ' + title : '') +
      '. Manually reported in Paceplot. No GPS recording.';
    const first = start.toISOString();
    return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities>
    <Activity Sport="${sports[sport]}">
      <Id>${first}</Id>
      <Lap StartTime="${first}">
        <TotalTimeSeconds>${elapsed / 1000}</TotalTimeSeconds>
        <DistanceMeters>${meters}</DistanceMeters>
        <Calories>0</Calories>
        <Intensity>Active</Intensity>
        <TriggerMethod>Manual</TriggerMethod>
        <Track>
          <Trackpoint>
            <Time>${first}</Time>
            <DistanceMeters>0</DistanceMeters>
          </Trackpoint>
          <Trackpoint>
            <Time>${finish.toISOString()}</Time>
            <DistanceMeters>${meters}</DistanceMeters>
          </Trackpoint>
        </Track>
      </Lap>
      <Notes>${escape(notes)}</Notes>
    </Activity>
  </Activities>
</TrainingCenterDatabase>
`;
  }

  window.PaceTCX = Object.freeze({stringify});
})();
