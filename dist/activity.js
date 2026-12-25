(() => {
  'use strict';
  const factor = unit => unit === 'mi' ? 1.609344 : 1;
  const pad = n => String(n).padStart(2, '0');
  function displayTime(seconds, full = false) {
    const s = Math.round(seconds);
    const h = Math.floor(s/3600);
    const m = Math.floor(s/60) % 60;
    return (full || h ? pad(h) + ':' + pad(m) : String(m)) + ':' + pad(s%60);
  }
  function paceText(perKm, sport, unit) {
    const seconds = perKm * factor(unit);
    if (sport === 'ride') return String(Number((3600/seconds).toFixed(2)));
    const s = Math.round(seconds);
    return Math.floor(s/60) + ':' + pad(s%60);
  }
  function parsePace(text, sport, unit) {
    const str = String(text).trim();
    if (sport === 'ride') {
      if (!/^\d+(?:[.,]\d{1,2})?$/.test(str)) throw Error('Enter speed as a number, such as 24.5.');
      const speed = Number(str.replace(',', '.'));
      if (speed <= 0) throw Error('Speed must be greater than zero.');
      return 3600 / speed / factor(unit);
    }
    const parts = /^(\d{1,3}):([0-5]\d)$/.exec(str);
    if (!parts) throw Error('Enter minutes and seconds, such as 5:30.');
    const seconds = Number(parts[1])*60 + Number(parts[2]);
    if (!seconds) throw Error('Pace must be greater than zero.');
    return seconds/factor(unit);
  }
  function duration(meters, perKm) {
    if (!(meters > 0) || !Number.isFinite(meters)) throw Error('Enter the distance you completed.');
    const s = Math.round(meters*perKm/1000);
    if (!Number.isSafeInteger(s) || s < 1) throw Error('Check the distance and pace. Duration must be at least one second.');
    return s;
  }
  function localDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate());
  }
  function parseStart(date, time, seconds, now = Date.now()) {
    if (!date || !time) throw Error('Enter the date and time you started.');
    const start = new Date(date + 'T' + time);
    if (!Number.isFinite(start.getTime()) || localDate(start) !== date ||
        pad(start.getHours())+':'+pad(start.getMinutes()) !== time.slice(0,5)) {
      throw Error('Check your local date and start time.');
    }
    if (start.getTime()+seconds*1000 > now) throw Error('The finish time is in the future. Check your start time and pace.');
    return start;
  }
  window.ActivityMath = Object.freeze({displayTime, paceText, parsePace, duration, localDate, parseStart});
})();
