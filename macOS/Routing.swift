import Foundation
import ImageIO
import CoreGraphics

private let session = URLSession(configuration: .ephemeral)
private func fetch(_ url: URL) async throws -> Data {
    var request = URLRequest(url:url,timeoutInterval:13)
    request.setValue("Paceplot-macOS/1.0",forHTTPHeaderField:"User-Agent")
    let (data, response) = try await session.data(for:request)
    guard (response as? HTTPURLResponse)?.statusCode == 200 else {
        throw Problem("Service unavailable. Try a different location or turn off road snapping.")
    }
    return data
}

private struct Response: Decodable {
    struct Leg: Decodable { struct Line: Decodable { let coordinates:[[Double]] }; let geometry:Line }
    struct Waypoint: Decodable { let location:[Double]; let name:String? }
    let routes:[Leg], waypoints:[Waypoint]
    static func point(_ pair:[Double]) throws -> Point {
        guard pair.count == 2, Point(lat:pair[1],lon:pair[0]).valid else { throw Problem("Invalid route coordinates.") }
        return Point(lat:pair[1],lon:pair[0])
    }
}
actor Router {
    static let shared = Router()
    private var nextRequest = Date.distantPast
    private func roads(_ stops: [Stop], sport: Sport, tolerance: Double = 450) async throws -> ([Point],[Stop]) {
        guard stops.count <= 80 else { throw Problem("Use at most 80 waypoints for road snapping.") }
        let path = stops.map { String(format:"%.6f,%.6f",$0.pos.lon,$0.pos.lat) }.joined(separator:";")
        let mode = sport == .ride ? "bike" : "foot"
        let url = URL(string:"https://routing.openstreetmap.de/routed-\(mode)/route/v1/driving/\(path)?overview=full&geometries=geojson&steps=false")!
        while nextRequest > Date() { try await Task.sleep(for: .milliseconds(max(1,nextRequest.timeIntervalSinceNow*1000))) }
        try Task.checkCancellation()
        nextRequest = Date().addingTimeInterval(1.1)
        let data = try await fetch(url)
        guard let reply = try? JSONDecoder().decode(Response.self, from:data),
              let coords = reply.routes.first?.geometry.coordinates, (stops.count...50000).contains(coords.count),
              reply.waypoints.count == stops.count else { throw Problem("No matching path. Try different points or disable road snapping.") }
        let points = try coords.map(Response.point)
        var via = [Stop](), index = 0
        for (i,stop) in stops.enumerated() {
            let waypoint = reply.waypoints[i], snapped = try Response.point(waypoint.location)
            let last = i == stops.count-1
            guard stop.pos.distance(to:snapped) <= (i == 0 || last ? 450 : tolerance) else { throw Problem("Move your waypoint closer to a road or path.") }
            if last { index = points.count-1 }
            else if i > 0 {
                var low = Double.infinity
                for j in (index+1)..<(points.count-1) {
                    let d = snapped.distance(to:points[j])
                    if d < low { low = d; index = j }
                    if d < 0.5 { break }
                }
                if low > 5 { throw Problem("Try placing waypoints farther apart.") }
            }
            let name = stop.name == stop.pos.label ? (waypoint.name ?? "") : stop.name
            via.append(Stop(points[index],name,index))
        }
        return (points,via)
    }

    // Retain unchanged outer legs so an edit never flattens unrelated GPX geometry.
    func connect(_ route: Route, stops: [Stop], sport: Sport, reroute: Bool = false) async throws -> Route {
        var result = route
        result.sport = sport
        result.major = nil
        if stops.first?.pos != route.stops.first?.pos { result.place = "" }
        if stops.count < 2 {
            result.points = stops.map(\.pos)
            result.stops = stops.map { Stop($0.pos,$0.name) }
            return result
        }
        guard stops.allSatisfy({ $0.pos.valid }),
              !zip(stops,stops.dropFirst()).contains(where: { $0.pos.distance(to:$1.pos) < 1.5 })
        else { throw Problem("Keep waypoints at least 1.5 metres apart and within map bounds.") }
        let n = stops.count
        var l = 0, r = n-1
        if !reroute {
            let common = zip(stops,route.stops).prefix(while: ==).count
            let trailing = zip(stops.reversed(), route.stops.reversed()).prefix(while: ==).count
            l = max(0, common-1)
            r = min(n-1,max(l,n-trailing))
        }
        let mid = Array(stops[l...r])
        let (points,via): ([Point],[Stop])
        if route.snap && mid.count >= 2 { (points,via) = try await roads(mid,sport:sport) }
        else { (points,via) = (mid.map(\.pos),mid.enumerated().map { Stop($1.pos,$1.name,$0) }) }
        let pre = l > 0 ? stops[l].idx : 0
        let post = r < n-1 ? stops[r].idx+1 : route.points.count
        result.points = Array(route.points.prefix(pre)) + points + route.points.dropFirst(post)
        let offset = pre + points.count - post
        result.stops = Array(stops.prefix(l)) + via.map { Stop($0.pos,$0.name,pre+$0.idx) } +
            stops.dropFirst(r+1).map { Stop($0.pos,$0.name,offset+$0.idx) }
        guard result.valid else { throw Problem("Route too long or disconnected. Use at most 50,000 points.") }
        return result
    }

    func loop(_ start: Stop, meters: Double, bearing: Double, sport: Sport) async throws -> Route {
        var radius = meters/6.75, score = Double.infinity, heading = bearing
        var best: Route?
        let dir: Double = Bool.random() ? 1 : -1
        for i in 0..<3 {
            try Task.checkCancellation()
            let center = start.pos.offset(heading, radius)
            let around = (1...4).map { Stop(center.offset(heading+180+dir*72*Double($0),radius)) }
            do {
                let (points,stops) = try await roads([start]+around+[start],sport:sport,tolerance:max(450,radius*0.78))
                let length = Track(points).total, error = abs(1-length/meters)
                if error < score {
                    score = error
                    best = Route(name: sport.gpx.capitalized + " loop",sport:sport,snap:true,points:points,stops:stops)
                }
                if score < 0.07 { break }
                radius *= max(0.55,min(1.4,meters/length))
            } catch is Problem {
                radius *= 0.8
                heading += dir*(i == 0 ? 22 : -48)
            }
        }
        guard let best, score <= 0.24 else { throw Problem("No loop near your target. Try a different direction or starting point.") }
        return best
    }
}

