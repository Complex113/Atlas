
// MARK: - Atlas shell: Coach proxy, unified Web Coach bridge, alternate icons, haptics, themed rest alerts & Live Activity

import UIKit
import WebKit
import SwiftUI
import ActivityKit
import UserNotifications
import Capacitor

enum AtlasThemePalette {
    static let validIcons: Set<String> = [
        "AtlasCrystal", "AtlasEmerald", "AtlasCobalt", "AtlasAmethyst", "AtlasTitanium", "AtlasCrimson"
    ]

    static func uiColor(hex: String) -> UIColor {
        var cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.hasPrefix("#") { cleaned.removeFirst() }
        guard cleaned.count == 6, let rgb = UInt64(cleaned, radix: 16) else {
            return UIColor(red: 110.0 / 255.0, green: 231.0 / 255.0, blue: 183.0 / 255.0, alpha: 1.0)
        }
        let r = CGFloat((rgb >> 16) & 0xFF) / 255.0
        let g = CGFloat((rgb >> 8) & 0xFF) / 255.0
        let b = CGFloat(rgb & 0xFF) / 255.0
        return UIColor(red: r, green: g, blue: b, alpha: 1.0)
    }

    static func normalizedIconKey(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return validIcons.contains(trimmed) ? trimmed : "default"
    }
}

enum AtlasHaptics {
    static func fire(_ style: String) {
        DispatchQueue.main.async {
            switch style {
            case "light":
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
            case "heavy":
                UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            case "soft":
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            case "rigid":
                UIImpactFeedbackGenerator(style: .rigid).impactOccurred()
            case "selection":
                UISelectionFeedbackGenerator().selectionChanged()
            case "success":
                UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "warning":
                UINotificationFeedbackGenerator().notificationOccurred(.warning)
            case "error":
                UINotificationFeedbackGenerator().notificationOccurred(.error)
            default:
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            }
        }
    }
}

enum RestAlerts {
    static let identifier = "atlas.rest.end"

    private static func makeThemedAttachment(iconId: String, accentHex: String) -> UNNotificationAttachment? {
        let iconKey = AtlasThemePalette.normalizedIconKey(iconId)
        let accent = AtlasThemePalette.uiColor(hex: accentHex)
        let canvasSize = CGSize(width: 180, height: 180)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 2.0
        format.opaque = false

        let image = UIGraphicsImageRenderer(size: canvasSize, format: format).image { ctx in
            let rect = CGRect(origin: .zero, size: canvasSize)
            let corner: CGFloat = 42.0
            let clipPath = UIBezierPath(roundedRect: rect, cornerRadius: corner)
            clipPath.addClip()

            if let bundled = UIImage(named: "RestMark_\(iconKey)") ?? UIImage(named: "RestMark_default") {
                bundled.draw(in: rect)
                if iconKey == "default" {
                    // Subtle theme radial wash so Dynamic Split / OLED carries the active accent tint on Obsidian too
                    let cg = ctx.cgContext
                    let comps = accent.cgColor.components ?? [0.43, 0.91, 0.72, 1.0]
                    let r = comps.count >= 3 ? comps[0] : 0.43
                    let g = comps.count >= 3 ? comps[1] : 0.91
                    let b = comps.count >= 3 ? comps[2] : 0.72
                    let colors = [
                        UIColor(red: r, green: g, blue: b, alpha: 0.24).cgColor,
                        UIColor(red: r, green: g, blue: b, alpha: 0.0).cgColor
                    ] as CFArray
                    if let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0.0, 1.0]) {
                        cg.drawRadialGradient(
                            grad,
                            startCenter: CGPoint(x: 90, y: 74),
                            startRadius: 4,
                            endCenter: CGPoint(x: 90, y: 90),
                            endRadius: 92,
                            options: []
                        )
                    }
                }
            } else {
                UIColor(red: 0.04, green: 0.06, blue: 0.10, alpha: 1.0).setFill()
                UIRectFill(rect)

                let arc = UIBezierPath(
                    arcCenter: CGPoint(x: 90, y: 96),
                    radius: 51,
                    startAngle: CGFloat.pi * 0.95,
                    endAngle: CGFloat.pi * 0.05,
                    clockwise: true
                )
                arc.lineWidth = 10.5
                arc.lineCapStyle = .round
                accent.setStroke()
                arc.stroke()

                let aPath = UIBezierPath()
                aPath.move(to: CGPoint(x: 90, y: 55))
                aPath.addLine(to: CGPoint(x: 134, y: 140))
                aPath.addLine(to: CGPoint(x: 113.5, y: 140))
                aPath.addLine(to: CGPoint(x: 103.5, y: 119.5))
                aPath.addLine(to: CGPoint(x: 76.5, y: 119.5))
                aPath.addLine(to: CGPoint(x: 66.5, y: 140))
                aPath.addLine(to: CGPoint(x: 46, y: 140))
                aPath.close()

                let cutout = UIBezierPath()
                cutout.move(to: CGPoint(x: 90, y: 80))
                cutout.addLine(to: CGPoint(x: 81.5, y: 103.5))
                cutout.addLine(to: CGPoint(x: 98.5, y: 103.5))
                cutout.close()
                aPath.append(cutout)
                aPath.usesEvenOddFillRule = true

                UIColor.white.setFill()
                aPath.fill()
            }

