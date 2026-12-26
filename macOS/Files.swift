import Foundation

private func clean(_ value: String) -> String {
    let filtered = value.unicodeScalars.map { scalar -> String in
        let i = scalar.value
        return i < 32 || i == 127 || i >= 0xFFFE && i <= 0xFFFF ||
            (0x202A...0x202E).contains(i) || (0x2066...0x2069).contains(i) ? " " : String(scalar)
    }.joined()
    return String(filtered.split(whereSeparator: \.isWhitespace).joined(separator: " ").prefix(120))
}

private func escapeXML(_ s: String) -> String {
    clean(s).replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
        .replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\"", with: "&quot;")
        .replacingOccurrences(of: "'", with: "&apos;")
}

final class GPX: NSObject, XMLParserDelegate {
    static let maxBytes = 8 * 1024 * 1024
    private var path = [String](), ns = ""
    private var title = "", metadata = "", sport = "", text = ""
    private var tracks = [Point](), routes = [Point]()
    private var newSegment = false, hasTrack = false
    private var count = 0
    private var failure: Problem?

    static func load(_ url: URL, race: Race? = nil) throws -> Route {
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        let data = try file.read(upToCount: maxBytes+1) ?? Data()
        var route = try parse(data)
        if let race { try route.apply(race) }
        return route
    }
    static func parse(_ data: Data) throws -> Route {
        guard data.count <= maxBytes else { throw Problem("Choose a GPX file under 8 MB.") }
        guard let xml = String(data:data,encoding:.utf8), !xml.utf8.contains(0),
              !xml.contains("<!DOCTYPE"), !xml.contains("<!ENTITY") else { throw Problem("Use UTF-8 GPX without document types or entities.") }
        let reader = GPX(), parser = XMLParser(data: data)
        parser.shouldProcessNamespaces = true
        parser.shouldResolveExternalEntities = false
        parser.delegate = reader
        let ok = parser.parse()
        if let failure = reader.failure { throw failure }
        guard ok && parser.parserError == nil else { throw Problem("Check that your file contains valid GPX.") }
        let points = reader.hasTrack ? reader.tracks : reader.routes
        guard points.count > 1 else { throw Problem("Include at least two distinct track or route points.") }
        var stops = [Stop(points[0],"Start")]
        if points[0].distance(to: points.last!) < 0.8 && points.count > 3 {
            let i = points.count/2
            stops.append(Stop(points[i],"Midpoint",i))
        }
        stops.append(Stop(points.last!,"Finish",points.count-1))
        let sport = reader.sport.lowercased()
        let kind: Sport = ["ride","cycl","bik","mtb"].contains(where: sport.contains) ? .ride :
            ["walk","hik","trek"].contains(where: sport.contains) ? .walk : .run
        let name = [reader.title, reader.metadata,"Imported route"].first(where: { !$0.isEmpty })!
        return Route(name:name,place:"Imported GPX",sport:kind,points:points,stops:stops)
    }
    private func fail(_ message: String, _ parser: XMLParser) {
        if failure == nil { failure = Problem(message) }
        parser.abortParsing()
    }
    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?, qualifiedName: String?, attributes attr: [String:String]) {
        if path.isEmpty {
            ns = namespaceURI ?? ""
            guard elementName == "gpx", ["","http://www.topografix.com/GPX/1/0","http://www.topografix.com/GPX/1/1"].contains(ns)
            else { return fail("Choose a GPX 1.0 or 1.1 file.", parser) }
        }
        guard path.count < 64 else { return fail("This XML document is too deeply nested.", parser) }
        path.append((namespaceURI ?? "") == ns ? elementName : "#")
        text = ""
        switch path {
        case ["gpx","trk"]:
            if !hasTrack { title = ""; sport = "" }
            hasTrack = true
        case ["gpx","trk","trkseg"], ["gpx","rte"]: newSegment = true
        case ["gpx","trk","trkseg","trkpt"], ["gpx","rte","rtept"]:
            count += 1
            guard count <= 50000 else { return fail("Choose a route with at most 50,000 points.", parser) }
            guard let y = Double(attr["lat"] ?? ""), let x = Double(attr["lon"] ?? ""),
                  abs(y) <= 85, abs(x) <= 180 else { return fail("A coordinate is missing or outside map bounds.", parser) }
            let p = Point(lat:y,lon:x == 180 ? -180 : x)
            let isTrack = path[1] == "trk"
            let last = isTrack ? tracks.last : routes.last
            if newSegment && last != nil && last != p { return fail("Export a single continuous path before importing.", parser) }
            if last != p {
                if isTrack { tracks.append(p) } else { routes.append(p) }
            }
            newSegment = false
        default: break
        }
    }
    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if text.utf8.count < 1024 { text += string.prefix(1024) }
    }
    func parser(_ parser: XMLParser, foundCDATA data: Data) {
        self.parser(parser,foundCharacters: String(decoding:data.prefix(1024),as:UTF8.self))
    }
    func parser(_ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?, qualifiedName: String?) {
        defer { _ = path.popLast(); text = "" }
        if path.count > 1 && path[1] == "rte" && hasTrack { return }
        switch path {
        case ["gpx","trk","name"], ["gpx","rte","name"]: if title.isEmpty { title = clean(text) }
        case ["gpx","metadata","name"], ["gpx","name"]: if metadata.isEmpty { metadata = clean(text) }
        case ["gpx","trk","type"], ["gpx","rte","type"]: if sport.isEmpty { sport = clean(text) }
        default: break
        }
    }
}

