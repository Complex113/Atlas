//
//  AtlasToast.swift
//  Atlas - the island toast, drawn natively with the system glass material.
//
//  Same pattern as the bar and the island: the page keeps #island-toast and every behaviour
//  that shows it, the shell hides it visually and mirrors its state, and a tap goes back
//  through the page's own action button. Geometry is the web toast's: a centred capsule at
//  top = max(safeTop, 14) + 8, 14pt side inset, max width 440, 4pt/6pt/4pt/14pt padding, and
//  the over-modal variant drops to bottom = max(safeBottom, 14) + 92.
//

import SwiftUI
import UIKit
import WebKit

enum AtlasToastBridge {
    static let handlerName = "atlasToast"

    static let shimScript = """
    (function () {
      if (window.__atlasNativeToast) { return; }
      window.__atlasNativeToast = true;

      function paintStyle() {
        if (document.getElementById('atlas-native-toast-style')) { return; }
        var s = document.createElement('style');
        s.id = 'atlas-native-toast-style';
        s.appendChild(document.createTextNode('#island-toast{visibility:hidden !important}'));
        (document.head || document.documentElement).appendChild(s);
      }
      paintStyle();
      document.addEventListener('DOMContentLoaded', paintStyle);

      var last = '';

      function read() {
        var wrap = document.getElementById('island-toast');
        if (!wrap) { return null; }
        var txt = document.getElementById('island-toast-text');
        var act = document.getElementById('island-toast-action');
        var visible = wrap.classList.contains('is-visible');
        var action = '';
        if (act && !act.classList.contains('hidden')) { action = (act.textContent || '').trim(); }
        return {
          visible: visible,
          text: txt ? (txt.textContent || '') : '',
          action: action,
          overModal: wrap.classList.contains('over-modal')
        };
      }

      function publish(force) {
        var state = read();
        if (!state) { return; }
        var sig = JSON.stringify(state);
        if (!force && sig === last) { return; }
        last = sig;
        try { window.webkit.messageHandlers.atlasToast.postMessage(state); } catch (e) {}
      }

      var pending = 0;
      function schedule() {
        if (pending) { return; }
        pending = window.setTimeout(function () { pending = 0; publish(false); }, 60);
      }

      function watch() {
        var wrap = document.getElementById('island-toast');
        if (!wrap) { window.setTimeout(watch, 250); return; }
        var mo = new MutationObserver(schedule);
        mo.observe(wrap, { attributes: true, subtree: true, childList: true, characterData: true, attributeFilter: ['class', 'hidden'] });
        publish(true);
      }

      window.__atlasToastAct = function () {
        var act = document.getElementById('island-toast-action');
        if (act) { act.click(); }
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', watch);
      } else {
        watch();
      }
    })();
    """
}

final class AtlasToastModel: ObservableObject {
    @Published var visible = false
    @Published var text = ""
    @Published var action = ""
    @Published var overModal = false
    @Published var safeTop: CGFloat = 59
    @Published var safeBottom: CGFloat = 34
    @Published var accent: Color = Color(.sRGB, red: 110.0 / 255.0, green: 231.0 / 255.0, blue: 183.0 / 255.0, opacity: 1)

    func apply(_ dict: [String: Any]) {
        let nextVisible = (dict["visible"] as? Bool) ?? false
        let nextText = (dict["text"] as? String) ?? ""
        let nextAction = (dict["action"] as? String) ?? ""
        let nextOver = (dict["overModal"] as? Bool) ?? false
        if visible != nextVisible { visible = nextVisible }
        if text != nextText { text = nextText }
        if action != nextAction { action = nextAction }
        if overModal != nextOver { overModal = nextOver }
    }
}

