
// MARK: - Atlas shell: Coach proxy, native Coach sheet, rest Live Activity

import UIKit
import WebKit
import SwiftUI
import ActivityKit
import UserNotifications
import Capacitor

enum CoachClient {
    static let endpoint = "https://ppl-coach.ahmedkassab2009.workers.dev/"
    static let allowedOrigin = "https://ppl-recomp.pages.dev"

    static func send(message: String, snapshot: String, history: [[String: String]]) async throws -> String {
        guard let url = URL(string: endpoint) else { throw URLError(.badURL) }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 100
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(allowedOrigin, forHTTPHeaderField: "Origin")
        let body: [String: Any] = ["message": message, "snapshot": snapshot, "history": history]
        request.httpBody = try JSONSerialization.data(withJSONObject: body, options: [])

        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            let text = String(data: data, encoding: .utf8) ?? ""
            throw NSError(domain: "AtlasCoach", code: status,
                          userInfo: [NSLocalizedDescriptionKey: text.isEmpty ? "coach_error_\(status)" : text])
        }
        if let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let reply = object["reply"] as? String, !reply.isEmpty {
            return reply
        }
        throw NSError(domain: "AtlasCoach", code: 0, userInfo: [NSLocalizedDescriptionKey: "coach_empty_reply"])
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
    static func start(exercise: String, setLabel: String, endsAt: Date, workout: String, progress: String) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        Task {
            for activity in Activity<RestAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            let attributes = RestAttributes(id: UUID().uuidString)
            let state = RestAttributes.ContentState(exercise: exercise, setLabel: setLabel,
                                                   endsAt: endsAt, workout: workout, progress: progress)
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

struct AtlasCoachMessage: Codable, Identifiable {
    var id = UUID()
    var role: String
    var content: String

    enum CodingKeys: String, CodingKey { case role, content }
}

struct GlassSurface: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect(.regular.interactive(), in: .rect(cornerRadius: 28))
        } else {
            content.background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
        }
    }
}

struct SheetChrome: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 16.4, *) {
            content.presentationBackground(.clear)
        } else {
            content
        }
    }
}

struct AtlasCoachSheet: View {
    let snapshot: String
    let onClose: ([AtlasCoachMessage]) -> Void

    @State private var messages: [AtlasCoachMessage]
    @State private var input: String = ""
    @State private var busy = false
    @State private var errorText: String?
    @State private var dragOffset: CGFloat = 0
    @State private var appeared = false
    @Environment(\.dismiss) private var dismiss

    private var dismissDrag: some Gesture {
        DragGesture(minimumDistance: 4)
            .onChanged { value in
                if value.translation.height > 0 { dragOffset = value.translation.height }
            }
            .onEnded { value in
                if value.translation.height > 120 {
                    onClose(messages)
                    dismiss()
                } else {
                    withAnimation(.spring(response: 0.45, dampingFraction: 0.78)) { dragOffset = 0 }
                }
            }
    }

    init(snapshot: String, initial: [AtlasCoachMessage], onClose: @escaping ([AtlasCoachMessage]) -> Void) {
        self.snapshot = snapshot
        self.onClose = onClose
        _messages = State(initialValue: initial)
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Coach").font(.title3.weight(.bold))
                    Text("Atlas • live session").font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Button {
                    onClose(messages)
                    dismiss()
                } label: {
                    Image(systemName: "xmark.circle.fill").font(.title2).foregroundStyle(.secondary)
                }
            }
            .padding(.horizontal, 18)
            .padding(.top, 18)
            .contentShape(Rectangle())
            .gesture(dismissDrag)

            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        if messages.isEmpty {
                            Text("Ask about today's session, form, or what to do next.")
                                .font(.callout).foregroundStyle(.secondary)
                                .padding(.top, 8)
                        }
                        ForEach(messages) { message in
                            HStack {
                                if message.role == "user" { Spacer(minLength: 30) }
                                Text(message.content)
                                    .font(.callout)
                                    .padding(.horizontal, 14).padding(.vertical, 10)
                                    .background(
                                        RoundedRectangle(cornerRadius: 18, style: .continuous)
                                            .fill(message.role == "user" ? Color.green.opacity(0.28) : Color.white.opacity(0.10))
                                    )
                                if message.role != "user" { Spacer(minLength: 30) }
                            }
                            .id(message.id)
                            .transition(.asymmetric(insertion: .move(edge: .bottom).combined(with: .opacity),
                                                    removal: .opacity))
                        }
                        if busy {
                            HStack {
                                ProgressView().controlSize(.small)
                                Text("Thinking…").font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        if let errorText {
                            Text(errorText).font(.caption).foregroundStyle(.red)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                }
                .onChange(of: messages.count) { _ in
                    if let last = messages.last {
                        withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                    }
                }
            }

            HStack(spacing: 10) {
                TextField("Ask the coach…", text: $input, axis: .vertical)
                    .lineLimit(1...4)
                    .padding(.horizontal, 14).padding(.vertical, 10)
                    .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.white.opacity(0.10)))
                Button {
                    Task { await send() }
                } label: {
                    Image(systemName: "arrow.up.circle.fill").font(.system(size: 30))
                }
                .disabled(busy || input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 18)
            .padding(.top, 8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .modifier(GlassSurface())
        .modifier(SheetChrome())
        .preferredColorScheme(.dark)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.hidden)
        .interactiveDismissDisabled(true)
        .offset(y: dragOffset)
        .scaleEffect(appeared ? (dragOffset > 0 ? 1 - min(0.05, dragOffset / 2400) : 1) : 0.97)
        .opacity(appeared ? 1 : 0)
        .blur(radius: min(8, max(0, dragOffset) / 22))
        .animation(.spring(response: 0.38, dampingFraction: 0.86), value: messages.count)
        .animation(.spring(response: 0.34, dampingFraction: 0.85), value: busy)
        .onAppear {
            withAnimation(.spring(response: 0.42, dampingFraction: 0.85)) { appeared = true }
        }
    }

    private func send() async {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        input = ""
        errorText = nil
        messages.append(AtlasCoachMessage(role: "user", content: text))
        busy = true
        let history = messages.dropLast().suffix(8).map { ["role": $0.role, "content": $0.content] }
        do {
            let reply = try await CoachClient.send(message: text, snapshot: snapshot, history: history)
            messages.append(AtlasCoachMessage(role: "assistant", content: reply))
        } catch {
            errorText = "Coach unavailable: \(error.localizedDescription.prefix(140))"
        }
        busy = false
    }
}

class CoachBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler, UNUserNotificationCenterDelegate {

    static let coachHost = "ppl-coach.ahmedkassab2009.workers.dev"
    static let handlerName = "pplCoachProxy"
    static let restHandlerName = "atlasRest"
    static let coachHandlerName = "atlasCoach"
    static var shellInstalled = false

    #if DEBUG
    static let selfTestHandlerName = "pplCoachSelfTest"
    #endif

    static let shim = """
    (function () {
      if (window.__pplCoachProxyInstalled) { return; }
      window.__pplCoachProxyInstalled = true;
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
      window.__atlasCoachSync = function (list) {
        try {
          if (typeof coachMessages !== "undefined" && Array.isArray(list)) {
            coachMessages = list.filter(function (m) {
              return m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string";
            }).slice(-40);
            if (typeof saveCoachMessages === "function") { saveCoachMessages(); }
            if (typeof renderCoachMessages === "function") { renderCoachMessages(); }
          }
        } catch (e) {}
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
            #if DEBUG
            controller.add(self, name: CoachBridgeViewController.selfTestHandlerName)
            #endif
            controller.addUserScript(WKUserScript(source: CoachBridgeViewController.shim,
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
        request.setValue(CoachClient.allowedOrigin, forHTTPHeaderField: "Origin")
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

    private func handleRest(_ body: Any) {
        guard let payload = body as? [String: Any], let action = payload["action"] as? String else { return }
        if #available(iOS 16.2, *) {
            if action == "start" {
                let endsAtMs = (payload["endsAt"] as? NSNumber)?.doubleValue ?? 0
                let endsAt = Date(timeIntervalSince1970: endsAtMs / 1000.0)
                RestAlerts.schedule(at: endsAt, exercise: payload["exercise"] as? String ?? "Rest")
                RestActivity.start(exercise: payload["exercise"] as? String ?? "Rest",
                                   setLabel: payload["setLabel"] as? String ?? "",
                                   endsAt: endsAt,
                                   workout: payload["workout"] as? String ?? "",
                                   progress: payload["progress"] as? String ?? "")
            } else if action == "end" {
                RestAlerts.cancel()
                RestActivity.end()
            }
        }
    }

    private func handleNativeCoach(_ body: Any) {
        guard let payload = body as? [String: Any] else { return }
        let snapshot = payload["snapshot"] as? String ?? ""
        var initial: [AtlasCoachMessage] = []
        if let raw = payload["history"] as? [[String: Any]] {
            initial = raw.compactMap { item in
                guard let role = item["role"] as? String, let content = item["content"] as? String else { return nil }
                return AtlasCoachMessage(role: role, content: content)
            }
        }
        let sheet = AtlasCoachSheet(snapshot: snapshot, initial: initial) { [weak self] messages in
            let list = messages.map { ["role": $0.role, "content": $0.content] }
            if let data = try? JSONSerialization.data(withJSONObject: list, options: []),
               let json = String(data: data, encoding: .utf8) {
                self?.webView?.evaluateJavaScript("window.__atlasCoachSync(\(json));", completionHandler: nil)
            }
        }
        let host = UIHostingController(rootView: sheet)
        host.view.backgroundColor = .clear
        host.overrideUserInterfaceStyle = .dark
        host.modalPresentationStyle = .pageSheet
        if let presentation = host.sheetPresentationController {
            presentation.detents = [.medium(), .large()]
            presentation.prefersGrabberVisible = false
            presentation.preferredCornerRadius = 28
        }
        DispatchQueue.main.async { [weak self] in
            self?.present(host, animated: true)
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
                  shimInstalled: !!window.__pplCoachProxyInstalled,
                  handlerPresent: !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.pplCoachProxy)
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
                    window.webkit.messageHandlers.atlasRest.postMessage({ action: "start", exercise: "Incline Dumbbell Press", setLabel: "Set 2 rest", endsAt: Date.now() + 90000, workout: "Push A", progress: "5/22 sets" });
                    window.webkit.messageHandlers.atlasCoach.postMessage({ snapshot: "selftest snapshot: Push A, incline press 30kg x8", history: [] });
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

        public init(exercise: String, setLabel: String, endsAt: Date, workout: String, progress: String) {
            self.exercise = exercise
            self.setLabel = setLabel
            self.endsAt = endsAt
            self.workout = workout
            self.progress = progress
        }
    }

    public var id: String

    public init(id: String) {
        self.id = id
    }
}
