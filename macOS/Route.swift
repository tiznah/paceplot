import Foundation

struct Problem: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

struct Point: Codable, Equatable {
    var lat, lon: Double
    static let earth = 6_371_008.8
    static let radians = Double.pi / 180
    var valid: Bool { abs(lat) <= 85 && abs(lon) <= 180 }
    var label: String { String(format: "%.5f, %.5f", lat, lon) }
    func distance(to other: Point) -> Double {
        let r = Self.radians
        let a = sin((other.lat - lat) * r / 2)
        let b = sin((other.lon - lon) * r / 2)
        return 2 * Self.earth * asin(min(1, sqrt(a*a + cos(lat*r)*cos(other.lat*r)*b*b)))
    }
    func offset(_ bearing: Double, _ meters: Double) -> Point {
        let r = Self.radians, d = meters / Self.earth, a = bearing*r
        let y = asin(sin(lat*r)*cos(d) + cos(lat*r)*sin(d)*cos(a))
        let x = lon*r + atan2(sin(a)*sin(d)*cos(lat*r),cos(d)-sin(lat*r)*sin(y))
        return Point(lat: y/r, lon: (x/r+540).truncatingRemainder(dividingBy: 360)-180)
    }
    func towards(_ other: Point, fraction f: Double) -> Point {
        let delta = (other.lon-lon+540).truncatingRemainder(dividingBy: 360)-180
        return Point(lat: lat+(other.lat-lat)*f, lon: (lon+delta*f+540).truncatingRemainder(dividingBy: 360)-180)
    }
}

struct Stop: Codable, Equatable {
    var pos: Point
    var name: String
    var idx = 0
    init(_ pos: Point, _ name: String = "", _ idx: Int = 0) {
        self.pos = pos
        self.name = name.isEmpty ? pos.label : name
        self.idx = idx
    }
}
enum Sport: String, Codable, CaseIterable {
    case run, ride, walk
    var label: String { rawValue.capitalized }
    var icon: String { self == .ride ? "bicycle" : self == .run ? "figure.run" : "figure.walk" }
    var gpx: String { self == .ride ? "cycling" : self == .run ? "running" : "walking" }
    var tcx: String { self == .ride ? "Biking" : self == .run ? "Running" : "Other" }
    var standard: Double { self == .ride ? 180 : self == .run ? 360 : 720 }
    func pace(_ seconds: Double, _ scale: Double) -> String {
        let s = seconds * (scale/1000)
        if self == .ride { return String(format: "%.2f", 3600/s) }
        return String(format: "%d:%02d", Int(s.rounded())/60, Int(s.rounded())%60)
    }
    func parse(_ raw: String, _ scale: Double) -> Double? {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if self == .ride {
            guard let v = Double(text.replacingOccurrences(of: ",", with: ".")), (0.01...500).contains(v) else { return nil }
            return 3600/v/(scale/1000)
        }
        let parts = text.split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 2, parts[1].count == 2, let m = Int(parts[0]), let s = Int(parts[1]),
              (0...999).contains(m), (0...59).contains(s), s + m*60 > 0 else { return nil }
        return Double(s + m*60)/(scale/1000)
    }
}

func clock(_ seconds: Double) -> String {
    guard seconds.isFinite && seconds >= 0 && seconds < 1e16 else { return "—" }
    let s = Int(seconds.rounded())
    return String(format: "%02ld:%02ld:%02ld", s/3600, (s/60)%60, s%60)
}

struct Race: Codable, Identifiable {
    var id, city, country, start, finish, edition, sourceName: String
    var source, official: URL
    static let distance = 42195.0
    static func splits(_ scale: Double) -> [Double] {
        var values = Array(stride(from: 5*scale, to: distance, by: 5*scale))
        values += [distance/2,distance]
        return values.sorted()
    }
}

