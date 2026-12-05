import UIKit

/// NOTES // PROMPTER: any text, a page at a time: speaker notes, a checklist, a recipe.
/// TouchBar: tap next page, double tap previous. Text comes from the app, Share, or Shortcuts.
@MainActor
final class NotesSource: GlassesSource {
    let title = "NOTES // PROMPTER"
    var changed: (() -> Void)?
    var text = "" { didSet { page = 0; changed?() } }
    private(set) var page = 0
    private var pages: [String] = []
    private let font = Canvas.mono(17)

    func gesture(_ g: Gesture, arm: Int) {
        switch g {
        case .tap: page = min(page + 1, max(pages.count - 1, 0))
        case .doubleTap: page = max(page - 1, 0)
        default: return
        }
        changed?()
    }

    func draw(_ c: Canvas) {
        pages = paginate(width: CGFloat(c.width) - 16, height: CGFloat(c.height) - 34)
        c.header(title, right: pages.isEmpty ? "" : "\(page + 1)/\(pages.count)")
        if pages.indices.contains(page) {
            c.paragraph(pages[page], in: CGRect(x: 8, y: 30, width: c.width - 16, height: c.height - 34), font: font)
        } else {
            c.text("Paste or share text in the app", x: 8, y: 40, level: 0.6)
        }
    }

    /// Splits on words so that each page fits the box.
    private func paginate(width: CGFloat, height: CGFloat) -> [String] {
        let attrs: [NSAttributedString.Key: Any] = [.font: font]
        func fits(_ s: String) -> Bool {
            (s as NSString).boundingRect(with: CGSize(width: width, height: .greatestFiniteMagnitude),
                                         options: .usesLineFragmentOrigin, attributes: attrs, context: nil).height <= height
        }
        var out: [String] = [], current = ""
        for word in text.split(separator: " ", omittingEmptySubsequences: false) {
            let next = current.isEmpty ? String(word) : current + " " + word
            if fits(next) || current.isEmpty { current = next } else { out.append(current); current = String(word) }
        }
        if !current.isEmpty { out.append(current) }
        return out
    }
}