// Mapzen Terrarium stores metres in RGB. Read directly into a device RGB buffer.
enum Terrain {
    static func decode(_ data: Data) throws -> [UInt8] {
        let error = Problem("Terrain unavailable.")
        guard let source = CGImageSourceCreateWithData(data as CFData,nil),
              let image = CGImageSourceCreateImageAtIndex(source,0,nil), image.width == 256, image.height == 256 else { throw error }
        var bytes = [UInt8](repeating:0,count:256*256*4)
        try bytes.withUnsafeMutableBytes { buffer in
            guard let context = CGContext(data:buffer.baseAddress,width:256,height:256,bitsPerComponent:8,bytesPerRow:1024,
                                          space: CGColorSpaceCreateDeviceRGB(),bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { throw error }
            context.draw(image,in:CGRect(x:0,y:0,width:256,height:256))
        }
        return bytes
    }
    static func profile(_ track: Track) async throws -> [Double] {
        let len = track.total
        let zoom = len > 250000 ? 8 : len > 75000 ? 10 : len > 25000 ? 11 : 12
        let n = max(35,min(180,Int((len/38).rounded()))), scale = Double(1 << zoom)
        var grids = [String:[UInt8]](), heights = [Double]()
        for i in 0...n {
            try Task.checkCancellation()
            let p = track.at(Double(i)/Double(n))
            let x = (p.lon+180)/360*scale
            let y = (1-asinh(tan(p.lat*Point.radians))/Double.pi)/2*scale
            let id = "\(zoom)/\(Int(x))/\(Int(y))"
            if grids[id] == nil {
                guard grids.count < 20 else { throw Problem("Route too large for terrain.") }
                let url = URL(string:"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/\(id).png")!
                grids[id] = try decode(await fetch(url))
            }
            let bytes = grids[id]!
            let u = (x-floor(x))*256-0.5, v = (y-floor(y))*256-0.5
            let a = Int(floor(u)), b = Int(floor(v)), fx = u-floor(u), fy = v-floor(v)
            func sample(_ x:Int, _ y:Int) -> Double {
                let i = 4*(min(255,max(0,y))*256+min(255,max(0,x)))
                return Double(bytes[i])*256 + Double(bytes[i+1]) + Double(bytes[i+2])/256 - 32768
            }
            let top = sample(a,b)*(1-fx) + sample(a+1,b)*fx
            let bottom = sample(a,b+1)*(1-fx) + sample(a+1,b+1)*fx
            heights.append(top*(1-fy)+bottom*fy)
        }
        return heights.indices.map { i in
            let neighbours = heights[max(0,i-1)] + heights[min(n,i+1)]
            return (neighbours + 2*heights[i])/4
        }
    }
}
