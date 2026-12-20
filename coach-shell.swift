
// MARK: - PPL Recomp shell: Coach proxy
//
// The dashboard's Coach drawer POSTs to the Cloudflare Worker, which only answers
// requests carrying Origin: https://ppl-recomp.pages.dev (everything else, including
// no Origin, gets 403). A WKWebView cannot serve local content from an https origin:
// Capacitor's InstanceDescriptor.normalize() resets server.iosScheme back to
// "capacitor" whenever WKWebView.handlesURLScheme() is true, which it is for https.
//
// So the page keeps its normal capacitor://localhost origin and this shell proxies
// the Coach call through URLSession, setting the allowlisted Origin header itself.
// index.html stays byte-identical to the live site; only this one fetch is rerouted.

class CoachBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler {

    static let allowedOrigin = "https://ppl-recomp.pages.dev"
    static let coachHost = "ppl-coach.ahmedkassab2009.workers.dev"
    static let handlerName = "pplCoachProxy"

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

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView = self.webView else { return }
        let controller = webView.configuration.userContentController
        controller.add(self, name: CoachBridgeViewController.handlerName)
        controller.addUserScript(WKUserScript(source: CoachBridgeViewController.shim,
                                              injectionTime: .atDocumentStart,
                                              forMainFrameOnly: true))
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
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

    static func jsString(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
              let json = String(data: data, encoding: .utf8) else { return "\"\"" }
        return String(json.dropFirst().dropLast())
    }
}
