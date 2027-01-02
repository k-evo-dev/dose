import Combine
import SwiftUI
import WebKit

/// Ce que l'appli demande au site (voir Web/dose.js).
struct WebConfig: Encodable, Equatable {
    var reels: ReelMode
    var ads: Bool
    var suggestions: Bool
    var grey: Bool
    var color: String?
    var videosLeft: Bool
    var paused: Bool
}

@MainActor
final class Browser: NSObject, ObservableObject {
    @Published private(set) var path = "/"
    @Published private(set) var reel = false
    @Published private(set) var noVideo = false
    /// La page descend : la barre du haut se réduit.
    @Published private(set) var small = false
    /// Hauteur prise par le clavier : la page s'arrête juste au-dessus.
    @Published private(set) var keyboard: CGFloat = 0
    @Published private(set) var progress = 1.0
    @Published private(set) var loading = false
    @Published private(set) var failed = false

    let view: WKWebView
    var onVideo: () -> Void = {}

    private static let home = URL(string: "https://www.instagram.com/")!
    private var lastURL = Browser.home
    private var watchers: Set<AnyCancellable> = []
    private let script: String

    override init() {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        // Le site démarre ses vidéos sans le son. Ceci permet à dose.js de le garder une fois activé.
        config.mediaTypesRequiringUserActionForPlayback = []
        // Sans ce suffixe, le site ne reconnaît pas toujours Safari.
        config.applicationNameForUserAgent = "Version/17.0 Mobile/15E148 Safari/604.1"
        view = WKWebView(frame: .zero, configuration: config)
        script = Bundle.main.url(forResource: "dose", withExtension: "js")
            .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
        super.init()

        view.configuration.userContentController.add(self, name: "dose")
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pulled), for: .valueChanged)
        view.scrollView.refreshControl = refresh

        // La page suit déjà le clavier (voir MainView). Sans ceci, WebKit la décale une deuxième fois.
        let center = NotificationCenter.default
        for name in [UIResponder.keyboardWillShowNotification, UIResponder.keyboardWillHideNotification,
                     UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardDidChangeFrameNotification] {
            center.removeObserver(view, name: name, object: nil)
        }
        center.publisher(for: UIResponder.keyboardWillChangeFrameNotification)
            .merge(with: center.publisher(for: UIResponder.keyboardWillHideNotification))
            .sink { [weak self] note in self?.keyboardMoved(note) }
            .store(in: &watchers)

        view.publisher(for: \.estimatedProgress)
            .sink { [weak self] value in self?.progress = value }
            .store(in: &watchers)
        view.publisher(for: \.isLoading)
            .sink { [weak self] value in
                self?.loading = value
                if !value { self?.view.scrollView.refreshControl?.endRefreshing() }
            }
            .store(in: &watchers)
    }

    /// Messages, et pages de connexion : jamais bloqués quand l'option est active.
    var inMessages: Bool { path.hasPrefix("/direct") || path.hasPrefix("/u/direct") }
    var inStory: Bool { path.hasPrefix("/stories/") }
    var signingIn: Bool {
        ["/accounts/login", "/accounts/emailsignup", "/accounts/password", "/accounts/onetap",
         "/challenge", "/auth_platform"].contains { path.hasPrefix($0) }
    }

    func apply(_ config: WebConfig) {
        guard let data = try? JSONEncoder().encode(config),
              let json = String(data: data, encoding: .utf8) else { return }
        let controller = view.configuration.userContentController
        controller.removeAllUserScripts()
        for source in ["window.__doseConfig = \(json);", script] {
            controller.addUserScript(
                WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        view.evaluateJavaScript("window.__dose && window.__dose.apply(\(json)); null", completionHandler: nil)
    }

    func open(_ url: URL) {
        failed = false
        lastURL = url
        view.load(URLRequest(url: url))
    }

    func openHome() {
        #if DEBUG
        if openTrial() { return }
        #endif
        open(Browser.home)
    }

    #if DEBUG
    /// Essai sur l'iPhone virtuel : un faux compte à la place du site, puis une action.
    private func openTrial() -> Bool {
        let environment = ProcessInfo.processInfo.environment
        guard let file = environment["DOSE_ESSAI"],
              let html = try? String(contentsOfFile: file, encoding: .utf8) else { return false }
        view.loadHTMLString(html, baseURL: Browser.home)
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
            self?.view.evaluateJavaScript((environment["DOSE_ACTION"] ?? "") + ";null", completionHandler: nil)
            if environment["DOSE_CLAVIER"] != nil { // ouvre le vrai clavier
                let field = UITextField()
                self?.view.window?.addSubview(field)
                field.becomeFirstResponder()
            }
        }
        return true
    }
    #endif

    func openMessages() { open(URL(string: "https://www.instagram.com/direct/inbox/")!) }

    func back() {
        if view.canGoBack { view.goBack() } else { openHome() }
    }

    func reload() {
        if failed || view.url == nil { open(lastURL) } else { view.reload() }
    }

    func forgetEverything() {
        WKWebsiteDataStore.default().removeData(
            ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast
        ) { [weak self] in
            Task { @MainActor in self?.openHome() }
        }
    }

    static func isInstagram(_ url: URL) -> Bool {
        guard url.scheme == "https", let host = url.host else { return false }
        return host == "instagram.com" || host.hasSuffix(".instagram.com")
    }

    private func keyboardMoved(_ note: Notification) {
        let frame = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect ?? .zero
        let hiding = note.name == UIResponder.keyboardWillHideNotification || frame.isEmpty
        let height = hiding ? 0 : max(0, UIScreen.main.bounds.maxY - frame.minY)
        guard height != keyboard else { return }
        let time = note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
        withAnimation(.easeOut(duration: time)) { keyboard = height }
        view.evaluateJavaScript("window.__dose && window.__dose.keyboard(\(height > 0)); null", completionHandler: nil)
    }

    @objc private func pulled() { reload() }

    /// Les liens vers d'autres sites s'ouvrent dans Safari.
    private func staysHere(_ url: URL) -> Bool {
        guard let host = url.host else { return true }
        if host == "l.instagram.com" { return false }
        return ["instagram.com", "facebook.com", "meta.com"].contains {
            host == $0 || host.hasSuffix("." + $0)
        }
    }

    private func failedLoading(_ error: Error) {
        // Une navigation annulée ou bloquée par nos filtres n'est pas une panne.
        let error = error as NSError
        guard error.domain == NSURLErrorDomain, error.code != NSURLErrorCancelled else { return }
        if let url = error.userInfo[NSURLErrorFailingURLErrorKey] as? URL { lastURL = url }
        failed = true
    }
}

