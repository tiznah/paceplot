(() => {
  'use strict';
  const ns = 'http://www.topografix.com/GPX/1/1';
  const maxPoints = 50000;
  const sportNames = {run: 'running', walk: 'walking', ride: 'cycling'};
  const cleanName = name => Array.from(String(name ?? '')
    .replace(/[\u0000-\u001F\u007F\uD800-\uDFFF\uFFFE\uFFFF\u202A-\u202E\u2066-\u2069]/gu, ' ')
    .replace(/\s+/g, ' ').trim()).slice(0, 120).join('');
  const escape = name => name.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
  const samePoint = (a, b) => a && a[0] === b[0] && a[1] === b[1];

  function checkPoint(p) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) ||
        Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) {
      throw new Error('A route point has a missing or invalid latitude or longitude.');
    }
    // GPX 1.1 represents the antimeridian as -180, with +180 excluded.
    return p[1] === 180 ? [p[0], -180] : p;
  }

  function parse(xml) {
    if (typeof xml !== 'string' || !xml.trim()) throw new Error('Choose a GPX file with a route or track.');
    if (xml.length > 8 * 1024 * 1024) throw new Error('Choose a GPX file under 8 MB.');
    if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw new Error('GPX files with XML declarations for entities or document types are unsupported.');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const root = doc.documentElement;
    if (doc.getElementsByTagName('parsererror').length || root?.localName !== 'gpx' ||
        (root.namespaceURI && ![ns, 'http://www.topografix.com/GPX/1/0'].includes(root.namespaceURI))) {
      throw new Error('This file isn’t valid GPX. Choose a GPX 1.0 or 1.1 file.');
    }
    // Only direct GPX children count. Ignore vendor extensions and standalone waypoints.
    const children = (el, tag) => Array.from(el?.childNodes ?? []).filter(node =>
      node.nodeType === 1 && node.namespaceURI === root.namespaceURI && node.localName === tag);
    const content = (el, tag) => children(el, tag)[0]?.textContent?.trim();
    const tracks = children(root, 'trk');
    const paths = tracks.length ? tracks : children(root, 'rte');
    const points = [];
    let total = 0;
    const coord = raw => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw?.trim()) ? Number(raw) : NaN;
    for (const path of paths) {
      const segments = tracks.length ? children(path, 'trkseg') : [path];
      for (const segment of segments) {
        let first = true;
        for (const pt of children(segment, tracks.length ? 'trkpt' : 'rtept')) {
          if (++total > maxPoints) throw new Error('Choose a smaller GPX file with up to 50,000 points.');
          const point = checkPoint([coord(pt.getAttribute('lat')), coord(pt.getAttribute('lon'))]);
          const matches = samePoint(points.at(-1), point);
          if (first && points.length && !matches) {
            throw new Error('This file has separate paths. Export one continuous route and try again.');
          }
          if (!matches) points.push(point);
          first = false;
        }
      }
    }
    if (points.length < 2) throw new Error('Choose a GPX route or track with at least two distinct points.');
    const name = cleanName(content(paths[0], 'name') || content(children(root, 'metadata')[0], 'name') || content(root, 'name'));
    const type = content(paths[0], 'type')?.toLowerCase() || '';
    const sport = /run|jog/.test(type) ? 'run' : /ride|cycl|bik|mtb/.test(type) ? 'ride' :
      /walk|hik|trek/.test(type) ? 'walk' : null;
    return {name: name || 'Imported route', points, sport};
  }

  function stringify({name, points, sport}) {
    if (!Array.isArray(points) || points.length < 2) throw new Error('Add at least two points to export a route.');
    if (points.length > maxPoints) throw new Error('Shorten the route to 50,000 points or fewer.');
    const label = escape(cleanName(name) || 'Untitled route');
    const lines = ['<?xml version="1.0" encoding="UTF-8"?>',
      `<gpx version="1.1" creator="Paceplot" xmlns="${ns}">`,
      `  <metadata><name>${label}</name></metadata>`, '  <trk>', `    <name>${label}</name>`];
    if (Object.hasOwn(sportNames, sport)) lines.push(`    <type>${sportNames[sport]}</type>`);
    lines.push('    <trkseg>');
    let previous, count = 0;
    for (const point of points) {
      const [lat, lon] = checkPoint(point);
      const roundedLat = Math.round(lat * 1e7) / 1e7;
      const roundedLon = Math.round(lon * 1e7) / 1e7;
      const line = `      <trkpt lat="${roundedLat.toFixed(7)}" lon="${(roundedLon === 180 ? -180 : roundedLon).toFixed(7)}"/>`;
      if (line !== previous) {
        lines.push(line);
        count++;
        previous = line;
      }
    }
    if (count < 2) throw new Error('Add at least two distinct points to export a route.');
    lines.push('    </trkseg>', '  </trk>', '</gpx>', '');
    return lines.join('\n');
  }

  function filename(name) {
    const base = cleanName(name).replace(/\.gpx$/i, '').replace(/[^\p{L}\p{N}\p{M}_-]+/gu, '-')
      .replace(/-+/g, '-').replace(/^-+|-+$/g, '');
    const safe = Array.from(base).slice(0, 60).join('') || 'paceplot-route';
    return (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(safe) ? 'route-' : '') + safe + '.gpx';
  }

  window.PaceGPX = Object.freeze({parse, stringify, filename});
})();
