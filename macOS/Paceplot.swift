import SwiftUI
import MapKit

let lime = Color(red:0.77,green:0.98,blue:0.28)
let ink = Color(red:0.062,green:0.073,blue:0.067)
let card = Color(red:0.108,green:0.124,blue:0.111)
let faint = Color.white.opacity(0.11)

struct Tile: ButtonStyle {
    var lit = false
    @Environment(\.isEnabled) var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.system(size:12,weight:.semibold))
            .padding(.horizontal,11).frame(height:32)
            .foregroundStyle(lit ? ink : Color.white)
            .background(lit ? lime : card)
            .overlay(Rectangle().strokeBorder(lit ? Color.clear : faint))
            .contentShape(Rectangle())
            .opacity(!enabled ? 0.38 : configuration.isPressed ? 0.64 : 1)
    }
}
func tool(_ symbol: String, _ title: String, lit: Bool = false, action: @escaping ()->Void) -> some View {
    Button(action:action) { Image(systemName:symbol).frame(width:13) }.buttonStyle(Tile(lit:lit)).help(title).accessibilityLabel(title)
}
func caption(_ text:String) -> some View {
    Text(text.uppercased()).font(.system(size:10,weight:.semibold,design:.monospaced)).tracking(1.2).foregroundStyle(.secondary)
}

@main
struct Paceplot: App {
    @StateObject var model = Planner()
    var body: some Scene {
        Window("Paceplot",id:"main") {
            MainView(m:model)
                .frame(minWidth:950,minHeight:620)
                .preferredColorScheme(.dark).tint(lime)
        }
        .defaultSize(width:1190,height:760)
        .commands {
            CommandGroup(replacing:.newItem) {
                Button("New Route") { model.reset() }.keyboardShortcut("n")
                Button("Import GPX…") { model.choose() }.keyboardShortcut("o")
                Button("Save Route") { model.save() }.disabled(!model.ready).keyboardShortcut("s")
                Button("Export GPX…") { model.export() }.disabled(!model.ready).keyboardShortcut("e")
            }
            CommandGroup(replacing:.undoRedo) {
                Button("Undo Route Change") { model.undo() }.keyboardShortcut("z").disabled(!model.canUndo)
                Button("Redo Route Change") { model.redo() }.keyboardShortcut("z",modifiers:[.shift,.command]).disabled(!model.canRedo)
            }
            CommandGroup(replacing:.help) { Button("Paceplot Help") { model.panel = .help } }
        }
    }
}

