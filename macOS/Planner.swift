import SwiftUI
import MapKit
import UniformTypeIdentifiers

extension Point {
    var coord: CLLocationCoordinate2D { .init(latitude:lat,longitude:lon) }
    init(_ c:CLLocationCoordinate2D) { self.init(lat:c.latitude,lon:c.longitude) }
}

enum Panel: Identifiable {
    case library, races, splits, pace, activity, loop, help, edit(Int)
    var id: String { String(describing:self) }
}

@MainActor
final class Planner: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var route = Samples.starter
    @Published var saved = [Route]()
    @Published var position: MapCameraPosition = .automatic
    @Published var panel: Panel?
    @Published var message = ""
    @Published var busy = ""
    @Published var heights: [Double] = []
    @Published var loading = false
    @Published var draw = true
    @Published var results: [Stop] = []
    @Published var selected: Stop?
    @Published var hover: Point?
    @Published var imperial = UserDefaults.standard.bool(forKey:"miles") {
        didSet { UserDefaults.standard.set(imperial,forKey:"miles") }
    }
    @Published var paces = UserDefaults.standard.dictionary(forKey:"pace") as? [String:Double] ?? [:] {
        didSet { UserDefaults.standard.set(paces,forKey:"pace") }
    }
    @Published var terrain = false { didSet { refreshTerrain() } }
    private var undoList = [Route](), redoList = [Route]()
    private var task: Task<Void,Never>?, profile: Task<Void,Never>?, searchTask: Task<Void,Never>?
    private var location: CLLocationManager?
    private let library = URL.applicationSupportDirectory.appending(path:"Paceplot/routes.json")
    var center = Point(lat:51.5075,lon:-0.169)
    var track = Samples.starter.track
    var line: MKPolyline?
    var canUndo: Bool { !undoList.isEmpty }
    var canRedo: Bool { !redoList.isEmpty }
    var ready: Bool { busy.isEmpty && track.total > 0 }
    var unit: String { imperial ? "mi" : "km" }
    var scale: Double { imperial ? 1609.344 : 1000 }
    var pace: Double { paces[route.sport.rawValue] ?? route.sport.standard }
    var paceText: String { route.sport.pace(pace,scale) }
    var paceUnit: String { route.sport == .ride ? unit+"/h" : "/"+unit }
    var race: Race? { Samples.races.first { $0.id == route.major } }
    func meters(_ m: Double, digits:Int = 2) -> String { String(format:"%.*f",digits,m/scale) + " " + unit }
    func altitude(_ m: Double) -> String { String(format:"%.0f",imperial ? m*3.28084 : m) + (imperial ? " ft" : " m") }
    override init() {
        super.init()
        if FileManager.default.fileExists(atPath:library.path) {
            do { saved = try JSONDecoder().decode([Route].self,from:Data(contentsOf:library)).filter(\.valid) }
            catch { message = "Couldn’t load My Routes. Export your route as GPX." }
        }
        redraw()
        fit()
    }
    func focus(_ p: Point) { position = .region(MKCoordinateRegion(center:p.coord,latitudinalMeters:1800,longitudinalMeters:1800)) }
    func fit() {
        guard let line else { if let p = route.points.first { focus(p) }; return }
        let rect = line.boundingMapRect
        let minimum = 120 * MKMapPointsPerMeterAtLatitude(rect.origin.coordinate.latitude)
        let pad = max(minimum,max(rect.width,rect.height)*0.2)
        position = .rect(rect.insetBy(dx:-pad,dy:-pad))
    }
    private func redraw() {
        track = route.track
        line = route.points.count > 1 ? MKPolyline(coordinates:route.points.map(\.coord),count:route.points.count) : nil
        hover = nil
        refreshTerrain()
    }
    private func refreshTerrain() {
        profile?.cancel()
        heights = []
        loading = terrain && track.total > 0
        guard loading else { return }
        profile = Task { [track] in
            let data = try? await Terrain.profile(track)
            guard !Task.isCancelled else { return }
            heights = data ?? []
            loading = false
        }
    }
    func commit(_ next: Route, refit: Bool = false, history: Bool = false) {
        cancel()
        selected = nil
        results = []
        if !history {
            undoList.append(route)
            if undoList.count > 50 { undoList.removeFirst() }
            redoList = []
        }
        let changed = route.points != next.points || route.major != next.major
        route = next
        if changed { redraw() }
        if refit { fit() }
    }
    func undo() { if let prev = undoList.popLast() { redoList.append(route); commit(prev,refit:true,history:true) } }
    func redo() { if let next = redoList.popLast() { undoList.append(route); commit(next,refit:true,history:true) } }
    func reset(_ s: Stop? = nil) {
        var next = Route(sport:route.sport,snap:route.snap)
        if let s { next.name = s.name + " route"; next.points = [s.pos]; next.stops = [Stop(s.pos,s.name)] }
        commit(next)
        draw = true
    }
    func mutate(_ body: (inout Route)->Void) {
        var next = route
        body(&next)
        if next != route { commit(next) }
    }
    func cancel() { task?.cancel(); task = nil; busy = ""; message = "" }
    private func run(_ label: String, refit: Bool, action: @escaping () async throws -> Route) {
        cancel()
        busy = label
        task = Task {
            do {
                let next = try await action()
                guard !Task.isCancelled else { return }
                commit(next,refit:refit)
            } catch {
                guard !Task.isCancelled else { return }
                busy = ""
                message = error is URLError ? "Can’t reach routing. Turn off Snap to roads to draw straight lines." : error.localizedDescription
            }
        }
    }
    func connect(_ stops:[Stop], sport:Sport? = nil, all:Bool = false) {
        run("Finding paths…",refit:all) { [route] in
            try await Router.shared.connect(route,stops:stops,sport:sport ?? route.sport,reroute:all)
        }
    }
    func add(_ s:Stop) { if busy.isEmpty && s.pos.valid { connect(route.inserting(s)) } }
    func move(_ i:Int, to p:Point) {
        guard p.valid,route.stops.indices.contains(i) else { return }
        var stops = route.stops
        stops[i] = Stop(p)
        if i == 0 && route.closed { stops[stops.count-1] = stops[0] }
        connect(stops)
    }
    func reverse() {
        if route.sport == .ride && route.snap { connect(route.stops.reversed(),all:true) }
        else { mutate { $0.reverse() } }
    }
    func switchSport(_ s:Sport) {
        if route.snap && route.sport != s && (s == .ride || route.sport == .ride) && track.total > 0 {
            connect(route.stops,sport:s,all:true)
        } else { mutate { $0.sport = s } }
    }
    func loop(_ start: Stop, distance: Double, direction: Double) {
        panel = nil
        run("Planning a loop…",refit:true) { [route] in
            try await Router.shared.loop(start,meters:distance,bearing:direction,sport:route.sport)
        }
    }
    private func write(_ routes: [Route]) throws {
        let directory = library.deletingLastPathComponent()
        try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        try JSONEncoder().encode(routes).write(to:library,options:.atomic)
        saved = routes
    }
    func save() {
        guard ready else { return }
        var next = route
        next.uid = next.uid ?? UUID()
        if next.name.trimmingCharacters(in:.whitespaces).isEmpty { next.name = "Untitled route" }
        do {
            try write([next] + saved.filter { $0.uid != next.uid })
            route = next
            message = "Saved to My routes."
        } catch { message = error.localizedDescription }
    }
    func delete(_ item:Route) {
        do { try write(saved.filter { $0.uid != item.uid }) }
        catch { panel = nil; message = error.localizedDescription }
    }
    func choose(_ race: Race? = nil) {
        let picker = NSOpenPanel()
        picker.allowedContentTypes = [UTType(filenameExtension:"gpx") ?? .xml]
        picker.allowsMultipleSelection = false
        picker.prompt = "Import GPX"
        guard picker.runModal() == .OK, let url = picker.url else { return }
        load(url,race:race)
    }
    func load(_ url:URL, race:Race? = nil) {
        panel = nil
        guard url.isFileURL, url.pathExtension.lowercased() == "gpx" else { message = "Choose a GPX file."; return }
        run("Reading GPX…",refit:true) {
            try await Task.detached(priority:.userInitiated) { try GPX.load(url,race:race) }.value
        }
    }
    func export(_ tcx:String? = nil) {
        let ext = tcx == nil ? "gpx" : "tcx"
        let picker = NSSavePanel()
        picker.nameFieldStringValue = route.filename + "." + ext
        picker.allowedContentTypes = [UTType(filenameExtension:ext) ?? .xml]
        guard picker.runModal() == .OK, let url = picker.url else { return }
        do {
            let value = try tcx ?? route.gpx()
            try value.write(to:url,atomically:true,encoding:.utf8)
            message = "Saved " + url.lastPathComponent
        } catch { panel = nil; message = error.localizedDescription }
    }

    func pick(_ s:Stop) {
        results = []
        selected = s
        focus(s.pos)
    }
    func search(_ query:String) {
        searchTask?.cancel()
        results = []
        selected = nil
        message = ""
        let q = query.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        let fields = q.components(separatedBy:",").map { $0.trimmingCharacters(in:.whitespaces) }
        if fields.count == 2, let y = Double(fields[0]), let x = Double(fields[1]) {
            let p = Point(lat:y,lon:x)
            if p.valid { pick(Stop(p)) } else { message = "Coordinates outside map bounds." }
            return
        }
        searchTask = Task {
            let request = MKLocalSearch.Request()
            request.naturalLanguageQuery = q
            let items = try? await MKLocalSearch(request:request).start().mapItems
            guard !Task.isCancelled else { return }
            results = (items ?? []).prefix(6).map { Stop(Point($0.placemark.coordinate), $0.placemark.title ?? $0.name ?? q) }
            if results.isEmpty { message = "No results. Try another place or enter latitude, longitude." }
        }
    }
    func locate() {
        guard Bundle.main.object(forInfoDictionaryKey:"NSLocationUsageDescription") != nil else { message = "Search for a place instead."; return }
        let manager = CLLocationManager()
        location = manager
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        manager.requestLocation()
    }
    nonisolated func locationManager(_ manager:CLLocationManager, didUpdateLocations locations:[CLLocation]) {
        guard let c = locations.last?.coordinate else { return }
        Task { @MainActor in self.pick(Stop(Point(c),"My location")); self.location = nil }
    }
    nonisolated func locationManager(_ manager:CLLocationManager, didFailWithError error:Error) {
        Task { @MainActor in self.message = "Location unavailable. Search for a place instead."; self.location = nil }
    }
}