            let borderRect = rect.insetBy(dx: 2.0, dy: 2.0)
            let borderPath = UIBezierPath(roundedRect: borderRect, cornerRadius: corner - 1.5)
            borderPath.lineWidth = 3.2
            accent.withAlphaComponent(0.78).setStroke()
            borderPath.stroke()
        }

        guard let pngData = image.pngData() else { return nil }
        let tempDir = FileManager.default.temporaryDirectory
        let fileURL = tempDir.appendingPathComponent("atlas-rest-\(UUID().uuidString).png")
        do {
            try pngData.write(to: fileURL, options: .atomic)
            return try UNNotificationAttachment(identifier: "atlas.rest.mark", url: fileURL, options: nil)
        } catch {
            try? FileManager.default.removeItem(at: fileURL)
            return nil
        }
    }

    static func schedule(at date: Date, exercise: String, iconId: String, accentHex: String) {
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            guard granted else { return }
            let content = UNMutableNotificationContent()
            content.title = "Rest done"
            content.body = exercise.isEmpty ? "Next set ready." : "\(exercise) - next set ready."
            content.sound = .default
            if let attachment = makeThemedAttachment(iconId: iconId, accentHex: accentHex) {
                content.attachments = [attachment]
            }
            let interval = max(1, date.timeIntervalSinceNow)
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
            center.add(UNNotificationRequest(identifier: identifier, content: content, trigger: trigger), withCompletionHandler: nil)
        }
    }

    static func cancel() {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [identifier])
    }
}

@available(iOS 16.2, *)
enum RestActivity {
    static func start(
        exercise: String,
        setLabel: String,
        endsAt: Date,
        workout: String,
        progress: String,
        iconId: String,
        accentHex: String
    ) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let cleanIcon = AtlasThemePalette.normalizedIconKey(iconId)
        let cleanHex = accentHex.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "#6ee7b7" : accentHex.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            for activity in Activity<RestAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            let attributes = RestAttributes(id: UUID().uuidString)
            let state = RestAttributes.ContentState(
                exercise: exercise,
                setLabel: setLabel,
                endsAt: endsAt,
                workout: workout,
                progress: progress,
                iconId: cleanIcon,
                accentHex: cleanHex
            )
            let content = ActivityContent(state: state, staleDate: endsAt)
            _ = try? Activity.request(attributes: attributes, content: content, pushType: nil)
        }
    }

    static func end() {
        Task {
            for activity in Activity<RestAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
    }
}

class CoachBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler, UNUserNotificationCenterDelegate {

    static let coachHost = "ppl-coach.ahmedkassab2009.workers.dev"
    static let allowedOrigin = "https://ppl-recomp.pages.dev"
    static let handlerName = "pplCoachProxy"
    static let restHandlerName = "atlasRest"
    static let coachHandlerName = "atlasCoach"
    static let iconHandlerName = "atlasIcon"
    static let hapticsHandlerName = "atlasHaptics"
    static var shellInstalled = false

    #if DEBUG
    static let selfTestHandlerName = "pplCoachSelfTest"
    #endif

