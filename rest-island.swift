//
//  AtlasRestIsland.swift
//  Atlas - the rest timer island, drawn natively with the system glass material.
//
//  Geometry is the web island's (#rest-dock in app.css): 64pt tall, side inset 14,
//  bottom edge max(safeBottom, 10) + 76, capsule, 10pt inner padding; a 44pt ring button with
//  a 3.2pt accent ring and the pause bars or play triangle inside it, the clock at 19pt/800,
//  the set counter at 10.5pt/800 beside it, the exercise name at 9.5pt on two lines, then
//  -15s and +15s at 48x44, the minimise button and the close button at 44x44.
//
//  The page keeps its own island, hidden only inside the native shell, so every behaviour
//  stays where it already is: this view posts taps back through the page's own buttons
//  (rest-pause, rest-adj, rest-collapse, close-overlay) and draws whatever state the page
//  reports. No timer math is duplicated here, so pause, +-15s and the auto-end cannot drift.
//

import SwiftUI
import UIKit
import WebKit

// MARK: - Bridge

enum AtlasRestIslandBridge {
    static let handlerName = "atlasRestIsland"

    /// Runs after the tab bar shim. Hides the page's island visually (keeping its box so the
    /// page's own clearance maths still measures it) and posts its state to the shell.
    static let shimScript = """
    (function () {
      if (window.__atlasNativeRestIsland) { return; }
      window.__atlasNativeRestIsland = true;

      function paintStyle() {
        if (document.getElementById('atlas-native-rest-style')) { return; }
        var s = document.createElement('style');
        s.id = 'atlas-native-rest-style';
        s.appendChild(document.createTextNode('#rest-dock{visibility:hidden !important}'));
        (document.head || document.documentElement).appendChild(s);
      }
      paintStyle();
      document.addEventListener('DOMContentLoaded', paintStyle);

      var last = '';

      function read() {
        var dock = document.getElementById('rest-dock');
        if (!dock) { return null; }
        var hidden = dock.classList.contains('is-hidden-dock') || !dock.innerHTML;
        var clock = document.getElementById('rest-clock-txt');
        var sub = dock.querySelector('.rest-sub-lbl');
        var tag = dock.querySelector('.rest-set-tag');
        var ringBtn = dock.querySelector('[data-action="rest-pause"]');
        var prog = document.getElementById('rest-ring-prog');
        var ratio = 0;
        if (prog) {
          var dash = parseFloat(prog.getAttribute('stroke-dasharray') || '0');
          var off = parseFloat(prog.getAttribute('stroke-dashoffset') || '0');
          if (dash > 0) { ratio = Math.max(0, Math.min(1, 1 - off / dash)); }
        }
        var paused = false;
        if (ringBtn) { paused = (ringBtn.getAttribute('aria-label') || '').indexOf('Resume') === 0; }
        var compact = dock.classList.contains('is-compact');
        return {
          visible: !hidden,
          paused: paused,
          compact: compact,
          clock: clock ? clock.textContent : '',
          name: sub ? sub.textContent : '',
          set: tag ? tag.textContent : '',
          ratio: ratio
        };
      }

      function publish(force) {
        var state = read();
        if (!state) { return; }
        var sig = JSON.stringify(state);
        if (!force && sig === last) { return; }
        last = sig;
        try { window.webkit.messageHandlers.atlasRestIsland.postMessage(state); } catch (e) {}
      }

      var pending = 0;
      function schedule() {
        if (pending) { return; }
        pending = window.setTimeout(function () { pending = 0; publish(false); }, 120);
      }

      function watch() {
        var dock = document.getElementById('rest-dock');
        if (!dock) { window.setTimeout(watch, 250); return; }
        var mo = new MutationObserver(schedule);
        mo.observe(dock, { attributes: true, subtree: true, childList: true, characterData: true, attributeFilter: ['class', 'style', 'aria-label', 'stroke-dashoffset', 'stroke-dasharray'] });
        publish(true);
      }

      window.__atlasRestAct = function (selector) {
        var dock = document.getElementById('rest-dock');
        if (!dock) { return; }
        var el = dock.querySelector(selector);
        if (el) { el.click(); }
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', watch);
      } else {
        watch();
      }
    })();
    """
}

// MARK: - Model

final class AtlasRestIslandModel: ObservableObject {
    @Published var visible = false
    @Published var paused = false
    @Published var compact = false
    @Published var clock = ""
    @Published var name = ""
    @Published var setLabel = ""
    @Published var ratio: Double = 0
    @Published var accent: Color = Color(.sRGB, red: 110.0 / 255.0, green: 231.0 / 255.0, blue: 183.0 / 255.0, opacity: 1)
    @Published var safeBottom: CGFloat = 34

