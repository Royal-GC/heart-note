import CoreLocation
import CryptoKit
import MapKit
import SwiftUI

private struct HeartLocationPoint: Decodable {
    let lat: Double, lon: Double, accuracy: Double
    let at: String
    var coordinate: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: lat, longitude: lon) }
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
    @Published private(set) var status = ""
    @Published private(set) var peerStatus = ""
    @Published private(set) var active = false
    private var asked = false
    private var token = ""
    private var key = ""
    private let manager = CLLocationManager()
    private var latest: CLLocation?
    private var lastSent = Date.distantPast
    private var writing = false
    private var retry: Task<Void, Never>?
    private var peek = 0

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        manager.distanceFilter = 60
    }

    func configure(token next: String, active foreground: Bool) {
        if token != next {
            manager.stopUpdatingLocation()
            retry?.cancel()
            token = next
            key = "heart-location-" + SHA256.hash(data: Data(next.utf8)).map { String(format: "%02x", $0) }.joined()
            peer = nil
            peerStatus = ""
            latest = nil
            lastSent = .distantPast
            enabled = !next.isEmpty && UserDefaults.standard.bool(forKey: key)
        }
        active = foreground && !next.isEmpty
        if !active { latest = nil; retry?.cancel() }
        refreshAuthorization()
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
            UserDefaults.standard.set(true, forKey: key + "-delete")
            lastSent = .distantPast
            latest = nil
            status = "正在清除已上传的位置…"
        }
        refreshAuthorization()
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { refreshAuthorization() }

    private func refreshAuthorization() {
        guard active else { manager.stopUpdatingLocation(); return }
        if enabled {
            switch manager.authorizationStatus {
            case .authorizedAlways, .authorizedWhenInUse:
                manager.startUpdatingLocation()
                if asked { status = "已开启，使用 App 时会更新。"; asked = false }
            case .denied, .restricted:
                setEnabled(false)
                status = "定位权限未开启，可在 iPhone 系统设置中修改。"
                return
            default: break
            }
        } else { manager.stopUpdatingLocation() }
        flush()
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard active, enabled, let fix = locations.last, (0...100_000).contains(fix.horizontalAccuracy),
              abs(fix.timestamp.timeIntervalSinceNow) <= 120 else { return }
        latest = fix
        flush()
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if enabled { status = "暂时没定位到，iPhone 会继续尝试。" }
    }

    /// Serialize writes so that turning off after an upload always removes its server copy.
    private func flush() {
        guard active, !writing else { return }
        let deleting = UserDefaults.standard.bool(forKey: key + "-delete")
        let sample = latest
        guard deleting || (enabled && sample != nil) else { return }
        let remaining = 30 - Date().timeIntervalSince(lastSent)
        if !deleting && remaining > 0 {
            retry?.cancel()
            retry = Task {
                try? await Task.sleep(nanoseconds: UInt64(min(remaining, 30) * 1_000_000_000))
                if !Task.isCancelled { flush() }
            }
            return
        }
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
                    if !deleting { lastSent = Date(); status = "已更新，萱萱可查看最近位置。" }
                    else if !enabled { status = "已清除本机上传的位置。" }
                }
            } catch {
                failed = true
                if token == session {
                    if !deleting && enabled && active && latest == nil { latest = sample }
                    status = deleting ? "清除请求尚未送达，联网后会重试。" : "位置暂未送达，联网后会重试。"
                }
            }
            writing = false
            if failed && active && token == session {
                retry?.cancel()
                retry = Task { try? await Task.sleep(nanoseconds: 8_000_000_000); if !Task.isCancelled { flush() } }
            } else { flush() }
        }
    }

    func readPeer() async {
        guard active else { return }
        peek += 1
        let id = peek, session = token
        do {
            let result: LocationResponse = try await NativeAPI(token: session).json("/location")
            guard !Task.isCancelled, active, token == session, id == peek else { return }
            peer = result.peer
            peerStatus = result.peer == nil ? "萱萱还没有可查看的位置" : ""
        } catch {
            if !Task.isCancelled && token == session && active && id == peek { peerStatus = "暂时无法更新位置，请检查网络。" }
        }
    }
}

struct HeartLocationSettings: View {
    @ObservedObject var model: HeartLocation
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle("使用 App 时更新本机位置", isOn: Binding(get: { model.enabled }, set: model.setEnabled))
                .font(.headline).accessibilityIdentifier("settings.location")
            Text("开启后，萱萱可以查看你最近的位置。关闭后会清除已上传的位置。")
                .font(.footnote).foregroundColor(.secondary)
            if !model.enabled { Button("清除已上传的位置") { model.setEnabled(false) } }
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
                Button("刷新") { Task { await model.readPeer() } }
                    .font(.system(size: 13, weight: .semibold)).buttonStyle(.bordered).controlSize(.small)
                    .frame(minHeight: 34)
            }
            if let point = model.peer {
                PeerMap(point: point).clipShape(RoundedRectangle(cornerRadius: 16))
                Text("更新于 " + point.updated).font(.subheadline)
                if !model.peerStatus.isEmpty { Text(model.peerStatus).font(.footnote) }
                Button("在地图中查看") {
                    let place = MKMapItem(placemark: MKPlacemark(coordinate: point.coordinate))
                    place.name = "萱萱的位置"
                    place.openInMaps()
                }
            } else {
                Spacer()
                Text(model.peerStatus.isEmpty ? "正在读取位置…" : model.peerStatus)
                    .foregroundColor(.secondary).frame(maxWidth: .infinity)
                Spacer()
            }
        }.padding(.horizontal, 14).padding(.top, 4).padding(.bottom, 12).task(id: model.active) {
            guard model.active else { return }
            while !Task.isCancelled {
                await model.readPeer()
                try? await Task.sleep(nanoseconds: 30_000_000_000)
            }
        }
    }
}

private struct PeerMap: UIViewRepresentable {
    let point: HeartLocationPoint
    func makeUIView(context: Context) -> MKMapView { MKMapView() }
    func updateUIView(_ view: MKMapView, context: Context) {
        let coordinate = point.coordinate
        if let previous = view.annotations.first,
           previous.coordinate.latitude == coordinate.latitude, previous.coordinate.longitude == coordinate.longitude { return }
        view.removeAnnotations(view.annotations)
        let pin = MKPointAnnotation()
        pin.title = "萱萱"
        pin.coordinate = coordinate
        view.addAnnotation(pin)
        let span = max(600, min(20000, point.accuracy * 4))
        view.setRegion(MKCoordinateRegion(center: coordinate, latitudinalMeters: span, longitudinalMeters: span), animated: false)
    }
}
