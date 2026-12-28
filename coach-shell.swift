
// MARK: - Atlas shell: Coach proxy, unified Web Coach bridge, silent Home Screen alternate icons, haptics, rest alerts, themed Live Activity & Home Screen widget snapshot sync

import UIKit
import WebKit
import SwiftUI
import ActivityKit
import UserNotifications
import WidgetKit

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
    static let allowedOrigin = "https://atlasfit.pages.dev"
    static let handlerName = "pplCoachProxy"
    static let restHandlerName = "atlasRest"
    static let coachHandlerName = "atlasCoach"
    static let iconHandlerName = "atlasIcon"
    static let hapticsHandlerName = "atlasHaptics"
    static let widgetHandlerName = "atlasWidget"
    static var shellInstalled = false
    private var pendingActiveIconChange: (hasPending: Bool, requested: String?) = (false, nil)

    #if DEBUG
    static let selfTestHandlerName = "pplCoachSelfTest"
    static var selfTestStarted = false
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
            var method = (init && typeof init.method === "string") ? init.method.toUpperCase() : "POST";
            var headers = {};
            try {
              var rawHeaders = (init && init.headers) ? init.headers : null;
              if (rawHeaders && typeof rawHeaders.forEach === "function") {
                rawHeaders.forEach(function (value, key) { headers[String(key)] = String(value); });
              } else if (rawHeaders && typeof rawHeaders === "object") {
                Object.keys(rawHeaders).forEach(function (key) { headers[String(key)] = String(rawHeaders[key]); });
              }
            } catch (e) { headers = {}; }
            var id = "c" + (++seq);
            return new Promise(function (resolve, reject) {
              pending[id] = { resolve: resolve, reject: reject };
              try {
                window.webkit.messageHandlers.pplCoachProxy.postMessage({ id: id, url: url, method: method, body: body, headers: headers });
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
        if pendingActiveIconChange.hasPending {
            let requested = pendingActiveIconChange.requested
            pendingActiveIconChange = (false, nil)
            performAlternateIconChange(requested: requested)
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

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        let controller = configuration.userContentController
        if !CoachBridgeViewController.shellInstalled {
            CoachBridgeViewController.shellInstalled = true
            controller.add(self, name: CoachBridgeViewController.handlerName)
            controller.add(self, name: CoachBridgeViewController.restHandlerName)
            controller.add(self, name: CoachBridgeViewController.coachHandlerName)
            controller.add(self, name: CoachBridgeViewController.iconHandlerName)
            controller.add(self, name: CoachBridgeViewController.hapticsHandlerName)
            controller.add(self, name: CoachBridgeViewController.widgetHandlerName)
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
        if message.name == CoachBridgeViewController.widgetHandlerName {
            handleWidget(message.body)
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
        // Pass the page's own headers through, so an account session's bearer token survives the hop.
        // Origin stays ours: the service only accepts the deployed page origin.
        if let forwarded = payload["headers"] as? [String: Any] {
          for (name, value) in forwarded {
            let field = String(name)
            if field.lowercased() == "origin" || field.lowercased() == "content-type" { continue }
            request.setValue(String(describing: value), forHTTPHeaderField: field)
          }
        }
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

    private func handleWidget(_ body: Any) {
        guard let dict = body as? [String: Any] else { return }
        guard let defaults = UserDefaults(suiteName: AtlasWidgetSnapshot.resolvedAppGroupId) else { return }

        let snapshot: AtlasWidgetSnapshot
        if JSONSerialization.isValidJSONObject(dict),
           let rawData = try? JSONSerialization.data(withJSONObject: dict),
           let decoded = try? JSONDecoder().decode(AtlasWidgetSnapshot.self, from: rawData) {
            snapshot = decoded
        } else {
            guard let updatedAt = dict["updatedAt"] as? String,
                  let nextTitle = dict["nextTitle"] as? String,
                  let nextCycle = dict["nextCycle"] as? String,
                  let iconId = dict["iconId"] as? String,
                  let accentHex = dict["accentHex"] as? String else { return }
            let v = (dict["v"] as? NSNumber)?.intValue ?? 1
            let nextShift = (dict["nextShift"] as? Bool) ?? ((dict["nextShift"] as? NSNumber)?.boolValue ?? false)
            let weekDone = (dict["weekDone"] as? NSNumber)?.intValue ?? 0
            let weekGoal = (dict["weekGoal"] as? NSNumber)?.intValue ?? 4
            let lastAt = dict["lastAt"] as? String
            let lastTitle = dict["lastTitle"] as? String
            let lastTonnageKg: Int? = (dict["lastTonnageKg"] is NSNull) ? nil : (dict["lastTonnageKg"] as? NSNumber)?.intValue
            snapshot = AtlasWidgetSnapshot(
                v: v,
                updatedAt: updatedAt,
                nextTitle: nextTitle,
                nextCycle: nextCycle,
                nextShift: nextShift,
                weekDone: weekDone,
                weekGoal: weekGoal,
                lastAt: lastAt,
                lastTitle: lastTitle,
                lastTonnageKg: lastTonnageKg,
                iconId: iconId,
                accentHex: accentHex
            )
        }

        guard let encoded = try? JSONEncoder().encode(snapshot) else { return }

        let previous: AtlasWidgetSnapshot?
        if let existingData = defaults.data(forKey: AtlasWidgetSnapshot.storageKey) {
            previous = try? JSONDecoder().decode(AtlasWidgetSnapshot.self, from: existingData)
        } else {
            previous = nil
        }

        let now = Date()
        let prevWasStale = previous?.isStale(at: now) ?? false
        let nextIsStale = snapshot.isStale(at: now)

        defaults.set(encoded, forKey: AtlasWidgetSnapshot.storageKey)

        if let prev = previous, prev.hasSameContent(as: snapshot), prevWasStale == nextIsStale {
            return
        }
        WidgetCenter.shared.reloadAllTimelines()
    }

    private func handleIconChange(_ body: Any) {
        let rawIcon: String
        if let payload = body as? [String: Any] {
            if let action = payload["action"] as? String, action == "query" {
                return
            }
            rawIcon = (payload["icon"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "default"
        } else if let str = body as? String {
            rawIcon = str.trimmingCharacters(in: .whitespacesAndNewlines)
        } else {
            return
        }

        let requested: String?
        if rawIcon.isEmpty || rawIcon == "default" {
            requested = nil
        } else if AtlasThemePalette.validIcons.contains(rawIcon) {
            requested = rawIcon
        } else {
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if UIApplication.shared.applicationState != .active {
                self.pendingActiveIconChange = (true, requested)
                return
            }
            self.performAlternateIconChange(requested: requested)
        }
    }

    private func performAlternateIconChange(requested: String?) {
        guard UIApplication.shared.supportsAlternateIcons else { return }
        if UIApplication.shared.alternateIconName == requested { return }
        UIApplication.shared.setAlternateIconName(requested) { _ in }
    }

    private func handleRest(_ body: Any) {
        guard let payload = body as? [String: Any], let action = payload["action"] as? String else { return }
        if #available(iOS 16.2, *) {
            if action == "start" {
                let endsAtMs = (payload["endsAt"] as? NSNumber)?.doubleValue ?? 0
                let endsAt = Date(timeIntervalSince1970: endsAtMs / 1000.0)
                let exercise = payload["exercise"] as? String ?? "Rest"
                let iconId = AtlasThemePalette.normalizedIconKey(payload["iconId"] as? String)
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
                    window.webkit.messageHandlers.atlasRest.postMessage({ action: "start", exercise: "Incline Dumbbell Press", setLabel: "Set 2 rest", endsAt: Date.now() + 90000, workout: "Push A", progress: "5/22 sets", iconId: "default", accentHex: "#6ee7b7" });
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

// MARK: - Home Screen widget snapshot (shared shape with the widget extension)
struct AtlasWidgetSnapshot: Codable, Equatable {
    static let appGroupId = "group.com.ahmedkassab.pplrecomp"
    static let storageKey = "atlas.widget.snapshot"
    static let staleThresholdSeconds: TimeInterval = 86400

    // SideStore and AltStore rewrite App Group entitlements on free Apple IDs and record the
    // rewritten group identifier(s) under ALTAppGroups in the target's Info.plist. Probe those
    // candidates first, then fall back to the base group id via containerURL before defaulting.
    static let resolvedAppGroupId: String = {
        var candidates: [String] = []
        if let list = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] {
            for item in list {
                let trimmed = item.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty && !candidates.contains(trimmed) {
                    candidates.append(trimmed)
                }
            }
        } else if let single = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? String {
            let trimmed = single.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                candidates.append(trimmed)
            }
        }
        if !candidates.contains(appGroupId) {
            candidates.append(appGroupId)
        }
        for candidate in candidates {
            if FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: candidate) != nil {
                return candidate
            }
        }
        return appGroupId
    }()

    var v: Int
    var updatedAt: String
    var nextTitle: String
    var nextCycle: String
    var nextShift: Bool
    var weekDone: Int
    var weekGoal: Int
    var lastAt: String?
    var lastTitle: String?
    var lastTonnageKg: Int?
    var iconId: String
    var accentHex: String

    func hasSameContent(as other: AtlasWidgetSnapshot) -> Bool {
        return v == other.v
            && nextTitle == other.nextTitle
            && nextCycle == other.nextCycle
            && nextShift == other.nextShift
            && weekDone == other.weekDone
            && weekGoal == other.weekGoal
            && lastAt == other.lastAt
            && lastTitle == other.lastTitle
            && lastTonnageKg == other.lastTonnageKg
            && iconId == other.iconId
            && accentHex == other.accentHex
    }

    static func parseISODate(_ raw: String?) -> Date? {
        guard let raw = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
            return nil
        }
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = fractional.date(from: raw) {
            return d
        }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: raw)
    }

    func updatedDate() -> Date? {
        return AtlasWidgetSnapshot.parseISODate(updatedAt)
    }

    func isStale(at referenceDate: Date) -> Bool {
        guard let stamp = updatedDate() else { return false }
        return referenceDate.timeIntervalSince(stamp) > AtlasWidgetSnapshot.staleThresholdSeconds
    }

    static func loadFromSharedDefaults() -> AtlasWidgetSnapshot? {
        guard let defaults = UserDefaults(suiteName: resolvedAppGroupId),
              let data = defaults.data(forKey: storageKey) else {
            return nil
        }
        return try? JSONDecoder().decode(AtlasWidgetSnapshot.self, from: data)
    }
}
