import UIKit

/// Draws a GrayFrame with UIKit/CoreGraphics: top-left origin, black = see-through, white = brightest.
/// The G1 shows 16 levels, so `level` is 0…1 and text is drawn without hinting tricks.
final class Canvas {
    let width: Int, height: Int
    private let ctx: CGContext

    init(width: Int, height: Int) {
        self.width = width
        self.height = height
        ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
        ctx.translateBy(x: 0, y: CGFloat(height))
        ctx.scaleBy(x: 1, y: -1)
        ctx.setFillColor(gray: 0, alpha: 1)
        ctx.fill(bounds)
    }

    var bounds: CGRect { CGRect(x: 0, y: 0, width: width, height: height) }

    static func mono(_ size: CGFloat, _ weight: UIFont.Weight = .regular) -> UIFont {
        .monospacedSystemFont(ofSize: size, weight: weight)
    }

    /// One line of text; returns its size.
    @discardableResult
    func text(_ s: String, x: CGFloat, y: CGFloat, font: UIFont = Canvas.mono(14), level: CGFloat = 1,
              align: NSTextAlignment = .left, width: CGFloat? = nil) -> CGSize {
        UIGraphicsPushContext(ctx)
        defer { UIGraphicsPopContext() }
        let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor(white: level, alpha: 1)]
        let size = (s as NSString).size(withAttributes: attrs)
        var origin = CGPoint(x: x, y: y)
        if let width, align == .center { origin.x = x + (width - size.width) / 2 }
        if let width, align == .right { origin.x = x + width - size.width }
        (s as NSString).draw(at: origin, withAttributes: attrs)
        return size
    }

    /// Wrapped text in a box; returns the height used.
    @discardableResult
    func paragraph(_ s: String, in box: CGRect, font: UIFont = Canvas.mono(14), level: CGFloat = 1) -> CGFloat {
        UIGraphicsPushContext(ctx)
        defer { UIGraphicsPopContext() }
        let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor(white: level, alpha: 1)]
        let r = (s as NSString).boundingRect(with: box.size, options: [.usesLineFragmentOrigin], attributes: attrs, context: nil)
        (s as NSString).draw(with: box, options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], attributes: attrs, context: nil)
        return min(r.height, box.height)
    }

    func fill(_ r: CGRect, level: CGFloat = 1) {
        ctx.setFillColor(gray: level, alpha: 1)
        ctx.fill(r)
    }

    func stroke(_ r: CGRect, level: CGFloat = 1, width: CGFloat = 1) {
        ctx.setStrokeColor(gray: level, alpha: 1)
        ctx.setLineWidth(width)
        ctx.stroke(r.insetBy(dx: width / 2, dy: width / 2))
    }

    func line(_ a: CGPoint, _ b: CGPoint, level: CGFloat = 1, width: CGFloat = 1) {
        ctx.setStrokeColor(gray: level, alpha: 1)
        ctx.setLineWidth(width)
        ctx.strokeLineSegments(between: [a, b])
    }

    /// An image, aspect-fit into `box` (default: the whole canvas).
    func image(_ image: CGImage, in box: CGRect? = nil) {
        let box = box ?? bounds
        let scale = min(box.width / CGFloat(image.width), box.height / CGFloat(image.height), 1)
        let w = CGFloat(image.width) * scale, h = CGFloat(image.height) * scale
        let r = CGRect(x: box.midX - w / 2, y: box.midY - h / 2, width: w, height: h)
        ctx.saveGState()
        ctx.translateBy(x: 0, y: r.maxY + r.minY)  // CGImage draws bottom-up
        ctx.scaleBy(x: 1, y: -1)
        ctx.interpolationQuality = .high
        ctx.draw(image, in: r)
        ctx.restoreGState()
    }

    /// The source's banner: `TITLE // SUBTITLE` on a rule, as in the demo's title cards.
    func header(_ title: String, right: String = "") {
        text(title, x: 4, y: 2, font: Canvas.mono(13, .bold))
        if !right.isEmpty { text(right, x: 0, y: 2, font: Canvas.mono(13), level: 0.7, align: .right, width: CGFloat(width) - 4) }
        line(CGPoint(x: 0, y: 22), CGPoint(x: width, y: 22), level: 0.6)
    }

    /// An alert over whatever shows: a framed box at the top, up to two lines.
    func banner(_ s: String) {
        let box = CGRect(x: 8, y: 6, width: CGFloat(width) - 16, height: 60)
        fill(box, level: 0)
        stroke(box, width: 2)
        paragraph(s, in: box.insetBy(dx: 12, dy: 9), font: Canvas.mono(15, .bold))
    }

    /// A full-screen title card.
    func titleCard(_ title: String, subtitle: String = "") {
        let box = CGRect(x: 20, y: CGFloat(height) / 2 - 40, width: CGFloat(width) - 40, height: 80)
        stroke(box, width: 2)
        text("\(title)", x: box.minX, y: box.minY + 14, font: Canvas.mono(24, .bold), align: .center, width: box.width)
        if !subtitle.isEmpty {
            text(subtitle, x: box.minX, y: box.minY + 50, font: Canvas.mono(12), level: 0.7, align: .center, width: box.width)
        }
    }

    func frame(dither: Bool = false) -> GrayFrame {
        var px = [UInt8](repeating: 0, count: width * height)
        let src = ctx.data!.assumingMemoryBound(to: UInt8.self), stride = ctx.bytesPerRow
        px.withUnsafeMutableBufferPointer { dst in
            for y in 0..<height { (dst.baseAddress! + y * width).update(from: src + y * stride, count: width) }
        }
        return GrayFrame(width: width, height: height, pixels: px, dither: dither)
    }
}
