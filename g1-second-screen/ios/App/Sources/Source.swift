import Foundation

/// Something the glasses can show. The app draws the active source into a Canvas whenever it calls
/// `changed`, and hands it the TouchBar's taps (holds switch sources).
@MainActor
protocol GlassesSource: AnyObject {
    var title: String { get }          // e.g. "LAPTOP // TERMINAL"
    var changed: (() -> Void)? { get set }
    func draw(_ c: Canvas)
    func gesture(_ g: Gesture, arm: Int)
    func activate()
    func deactivate()
}

extension GlassesSource {
    func gesture(_ g: Gesture, arm: Int) {}
    func activate() {}
    func deactivate() {}
}
