import CoreLocation
import CryptoKit
import MapKit
import SwiftUI

private struct HeartLocationPoint: Decodable, Equatable {
    let lat: Double, lon: Double, accuracy: Double
    let at: String
    var mapCoordinate: CLLocationCoordinate2D {
        HeartChinaMap.displayCoordinate(latitude: lat, longitude: lon)
    }
    var updated: String {
        let format = ISO8601DateFormatter()
        format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let date = format.date(from: at) ?? ISO8601DateFormatter().date(from: at) else { return at }
        let display = DateFormatter()
        display.locale = Locale(identifier: "zh_CN")
        display.dateFormat = "M月d日 HH:mm"
        return display.string(from: date)
    }
}
private struct LocationResponse: Decodable { let peer: HeartLocationPoint? }

@MainActor final class HeartLocation: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var enabled = false
    @Published fileprivate var peer: HeartLocationPoint?
    @Published private(set) var backgroundEnabled = false
    @Published private(set) var status = ""
    @Published private(set) var peerStatus = ""
    @Published private(set) var active = false
    @Published private(set) var refreshingPeer = false
    @Published private(set) var peerRefreshMessage = ""
    @Published fileprivate var peerCenterRequest = 0
    private var asked = false
    private var token = ""
    private var key = ""
    private let manager = CLLocationManager()
    private var latest: CLLocation?
    private var updating = false
    private var lastSent = Date.distantPast
    private var lastAccuracy = CLLocationAccuracy.infinity
    private var seekingSince = Date.distantPast
    private var writing = false
    private var retry: Task<Void, Never>?
    private var peek = 0

    override init() {
        super.init()
        manager.delegate = self
        manager.activityType = .other
        manager.pausesLocationUpdatesAutomatically = true
        manager.showsBackgroundLocationIndicator = true
    }

    func configure(token next: String, active foreground: Bool) {
        let changed = token != next
        let wasActive = active
        if changed || (wasActive && !foreground) {
            peek += 1
            refreshingPeer = false
            peerRefreshMessage = ""
        }
        if changed {
            stopUpdates()
            token = next
            key = "heart-location-" + SHA256.hash(data: Data(next.utf8)).map { String(format: "%02x", $0) }.joined()
            peer = nil
            peerStatus = ""
            status = ""
            asked = false
            enabled = !next.isEmpty && UserDefaults.standard.bool(forKey: key)
            backgroundEnabled = enabled && UserDefaults.standard.bool(forKey: key + "-background")
        }
        active = foreground && !next.isEmpty
        refreshAuthorization(fresh: active && (changed || !wasActive))
    }

    func setEnabled(_ value: Bool) {
        guard !token.isEmpty else { return }
        enabled = value
        UserDefaults.standard.set(value, forKey: key)
        if value {
            asked = true
            if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() }
        } else {
            asked = false
            setBackgroundEnabled(false)
            UserDefaults.standard.set(true, forKey: key + "-delete")
            status = "正在清除已上传的位置…"
        }
        refreshAuthorization(fresh: value)
    }

    func setBackgroundEnabled(_ value: Bool) {
        guard !token.isEmpty, !value || (enabled && authorized) else { return }
        backgroundEnabled = value
        UserDefaults.standard.set(value, forKey: key + "-background")
        refreshAuthorization()
    }

    func refreshOwn() {
        guard active, enabled, Date().timeIntervalSince(seekingSince) > 2 else { return }
        refreshAuthorization(fresh: true)
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        refreshAuthorization(fresh: active && !updating)
    }

    private var authorized: Bool {
        manager.authorizationStatus == .authorizedAlways || manager.authorizationStatus == .authorizedWhenInUse
    }

    private var canUpload: Bool {
        enabled && authorized && (active || (backgroundEnabled && updating))
    }

    private func refreshAuthorization(fresh: Bool = false) {
        guard !token.isEmpty else { return }
        if enabled && (manager.authorizationStatus == .denied || manager.authorizationStatus == .restricted) {
            setEnabled(false)
            status = "定位权限未开启，可在 iPhone 系统设置中修改。"
            return
        }

        if enabled && authorized && (active || (backgroundEnabled && updating)) {
            if fresh {
                stopUpdates()
                seekingSince = Date()
            }
            manager.desiredAccuracy = active ? kCLLocationAccuracyBest : kCLLocationAccuracyNearestTenMeters
            manager.distanceFilter = active ? 20 : 60
            manager.pausesLocationUpdatesAutomatically = !backgroundEnabled
            manager.allowsBackgroundLocationUpdates = backgroundEnabled
            if !updating {
                updating = true
                manager.startUpdatingLocation()
            }
            if asked { status = "已开启本机位置共享。"; asked = false }
        } else {
            stopUpdates()
        }
        flush()
    }

    private func stopUpdates() {
        if updating { manager.stopUpdatingLocation() }
        updating = false
        manager.allowsBackgroundLocationUpdates = false
        latest = nil
        retry?.cancel()
        lastSent = .distantPast
        lastAccuracy = .infinity
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard canUpload, let fix = locations.reversed().first(where: { candidate in
            CLLocationCoordinate2DIsValid(candidate.coordinate)
                && (0...100_000).contains(candidate.horizontalAccuracy)
                && abs(candidate.timestamp.timeIntervalSinceNow) <= 15
        }) else { return }
        if let pending = latest, fix.timestamp < pending.timestamp
            || (pending.horizontalAccuracy <= 100 && fix.horizontalAccuracy > pending.horizontalAccuracy * 2) { return }
        if Date().timeIntervalSince(lastSent) < 120, lastAccuracy <= 100,
           fix.horizontalAccuracy > max(100, lastAccuracy * 3) { return }
        latest = fix
        flush()
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if active && enabled { status = "暂时没定位到，iPhone 会继续尝试。" }
    }

    /// Serialize writes so that turning off after an upload always removes its server copy.
    private func flush() {
        guard !token.isEmpty, !writing else { return }
        let deleting = UserDefaults.standard.bool(forKey: key + "-delete")
        let sample = latest
        if !deleting {
            guard canUpload, let sample = sample else { return }
            guard abs(sample.timestamp.timeIntervalSinceNow) <= 45 else { latest = nil; return }
            let improving = sample.horizontalAccuracy <= 100 && sample.horizontalAccuracy * 2 < lastAccuracy
            let spacing: TimeInterval = active ? 15 : 45
            let remaining = improving ? 0 : spacing - Date().timeIntervalSince(lastSent)
            let improvingFirstFix = active && manager.accuracyAuthorization == .fullAccuracy && sample.horizontalAccuracy > 100
            let settle = improvingFirstFix ? 3 - Date().timeIntervalSince(seekingSince) : 0
            if max(remaining, settle) > 0 { scheduleFlush(after: max(remaining, settle)); return }
        }
        retry?.cancel()
        let session = token, storageKey = key
        var body: [String: Any] = ["sharing": false]
        if !deleting, let sample = sample {
            body = ["lat": sample.coordinate.latitude, "lon": sample.coordinate.longitude, "accuracy": sample.horizontalAccuracy]
            latest = nil
        }
        writing = true
        Task {
            var failed = false
            do {
                let _: LocationResponse = try await NativeAPI(token: session).json("/location", body)
                if deleting { UserDefaults.standard.removeObject(forKey: storageKey + "-delete") }
                if token == session {
                    if !deleting, let sample = sample {
                        lastSent = Date()
                        lastAccuracy = sample.horizontalAccuracy
                        if enabled { status = "已更新，萱萱可查看最近位置。" }
                    } else if !enabled {
                        status = "已清除本机上传的位置。"
                    }
                }
            } catch {
                failed = true
                if !stopInvalidPair(error, session: session), token == session {
                    if deleting {
                        status = "清除请求尚未送达，联网后会重试。"
                    } else if canUpload {
                        if latest == nil { latest = sample }
                        status = "位置暂未送达，联网后会重试。"
                    }
                }
            }
            writing = false
            if failed && token == session && (deleting || canUpload) {
                if deleting ? active : canUpload { scheduleFlush(after: 8) }
            } else { flush() }
        }
    }

    private func scheduleFlush(after delay: TimeInterval) {
        retry?.cancel()
        retry = Task {
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            if !Task.isCancelled { flush() }
        }
    }

    private func stopInvalidPair(_ error: Error, session: String) -> Bool {
        guard token == session, let problem = error as? NativeError,
              problem.status == 401 || problem.code == "not_paired" else { return false }
        UserDefaults.standard.removeObject(forKey: key)
        UserDefaults.standard.removeObject(forKey: key + "-background")
        configure(token: "", active: false)
        peerStatus = "配对状态已变更，请重新打开信箱。"
        return true
    }

    func readPeer(manual: Bool = false) async {
        guard active, !refreshingPeer else { return }
        if manual {
            refreshingPeer = true
            peerRefreshMessage = ""
        }
        peek += 1
        let id = peek, session = token
        defer {
            if manual, id == peek { refreshingPeer = false }
        }
        do {
            let result: LocationResponse = try await NativeAPI(token: session).json("/location")
            guard !Task.isCancelled, active, token == session, id == peek else { return }
            let changed = peer != result.peer
            peer = result.peer
            peerStatus = result.peer == nil ? "萱萱还没有可查看的位置" : ""
            if manual, result.peer != nil {
                peerCenterRequest += 1
                peerRefreshMessage = changed ? "已刷新，收到新位置。" : "已刷新，暂无新位置。"
            } else if changed {
                peerRefreshMessage = ""
            }
        } catch {
            if !Task.isCancelled, token == session, active, id == peek,
               !stopInvalidPair(error, session: session) {
                peerRefreshMessage = ""
                peerStatus = "暂时无法更新位置，请检查网络。"
            }
        }
    }
}

