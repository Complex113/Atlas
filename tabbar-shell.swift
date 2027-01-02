//
//  tabbar-shell.swift
//  Atlas - native bar glue: the page shim, the state handler, the hosting view.
//
//  Appended to CapacitorView.swift after coach-shell.swift and passthrough.swift
//  (and after tabbar.swift) by .github/workflows/ios.yml. coach-shell.swift carries
//  four small marked patches: handler registration, shim user script, message
//  routing, plus installAtlasNativeTabBar() in viewDidAppear.
//
//  Two variants, chosen once at install: the native TabView by default, the
//  custom glass bar with the -AtlasTabBarCustom launch argument (see tabbar.swift).
//
//  Direction of control:
//    page -> native : a MutationObserver in the shim posts {tabs, hidden, accent}
//                     to the "atlasShell" message handler whenever the bar's state changes.
//    native -> page : a tap runs window.__atlasTabSelect(id), which clicks the page's own
//                     tab button. switchTab() lives inside app.js's IIFE and is not
//                     reachable from outside, so clicking its button is the only way in -
//                     and it keeps every behaviour already in switchTab (feature-flag
//                     fallback, sub-screen reset, coach close, haptics, scroll to top).
//

import SwiftUI
import UIKit
import WebKit

// MARK: - Bridge

enum AtlasTabBarBridge {
    static let handlerName = "atlasShell"
    static let selectFunction = "__atlasTabSelect"

    /// Injected at document start, before the page paints, so the web bar never flashes.
    static let shimScript = """
    (function () {
      if (window.__atlasNativeTabBar) { return; }
      window.__atlasNativeTabBar = true;

      function paintStyle() {
        if (document.getElementById('atlas-native-tabbar-style')) { return; }
        var s = document.createElement('style');
        s.id = 'atlas-native-tabbar-style';
        s.appendChild(document.createTextNode('#bottom-bar{display:none !important}'));
        (document.head || document.documentElement).appendChild(s);
      }
      paintStyle();
      document.addEventListener('DOMContentLoaded', paintStyle);

      var lastSignature = '';
      var pending = 0;

      function readState() {
        var bar = document.getElementById('bottom-bar');
        if (!bar) { return null; }
        var tabs = [];
        var btns = bar.querySelectorAll('.nav-tab-btn');
        for (var i = 0; i < btns.length; i++) {
          var b = btns[i];
          var id = b.id === 'nav-coach-btn' ? 'coach' : (b.getAttribute('data-tab') || '');
          if (!id) { continue; }
          var cs = window.getComputedStyle(b);
          tabs.push({
            id: id,
            visible: !b.hidden && cs.display !== 'none' && cs.visibility !== 'hidden',
            active: b.classList.contains('is-active'),
            unread: b.classList.contains('has-unread')
          });
        }
        var html = document.documentElement;
        var drawer = document.getElementById('coach-drawer');
        var hidden = html.classList.contains('first-run-pending')
          || html.classList.contains('is-overlay-locked')
          || !!(drawer && drawer.classList.contains('is-open'));
        var accent = window.getComputedStyle(html).getPropertyValue('--accent-rgb') || '';
        return { tabs: tabs, hidden: hidden, accent: accent.split(' ').join('') };
      }

      function publish(force) {
        var state = readState();
        if (!state) { return; }
        var signature = JSON.stringify(state);
        if (!force && signature === lastSignature) { return; }
        lastSignature = signature;
        try { window.webkit.messageHandlers.atlasShell.postMessage(state); } catch (e) {}
      }

      function schedule() {
        if (pending) { return; }
        pending = window.setTimeout(function () { pending = 0; publish(false); }, 60);
      }

      function watch() {
        var bar = document.getElementById('bottom-bar');
        if (!bar) { window.setTimeout(watch, 250); return; }
        var mo = new MutationObserver(schedule);
        mo.observe(bar, { attributes: true, subtree: true, attributeFilter: ['class', 'style', 'hidden'] });
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        if (document.body) { mo.observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
        var drawer = document.getElementById('coach-drawer');
        if (drawer) { mo.observe(drawer, { attributes: true, attributeFilter: ['class'] }); }
        window.addEventListener('resize', schedule);
        publish(true);
      }

      window.__atlasShotClick = function (selector) {
        var el = document.querySelector(selector);
        if (el) { el.click(); }
      };

      window.__atlasTabSelect = function (id) {
        var bar = document.getElementById('bottom-bar');
        if (!bar) { return; }
        var btn = id === 'coach' ? document.getElementById('nav-coach-btn')
                                 : bar.querySelector('[data-tab="' + id + '"]');
        if (btn) { btn.click(); }
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', watch);
      } else {
        watch();
      }
    })();
    """
}

// MARK: - Hosting

final class AtlasTabBarHostingController: UIHostingController<AtlasTabBarRootView> {
    let model: AtlasTabBarModel

