import SwiftUI

struct Sheet: View {
    @ObservedObject var m:Planner
    let panel:Panel
    @Local private var input = ""
    @Local private var amount = ""
    @Local private var when = Date().addingTimeInterval(-86400)
    @Local private var destination = 0
    @Local private var direction = -1
    @Local private var origin = 0
    @Local private var pending:Route?
    @Local private var error = ""
    var title:String {
        switch panel {
        case .edit: return "Edit waypoint"
        case .library: return "My routes"
        case .races: return "Marathon courses"
        case .splits: return "Race splits"
        case .help: return "Planning a route"
        case .activity: return "Strava"
        case .pace: return m.route.sport == .ride ? "Cycling speed" : "Set your pace"
        case .loop: return "Generate a loop"
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:16) {
            HStack {
                Text(title).font(.system(size:23,weight:.bold))
                Spacer()
                tool("xmark","Close") { m.panel = nil }.keyboardShortcut(.cancelAction)
            }
            Divider()
            switch panel {
            case .edit(let i): if m.route.stops.indices.contains(i) { edit(i) }
            case .library: library
            case .races: races
            case .splits: splits
            case .help: help
            case .activity: activity
            case .pace: pace
            case .loop: loop
            }
            if !error.isEmpty { Text(error).foregroundStyle(.orange) }
        }.padding(24).frame(width:482).background(ink).buttonStyle(Tile())
            .onAppear {
                input = m.paceText
                amount = String(format:"%.3f",m.track.total/m.scale)
                switch panel {
                case .edit(let i):
                    if m.route.stops.indices.contains(i) { input = m.route.stops[i].name; destination = i }
                case .loop: amount = m.route.sport == .ride ? "20" : "5"
                default: break
                }
            }
    }
    func edit(_ i:Int) -> some View {
        let stop = m.route.stops[i]
        return VStack(alignment:.leading,spacing:16) {
            TextField("Name",text:$input)
            HStack {
                Text(stop.pos.label).font(.body.monospacedDigit())
                Spacer()
                Button("Show on map") { m.focus(stop.pos); m.panel = nil }
            }
            Picker("Position",selection:$destination) {
                ForEach(m.route.stops.indices,id:\.self) { j in
                    Text(j == 0 ? "Start" : j == m.route.stops.count-1 ? "Finish" : "Waypoint \(j)").tag(j)
                }
            }
            HStack {
                Button("Remove") {
                    var stops = m.route.stops
                    stops.remove(at:i)
                    m.panel = nil
                    m.connect(stops)
                }
                Spacer()
                Button("Apply") {
                    m.panel = nil
                    let name = String(input.trimmingCharacters(in:.whitespacesAndNewlines).prefix(80))
                    if !name.isEmpty {
                        m.mutate { route in
                            route.stops[i].name = name
                            let last = route.stops.count-1
                            if route.closed && (i == 0 || i == last) {
                                route.stops[0].name = name
                                route.stops[last].name = name
                            }
                        }
                    }
                    if destination != i {
                        var stops = m.route.stops
                        let s = stops.remove(at:i)
                        stops.insert(s,at:destination)
                        m.connect(stops)
                    }
                }.buttonStyle(Tile(lit:true))
            }
        }
    }
    private var library:some View {
        VStack(alignment:.leading,spacing:12) {
            Text("Saved on this Mac. Export a GPX to share a route.").foregroundStyle(.secondary)
            ScrollView {
                LazyVStack {
                    ForEach(m.saved,id:\.uid) { route in
                        HStack {
                            Button {
                                m.panel = nil
                                m.commit(route,refit:true)
                            } label: {
                                HStack {
                                    Image(systemName:route.sport.icon).foregroundStyle(lime)
                                    Text(route.name).lineLimit(1)
                                    Spacer()
                                    Text(m.meters(route.track.total)).foregroundStyle(.secondary)
                                }.frame(height:38).contentShape(Rectangle())
                            }.buttonStyle(.plain)
                            tool("trash","Delete") { pending = route }
                        }
                        Divider()
                    }
                }
            }.frame(height:225)
            if let item = pending {
                HStack {
                    Text("Delete " + item.name + "?").lineLimit(1)
                    Spacer()
                    Button("Cancel") { pending = nil }
                    Button("Delete") { m.delete(item); pending = nil }
                }
            }
            Button("Open Hyde Park example") { m.panel = nil; m.commit(Samples.starter,refit:true) }
        }
    }
    var races:some View {
        VStack(alignment:.leading,spacing:12) {
            Text("Choose your own course GPX within 500 m of 42.195 km. Check the organizer’s current route before race day.").foregroundStyle(.secondary)
            ScrollView {
                VStack {
                    ForEach(Samples.races) { race in
                        HStack {
                            VStack(alignment:.leading,spacing:4) {
                                Text(race.city + "  ·  " + race.edition).font(.headline)
                                HStack {
                                    Link("Organizer ↗",destination:race.official)
                                    Link(race.sourceName + " ↗",destination:race.source)
                                }.font(.caption)
                            }
                            Spacer()
                            Button("Import GPX") { m.choose(race) }
                        }
                        Divider()
                    }
                }
            }.frame(height:327)
        }
    }
    var splits:some View {
        VStack(alignment:.leading,spacing:10) {
            HStack {
                Text(m.route.name).font(.headline)
                Spacer()
                Button(m.paceText+m.paceUnit) { m.panel = .pace }
            }
            ForEach(Race.splits(m.scale),id:\.self) { d in
                HStack {
                    Text(d == Race.distance ? "Finish" : d == Race.distance/2 ? "Halfway" : m.meters(d,digits:0))
                    Spacer()
                    Text(clock(m.pace*d/1000)).monospacedDigit()
                }.foregroundStyle(d == Race.distance || d == Race.distance/2 ? lime : .white)
            }
            Text("Splits use 42.195 km. Your GPX measures "+m.meters(Track(m.route.points).total,digits:3)+".").foregroundStyle(.secondary)
        }
    }
    var speed: Double? { input == m.paceText ? m.pace : m.route.sport.parse(input,m.scale) }
    var meters: Double { (Double(amount.replacingOccurrences(of:",",with:".")) ?? 0)*m.scale }
    var paceField:some View {
        VStack(alignment:.leading,spacing:8) {
            caption(m.route.sport == .ride ? "Speed · "+m.paceUnit : "Pace · min"+m.paceUnit)
            TextField(m.route.sport == .ride ? "24.5" : "5:30",text:$input)
            HStack {
                Text("Estimated time").foregroundStyle(.secondary)
                Spacer()
                Text(speed.map { clock($0*meters/1000) } ?? "—").monospacedDigit()
            }
        }
    }
    var pace:some View {
        VStack(alignment:.leading,spacing:18) {
            paceField
            Button("Save") {
                if let speed { m.paces[m.route.sport.rawValue] = speed; m.panel = nil }
            }.buttonStyle(Tile(lit:true)).disabled(speed == nil)
        }
    }
    var activity:some View {
        VStack(alignment:.leading,spacing:13) {
            caption("Completed "+m.route.sport.label)
            Text("Check your actual distance and start time. TCX saves manual totals only, with no GPS or segment data.").foregroundStyle(.secondary)
            HStack {
                Text("Distance ("+m.unit+")")
                TextField("Distance",text:$amount)
            }
            DatePicker("Local start",selection:$when,in:...Date())
            paceField
            HStack {
                Button("Save TCX") {
                    guard let speed else { error = "Check pace."; return }
                    do { m.export(try m.route.tcx(meters:meters,seconds:meters*speed/1000,start:when)); error = "" }
                    catch let issue { error = issue.localizedDescription }
                }.buttonStyle(Tile(lit:true))
                Link("Upload on Strava ↗",destination:URL(string:"https://www.strava.com/upload/select")!)
                Link("Enter manually ↗",destination:URL(string:"https://www.strava.com/upload/manual")!)
            }
            Divider()
            caption("Planned route")
            HStack {
                Button("Save GPX") { m.export() }
                Link("Strava My Routes ↗",destination:URL(string:"https://www.strava.com/athlete/routes")!)
            }
        }
    }
    var starts:[Stop] { [m.selected,m.route.stops.first,Stop(m.center,"Map center")].compactMap { $0 } }
    var loop:some View {
        VStack(alignment:.leading,spacing:16) {
            Picker("Start and finish",selection:$origin) {
                ForEach(starts.indices,id:\.self) { i in Text(starts[i].name).tag(i) }
            }
            HStack {
                Text("Target ("+m.unit+")")
                TextField("Distance",text:$amount)
            }
            Picker("Direction",selection:$direction) {
                Text("Any").tag(-1)
                Text("North").tag(0)
                Text("East").tag(90)
                Text("South").tag(180)
                Text("West").tag(270)
            }
            Text("This sends waypoints to FOSSGIS to find a circuit on mapped paths. Actual distances vary. Undo restores your previous route.").foregroundStyle(.secondary)
            Button("Generate loop") {
                guard (500...150000).contains(meters), starts.indices.contains(origin) else { error = "Choose a target between 0.5 km and 150 km."; return }
                m.loop(starts[origin],distance:meters,direction:direction < 0 ? Double.random(in:0..<360) : Double(direction))
            }.buttonStyle(Tile(lit:true))
        }
    }
    var help:some View {
        VStack(alignment:.leading,spacing:12) {
            Text("Choose New route and click to add points. Drag a marker to move it. Click a waypoint to rename, reorder or remove it. Click a loop to add a point near its closest leg.")
            Text("Click distance to change units or pace to edit timing. Save routes locally with ⌘S. Import GPX with ⌘O and export with ⌘E.")
            Text("Check access, crossings and conditions before setting out. Distances and elevation are estimates.")
            Divider()
            Text("Apple Maps provides maps and place search. Snap to roads and loop generation send waypoints to FOSSGIS. Optional elevation requests terrain tiles from AWS. Saved routes remain on this Mac. Strava links open your browser.").foregroundStyle(.secondary)
            HStack {
                Link("FOSSGIS / OSRM",destination:URL(string:"https://routing.openstreetmap.de/about.html")!)
                Link("© OpenStreetMap contributors",destination:URL(string:"https://www.openstreetmap.org/copyright")!)
                Link("Terrain credits",destination:URL(string:"https://github.com/tilezen/joerd/blob/master/docs/attribution.md")!)
            }.font(.caption)
        }
    }
}