struct MainView: View {
    @ObservedObject var m:Planner
    @Local private var name = ""
    @FocusState private var editing: Bool
    var body: some View {
        VStack(spacing:0) {
            HStack(spacing:8) {
                Image(systemName:"point.topleft.down.to.point.bottomright.curvepath.fill").foregroundStyle(lime).font(.title)
                Text("Paceplot").font(.system(size:23,weight:.bold)).tracking(-0.7)
                Spacer()
                Button("Marathons") { m.panel = .races }
                Button { m.panel = .library } label: { Label("My routes",systemImage:"bookmark") }
                Button { m.choose() } label: { Label("Import GPX",systemImage:"square.and.arrow.down") }
                Button { m.reset() } label: { Label("New route",systemImage:"plus") }.buttonStyle(Tile(lit:true))
                tool("questionmark","Help & privacy") { m.panel = .help }
            }.buttonStyle(Tile()).padding(.horizontal,20).frame(height:66)
            Divider()
            HStack(spacing:0) {
                sidebar.frame(width:344)
                Divider()
                EditorMap(m:m)
            }
        }
        .background(ink).sheet(item:$m.panel) { panel in Sheet(m:m,panel:panel) }
        .dropDestination(for:URL.self) { urls,_ in
            guard let url = urls.first else { return false }
            m.load(url)
            return true
        }
    }
    private var sidebar: some View {
        VStack(alignment:.leading,spacing:14) {
            HStack {
                VStack(alignment:.leading,spacing:4) {
                    TextField("Name your route",text:$name)
                        .font(.system(size:22,weight:.bold)).textFieldStyle(.plain)
                        .focused($editing)
                        .onSubmit { editing = false }
                        .onChange(of:m.route.name,initial:true) { _,v in name = v }
                        .onChange(of:editing) { _,active in if !active { rename() } }
                    if let race = m.race {
                        Button(race.edition+" course   •   Race splits ↗") { m.panel = .splits }.buttonStyle(.plain).foregroundStyle(lime)
                    } else {
                        Text(!m.route.place.isEmpty ? m.route.place : m.route.points.first?.label ?? "Choose a starting point")
                            .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                tool("bookmark","Save to My routes") { rename(); m.save() }.disabled(!m.ready)
            }
            HStack(spacing:3) {
                ForEach(Sport.allCases,id:\.self) { s in
                    Button { m.switchSport(s) } label: { Label(s.label,systemImage:s.icon).frame(maxWidth:.infinity) }
                        .buttonStyle(Tile(lit:m.route.sport == s))
                }
            }
            HStack(alignment:.top,spacing:6) {
                stat("Distance",m.meters(m.track.total,digits:m.race == nil || m.imperial ? 2 : 3)) { m.imperial.toggle() }
                stat(m.route.sport == .ride ? "Speed" : "Pace",m.paceText+m.paceUnit) { m.panel = .pace }
                stat("Est. time",clock(m.track.total*m.pace/1000)) { m.panel = .pace }
            }
            Elevation(m:m)
            Divider()
            HStack {
                caption("Waypoints  /  \(m.route.stops.count)")
                Spacer()
                tool("arrow.up.arrow.down","Reverse route") { m.reverse() }.disabled(!m.ready)
                tool("trash","Clear route") { m.reset() }.disabled(m.route.stops.isEmpty)
            }
            ScrollView {
                LazyVStack(alignment:.leading,spacing:0) {
                    if m.route.stops.isEmpty {
                        Text("Click the map or search for a place to start.").foregroundStyle(.secondary)
                    }
                    ForEach(m.route.stops.indices,id:\.self) { i in
                        Button { m.panel = .edit(i) } label: {
                            HStack(spacing:9) {
                                StopBadge(i:i,count:m.route.stops.count)
                                Text(m.route.stops[i].name).lineLimit(1)
                                Spacer()
                                Text(m.meters(m.track.distances[m.route.stops[i].idx],digits:1))
                                    .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                                Image(systemName:"chevron.right").font(.caption2).foregroundStyle(.secondary)
                            }.frame(height:41).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        Divider()
                    }
                    if m.ready && !m.route.closed && m.race == nil, let first = m.route.stops.first {
                        Button("↩  Return to start") { m.connect(m.route.stops + [Stop(first.pos,first.name)]) }
                            .buttonStyle(.plain).foregroundStyle(lime).padding(.vertical,10)
                    }
                }
            }
            HStack(spacing:6) {
                Button { m.export() } label: { Label("Export GPX",systemImage:"square.and.arrow.up").frame(maxWidth:.infinity) }
                    .buttonStyle(Tile(lit:true))
                Button { m.panel = .activity } label: { Label("Strava",systemImage:"arrow.up.right").frame(maxWidth:.infinity) }.buttonStyle(Tile())
            }.disabled(!m.ready)
        }.padding(19)
    }
    private func rename() {
        let v = String(name.trimmingCharacters(in:.whitespacesAndNewlines).prefix(90))
        if !v.isEmpty { m.mutate { $0.name = v } }
        name = m.route.name
    }
    private func stat(_ key:String,_ value:String, action:@escaping ()->Void) -> some View {
        Button(action:action) {
            VStack(alignment:.leading,spacing:6) {
                caption(key)
                Text(value).font(.system(size:17,weight:.bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.65)
            }.frame(maxWidth:.infinity,alignment:.leading).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}

struct StopBadge: View {
    let i:Int, count:Int
    var body: some View {
        Text(i == 0 ? "A" : i == count-1 ? "B" : String(i)).font(.system(size:11,weight:.heavy,design:.monospaced))
            .frame(width:24,height:24).foregroundStyle(ink).background(i == 0 || i == count-1 ? lime : Color.white)
            .overlay(Rectangle().strokeBorder(ink,lineWidth:1))
    }
}

struct Elevation: View {
    @ObservedObject var m:Planner
    @Local var fraction:Double?
    var body: some View {
        VStack(spacing:6) {
            HStack {
                caption("Elevation")
                Spacer()
                if !m.heights.isEmpty {
                    Text(detail).font(.caption.monospacedDigit()).foregroundStyle(lime)
                }
                Toggle("Show elevation",isOn:$m.terrain).labelsHidden().toggleStyle(.switch).controlSize(.mini)
            }
            if m.terrain {
                if m.heights.isEmpty {
                    Text(!m.ready ? "Add two points" : m.loading ? "Reading terrain…" : "Terrain unavailable")
                        .foregroundStyle(.secondary).font(.caption).frame(height:46)
                } else {
                    Canvas { ctx,size in
                        let lo = m.heights.min() ?? 0, hi = m.heights.max() ?? 0
                        var path = Path()
                        for (i,h) in m.heights.enumerated() {
                            let p = CGPoint(x:Double(i)*size.width/Double(max(m.heights.count-1,1)),y:size.height-3-(h-lo)/max(hi-lo,4)*(size.height-6))
                            if i == 0 { path.move(to:p) } else { path.addLine(to:p) }
                        }
                        ctx.stroke(path,with:.color(lime),lineWidth:1.5)
                        path.addLine(to:CGPoint(x:size.width,y:size.height)); path.addLine(to:CGPoint(x:0,y:size.height))
                        ctx.fill(path,with:.color(lime.opacity(0.14)))
                    }.frame(height:54).overlay { GeometryReader { geo in
                        Color.clear.contentShape(Rectangle()).onContinuousHover { phase in
                            if case .active(let point) = phase {
                                let f = min(1,max(0,point.x/max(1,geo.size.width)))
                                fraction = f
                                m.hover = m.track.at(f)
                            } else { fraction = nil; m.hover = nil }
                        }
                    } }.onDisappear { m.hover = nil; fraction = nil }
                }
            }
        }.padding(10).background(card).help("Estimate gain with Mapzen terrain tiles from AWS")
    }
    var detail:String {
        if let f = fraction, !m.heights.isEmpty {
            return m.meters(m.track.total*f,digits:1)+" · "+m.altitude(m.heights[Int((f*Double(m.heights.count-1)).rounded())])
        }
        let gain = zip(m.heights,m.heights.dropFirst()).reduce(0.0) { $0+max(0,$1.1-$1.0) }
        return "+" + m.altitude(gain)
    }
}

// Explicit property-wrapper type keeps command-line builds independent of Xcode's macro plugin.
typealias Local<T> = SwiftUI.State<T>