    static func buildShimScript() -> String {
        let bundleVer = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? ""
        let verLiteral = jsString(bundleVer)
        return """
        (function () {
          if (window.__pplCoachProxyInstalled) { return; }
          window.__pplCoachProxyInstalled = true;
          window.__atlasNativeShell = true;
          window.__atlasAppVersion = \(verLiteral);
          var pending = {};
          var seq = 0;
          window.__pplCoachResolve = function (id, res) {
            var p = pending[id];
            if (!p) { return; }
            delete pending[id];
            if (p.timer) { clearTimeout(p.timer); }
            if (!res || res.error) {
              p.reject(new TypeError((res && res.error) || "coach_proxy_error"));
              return;
            }
            var status = (res.status && res.status >= 200 && res.status <= 599) ? res.status : 502;
            p.resolve(new Response(res.body || "", {
              status: status,
              headers: { "Content-Type": "application/json" }
            }));
          };
          var origFetch = window.fetch.bind(window);
          window.fetch = function (input, init) {
            var url = "";
            try { url = (typeof input === "string") ? input : ((input && input.url) || ""); } catch (e) { url = ""; }
            if (url.indexOf("ppl-coach.ahmedkassab2009.workers.dev") === -1) {
              return origFetch(input, init);
            }
            var body = (init && typeof init.body === "string") ? init.body : "";
            var id = "c" + (++seq);
            return new Promise(function (resolve, reject) {
              pending[id] = { resolve: resolve, reject: reject };
              try {
                window.webkit.messageHandlers.pplCoachProxy.postMessage({ id: id, url: url, body: body });
              } catch (e) {
                delete pending[id];
                reject(new TypeError("coach_proxy_unavailable"));
                return;
              }
              pending[id].timer = setTimeout(function () {
                if (pending[id]) { delete pending[id]; reject(new TypeError("coach_proxy_timeout")); }
              }, 120000);
            });
          };
        })();
        """
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        UNUserNotificationCenter.current().delegate = self
        NotificationCenter.default.addObserver(self, selector: #selector(appBecameActive),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }

    @objc private func appBecameActive() {
        if #available(iOS 16.2, *) {
            Task {
                for activity in Activity<RestAttributes>.activities where activity.content.state.endsAt <= Date() {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
            }
        }
        UNUserNotificationCenter.current().getPendingNotificationRequests { requests in
            if !requests.contains(where: { $0.identifier == RestAlerts.identifier }) { return }
        }
    }

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        let controller = configuration.userContentController
        if !CoachBridgeViewController.shellInstalled {
            CoachBridgeViewController.shellInstalled = true
            controller.add(self, name: CoachBridgeViewController.handlerName)
            controller.add(self, name: CoachBridgeViewController.restHandlerName)
            controller.add(self, name: CoachBridgeViewController.coachHandlerName)
            controller.add(self, name: CoachBridgeViewController.iconHandlerName)
            controller.add(self, name: CoachBridgeViewController.hapticsHandlerName)
            #if DEBUG
            controller.add(self, name: CoachBridgeViewController.selfTestHandlerName)
            #endif
            controller.addUserScript(WKUserScript(source: CoachBridgeViewController.buildShimScript(),
                                                  injectionTime: .atDocumentStart,
                                                  forMainFrameOnly: true))
        }
        return super.webView(with: frame, configuration: configuration)
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        if message.name == CoachBridgeViewController.restHandlerName {
            handleRest(message.body)
            return
        }
        if message.name == CoachBridgeViewController.coachHandlerName {
            handleNativeCoach(message.body)
            return
        }
        if message.name == CoachBridgeViewController.iconHandlerName {
            handleIconChange(message.body)
            return
        }
        if message.name == CoachBridgeViewController.hapticsHandlerName {
            handleHaptics(message.body)
            return
        }
        #if DEBUG
        if message.name == CoachBridgeViewController.selfTestHandlerName {
            CoachBridgeViewController.writeSelfTestResult(message.body)
            return
        }
        #endif
        guard message.name == CoachBridgeViewController.handlerName,
              let payload = message.body as? [String: Any],
              let requestId = payload["id"] as? String,
              let urlString = payload["url"] as? String,
              let url = URL(string: urlString),
              url.host == CoachBridgeViewController.coachHost else { return }

        let bodyText = payload["body"] as? String ?? ""
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 100
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(CoachBridgeViewController.allowedOrigin, forHTTPHeaderField: "Origin")
        request.httpBody = bodyText.data(using: .utf8)

        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            let script: String
            if let error = error {
                script = "window.__pplCoachResolve(\(CoachBridgeViewController.jsString(requestId)), {error: \(CoachBridgeViewController.jsString(error.localizedDescription))});"
            } else {
                script = "window.__pplCoachResolve(\(CoachBridgeViewController.jsString(requestId)), {status: \(status), body: \(CoachBridgeViewController.jsString(text))});"
            }
            DispatchQueue.main.async {
                self?.webView?.evaluateJavaScript(script, completionHandler: nil)
            }
        }.resume()
    }

