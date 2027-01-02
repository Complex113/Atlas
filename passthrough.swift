//
//  AtlasPassthroughView.swift
//  Atlas - the touch rule for every native overlay.
//
//  Each native surface (bar, island, toast) is hosted in one of these instead of being added
//  straight to the web view's controller. The container answers hitTest only for points inside
//  the surface it carries, and returns nil everywhere else, so the web view keeps every touch
//  that is not on the glass. This is the whole reason the overlays cannot swallow taps.
//

import UIKit

final class AtlasPassthroughView: UIView {
    /// Returns true only where the surface wants touches. Everything else passes through.
    var isPointInteractive: ((CGPoint) -> Bool)?

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard let test = isPointInteractive, test(point) else { return nil }
        return super.hitTest(point, with: event)
    }
}

extension UIView {
    /// The rect a bottom-anchored capsule occupies inside a full-screen container.
    func atlasCapsuleRect(maxWidth: CGFloat,
                          height: CGFloat,
                          sideInset: CGFloat,
                          bottomOffset: CGFloat) -> CGRect {
        let width = min(maxWidth, bounds.width - sideInset * 2)
        let y = bounds.height - bottomOffset - height
        return CGRect(x: (bounds.width - width) / 2, y: y, width: width, height: height)
    }
}