struct Track {
    let points: [Point]
    var distances: [Double] = []
    var total: Double { distances.last ?? 0 }
    init(_ points: [Point], marathon: Bool = false) {
        self.points = points
        var x = 0.0
        distances = points.indices.map { i in
            if i > 0 { x += points[i-1].distance(to: points[i]) }
            return x
        }
        if marathon && x > 0 { distances = distances.map { $0 / x * Race.distance } }
    }
    func at(_ fraction: Double) -> Point {
        if points.count <= 1 { return points.first ?? Point(lat: 0, lon: 0) }
        var l = 0, r = points.count - 1
        let target = total * min(1,max(0,fraction))
        while l+1 < r {
            let m = (l+r)/2
            if distances[m] <= target { l = m } else { r = m }
        }
        let delta = distances[r] - distances[l]
        return points[l].towards(points[r], fraction: delta > 0 ? (target - distances[l])/delta : 0)
    }
}

struct Route: Codable, Equatable {
    var name = "Untitled route"
    var place = ""
    var sport = Sport.run
    var snap = false
    var points: [Point] = []
    var stops: [Stop] = []
    var major: String?
    var uid: UUID?
    var closed: Bool { stops.count > 2 && stops[0].pos.distance(to: stops.last!.pos) < 0.8 }
    var track: Track { Track(points, marathon: major != nil) }
    var valid: Bool {
        guard (2...50000).contains(points.count), stops.count >= 2,
              stops.first?.idx == 0, stops.last?.idx == points.count-1,
              points.allSatisfy(\.valid) else { return false }
        return stops.indices.allSatisfy { i in
            let s = stops[i]
            return points.indices.contains(s.idx) && s.pos == points[s.idx] && (i == 0 || stops[i-1].idx < s.idx)
        }
    }
    mutating func reverse() {
        points.reverse()
        stops = stops.reversed().map { Stop($0.pos, $0.name, points.count-1-$0.idx) }
        if !closed { place = "" }
        major = nil
    }
    mutating func apply(_ race: Race) throws {
        let t = track
        guard abs(t.total - Race.distance) <= 500 else { throw Problem("Choose a course GPX within 500 m of 42.195 km.") }
        name = race.city + " Marathon"
        place = race.city + ", " + race.country
        sport = .run
        major = race.id
        stops = [Stop(points[0],race.start)]
        var d = t.distances
        for (mark,label) in [(10000.0,"10 km mark"), (Race.distance/2,"Halfway"), (30000.0,"30 km mark")] {
            let target = mark/Race.distance*t.total
            var k = d.firstIndex { $0 >= target } ?? d.count-1
            if k > 0 && target-d[k-1] < 0.02 { k -= 1 }
            else if d[k]-target > 0.02 {
                d.insert(target, at: k)
                points.insert(t.at(mark/Race.distance), at: k)
            }
            stops.append(Stop(points[k],label,k))
        }
        stops.append(Stop(points.last!,race.finish,points.count-1))
        guard valid else { throw Problem("This course exceeds the 50,000 point limit after adding checkpoints.") }
    }
    func inserting(_ s: Stop) -> [Stop] {
        guard closed else { return stops + [s] }
        var best = Double.infinity, index = 1
        for i in 1..<points.count {
            let a = points[i-1], b = points[i]
            let v = a.distance(to: b), x = a.distance(to: s.pos), y = b.distance(to: s.pos)
            let f = v == 0 ? 0 : max(0,min(1,(x*x+v*v-y*y)/(2*v*v)))
            let dist = a.towards(b,fraction:f).distance(to: s.pos)
            if dist < best { index = i; best = dist }
        }
        var result = stops
        result.insert(s, at: stops.firstIndex(where: { $0.idx >= index }) ?? stops.count-1)
        return result
    }
}

enum Samples {
    static func read<T: Decodable>(_ name: String, at folder: URL? = Bundle.main.resourceURL) -> T? {
        guard let path = folder?.appendingPathComponent(name + ".json"), let data = try? Data(contentsOf: path) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }
    static let races: [Race] = read("majors") ?? []
    static let starter: Route = read("starter") ?? Route()
}