struct HeartLocationSettings: View {
    @ObservedObject var model: HeartLocation
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle("共享本机位置", isOn: Binding(get: { model.enabled }, set: model.setEnabled))
                .font(.headline).accessibilityIdentifier("settings.location")
            Text("开启后，萱萱可以查看你最近的位置。关闭后会清除已上传的位置。")
                .font(.footnote).foregroundColor(.secondary)
            if model.enabled {
                Toggle("切到后台后继续更新", isOn: Binding(get: { model.backgroundEnabled }, set: model.setBackgroundEnabled))
                    .accessibilityIdentifier("settings.location.background")
                Text("开启后，切到后台或锁屏时仍可更新位置，iPhone 会显示定位指示。")
                    .font(.footnote).foregroundColor(.secondary)
            } else {
                Button("清除已上传的位置") { model.setEnabled(false) }
            }
            if !model.status.isEmpty { Text(model.status).font(.footnote) }
        }.padding(16).background(Color(red: 1, green: 252/255, blue: 248/255), in: RoundedRectangle(cornerRadius: 18))
    }
}

struct HeartLocationScreen: View {
    @ObservedObject var model: HeartLocation
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                HeartPageTitle(title: "萱萱的位置", symbol: "location")
                Button(model.refreshingPeer ? "刷新中" : "刷新") {
                    Task { await model.readPeer(manual: true) }
                }
                    .font(.system(size: 13, weight: .semibold)).buttonStyle(.bordered).controlSize(.small)
                    .frame(minHeight: 34)
                    .disabled(!model.active || model.refreshingPeer)
                    .accessibilityIdentifier("location.refresh")
            }
            if let point = model.peer {
                PeerMap(point: point, centerRequest: model.peerCenterRequest)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                Text("更新于 " + point.updated + " · 精度约 \(Int(point.accuracy.rounded(.up))) 米").font(.subheadline)
                let feedback = model.peerStatus.isEmpty ? model.peerRefreshMessage : model.peerStatus
                if !feedback.isEmpty { Text(feedback).font(.footnote) }
                Button("在地图中查看") {
                    let place = MKMapItem(placemark: MKPlacemark(coordinate: point.mapCoordinate))
                    place.name = "萱萱的位置"
                    place.openInMaps()
                }
            } else {
                Spacer()
                Text(model.refreshingPeer || model.peerStatus.isEmpty ? "正在读取位置…" : model.peerStatus)
                    .foregroundColor(.secondary).frame(maxWidth: .infinity)
                Spacer()
            }
        }.padding(.horizontal, 14).padding(.top, 4).padding(.bottom, 12).task(id: model.active) {
            guard model.active else { return }
            model.refreshOwn()
            while !Task.isCancelled {
                await model.readPeer()
                try? await Task.sleep(nanoseconds: 30_000_000_000)
            }
        }
    }
}

private struct PeerMap: UIViewRepresentable {
    let point: HeartLocationPoint
    let centerRequest: Int

    final class Coordinator {
        var centerRequest: Int?
    }

    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeUIView(context: Context) -> MKMapView { MKMapView() }

    func updateUIView(_ view: MKMapView, context: Context) {
        let coordinate = point.mapCoordinate
        let manuallyCentered = context.coordinator.centerRequest.map { $0 != centerRequest } ?? false
        context.coordinator.centerRequest = centerRequest
        let previous = view.annotations.first
        let samePoint = previous?.coordinate.latitude == coordinate.latitude
            && previous?.coordinate.longitude == coordinate.longitude
        guard manuallyCentered || !samePoint else { return }
        if !samePoint {
            view.removeAnnotations(view.annotations)
            let pin = MKPointAnnotation()
            pin.title = "萱萱"
            pin.coordinate = coordinate
            view.addAnnotation(pin)
        }
        let span = max(600, min(20000, point.accuracy * 4))
        view.setRegion(
            MKCoordinateRegion(center: coordinate, latitudinalMeters: span, longitudinalMeters: span),
            animated: manuallyCentered
        )
    }
}
