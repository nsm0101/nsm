import UIKit

/// CODE // PALS: a resuscitation timer for simulation and teaching, hands-free on the TouchBar.
/// Doses match CloseDose's PALS Code Simulator (code-simulator.js, doseCard). Not a medical device:
/// confirm every dose and step with your institution's resources.
///
/// TouchBar: tap = rhythm/pulse check (starts a new 2-minute CPR cycle), double tap = epinephrine
/// given, triple tap = shock delivered. Holds switch sources, as everywhere.
@MainActor
final class CodeSource: GlassesSource {
    struct Doses {
        let epiMg, epiMl, lidoMg: Double
        let amioMg, bolus20, bolus10, energy1, energy2, energyMax: Int

        init(kg: Double) {
            func round(_ n: Double, _ d: Double = 2) -> Double { let f = pow(10, d); return (n * f).rounded() / f }
            epiMg = min(round(0.01 * kg), 1)
            epiMl = round(epiMg / 0.1, 1)
            amioMg = Int(min(round(5 * kg, 0), 300))
            lidoMg = round(kg, 1)
            bolus20 = Int((20 * kg).rounded())
            bolus10 = Int((10 * kg).rounded())
            let adult = kg >= 40
            let e1 = min(Int((2 * kg).rounded()), 200), e2 = min(Int((4 * kg).rounded()), 200)
            energy1 = adult ? min(e1, 120) : e1
            energy2 = adult ? min(e2, 200) : e2
            energyMax = adult ? 200 : min(Int((10 * kg).rounded()), 200)
        }
    }

    struct Entry { let at: Date; let what: String }

    let title = "CODE // PALS"
    var changed: (() -> Void)?
    var kg: Double = 20 { didSet { changed?() } }
    private(set) var started: Date?
    private(set) var log: [Entry] = []
    private var cycleStart: Date?, lastEpi: Date?
    private var shocks = 0, epis = 0
    private var ticker: Timer?

    var doses: Doses { Doses(kg: kg) }

    func start() {
        let now = Date()
        started = now; cycleStart = now; lastEpi = nil; shocks = 0; epis = 0
        log = [Entry(at: now, what: "Code started, \(kg.formatted()) kg")]
        changed?()
    }

    func end() { record("Code ended"); started = nil; changed?() }

    func record(_ what: String) { log.append(Entry(at: Date(), what: what)) }

    func activate() {
        ticker = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            Task { @MainActor in if self?.started != nil { self?.changed?() } }
        }
    }

    func deactivate() { ticker?.invalidate(); ticker = nil }

    func gesture(_ g: Gesture, arm: Int) {
        guard started != nil else { if g == .tap { start() }; return }
        switch g {
        case .tap: cycleStart = Date(); record("Rhythm/pulse check, CPR resumed")
        case .doubleTap: lastEpi = Date(); epis += 1; record("Epinephrine \(doses.epiMg.formatted()) mg (#\(epis))")
        case .tripleTap: shocks += 1; record("Shock #\(shocks) at \(shocks == 1 ? doses.energy1 : doses.energy2) J")
        default: return
        }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        changed?()
    }

    /// The event log as text, for the debrief.
    var transcript: String {
        log.map { "\($0.at.formatted(date: .omitted, time: .standard))  \($0.what)" }.joined(separator: "\n")
    }

    private func clock(_ s: TimeInterval) -> String { String(format: "%d:%02d", Int(s) / 60, Int(s) % 60) }

    func draw(_ c: Canvas) {
        let d = doses, now = Date()
        c.header(title, right: "SIM / EDUCATION  \(kg.formatted()) kg")
        guard let started else {
            c.titleCard("CODE // PALS", subtitle: "tap the TouchBar to start")
            return
        }
        let w = CGFloat(c.width)
        c.text("ELAPSED \(clock(now.timeIntervalSince(started)))", x: 8, y: 30, font: Canvas.mono(22, .bold))
        // CPR cycle: 2 minutes, then a rhythm check.
        let cycle = now.timeIntervalSince(cycleStart ?? started), left = 120 - cycle
        c.text(left > 0 ? "CPR \(clock(left))" : "CHECK RHYTHM", x: 8, y: 64, font: Canvas.mono(30, .bold),
               level: left > 10 ? 0.8 : 1)
        c.stroke(CGRect(x: 8, y: 104, width: w - 16, height: 12), level: 0.5)
        c.fill(CGRect(x: 10, y: 106, width: (w - 20) * min(cycle / 120, 1), height: 8))
        // Epinephrine every 3–5 minutes.
        let epiLine: String
        if let lastEpi {
            let since = now.timeIntervalSince(lastEpi)
            epiLine = since < 180 ? "EPI in \(clock(180 - since))" : "EPI DUE (\(clock(since)) since last)"
        } else {
            epiLine = "EPI: none given yet"
        }
        c.text(epiLine, x: 8, y: 126, font: Canvas.mono(18, .bold))
        c.text("Epi \(epis)   Shocks \(shocks)", x: 8, y: 152, font: Canvas.mono(16), level: 0.8)
        // Dose card.
        var y: CGFloat = 186
        for row in [
            "Epi    \(d.epiMg.formatted()) mg = \(d.epiMl.formatted()) mL of 0.1 mg/mL",
            "Shock  \(d.energy1) J, then \(d.energy2) J (max \(d.energyMax) J)",
            "Amio   \(d.amioMg) mg    Lido \(d.lidoMg.formatted()) mg",
            "Bolus  \(d.bolus20) mL (or \(d.bolus10) mL if cardiac)",
        ] { c.text(row, x: 8, y: y, font: Canvas.mono(15)); y += 22 }
        // The last events.
        y += 8
        for e in log.suffix(5).reversed() {
            c.text("\(clock(e.at.timeIntervalSince(started)))  \(e.what)", x: 8, y: y, font: Canvas.mono(13), level: 0.6)
            y += 17
        }
        c.text("tap check · 2× epi · 3× shock", x: 0, y: CGFloat(c.height) - 18, font: Canvas.mono(11),
               level: 0.5, align: .center, width: w)
    }
}
