
// MARK: - Atlas shell: Coach proxy, native Liquid Glass Coach sheet, alternate icons, haptics, rest Live Activity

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

@MainActor
final class AtlasCoachViewModel: ObservableObject {
    @Published var messages: [AtlasCoachMessage]
    @Published var input: String = ""
    @Published var busy: Bool = false
    @Published var errorText: String?
    var snapshot: String
    var onSync: (([AtlasCoachMessage], Bool) -> Void)?
    private var firedInitialPrompt = false

    init(snapshot: String, initial: [AtlasCoachMessage], onSync: (([AtlasCoachMessage], Bool) -> Void)? = nil) {
        self.snapshot = snapshot
        self.messages = initial
        self.onSync = onSync
    }

    func fireInitialAutoPromptIfNeeded(_ prompt: String?) {
        guard !firedInitialPrompt else { return }
        firedInitialPrompt = true
        guard let prompt = prompt?.trimmingCharacters(in: .whitespacesAndNewlines), !prompt.isEmpty else { return }
        Task { await sendPrompt(prompt) }
    }

    func clearMessages() {
        guard !busy else { return }
        AtlasHaptics.fire("light")
        messages.removeAll()
        errorText = nil
        onSync?(messages, busy)
    }

    func sendCurrentInput() async {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !busy else { return }
        input = ""
        await sendPrompt(text)
    }

    func sendPrompt(_ text: String) async {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        guard !busy else {
            errorText = "Coach is still answering — wait a moment."
            AtlasHaptics.fire("warning")
            return
        }
        AtlasHaptics.fire("light")
        errorText = nil
        messages.append(AtlasCoachMessage(role: "user", content: trimmed))
        busy = true
        onSync?(messages, true)

        let history = messages.dropLast().suffix(8).map { ["role": $0.role, "content": $0.content] }
        do {
            let reply = try await CoachClient.send(message: trimmed, snapshot: snapshot, history: history)
            messages.append(AtlasCoachMessage(role: "assistant", content: reply))
            AtlasHaptics.fire("success")
        } catch {
            errorText = "Coach unavailable: \(error.localizedDescription.prefix(140))"
            AtlasHaptics.fire("warning")
        }
        busy = false
        onSync?(messages, false)
    }
}

struct GlassSurface: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect(.regular.interactive(), in: .rect(cornerRadius: 30))
        } else {
            content.background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 30, style: .continuous))
        }
    }
}

