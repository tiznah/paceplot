import Foundation

@main struct Check {
    static func main() async throws {
        let folder = URL(fileURLWithPath:"Resources")
        guard let starter:Route = Samples.read("starter",at:folder), let races:[Race] = Samples.read("majors",at:folder) else { fatalError("No fixtures") }
        precondition(starter.valid && starter.closed && races.count == 8)
        let round = try GPX.parse(Data(try starter.gpx().utf8))
        precondition(round.valid && round.points == starter.points)
        var edited = starter
        edited.snap = false
        let via = edited.inserting(Stop(Point(lat:51.505,lon:-0.167)))
        edited = try await Router.shared.connect(edited,stops:via,sport:.run)
        precondition(edited.valid && edited.stops.count == starter.stops.count+1 && edited.points.count > 100)
        edited.reverse()
        precondition(edited.valid)
        edited = try await Router.shared.connect(edited,stops:Array(edited.stops.dropFirst()),sport:.walk)
        precondition(edited.valid && edited.sport == .walk)
        let xml = "<gpx><rte><name>A &amp; B</name><type>bike</type><rtept lat='0' lon='0'/><rtept lat='0' lon='0.3795'/></rte></gpx>"
        var route = try GPX.parse(Data(xml.utf8))
        precondition(route.name == "A & B" && route.sport == .ride)
        try route.apply(races[0])
        precondition(route.valid && route.track.total == 42195 && route.stops.count == 5)
        let past = Date(timeIntervalSince1970: 1670000000)
        let tcx = try route.tcx(meters:5000,seconds:1500,start:past)
        precondition(tcx.contains("<TotalTimeSeconds>1500") && !tcx.contains("<Position>"))
        precondition((try? route.tcx(meters:5000,seconds:1500,start:Date())) == nil)
        precondition(Sport.run.parse("5:30",1000) == 330 && Sport.ride.parse("20",1000) == 180)
        precondition(Sport.run.parse("5:60",1000) == nil && Sport.ride.parse("-1",1000) == nil)
        for invalid in ["<!DOCTYPE gpx>"+xml,xml.replacingOccurrences(of:"0.3795",with:"191"),"<gpx/>",
                        "<gpx><rte><rtept lat='0' lon='0'/></rte><rte><rtept lat='1' lon='0'/></rte></gpx>"] {
            precondition((try? GPX.parse(Data(invalid.utf8))) == nil)
        }
        print("Passed route editing, marathon checkpoints, GPX, TCX, and pace checks. Sample has \(starter.points.count) points, \(starter.track.total) m.")
    }
}