    func apply(_ dict: [String: Any]) {
        let nextVisible = (dict["visible"] as? Bool) ?? false
        let nextPaused = (dict["paused"] as? Bool) ?? false
        let nextCompact = (dict["compact"] as? Bool) ?? false
        let nextClock = (dict["clock"] as? String) ?? ""
        let nextName = (dict["name"] as? String) ?? ""
        let nextSet = (dict["set"] as? String) ?? ""
        let nextRatio = (dict["ratio"] as? NSNumber)?.doubleValue ?? 0
        if visible != nextVisible { visible = nextVisible }
        if paused != nextPaused { paused = nextPaused }
        if compact != nextCompact { compact = nextCompact }
        if clock != nextClock { clock = nextClock }
        if name != nextName { name = nextName }
        if setLabel != nextSet { setLabel = nextSet }
        if abs(ratio - nextRatio) > 0.001 { ratio = nextRatio }
    }
}

// MARK: - View

struct AtlasRestIslandView: View {
    @ObservedObject var model: AtlasRestIslandModel
    var onPause: () -> Void
    var onAdjust: (Int) -> Void
    var onCollapse: () -> Void
    var onClose: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var motion: Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .spring(response: 0.34, dampingFraction: 0.86)
    }

    var body: some View {
        GeometryReader { proxy in
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                island(width: proxy.size.width)
                    .frame(maxWidth: 512)
                    .padding(.horizontal, 14)
                    .padding(.bottom, max(model.safeBottom, 10) + 76)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .ignoresSafeArea()
        .opacity(model.visible ? 1 : 0)
        .offset(y: model.visible ? 0 : 12)
        .allowsHitTesting(model.visible)
        .animation(motion, value: model.visible)
        .animation(motion, value: model.compact)
    }

    @ViewBuilder
    private func island(width: CGFloat) -> some View {
        if model.compact {
            compactBar
        } else {
            expandedBar
        }
    }

    // MARK: Expanded

    private var expandedBar: some View {
        HStack(spacing: 8) {
            ringButton
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Text(model.clock)
                        .font(.system(size: 19, weight: .heavy))
                        .monospacedDigit()
                        .foregroundStyle(.white)
                    if !model.setLabel.isEmpty {
                        Text(model.setLabel)
                            .font(.system(size: 10.5, weight: .heavy))
                            .foregroundStyle(Color.white.opacity(0.62))
                    }
                }
                if !model.name.isEmpty {
                    Text(model.name)
                        .font(.system(size: 9.5, weight: .medium))
                        .foregroundStyle(Color.white.opacity(0.72))
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Spacer(minLength: 0)
            adjButton("-15s", seconds: -15)
            adjButton("+15s", seconds: 15)
            roundButton(accessibility: "Minimise the rest timer", glyph: "arrow.down.left", action: onCollapse)
            roundButton(accessibility: "Stop and close the rest timer", glyph: "xmark", action: onClose)
        }
        .padding(.horizontal, 10)
        .frame(height: 64)
        .glassPlate()
    }

    private var ringButton: some View {
        Button(action: onPause) {
            ZStack {
                Circle()
                    .stroke(Color.white.opacity(0.12), lineWidth: 3.2)
                Circle()
                    .trim(from: 0, to: max(0.001, model.ratio))
                    .stroke(model.accent, style: StrokeStyle(lineWidth: 3.2, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                if model.paused {
                    PlayGlyph()
                        .fill(.white)
                } else {
                    HStack(spacing: 4.4) {
                        RoundedRectangle(cornerRadius: 1.4).frame(width: 4.4, height: 14)
                        RoundedRectangle(cornerRadius: 1.4).frame(width: 4.4, height: 14)
                    }
                    .foregroundStyle(.white)
                }
            }
            .frame(width: 34, height: 34)
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(model.paused ? "Resume rest" : "Pause rest")
    }

    private func adjButton(_ title: String, seconds: Int) -> some View {
        Button { onAdjust(seconds) } label: {
            Text(title)
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 48, height: 44)
                .background(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(Color.white.opacity(0.10))
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.16), lineWidth: 0.5)
                )
        }
        .buttonStyle(.plain)
    }

    private func roundButton(accessibility: String, glyph: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: glyph)
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .background(Circle().fill(Color.white.opacity(0.10)))
                .overlay(Circle().strokeBorder(Color.white.opacity(0.16), lineWidth: 0.5))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(accessibility)
    }

    // MARK: Compact

    private var compactBar: some View {
        Button(action: onCollapse) {
            HStack(spacing: 7) {
                Circle()
                    .fill(model.accent)
                    .frame(width: 8, height: 8)
                Text(model.clock)
                    .font(.system(size: 13, weight: .heavy))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                Text(model.paused ? "PAUSED" : "REST")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(model.accent)
            }
            .padding(.horizontal, 12)
            .frame(height: 44)
            .glassPlate()
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Rest timer, \(model.clock)")
    }
}

// MARK: - Shapes and glass

private struct PlayGlyph: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        let w = rect.width, h = rect.height
        p.move(to: CGPoint(x: rect.minX + w * 0.08, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
        p.addLine(to: CGPoint(x: rect.minX + w * 0.08, y: rect.maxY))
        p.closeSubpath()
        return p
    }
}

