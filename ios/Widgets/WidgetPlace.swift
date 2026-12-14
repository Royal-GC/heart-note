import CoreLocation
import MapKit
import UIKit

/// No widget requests the phone's GPS. Both the label and pin come from
/// the single rounded point already shared by the paired member.
struct WidgetPlace {
    let label: String
    var map: UIImage?
    var anchor = CGPoint(x: 0.5, y: 0.5)

    @MainActor static func resolve(_ point: HeartWidgetSnapshot.Point, size: CGSize?) async -> WidgetPlace {
        let coordinate = CLLocationCoordinate2D(latitude: point.lat, longitude: point.lon)
        guard CLLocationCoordinate2DIsValid(coordinate) else { return WidgetPlace(label: "暂时无法定位") }
        let place = CLLocation(latitude: point.lat, longitude: point.lon)
        let geocoder = CLGeocoder()
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { geocoder.cancelGeocode() }
        async let locations = try? geocoder.reverseGeocodeLocation(place, preferredLocale: Locale(identifier: "zh_CN"))
        var map: UIImage?
        var anchor = CGPoint(x: 0.5, y: 0.5)
        if let size = size, size.width > 0 && size.height > 0 {
            let display = HeartChinaMap.displayCoordinate(latitude: point.lat, longitude: point.lon)
            let options = MKMapSnapshotter.Options()
            options.region = MKCoordinateRegion(center: display, latitudinalMeters: 1450, longitudinalMeters: 1900)
            options.size = size
            options.scale = 2
            options.mapType = .standard
            options.traitCollection = UITraitCollection(userInterfaceStyle: .light)
            let request = MKMapSnapshotter(options: options)
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { request.cancel() }
            if let tile = try? await request.start() {
                let pin = tile.point(for: display)
                guard pin.x.isFinite, pin.y.isFinite else { return WidgetPlace(label: "轻点查看位置") }
                anchor = CGPoint(x: pin.x / size.width, y: pin.y / size.height)
                map = tile.image
            }
        }
        let mark = (await locations)?.first
        let area = mark?.subLocality ?? mark?.locality
        let name = mark?.areasOfInterest?.first ?? mark?.thoroughfare ?? area
        let label = name.map { $0 + "附近" } ?? "已分享位置"
        return WidgetPlace(label: label, map: map, anchor: anchor)
    }
}