struct AtlasToastView: View {
    @ObservedObject var model: AtlasToastModel
    var onAction: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var motion: Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .spring(response: 0.32, dampingFraction: 0.86)
    }

    var body: some View {
        GeometryReader { _ in
            VStack(spacing: 0) {
                if !model.overModal { Spacer().frame(height: 0) }
                if model.overModal { Spacer(minLength: 0) }
                capsule
                    .frame(maxWidth: 440)
                    .padding(.horizontal, 14)
                    .padding(.top, model.overModal ? 0 : max(model.safeTop, 14) + 8)
                    .padding(.bottom, model.overModal ? max(model.safeBottom, 14) + 92 : 0)
                if !model.overModal { Spacer(minLength: 0) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .ignoresSafeArea()
        .opacity(model.visible ? 1 : 0)
        .offset(y: model.visible ? 0 : (model.overModal ? 14 : -14))
        .allowsHitTesting(model.visible)
        .animation(motion, value: model.visible)
    }

    private var capsule: some View {
        HStack(spacing: 8) {
            Text(model.text)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.white)
                .lineLimit(2)
                .frame(maxWidth: .infinity, alignment: .leading)
            if !model.action.isEmpty {
                Button(action: onAction) {
                    Text(model.action)
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12)
                        .frame(height: 44)
                        .background(Capsule().fill(Color.white.opacity(0.12)))
                        .overlay(Capsule().strokeBorder(Color.white.opacity(0.18), lineWidth: 0.5))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.leading, 14)
        .padding(.trailing, 6)
        .padding(.vertical, 4)
        .frame(minHeight: 52)
        .glassToast()
    }
}

private extension View {
    @ViewBuilder
    func glassToast() -> some View {
        if #available(iOS 26.0, *) {
            self.glassEffect(.regular, in: .capsule)
        } else {
            self
                .background(Capsule(style: .continuous).fill(.ultraThinMaterial))
                .overlay(Capsule(style: .continuous).strokeBorder(Color.white.opacity(0.34), lineWidth: 0.5))
                .shadow(color: Color.black.opacity(0.45), radius: 14, x: 0, y: 8)
        }
    }
}

final class AtlasToastHostingController: UIHostingController<AtlasToastView> {
    let model: AtlasToastModel

    init(model: AtlasToastModel, onAction: @escaping () -> Void) {
        self.model = model
        super.init(rootView: AtlasToastView(model: model, onAction: onAction))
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
        let top = view.safeAreaInsets.top
        let bottom = view.safeAreaInsets.bottom
        if abs(top - model.safeTop) > 0.5 { model.safeTop = top }
        if abs(bottom - model.safeBottom) > 0.5 { model.safeBottom = bottom }
    }
}

private var atlasToastHostKey: UInt8 = 0

extension CoachBridgeViewController {

    var atlasToastHost: AtlasToastHostingController? {
        get { objc_getAssociatedObject(self, &atlasToastHostKey) as? AtlasToastHostingController }
        set { objc_setAssociatedObject(self, &atlasToastHostKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
    }

    func installAtlasNativeToast() {
        if let existing = atlasToastHost {
            view.bringSubviewToFront(existing.view)
            return
        }
        let model = AtlasToastModel()
        let host = AtlasToastHostingController(model: model) { [weak self] in
            self?.webView?.evaluateJavaScript("window.__atlasToastAct && window.__atlasToastAct();", completionHandler: nil)
        }
        let container = AtlasPassthroughView()
        container.backgroundColor = .clear
        container.translatesAutoresizingMaskIntoConstraints = false
        container.isPointInteractive = { [weak model] point in
            guard let model, model.visible else { return false }
            let width = min(440, container.bounds.width - 28)
            let rect: CGRect
            if model.overModal {
                rect = CGRect(x: (container.bounds.width - width) / 2,
                              y: container.bounds.height - (max(model.safeBottom, 14) + 92) - 52,
                              width: width,
                              height: 52)
            } else {
                rect = CGRect(x: (container.bounds.width - width) / 2,
                              y: max(model.safeTop, 14) + 8,
                              width: width,
                              height: 52)
            }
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
        atlasToastHost = host
    }

    func applyAtlasToastState(_ body: Any) {
        guard let host = atlasToastHost, let dict = body as? [String: Any] else { return }
        host.model.apply(dict)
    }
}