struct GlassChipSurface: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect(.regular.interactive(), in: .capsule)
        } else {
            content.background(Color.white.opacity(0.10), in: Capsule())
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
    @ObservedObject var vm: AtlasCoachViewModel
    let initialAutoPrompt: String?
    let onClose: ([AtlasCoachMessage]) -> Void

    @State private var dragOffset: CGFloat = 0
    @State private var appeared = false
    @Environment(\.dismiss) private var dismiss

    private let quickPrompts: [(String, String)] = [
        ("What do I push?", "What should I push today?"),
        ("Fix my form", "What am I most likely doing wrong on the main lift today?"),
        ("Machine taken", "The machine I need is taken. What do I swap to?"),
        ("Deload or push?", "Am I due a deload or should I keep pushing?")
    ]

    private var dismissDrag: some Gesture {
        DragGesture(minimumDistance: 4)
            .onChanged { value in
                if value.translation.height > 0 { dragOffset = value.translation.height }
            }
            .onEnded { value in
                if value.translation.height > 120 {
                    onClose(vm.messages)
                    dismiss()
                } else {
                    withAnimation(.spring(response: 0.45, dampingFraction: 0.78)) { dragOffset = 0 }
                }
            }
    }

    var body: some View {
        VStack(spacing: 0) {
            Capsule()
                .fill(Color.white.opacity(0.26))
                .frame(width: 38, height: 4.5)
                .padding(.top, 10)

            HStack(spacing: 11) {
                ZStack {
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(LinearGradient(colors: [Color.white.opacity(0.18), Color.white.opacity(0.05)],
                                             startPoint: .topLeading, endPoint: .bottomTrailing))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .stroke(Color.white.opacity(0.24), lineWidth: 0.8)
                        )
                    Image(systemName: "sparkles")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Color(red: 0.43, green: 0.91, blue: 0.72))
                }
                .frame(width: 36, height: 36)

                VStack(alignment: .leading, spacing: 1.5) {
                    Text("Coach")
                        .font(.headline.weight(.bold))
                        .foregroundStyle(.white)
                    Text("Atlas • Live Session Snapshot")
                        .font(.caption2.weight(.medium))
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if !vm.messages.isEmpty {
                    Button {
                        withAnimation(.spring(response: 0.32, dampingFraction: 0.84)) {
                            vm.clearMessages()
                        }
                    } label: {
                        Image(systemName: "trash")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(.secondary)
                            .frame(width: 32, height: 32)
                            .background(Color.white.opacity(0.08), in: Circle())
                    }
                    .disabled(vm.busy)
                }
                Button {
                    onClose(vm.messages)
                    dismiss()
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 26))
                        .symbolRenderingMode(.hierarchical)
                        .foregroundStyle(.secondary)
                }
            }
            .padding(.horizontal, 18)
            .padding(.top, 10)
            .padding(.bottom, 10)
            .contentShape(Rectangle())
            .gesture(dismissDrag)

            Divider().overlay(Color.white.opacity(0.10))

            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        if vm.messages.isEmpty {
                            VStack(alignment: .leading, spacing: 12) {
                                Text("Ask about today's working sets, progression targets, form faults, or post-shift adjustments.")
                                    .font(.callout)
                                    .foregroundStyle(.secondary)
                                    .padding(.top, 6)

                                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                                    ForEach(quickPrompts, id: \.0) { item in
                                        Button {
                                            Task { await vm.sendPrompt(item.1) }
                                        } label: {
                                            Text(item.0)
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(.white)
                                                .frame(maxWidth: .infinity)
                                                .padding(.vertical, 10)
                                                .padding(.horizontal, 10)
                                                .modifier(GlassChipSurface())
                                                .overlay(Capsule().stroke(Color.white.opacity(0.16), lineWidth: 0.7))
                                        }
                                        .disabled(vm.busy)
                                    }
                                }
                            }
                        }
                        ForEach(vm.messages) { message in
                            HStack {
                                if message.role == "user" { Spacer(minLength: 32) }
                                Text(message.content)
                                    .font(.callout)
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 10)
                                    .background(
                                        RoundedRectangle(cornerRadius: 19, style: .continuous)
                                            .fill(
                                                message.role == "user"
                                                ? LinearGradient(colors: [Color(red: 0.20, green: 0.83, blue: 0.60).opacity(0.36),
                                                                          Color(red: 0.14, green: 0.68, blue: 0.56).opacity(0.22)],
                                                                 startPoint: .top, endPoint: .bottom)
                                                : LinearGradient(colors: [Color.white.opacity(0.13), Color.white.opacity(0.06)],
                                                                 startPoint: .top, endPoint: .bottom)
                                            )
                                    )
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 19, style: .continuous)
                                            .stroke(message.role == "user"
                                                    ? Color(red: 0.43, green: 0.91, blue: 0.72).opacity(0.45)
                                                    : Color.white.opacity(0.14), lineWidth: 0.8)
                                    )
                                if message.role != "user" { Spacer(minLength: 32) }
                            }
                            .id(message.id)
                            .transition(.asymmetric(insertion: .move(edge: .bottom).combined(with: .opacity),
                                                    removal: .opacity))
                        }
                        if vm.busy {
                            HStack(spacing: 8) {
                                ProgressView().controlSize(.small)
                                Text("Reading live session…").font(.caption).foregroundStyle(.secondary)
                            }
                            .padding(.top, 2)
                        }
                        if let errorText = vm.errorText {
                            Text(errorText)
                                .font(.caption)
                                .foregroundStyle(Color(red: 1.0, green: 0.62, blue: 0.62))
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                }
                .onChange(of: vm.messages.count) { _ in
                    if let last = vm.messages.last {
                        withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                    }
                }
            }

            HStack(spacing: 10) {
                TextField("Ask your coach…", text: $vm.input, axis: .vertical)
                    .lineLimit(1...4)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .fill(Color.white.opacity(0.09))
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .stroke(Color.white.opacity(0.16), lineWidth: 0.8)
                    )
                Button {
                    Task { await vm.sendCurrentInput() }
                } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 32))
                        .foregroundStyle(
                            (vm.busy || vm.input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                            ? Color.white.opacity(0.28)
                            : Color(red: 0.43, green: 0.91, blue: 0.72)
                        )
                }
                .disabled(vm.busy || vm.input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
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
        .animation(.spring(response: 0.38, dampingFraction: 0.86), value: vm.messages.count)
        .animation(.spring(response: 0.34, dampingFraction: 0.85), value: vm.busy)
        .onAppear {
            withAnimation(.spring(response: 0.42, dampingFraction: 0.85)) { appeared = true }
            vm.fireInitialAutoPromptIfNeeded(initialAutoPrompt)
        }
    }
}

class CoachBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler, UNUserNotificationCenterDelegate {

    static let coachHost = "ppl-coach.ahmedkassab2009.workers.dev"
    static let handlerName = "pplCoachProxy"
    static let restHandlerName = "atlasRest"
    static let coachHandlerName = "atlasCoach"
    static let iconHandlerName = "atlasIcon"
    static let hapticsHandlerName = "atlasHaptics"
    static let validAlternateIcons: Set<String> = [
        "AtlasCrystal", "AtlasEmerald", "AtlasCobalt", "AtlasAmethyst", "AtlasTitanium", "AtlasCrimson"
    ]
    static var shellInstalled = false
    private var activeCoachVM: AtlasCoachViewModel?
    private weak var activeCoachHost: UIViewController?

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
          window.__atlasNativeCoachBusy = false;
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
          window.__atlasCoachSync = function (list, isBusy) {
            try {
              window.__atlasNativeCoachBusy = !!isBusy;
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
        } else if CoachBridgeViewController.validAlternateIcons.contains(rawIcon) {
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

    private func syncCoachToWeb(messages: [AtlasCoachMessage], busy: Bool) {
        let list = messages.map { ["role": $0.role, "content": $0.content] }
        if let data = try? JSONSerialization.data(withJSONObject: list, options: []),
           let json = String(data: data, encoding: .utf8) {
            webView?.evaluateJavaScript("window.__atlasCoachSync(\(json), \(busy ? "true" : "false"));", completionHandler: nil)
        }
    }

    private func handleNativeCoach(_ body: Any) {
        guard let payload = body as? [String: Any] else { return }
        let snapshot = payload["snapshot"] as? String ?? ""
        let autoPrompt = (payload["autoPrompt"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        var initial: [AtlasCoachMessage] = []
        if let raw = payload["history"] as? [[String: Any]] {
            initial = raw.compactMap { item in
                guard let role = item["role"] as? String, let content = item["content"] as? String else { return nil }
                return AtlasCoachMessage(role: role, content: content)
            }
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if let existingHost = self.activeCoachHost, existingHost.presentingViewController != nil,
               let existingVM = self.activeCoachVM {
                existingVM.snapshot = snapshot
                if let prompt = autoPrompt, !prompt.isEmpty {
                    if existingVM.busy {
                        existingVM.errorText = "Coach is still answering — wait a moment."
                        AtlasHaptics.fire("warning")
                        self.webView?.evaluateJavaScript("if(typeof window.__atlasCoachBusyNotice==='function'){window.__atlasCoachBusyNotice();}", completionHandler: nil)
                    } else {
                        Task { await existingVM.sendPrompt(prompt) }
                    }
                }
                return
            }

            AtlasHaptics.fire("soft")
            let vm = AtlasCoachViewModel(snapshot: snapshot, initial: initial) { [weak self] msgs, isBusy in
                self?.syncCoachToWeb(messages: msgs, busy: isBusy)
            }
            self.activeCoachVM = vm
            let sheet = AtlasCoachSheet(vm: vm, initialAutoPrompt: autoPrompt) { [weak self] messages in
                self?.syncCoachToWeb(messages: messages, busy: false)
                self?.activeCoachVM = nil
                self?.activeCoachHost = nil
            }
            let host = UIHostingController(rootView: sheet)
            host.view.backgroundColor = .clear
            host.overrideUserInterfaceStyle = .dark
            host.modalPresentationStyle = .pageSheet
            if let presentation = host.sheetPresentationController {
                presentation.detents = [.medium(), .large()]
                presentation.prefersGrabberVisible = false
                presentation.preferredCornerRadius = 30
            }
            self.activeCoachHost = host
            self.present(host, animated: true)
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