    private func handleHaptics(_ body: Any) {
        if let payload = body as? [String: Any], let style = payload["style"] as? String {
            AtlasHaptics.fire(style)
        } else if let style = body as? String {
            AtlasHaptics.fire(style)
        } else {
            AtlasHaptics.fire("light")
        }
    }

    private func handleIconChange(_ body: Any) {
        guard let payload = body as? [String: Any] else { return }
        let rawIcon = (payload["icon"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "default"
        let requested: String?
        if rawIcon.isEmpty || rawIcon == "default" {
            requested = nil
        } else if AtlasThemePalette.validIcons.contains(rawIcon) {
            requested = rawIcon
        } else {
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard UIApplication.shared.supportsAlternateIcons else {
                self?.notifyIconResult(ok: false, icon: rawIcon, error: "Alternate icons unsupported on this runtime")
                return
            }
            if UIApplication.shared.alternateIconName == requested {
                self?.notifyIconResult(ok: true, icon: requested ?? "default", error: nil)
                return
            }
            UIApplication.shared.setAlternateIconName(requested) { [weak self] err in
                DispatchQueue.main.async {
                    if let err = err {
                        self?.notifyIconResult(ok: false, icon: rawIcon, error: err.localizedDescription)
                    } else {
                        AtlasHaptics.fire("success")
                        self?.notifyIconResult(ok: true, icon: requested ?? "default", error: nil)
                    }
                }
            }
        }
    }

    private func notifyIconResult(ok: Bool, icon: String, error: String?) {
        let errLiteral = error.map { CoachBridgeViewController.jsString($0) } ?? "null"
        let iconLiteral = CoachBridgeViewController.jsString(icon)
        let js = "if(typeof window.__atlasIconResult==='function'){window.__atlasIconResult({ok:\(ok ? "true" : "false"),icon:\(iconLiteral),error:\(errLiteral)});}"
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    private func handleRest(_ body: Any) {
        guard let payload = body as? [String: Any], let action = payload["action"] as? String else { return }
        if #available(iOS 16.2, *) {
            if action == "start" {
                let endsAtMs = (payload["endsAt"] as? NSNumber)?.doubleValue ?? 0
                let endsAt = Date(timeIntervalSince1970: endsAtMs / 1000.0)
                let exercise = payload["exercise"] as? String ?? "Rest"
                let iconId = payload["iconId"] as? String ?? "default"
                let accentHex = payload["accentHex"] as? String ?? "#6ee7b7"
                RestAlerts.schedule(at: endsAt, exercise: exercise, iconId: iconId, accentHex: accentHex)
                RestActivity.start(
                    exercise: exercise,
                    setLabel: payload["setLabel"] as? String ?? "",
                    endsAt: endsAt,
                    workout: payload["workout"] as? String ?? "",
                    progress: payload["progress"] as? String ?? "",
                    iconId: iconId,
                    accentHex: accentHex
                )
            } else if action == "end" {
                RestAlerts.cancel()
                RestActivity.end()
            }
        }
    }

    private func handleNativeCoach(_ body: Any) {
        let payload = body as? [String: Any]
        let autoPrompt = (payload?["autoPrompt"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let promptLiteral = CoachBridgeViewController.jsString(autoPrompt)
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(
                "if(typeof window.__atlasOpenWebCoach==='function'){window.__atlasOpenWebCoach(\(promptLiteral));}",
                completionHandler: nil
            )
        }
    }

    static func jsString(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
              let json = String(data: data, encoding: .utf8) else { return "\"\"" }
        return String(json.dropFirst().dropLast())
    }

    #if DEBUG
    static var selfTestStarted = false

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard ProcessInfo.processInfo.environment["PPL_COACH_SELFTEST"] == "1",
              !CoachBridgeViewController.selfTestStarted else { return }
        CoachBridgeViewController.selfTestStarted = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
            let js = """
            (function () {
              function post(o) {
                try { window.webkit.messageHandlers.pplCoachSelfTest.postMessage(o); } catch (e) {}
              }
              function state() {
                var st = {};
                try { st.origin = String(location.origin); } catch (e) { st.origin = "err"; }
                try { st.readyState = String(document.readyState); } catch (e) { st.readyState = "err"; }
                st.shimInstalled = !!window.__pplCoachProxyInstalled;
                st.handlerPresent = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.pplCoachProxy);
                st.openWebCoach = (typeof window.__atlasOpenWebCoach);
                st.hasFetch = (typeof window.fetch);
                st.appVersion = String(window.__atlasAppVersion || "");
                return st;
              }
              function done(o) { o.ok = (o.ok === true); post(o); }
              var tries = 0;
              function go() {
                var st = state();
                if ((st.origin === "null" || st.readyState === "loading" || !st.shimInstalled) && tries < 30) {
                  tries += 1;
                  setTimeout(go, 500);
                  return;
                }
                st.stage = "prefetch"; st.tries = tries;
                post(st);
                var settled = false;
                var guard = setTimeout(function () {
                  if (settled) { return; }
                  settled = true;
                  var e = state(); e.ok = false; e.stage = "timeout"; e.error = "fetch did not settle in 25s";
                  post(e);
                }, 25000);
                try {
                  fetch("https://ppl-coach.ahmedkassab2009.workers.dev/", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ message: "selftest: reply with the single word ok", snapshot: { selftest: true }, history: [] })
                  }).then(function (r) {
                    return r.text().then(function (t) { return { status: r.status, text: t }; });
                  }).then(function (x) {
                    if (settled) { return; }
                    settled = true; clearTimeout(guard);
                    var o = state(); o.ok = (x.status === 200); o.stage = "fetched"; o.status = x.status;
                    o.reply = null;
                    try { o.reply = (JSON.parse(x.text) || {}).reply || null; } catch (e) {}
                    o.raw = String(x.text).slice(0, 300);
                    post(o);
                  }).catch(function (e) {
                    if (settled) { return; }
                    settled = true; clearTimeout(guard);
                    var o = state(); o.ok = false; o.stage = "rejected";
                    o.error = String((e && e.message) || e);
                    post(o);
                  });
                } catch (e) {
                  if (!settled) { settled = true; clearTimeout(guard); var o = state(); o.ok = false; o.stage = "threw"; o.error = String((e && e.message) || e); post(o); }
                }
              }
              go();
            })();
            """
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
                let open = """
                (function () {
                  try {
                    window.webkit.messageHandlers.atlasRest.postMessage({ action: "start", exercise: "Incline Dumbbell Press", setLabel: "Set 2 rest", endsAt: Date.now() + 90000, workout: "Push A", progress: "5/22 sets", iconId: "AtlasEmerald", accentHex: "#6ee7b7" });
                    if (typeof window.__atlasOpenWebCoach === "function") { window.__atlasOpenWebCoach(""); }
                    return "posted";
                  } catch (e) { return String(e); }
                })();
                """
                self?.webView?.evaluateJavaScript(open, completionHandler: nil)
            }
        }
    }

    static func writeSelfTestResult(_ body: Any) {
        var payload: [String: Any] = ["at": ISO8601DateFormatter().string(from: Date())]
        if let dict = body as? [String: Any] { payload.merge(dict) { _, new in new } }
        guard let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first,
              let data = try? JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted]) else { return }
        try? data.write(to: docs.appendingPathComponent("coach-selftest.json"))
    }
    #endif
}

// MARK: - Live Activity attributes (shared shape with the widget extension)
import Foundation

@available(iOS 16.1, *)
public struct RestAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var exercise: String
        public var setLabel: String
        public var endsAt: Date
        public var workout: String
        public var progress: String
        public var iconId: String
        public var accentHex: String

        public init(
            exercise: String,
            setLabel: String,
            endsAt: Date,
            workout: String,
            progress: String,
            iconId: String = "default",
            accentHex: String = "#6ee7b7"
        ) {
            self.exercise = exercise
            self.setLabel = setLabel
            self.endsAt = endsAt
            self.workout = workout
            self.progress = progress
            self.iconId = iconId
            self.accentHex = accentHex
        }
    }

    public var id: String

    public init(id: String) {
        self.id = id
    }
}