extension Route {
    var filename: String {
        let file = name.split(whereSeparator: { !$0.isLetter && !$0.isNumber }).joined(separator: "-")
        return file.isEmpty ? "Paceplot" : String(file.prefix(60))
    }

    func gpx() throws -> String {
        guard valid else { throw Problem("Add at least two points before exporting.") }
        let title = escapeXML(name)
        var result = """
        <?xml version="1.0" encoding="UTF-8"?>
        <gpx version="1.1" creator="Paceplot" xmlns="http://www.topografix.com/GPX/1/1">
        <metadata><name>\(title)</name></metadata>
        <trk><name>\(title)</name><type>\(sport.gpx)</type><trkseg>

        """
        var last = "", n = 0
        for p in points {
            let lon = (p.lon*1e7).rounded() == 180e7 ? -180 : p.lon
            let line = String(format:"<trkpt lat=\"%.7f\" lon=\"%.7f\"/>\n",p.lat,lon)
            if last != line { result += line; last = line; n += 1 }
        }
        guard n >= 2 else { throw Problem("Place the points farther apart.") }
        return result + "</trkseg></trk></gpx>\n"
    }

    func tcx(meters: Double, seconds: Double, start: Date, now: Date = Date()) throws -> String {
        guard (0.01...1e8).contains(meters), (1...1e9).contains(seconds.rounded()) else { throw Problem("Check distance and pace.") }
        let end = start.addingTimeInterval(seconds.rounded())
        guard end <= now else { throw Problem("The activity must have finished by now.") }
        let fmt = ISO8601DateFormatter(), first = fmt.string(from:start)
        let m = String(format:"%.3f",meters)
        return """
        <?xml version="1.0" encoding="UTF-8"?>
        <TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
          <Activities><Activity Sport="\(sport.tcx)"><Id>\(first)</Id>
            <Lap StartTime="\(first)">
              <TotalTimeSeconds>\(Int(seconds.rounded()))</TotalTimeSeconds>
              <DistanceMeters>\(m)</DistanceMeters>
              <Calories>0</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod>
              <Track>
                <Trackpoint><Time>\(first)</Time><DistanceMeters>0</DistanceMeters></Trackpoint>
                <Trackpoint><Time>\(fmt.string(from:end))</Time><DistanceMeters>\(m)</DistanceMeters></Trackpoint>
              </Track>
            </Lap>
            <Notes>\(sport.label) — \(escapeXML(name)). Manually reported in Paceplot. No GPS recording.</Notes>
          </Activity></Activities>
        </TrainingCenterDatabase>
        """
    }
}
