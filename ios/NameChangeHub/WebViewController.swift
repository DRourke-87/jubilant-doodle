import UIKit
import WebKit

/// Shows the bundled phone app (the same one Android uses) in a WKWebView, entirely offline.
/// The encrypted database lives in the WebView's own storage on this iPhone and never leaves it.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    static let scheme = "nchub"
    static let host = "localhost"   // "localhost" makes WebKit treat the page as a secure context (needed for WebCrypto).
    static let home = URL(string: "nchub://localhost/index.html")!
    static let brand = UIColor(red: 0x7a / 255.0, green: 0x3e / 255.0, blue: 0x5f / 255.0, alpha: 1)
    static let paper = UIColor(red: 0xfa / 255.0, green: 0xf7 / 255.0, blue: 0xf4 / 255.0, alpha: 1)
    private static let external: Set<String> = ["http", "https", "mailto", "tel"]
    /// The only address the app downloads from: the signed list of links and tips (same as CATALOG_URL in src/catalog-format.js).
    /// The page can't change it, and nothing about her is sent with the request.
    private static let catalogURL = URL(string: "https://raw.githubusercontent.com/DRourke-87/jubilant-doodle/HEAD/catalog/catalog.json")!
    private static let catalogMaxBytes = 2 * 1024 * 1024

    private var web: WKWebView!
    private let faceID = FaceID()
    private let store = Store()

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AppFiles(), forURLScheme: Self.scheme)
        config.websiteDataStore = .default()
        let content = WKUserContentController()
        content.addUserScript(WKUserScript(source: bridgeScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        content.add(WeakMessageHandler(self), name: "hub")
        config.userContentController = content

        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = Self.paper
        web.scrollView.backgroundColor = Self.paper
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        web.load(URLRequest(url: Self.home))
        store.onChange = { [weak self] in self?.pushStoreStatus() }
        store.start()
        // Face ID may have been set up or removed in Settings while the app was in the background.
        NotificationCenter.default.addObserver(self, selector: #selector(pushStatus),
                                               name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

    // MARK: - Bridge (window.HubBridge, the same methods as Android's AndroidBridge)

    private func bridgeScript() -> String {
        """
        (() => {
          const post = (m) => window.webkit.messageHandlers.hub.postMessage(m);
          let status = \(faceID.statusJSON());
          let store = \(store.statusJSON());
          window.HubBridge = {
            platform: 'ios',
            biometricStatus: () => JSON.stringify(status),
            biometricEnable: (id, password) => post({ cmd: 'bioEnable', id: String(id), password: String(password) }),
            biometricUnlock: (id) => post({ cmd: 'bioUnlock', id: String(id) }),
            biometricDisable: () => { status = Object.assign({}, status, { enabled: false }); post({ cmd: 'bioDisable' }); },
            purchaseStatus: () => JSON.stringify(store),
            purchaseBuy: (id) => post({ cmd: 'buy', id: String(id) }),
            purchaseRedeem: (id) => post({ cmd: 'redeem', id: String(id) }),
            purchaseRestore: (id) => post({ cmd: 'restore', id: String(id) }),
            fetchCatalog: (id) => post({ cmd: 'fetchCatalog', id: String(id) }),
            saveFile: (name, mime, base64) => { post({ cmd: 'save', name: String(name), mime: String(mime), data: String(base64) }); return 'share'; },
            _setStatus: (s) => { status = s; },
            _setStore: (s) => { store = s; window.dispatchEvent(new Event('hub-purchase-changed')); },
          };
        })();
        """
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == Self.scheme,
              let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return }
        let id = body["id"] as? String ?? ""
        switch cmd {
        case "bioEnable":
            faceID.enable(password: body["password"] as? String ?? "") { [weak self] in self?.reply(id, $0) }
        case "bioUnlock":
            faceID.unlock { [weak self] in self?.reply(id, $0) }
        case "bioDisable":
            faceID.disable()
        case "buy":
            Task { reply(id, (await store.buy()).mapError { FaceID.Failure(message: $0.message) }) }
        case "redeem":
            Task { reply(id, (await store.redeem(in: view.window?.windowScene)).mapError { FaceID.Failure(message: $0.message) }) }
        case "restore":
            Task { reply(id, (await store.restore()).mapError { FaceID.Failure(message: $0.message) }) }
        case "fetchCatalog":
            fetchCatalog(id)
        case "save":
            share(name: body["name"] as? String ?? "export", base64: body["data"] as? String ?? "")
        default:
            break
        }
    }

    /// Answers a pending request (Face ID, purchase, download) in the page: window.__hubBio(id, ok, value).
    private func reply(_ id: String, _ result: Result<String, FaceID.Failure>) {
        pushStatus()
        let ok: Bool, value: String
        switch result {
        case .success(let v): ok = true; value = v
        case .failure(let e): ok = false; value = e.message
        }
        web.evaluateJavaScript("window.__hubBio && window.__hubBio(\(Self.js(id)), \(ok), \(Self.js(value)))", completionHandler: nil)
    }

    private func fetchCatalog(_ id: String) {
        var request = URLRequest(url: Self.catalogURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.httpShouldHandleCookies = false
        let session = URLSession(configuration: .ephemeral)   // no cookies, no cache, nothing remembered
        session.dataTask(with: request) { [weak self] data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let result: Result<String, FaceID.Failure>
            if error != nil {
                result = .failure(FaceID.Failure(message: "Couldn't reach the update server. Check your connection."))
            } else if status != 200 {
                result = .failure(FaceID.Failure(message: "Download failed (HTTP \(status))"))
            } else if let data, data.count <= Self.catalogMaxBytes, let text = String(data: data, encoding: .utf8) {
                result = .success(text)
            } else {
                result = .failure(FaceID.Failure(message: "The update file is too large or unreadable."))
            }
            DispatchQueue.main.async { self?.reply(id, result) }
        }.resume()
        session.finishTasksAndInvalidate()
    }

    @objc private func pushStatus() {
        web.evaluateJavaScript("window.HubBridge && window.HubBridge._setStatus(\(faceID.statusJSON()))", completionHandler: nil)
    }

    private func pushStoreStatus() {
        web.evaluateJavaScript("window.HubBridge && window.HubBridge._setStore(\(store.statusJSON()))", completionHandler: nil)
    }

    private static func js(_ s: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [s]),
              let array = String(data: data, encoding: .utf8) else { return "\"\"" }
        return String(array.dropFirst().dropLast())   // ["…"] -> "…"
    }

    /// Exports and backups go to the share sheet, where she can Save to Files, AirDrop or email them.
    private func share(name: String, base64: String) {
        guard let data = Data(base64Encoded: base64) else { return }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("exports", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let safe = (name as NSString).lastPathComponent
        let file = dir.appendingPathComponent(safe.isEmpty ? "export" : safe)
        do { try data.write(to: file, options: [.atomic, .completeFileProtection]) } catch { return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: dir) }
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 40, width: 1, height: 1)
        topController().present(sheet, animated: true)
    }

    // MARK: - Navigation: only the bundled app loads here; organisations' websites open in Safari.

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == Self.scheme && url.host == Self.host { return decisionHandler(.allow) }
        openOutside(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { openOutside(url) }   // target="_blank" links
        return nil
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: Self.home))   // data is saved; she just unlocks again
    }

    private func openOutside(_ url: URL) {
        guard let scheme = url.scheme?.lowercased(), Self.external.contains(scheme) else { return }
        UIApplication.shared.open(url)
    }

    // MARK: - alert(), confirm() and prompt() from the page

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        show(alert, orElse: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        show(alert) { completionHandler(false) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(alert.textFields?.first?.text ?? "") })
        show(alert) { completionHandler(nil) }
    }

    /// WebKit requires every panel's completion handler to be called, even if the alert can't be shown.
    private func show(_ alert: UIAlertController, orElse fallback: @escaping () -> Void) {
        let top = topController()
        guard view.window != nil, !top.isBeingDismissed, !top.isBeingPresented else { return fallback() }
        top.present(alert, animated: true)
    }

    private func topController() -> UIViewController {
        var top: UIViewController = self
        while let next = top.presentedViewController { top = next }
        return top
    }
}

/// WKUserContentController keeps a strong reference to its handlers; this avoids a retain cycle.
private final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}