private extension View {
    /// The system glass material where the SDK has it, the same frosted fallback the bar uses
    /// below iOS 26.
    @ViewBuilder
    func glassPlate() -> some View {
        if #available(iOS 26.0, *) {
            self.glassEffect(.regular, in: .capsule)
        } else {
            self
                .background(Capsule(style: .continuous).fill(.ultraThinMaterial))
                .overlay(Capsule(style: .continuous).strokeBorder(Color.white.opacity(0.34), lineWidth: 0.5))
                .shadow(color: Color.black.opacity(0.45), radius: 16, x: 0, y: 10)
        }
    }
}

// MARK: - Hosting

final class AtlasRestIslandHostingController: UIHostingController<AtlasRestIslandView> {
    let model: AtlasRestIslandModel

    init(model: AtlasRestIslandModel,
         onPause: @escaping () -> Void,
         onAdjust: @escaping (Int) -> Void,
         onCollapse: @escaping () -> Void,
         onClose: @escaping () -> Void) {
        self.model = model
        super.init(rootView: AtlasRestIslandView(model: model, onPause: onPause, onAdjust: onAdjust, onCollapse: onCollapse, onClose: onClose))
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used by Atlas") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.isOpaque = false
        view.isUserInteractionEnabled = true
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        let bottom = view.safeAreaInsets.bottom
        if abs(bottom - model.safeBottom) > 0.5 { model.safeBottom = bottom }
    }
}

// MARK: - Shell

private var atlasRestIslandHostKey: UInt8 = 0

extension CoachBridgeViewController {

    var atlasRestIslandHost: AtlasRestIslandHostingController? {
        get { objc_getAssociatedObject(self, &atlasRestIslandHostKey) as? AtlasRestIslandHostingController }
        set { objc_setAssociatedObject(self, &atlasRestIslandHostKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
    }

    /// CI only, same rule as the bar: "-AtlasTabShot rest|restpaused|restmin" starts a rest from
    /// the page's own quick-rest button and then optionally pauses or minimises it, so the
    /// workflow can photograph the island without a Mac.
    func startAtlasRestShotHarnessIfRequested() {
        let args = ProcessInfo.processInfo.arguments
        guard let index = args.firstIndex(of: "-AtlasTabShot"), index + 1 < args.count else { return }
        let wanted = args[index + 1]
        guard wanted.hasPrefix("rest") else { return }
        let started = Date()
        Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] timer in
            guard let self else { timer.invalidate(); return }
            let elapsed = Date().timeIntervalSince(started)
            if elapsed < 6.0 { return }
            timer.invalidate()
            self.restAct("[data-action=\"quick-rest\"]")
            guard wanted != "rest" else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
                if wanted == "restpaused" { self.restAct("[data-action=\"rest-pause\"]") }
                if wanted == "restmin" { self.restAct("[data-action=\"rest-collapse\"]") }
            }
        }
    }

    func installAtlasNativeRestIsland() {
        if let existing = atlasRestIslandHost {
            view.bringSubviewToFront(existing.view)
            return
        }
        let model = AtlasRestIslandModel()
        let host = AtlasRestIslandHostingController(
            model: model,
            onPause: { [weak self] in self?.restAct("[data-action=\"rest-pause\"]") },
            onAdjust: { [weak self] seconds in self?.restAct("[data-action=\"rest-adj\"][data-sec=\"\(seconds)\"]") },
            onCollapse: { [weak self] in self?.restAct("[data-action=\"rest-collapse\"]") },
            onClose: { [weak self] in self?.restAct("[data-action=\"close-overlay\"][data-close-kind=\"rest\"]") }
        )
        let container = AtlasPassthroughView()
        container.backgroundColor = .clear
        container.translatesAutoresizingMaskIntoConstraints = false
        container.isPointInteractive = { [weak model] point in
            guard let model, model.visible else { return false }
            let height: CGFloat = model.compact ? 44 : 64
            let rect = container.atlasCapsuleRect(maxWidth: 512,
                                                  height: height,
                                                  sideInset: 14,
                                                  bottomOffset: max(model.safeBottom, 10) + 76)
            return rect.insetBy(dx: -2, dy: -2).contains(point)
        }
        host.view.translatesAutoresizingMaskIntoConstraints = false
        addChild(host)
        view.addSubview(container)
        container.addSubview(host.view)
        NSLayoutConstraint.activate([
            container.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            container.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            container.topAnchor.constraint(equalTo: view.topAnchor),
            container.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            host.view.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            host.view.topAnchor.constraint(equalTo: container.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: container.bottomAnchor)
        ])
        host.didMove(toParent: self)
        atlasRestIslandHost = host
        startAtlasRestShotHarnessIfRequested()
    }

    /// Native tap -> the page's own island button, so every behaviour stays in one place.
    func restAct(_ selector: String) {
        let clean = selector.replacingOccurrences(of: "'", with: "")
        let js = "window.__atlasRestAct && window.__atlasRestAct('\(clean)');"
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    func applyAtlasRestIslandState(_ body: Any) {
        guard let host = atlasRestIslandHost, let dict = body as? [String: Any] else { return }
        host.model.apply(dict)
    }
}