    init(model: AtlasTabBarModel, onSelect: @escaping (String) -> Void) {
        self.model = model
        super.init(rootView: AtlasTabBarRootView(model: model, onSelect: onSelect))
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

private var atlasTabBarHostKey: UInt8 = 0
private var atlasTabBarContainerKey: UInt8 = 0

extension CoachBridgeViewController {

    var atlasTabBarHost: AtlasTabBarHostingController? {
        get { objc_getAssociatedObject(self, &atlasTabBarHostKey) as? AtlasTabBarHostingController }
        set { objc_setAssociatedObject(self, &atlasTabBarHostKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
    }

    var atlasTabBarContainer: AtlasPassthroughView? {
        get { objc_getAssociatedObject(self, &atlasTabBarContainerKey) as? AtlasPassthroughView }
        set { objc_setAssociatedObject(self, &atlasTabBarContainerKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
    }

    /// Builds the bar over the web view. Idempotent: safe to call on every appearance.
    func installAtlasNativeTabBar() {
        if let existing = atlasTabBarHost {
            view.bringSubviewToFront(existing.view)
            return
        }
        // Variant is read once, here at install; switching needs a relaunch.
        let variant: AtlasTabBarVariant =
            ProcessInfo.processInfo.arguments.contains("-AtlasTabBarCustom") ? .customGlass : .nativeTabView
        let model = AtlasTabBarModel(variant: variant)
        let host = AtlasTabBarHostingController(model: model) { [weak self] id in
            self?.selectAtlasTab(id)
        }
        let container = AtlasPassthroughView()
        container.backgroundColor = .clear
        container.translatesAutoresizingMaskIntoConstraints = false
        // Only the bar takes touches; everything else falls through to the web view.
        container.isPointInteractive = { [weak model] point in
            guard let model, !model.hidden else { return false }
            let rect: CGRect
            switch model.variant {
            case .customGlass:
                let height: CGFloat = container.bounds.width <= 360 ? 60 : 64
                rect = container.atlasCapsuleRect(maxWidth: 516,
                                                  height: height,
                                                  sideInset: 12,
                                                  bottomOffset: max(model.safeBottom, 10) + 4)
            case .nativeTabView:
                // The system does not expose its floating bar's geometry, so this
                // rect is an estimate: a generous strip along the bottom edge.
                // Too small and bar taps fall through to the page; too large and
                // the strip swallows page touches near the bottom. Preview risk.
                rect = container.atlasCapsuleRect(maxWidth: .greatestFiniteMagnitude,
                                                  height: 84,
                                                  sideInset: 8,
                                                  bottomOffset: 0)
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
        atlasTabBarHost = host
        atlasTabBarContainer = container
        view.bringSubviewToFront(container)
        startAtlasTabShotHarnessIfRequested()
    }

    /// CI only. Launch with "-AtlasTabShot <train|cardio|coach|tools|settings|mid>" and the bar
    /// selects that tab once the page has published its state, so the workflow can photograph
    /// each one without a Mac. Absent the argument this does nothing.
    private func startAtlasTabShotHarnessIfRequested() {
        let args = ProcessInfo.processInfo.arguments
        guard let index = args.firstIndex(of: "-AtlasTabShot"), index + 1 < args.count else { return }
        let wanted = args[index + 1]
        let started = Date()
        Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] timer in
            guard let self else { timer.invalidate(); return }
            let elapsed = Date().timeIntervalSince(started)
            let ready = self.atlasTabBarHost?.model.hidden == false
            if ready && elapsed >= 6.0 {
                timer.invalidate()
                if wanted == "bright" {
                    // Scroll the deck so bright card content sits under the bar: that is the only
                    // way to see the material refract anything on a page this dark.
                    self.webView?.evaluateJavaScript("window.scrollTo(0, 560);", completionHandler: nil)
                } else {
                    self.selectAtlasTab(wanted == "mid" ? "tools" : wanted)
                }
            } else if elapsed > 14.0 {
                timer.invalidate()
            }
        }
    }

    /// Native tap -> the page's own tab button.
    func selectAtlasTab(_ id: String) {
        let clean = id.replacingOccurrences(of: "'", with: "")
        let call = AtlasTabBarBridge.selectFunction
        let js = "window.\(call) && window.\(call)('\(clean)');"
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    /// CI only. A fresh simulator install opens on the welcome screen, where the page hides its
    /// own bar and the shim therefore hides the native one, so there is nothing to photograph.
    /// This runs on the page's first state report - by then the document is the app's own, so
    /// localStorage belongs to the right origin - seeds the saved state and reloads once.
    private func seedAtlasShotStateIfNeeded() {
        guard ProcessInfo.processInfo.arguments.contains("-AtlasTabShot") else { return }
        let seed = """
        try {
          if (!localStorage.getItem('__atlasShotSeeded')) {
            var k = 'ppl_ab_recomp_state_v8';
            var s = JSON.parse(localStorage.getItem(k) || '{}');
            s.onboardingSeen = true;
            s.history = s.history || [];
            s.activeWorkoutId = s.activeWorkoutId || 'pushA';
            localStorage.setItem(k, JSON.stringify(s));
            localStorage.setItem('__atlasShotSeeded', '1');
            location.reload();
          }
        } catch (e) {}
        """
        webView?.evaluateJavaScript(seed, completionHandler: nil)
    }

    /// Page state -> the bar.
    func applyAtlasShellState(_ body: Any) {
        seedAtlasShotStateIfNeeded()
        guard let host = atlasTabBarHost, let dict = body as? [String: Any] else { return }
        let model = host.model

        if let rows = dict["tabs"] as? [[String: Any]] {
            var state: [String: (visible: Bool, active: Bool, unread: Bool, count: Int)] = [:]
            for row in rows {
                guard let id = row["id"] as? String else { continue }
                state[id] = ((row["visible"] as? Bool) ?? true,
                             (row["active"] as? Bool) ?? false,
                             (row["unread"] as? Bool) ?? false,
                             (row["unreadCount"] as? NSNumber)?.intValue ?? 0)
            }
            var items = AtlasTabBarItem.standard
            for index in items.indices {
                let entry = state[items[index].id]
                items[index].visible = entry?.visible ?? false
                items[index].active = entry?.active ?? false
                items[index].unread = entry?.unread ?? false
                items[index].unreadCount = entry?.count ?? 0
            }
            if items != model.items { model.items = items }
        }

        let hidden = (dict["hidden"] as? Bool) ?? false
        if hidden != model.hidden { model.hidden = hidden }

        if let accent = dict["accent"] as? String, !accent.isEmpty { model.applyAccent(accent) }
    }
}