extension Browser: WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        switch body["type"] as? String {
        case "video":
            onVideo()
        case "bar":
            small = body["small"] as? Bool ?? false
        case "page":
            path = body["path"] as? String ?? "/"
            reel = body["reel"] as? Bool ?? false
            noVideo = body["noVideo"] as? Bool ?? false
        default:
            break
        }
    }
}

extension Browser: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else { return .cancel }
        guard ["http", "https"].contains(url.scheme ?? "") else {
            // instagram:// et autres : ne pas repartir vers l'appli officielle.
            return ["about", "blob", "data"].contains(url.scheme ?? "") ? .allow : .cancel
        }
        if navigationAction.targetFrame?.isMainFrame == true, !staysHere(url) {
            if navigationAction.navigationType == .linkActivated { _ = await UIApplication.shared.open(url) }
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, ["http", "https"].contains(url.scheme ?? "") {
            if staysHere(url) { open(url) } else { UIApplication.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        failed = false
        small = false
        // Sur Instagram, c'est dose.js qui donne l'adresse. Ailleurs (Facebook), elle vient d'ici.
        if let url = webView.url, Browser.isInstagram(url) { return }
        path = webView.url?.path ?? "/"
        reel = false
        noVideo = false
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        failedLoading(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failedLoading(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}

struct WebContainer: UIViewRepresentable {
    let browser: Browser
    let dark: Bool

    func makeUIView(context: Context) -> WKWebView { browser.view }

    func updateUIView(_ view: WKWebView, context: Context) {
        // Le site d'Instagram suit ce réglage pour passer en clair ou en sombre.
        view.overrideUserInterfaceStyle = dark ? .dark : .light
    }
}
