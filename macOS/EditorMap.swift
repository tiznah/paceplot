import SwiftUI
import MapKit

struct EditorMap: View {
    @ObservedObject var m:Planner
    @Local private var query = ""
    @Local private var satellite = false
    @Local private var direction = true
    @Local private var dragIndex:Int?
    @Local private var dragOffset:CGSize = .zero
    @Local private var lastDrag = Date.distantPast
    var body: some View {
        ZStack {
            MapReader { proxy in
                Map(position:$m.position,interactionModes:[.pan,.zoom]) {
                    if let line = m.line {
                        MapPolyline(line).stroke(ink.opacity(0.9),lineWidth:9)
                        MapPolyline(line).stroke(lime,lineWidth:5)
                    }
                    if direction && m.track.total > 0 {
                        ForEach(0..<7,id:\.self) { i in
                            let f = (Double(i)+0.5)/7
                            Annotation("",coordinate:m.track.at(f).coord) {
                                Image(systemName:"chevron.right").font(.system(size:10,weight:.black))
                                    .rotationEffect(angle(f)).foregroundStyle(ink).allowsHitTesting(false)
                            }
                        }
                    }
                    ForEach(m.route.stops.indices,id:\.self) { i in
                        if !m.route.closed || i < m.route.stops.count-1 {
                            let s = m.route.stops[i]
                            Annotation("",coordinate:s.pos.coord) {
                                StopBadge(i:i,count:m.route.stops.count)
                                    .help(s.name).shadow(color:.black.opacity(0.55),radius:3)
                                    .offset(dragIndex == i ? dragOffset : .zero)
                                    .highPriorityGesture(DragGesture(minimumDistance:3,coordinateSpace:.named("plot"))
                                        .onChanged { value in dragIndex = i; dragOffset = value.translation }
                                        .onEnded { value in
                                            lastDrag = Date()
                                            dragIndex = nil
                                            dragOffset = .zero
                                            if let c = proxy.convert(value.location,from:.named("plot")) { m.move(i,to:Point(c)) }
                                        })
                                    .onTapGesture { m.panel = .edit(i) }
                            }
                        }
                    }
                    if let s = m.selected { Marker(s.name,coordinate:s.pos.coord).tint(lime) }
                    if let p = m.hover {
                        Annotation("",coordinate:p.coord) {
                            Rectangle().fill(.white).frame(width:12,height:12).border(ink,width:2)
                        }
                    }
                }
                .mapStyle(satellite ? .hybrid(elevation:.flat) : .standard(elevation:.flat,emphasis:.muted,pointsOfInterest:.excludingAll))
                .mapControls { MapZoomStepper(); MapScaleView() }
                .coordinateSpace(name:"plot")
                .onMapCameraChange { m.center = Point($0.region.center) }
                .onTapGesture(coordinateSpace:.local) { point in
                    if !m.results.isEmpty || m.selected != nil { m.results = []; m.selected = nil; return }
                    guard m.panel == nil, m.draw, Date().timeIntervalSince(lastDrag) > 0.2 else { return }
                    for stop in m.route.stops {
                        if let q = proxy.convert(stop.pos.coord,to:.local), hypot(q.x-point.x,q.y-point.y)<18 { return }
                    }
                    if let c = proxy.convert(point,from:.local) { m.add(Stop(Point(c))) }
                }
            }
            VStack(alignment:.leading,spacing:5) {
                HStack(spacing:6) {
                    HStack {
                        Image(systemName:"magnifyingglass").foregroundStyle(.secondary)
                        TextField("Find a place or coordinates",text:$query).textFieldStyle(.plain)
                            .onSubmit { m.search(query) }
                            .onChange(of:query) { _,_ in m.results = []; m.selected = nil }
                        if !query.isEmpty {
                            Button { query = ""; m.results = []; m.selected = nil } label: { Image(systemName:"xmark") }.buttonStyle(.plain)
                        }
                    }.padding(.horizontal,11).frame(maxWidth:300,minHeight:36).background(ink).border(faint)
                    Spacer(minLength:0)
                    Button { m.mutate { $0.snap.toggle() } } label: {
                        Label("Snap to roads",systemImage:m.route.snap ? "checkmark.square.fill" : "square")
                    }.buttonStyle(Tile(lit:m.route.snap)).help("When enabled, waypoints are sent to FOSSGIS for routing.")
                    Menu {
                        Toggle("Aerial imagery",isOn:$satellite)
                        Toggle("Direction markers",isOn:$direction)
                        Toggle("Miles and feet",isOn:$m.imperial)
                        Toggle("Terrain estimates",isOn:$m.terrain)
                        Button("Help & privacy") { m.panel = .help }
                    } label: { Image(systemName:"square.3.layers.3d").frame(width:32,height:32).background(card) }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).frame(width:34)
                }
                if !m.results.isEmpty {
                    VStack(alignment:.leading,spacing:0) {
                        ForEach(m.results.indices,id:\.self) { i in
                            Button { m.pick(m.results[i]) } label: {
                                Text(m.results[i].name).lineLimit(2).frame(maxWidth:.infinity,alignment:.leading).padding(10).contentShape(Rectangle())
                            }.buttonStyle(.plain)
                            Divider()
                        }
                    }.frame(width:300).background(ink)
                }
                if let s = m.selected {
                    VStack(alignment:.leading,spacing:10) {
                        HStack {
                            Text(s.name).font(.headline).lineLimit(2)
                            Spacer()
                            Button { m.selected = nil } label: { Image(systemName:"xmark") }.buttonStyle(.plain)
                        }
                        HStack {
                            Button("Start here") { m.reset(s); query = "" }.buttonStyle(Tile(lit:true))
                            if !m.route.stops.isEmpty { Button("Add waypoint") { m.add(s); query = "" }.buttonStyle(Tile()) }
                        }
                    }.padding(12).frame(width:300).background(ink)
                }
                Spacer()
                if !m.busy.isEmpty {
                    HStack { ProgressView().controlSize(.small); Text(m.busy); Button("Cancel") { m.cancel() } }
                        .padding(10).background(ink)
                } else if !m.message.isEmpty {
                    HStack {
                        Text(m.message).lineLimit(3)
                        Button { m.message = "" } label: { Image(systemName:"xmark") }.buttonStyle(.plain)
                    }.padding(10).background(ink)
                }
                HStack(spacing:4) {
                    Button { m.draw.toggle() } label: { Label("Draw",systemImage:"pencil") }.buttonStyle(Tile(lit:m.draw))
                    Button { m.panel = .loop } label: { Label("Generate loop",systemImage:"arrow.triangle.2.circlepath") }.buttonStyle(Tile())
                    tool("arrow.uturn.backward","Undo") { m.undo() }.disabled(!m.canUndo)
                    tool("arrow.uturn.forward","Redo") { m.redo() }.disabled(!m.canRedo)
                    Spacer()
                    tool("location","Locate") { m.locate() }
                    tool("viewfinder","Fit route") { m.fit() }
                }
            }.padding(16).padding(.bottom,18).padding(.trailing,36)
        }
    }
    private func angle(_ f: Double) -> Angle {
        let a = MKMapPoint(m.track.at(f-0.003).coord), b = MKMapPoint(m.track.at(f+0.003).coord)
        return .radians(atan2(b.y-a.y,b.x-a.x))
    }
}
