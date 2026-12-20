
// MARK: - Atlas shell: Coach proxy, unified Web Coach bridge, verified Home Screen alternate icons, haptics, rest alerts & themed Live Activity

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

    static func normalizedIconKey(_ raw: String?) -> String {
        guard let raw = raw else { return "default" }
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

    static func schedule(at date: Date, exercise: String) {
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            guard granted else { return }
            let content = UNMutableNotificationContent()
            content.title = "Rest done"
            content.body = exercise.isEmpty ? "Next set ready." : "\(exercise) - next set ready."
            content.sound = .default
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
    private var pendingActiveIconChange: (requested: String?, rawRequested: String, silent: Bool)?
    private var iconChangeSeq: Int = 0
    private var settlingIconChange: (seq: Int, rawRequested: String, silent: Bool)?

    #if DEBUG
    static let selfTestHandlerName = "pplCoachSelfTest"
    static var selfTestStarted = false
    #endif

    static func currentActualIconId() -> String {
        if Thread.isMainThread {
            return AtlasThemePalette.normalizedIconKey(UIApplication.shared.alternateIconName)
        }
        var result = "default"
        DispatchQueue.main.sync {
            result = AtlasThemePalette.normalizedIconKey(UIApplication.shared.alternateIconName)
        }
        return result
    }

    static func supportsAltIcons() -> Bool {
        if Thread.isMainThread {
            return UIApplication.shared.supportsAlternateIcons
        }
        var supported = false
        DispatchQueue.main.sync {
            supported = UIApplication.shared.supportsAlternateIcons
        }
        return supported
    }

    static func buildShimScript() -> String {
        let bundleVer = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? ""
        let verLiteral = jsString(bundleVer)
        let actualIconLiteral = jsString(currentActualIconId())
        let supportsLiteral = supportsAltIcons() ? "true" : "false"
        return """
        (function () {
          if (window.__pplCoachProxyInstalled) { return; }
          window.__pplCoachProxyInstalled = true;
          window.__atlasNativeShell = true;
          window.__atlasAppVersion = \(verLiteral);
          window.__atlasActualIcon = \(actualIconLiteral);
          window.__atlasSupportsAlternateIcons = \(supportsLiteral);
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
            var method = (init && typeof init.method === "string") ? init.method.toUpperCase() : "POST";
            var id = "c" + (++seq);
            return new Promise(function (resolve, reject) {
              pending[id] = { resolve: resolve, reject: reject };
              try {
                window.webkit.messageHandlers.pplCoachProxy.postMessage({ id: id, url: url, method: method, body: body });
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

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        syncActualIconToWeb()
        #if DEBUG
        runDebugSelfTestIfRequested()
        #endif
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }

    @objc private func appBecameActive() {
        if let settling = settlingIconChange, settling.seq == iconChangeSeq {
            verifySettledAlternateIcon(
                seq: settling.seq,
                rawRequested: settling.rawRequested,
                silent: settling.silent,
                activeAttempt: 0
            )
        } else {
            syncActualIconToWeb()
        }
        if let queued = pendingActiveIconChange {
            pendingActiveIconChange = nil
            performAlternateIconChange(requested: queued.requested, rawRequested: queued.rawRequested, silent: queued.silent)
        }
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

    private func syncActualIconToWeb() {
        DispatchQueue.main.async { [weak self] in
            let actual = CoachBridgeViewController.currentActualIconId()
            let supported = UIApplication.shared.supportsAlternateIcons
            let actualLit = CoachBridgeViewController.jsString(actual)
            let js = """
            window.__atlasActualIcon = \(actualLit);
            window.__atlasSupportsAlternateIcons = \(supported ? "true" : "false");
            if (typeof window.__atlasSyncActualIcon === "function") {
              window.__atlasSyncActualIcon(\(actualLit), \(supported ? "true" : "false"));
            }
            """
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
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

        let method = ((payload["method"] as? String) ?? "POST").uppercased()
        let bodyText = payload["body"] as? String ?? ""
        var request = URLRequest(url: url)
        request.httpMethod = (method == "GET") ? "GET" : "POST"
        request.timeoutInterval = 100
        request.setValue(CoachBridgeViewController.allowedOrigin, forHTTPHeaderField: "Origin")
        if request.httpMethod == "POST" {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = bodyText.data(using: .utf8)
        }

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
        guard let payload = body as? [String: Any] else {
            syncActualIconToWeb()
            return
        }
        if let action = payload["action"] as? String, action == "query" {
            syncActualIconToWeb()
            return
        }
        let rawIcon = (payload["icon"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "default"
        let silent = (payload["silent"] as? Bool) ?? false
        let requested: String?
        let normalizedTarget: String
        if rawIcon.isEmpty || rawIcon == "default" {
            requested = nil
            normalizedTarget = "default"
        } else if AtlasThemePalette.validIcons.contains(rawIcon) {
            requested = rawIcon
            normalizedTarget = rawIcon
        } else {
            DispatchQueue.main.async { [weak self] in
                let actual = CoachBridgeViewController.currentActualIconId()
                self?.notifyIconResult(ok: false, actualIcon: actual, requestedIcon: rawIcon, error: "Unknown icon name (\(rawIcon)).", silent: silent)
            }
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let actualNow = CoachBridgeViewController.currentActualIconId()
            if actualNow == normalizedTarget {
                self.notifyIconResult(ok: true, actualIcon: actualNow, requestedIcon: normalizedTarget, error: nil, silent: silent)
                return
            }
            if UIApplication.shared.applicationState != .active {
                self.pendingActiveIconChange = (requested: requested, rawRequested: normalizedTarget, silent: silent)
                self.syncActualIconToWeb()
                return
            }
            self.performAlternateIconChange(requested: requested, rawRequested: normalizedTarget, silent: silent)
        }
    }

    private func performAlternateIconChange(requested: String?, rawRequested: String, silent: Bool) {
        let currentActual = CoachBridgeViewController.currentActualIconId()
        guard UIApplication.shared.supportsAlternateIcons else {
            AtlasHaptics.fire("error")
            notifyIconResult(
                ok: false,
                actualIcon: currentActual,
                requestedIcon: rawRequested,
                error: "iOS does not allow alternate Home Screen icons on this build.",
                silent: silent
            )
            return
        }
        if UIApplication.shared.alternateIconName == requested {
            notifyIconResult(ok: true, actualIcon: currentActual, requestedIcon: rawRequested, error: nil, silent: silent)
            return
        }
        iconChangeSeq += 1
        let reqSeq = iconChangeSeq
        settlingIconChange = nil

        UIApplication.shared.setAlternateIconName(requested) { [weak self] err in
            DispatchQueue.main.async {
                guard let self = self, self.iconChangeSeq == reqSeq else { return }
                let actualAfter = CoachBridgeViewController.currentActualIconId()
                if let err = err {
                    self.settlingIconChange = nil
                    AtlasHaptics.fire("error")
                    self.notifyIconResult(
                        ok: false,
                        actualIcon: actualAfter,
                        requestedIcon: rawRequested,
                        error: err.localizedDescription,
                        silent: silent
                    )
                } else {
                    // err == nil means iOS accepted the icon change; UIApplication.shared.alternateIconName
                    // can lag while iOS presents its confirmation alert or commits the SpringBoard change.
                    self.verifySettledAlternateIcon(
                        seq: reqSeq,
                        rawRequested: rawRequested,
                        silent: silent,
                        activeAttempt: 0
                    )
                }
            }
        }
    }

    private func verifySettledAlternateIcon(seq: Int, rawRequested: String, silent: Bool, activeAttempt: Int) {
        guard seq == iconChangeSeq else { return }
        let actualNow = CoachBridgeViewController.currentActualIconId()
        if actualNow == rawRequested {
            settlingIconChange = nil
            if !silent {
                AtlasHaptics.fire("success")
            }
            notifyIconResult(
                ok: true,
                actualIcon: actualNow,
                requestedIcon: rawRequested,
                error: nil,
                silent: silent
            )
            return
        }
        // Park while iOS's system icon-changed alert keeps applicationState .inactive,
        // or poll across brief active ticks while SpringBoard updates alternateIconName.
        settlingIconChange = (seq: seq, rawRequested: rawRequested, silent: silent)
        guard UIApplication.shared.applicationState == .active else { return }
        let settleDelays: [TimeInterval] = [0.12, 0.28, 0.55, 0.90, 1.40]
        if activeAttempt < settleDelays.count {
            let delay = settleDelays[activeAttempt]
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                self?.verifySettledAlternateIcon(
                    seq: seq,
                    rawRequested: rawRequested,
                    silent: silent,
                    activeAttempt: activeAttempt + 1
                )
            }
        } else {
            settlingIconChange = nil
            AtlasHaptics.fire("error")
            notifyIconResult(
                ok: false,
                actualIcon: actualNow,
                requestedIcon: rawRequested,
                error: "iOS kept the existing Home Screen icon.",
                silent: silent
            )
        }
    }

    private func notifyIconResult(ok: Bool, actualIcon: String, requestedIcon: String, error: String?, silent: Bool) {
        let errLiteral = error.map { CoachBridgeViewController.jsString($0) } ?? "null"
        let actualLiteral = CoachBridgeViewController.jsString(actualIcon)
        let reqLiteral = CoachBridgeViewController.jsString(requestedIcon)
        let js = """
        window.__atlasActualIcon = \(actualLiteral);
        if (typeof window.__atlasIconResult === "function") {
          window.__atlasIconResult({
            ok: \(ok ? "true" : "false"),
            icon: \(actualLiteral),
            actualIcon: \(actualLiteral),
            requestedIcon: \(reqLiteral),
            error: \(errLiteral),
            silent: \(silent ? "true" : "false")
          });
        }
        """
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    private func handleRest(_ body: Any) {
        guard let payload = body as? [String: Any], let action = payload["action"] as? String else { return }
        if #available(iOS 16.2, *) {
            if action == "start" {
                let endsAtMs = (payload["endsAt"] as? NSNumber)?.doubleValue ?? 0
                let endsAt = Date(timeIntervalSince1970: endsAtMs / 1000.0)
                let exercise = payload["exercise"] as? String ?? "Rest"
                let iconId = settlingIconChange?.rawRequested ?? CoachBridgeViewController.currentActualIconId()
                let accentHex = payload["accentHex"] as? String ?? "#6ee7b7"
                RestAlerts.schedule(at: endsAt, exercise: exercise)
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
    private func runDebugSelfTestIfRequested() {
        guard ProcessInfo.processInfo.environment["PPL_COACH_SELFTEST"] == "1",
              !CoachBridgeViewController.selfTestStarted else { return }
        CoachBridgeViewController.selfTestStarted = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in
            let js = """
            (function () {
              return fetch("https://ppl-coach.ahmedkassab2009.workers.dev/", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message: "selftest: reply with the single word ok", snapshot: { selftest: true }, history: [] })
              }).then(function (r) {
                return r.json().then(function (d) { return { status: r.status, body: d }; });
              }).then(function (x) {
                window.webkit.messageHandlers.pplCoachSelfTest.postMessage({
                  ok: true, status: x.status,
                  reply: (x.body && x.body.reply) || null,
                  raw: JSON.stringify(x.body).slice(0, 400),
                  origin: String(location.origin),
                  appVersion: String(window.__atlasAppVersion || ""),
                  actualIcon: String(window.__atlasActualIcon || ""),
                  shimInstalled: !!window.__pplCoachProxyInstalled,
                  handlerPresent: !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.pplCoachProxy),
                  iconHandlerPresent: !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.atlasIcon)
                });
              }).catch(function (e) {
                window.webkit.messageHandlers.pplCoachSelfTest.postMessage({
                  ok: false, error: String((e && e.message) || e),
                  origin: String(location.origin),
                  shimInstalled: !!window.__pplCoachProxyInstalled,
                  handlerPresent: !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.pplCoachProxy)
                });
              });
            })();
            """
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
                let open = """
                (function () {
                  try {
                    window.webkit.messageHandlers.atlasRest.postMessage({ action: "start", exercise: "Incline Dumbbell Press", setLabel: "Set 2 rest", endsAt: Date.now() + 90000, workout: "Push A", progress: "5/22 sets", iconId: String(window.__atlasActualIcon || "default"), accentHex: "#6ee7b7" });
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

struct RestAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var exercise: String
        var setLabel: String
        var endsAt: Date
        var workout: String
        var progress: String
        var iconId: String
        var accentHex: String
    }
    var id: String
}
