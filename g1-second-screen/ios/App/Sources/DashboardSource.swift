import EventKit
import UIKit

/// PHONE // STATUS: the time, today's next events and reminders, and the batteries.
@MainActor
final class DashboardSource: GlassesSource {
    let title = "PHONE // STATUS"
    var changed: (() -> Void)?
    var glassesBattery: [Int?] = [nil, nil]

    private let store = EKEventStore()
    private var events: [EKEvent] = []
    private var reminders: [EKReminder] = []
    private var timer: Timer?

    func activate() {
        UIDevice.current.isBatteryMonitoringEnabled = true
        Task {
            _ = try? await store.requestFullAccessToEvents()
            _ = try? await store.requestFullAccessToReminders()
            refresh()
        }
        timer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.refresh() }
        }
    }

    func deactivate() { timer?.invalidate(); timer = nil }

    private func refresh() {
        let now = Date(), end = Calendar.current.startOfDay(for: now).addingTimeInterval(36 * 3600)
        let p = store.predicateForEvents(withStart: now, end: end, calendars: nil)
        events = Array(store.events(matching: p).filter { !$0.isAllDay }.prefix(4))
        let rp = store.predicateForIncompleteReminders(withDueDateStarting: nil, ending: end, calendars: nil)
        store.fetchReminders(matching: rp) { found in
            let due = Array((found ?? []).prefix(3))
            Task { @MainActor in self.reminders = due; self.changed?() }
        }
        changed?()
    }

    func draw(_ c: Canvas) {
        let now = Date()
        let phone = UIDevice.current.batteryLevel >= 0 ? "\(Int(UIDevice.current.batteryLevel * 100))%" : "?"
        let glasses = glassesBattery.map { $0.map { "\($0)%" } ?? "?" }.joined(separator: "/")
        c.header(title, right: "G1 \(glasses)  PHONE \(phone)")
        c.text(now.formatted(date: .omitted, time: .shortened), x: 0, y: 34, font: Canvas.mono(56, .bold),
               align: .center, width: CGFloat(c.width))
        c.text(now.formatted(.dateTime.weekday(.wide).month(.wide).day()), x: 0, y: 104, font: Canvas.mono(16),
               level: 0.75, align: .center, width: CGFloat(c.width))
        var y: CGFloat = 150
        c.text("NEXT", x: 8, y: y, font: Canvas.mono(12, .bold), level: 0.6); y += 18
        if events.isEmpty { c.text("Nothing else today", x: 8, y: y, level: 0.7); y += 20 }
        for e in events {
            let t = e.startDate.formatted(date: .omitted, time: .shortened)
            c.text("\(t)  \(e.title ?? "")".prefix(60).description, x: 8, y: y); y += 20
            if let loc = e.location, !loc.isEmpty { c.text("       \(loc)".prefix(60).description, x: 8, y: y, level: 0.6); y += 18 }
        }
        y += 10
        c.text("TO DO", x: 8, y: y, font: Canvas.mono(12, .bold), level: 0.6); y += 18
        for r in reminders { c.text("□ \(r.title ?? "")".prefix(60).description, x: 8, y: y); y += 20 }
    }
}
