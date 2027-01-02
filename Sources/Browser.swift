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

/// Les pages du site, une par menu. Passer de l'une à l'autre ne recharge rien.
@MainActor
final class Browser: NSObject, ObservableObject {
    @Published private(set) var tab = Tab.home
    /// La page affichée.
    @Published private(set) var now: PageState
    @Published private(set) var me = UserDefaults.standard.string(forKey: "me") ?? "" {
        didSet { UserDefaults.standard.set(me, forKey: "me") }
    }
    @Published private(set) var unread = ""
    /// Hauteur prise par le clavier : la page s'arrête juste au-dessus.
    @Published private(set) var keyboard: CGFloat = 0
    @Published private(set) var loading = false
    @Published private(set) var failed = false

    let stage = Stage()
    var onVideo: () -> Void = {}

    private var pages: [Tab: Page] = [:]
    private let script: String
    private var settings = "{}"
    private var paused = true
    private var watchers: Set<AnyCancellable> = []
    /// Les pages déjà préparées d'avance.
    private var warmed: Set<Tab> = []
    /// Assez de mémoire pour garder tous les menus ouverts (iPhone 12 et plus récents, entre autres).
    private let roomy = ProcessInfo.processInfo.physicalMemory > 3_500_000_000

    override init() {
        script = Bundle.main.url(forResource: "dose", withExtension: "js")
            .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
        now = PageState()
        super.init()
        now.bar = !me.isEmpty
        stage.show(site(.home).box, way: 0)

        let center = NotificationCenter.default
        center.publisher(for: UIResponder.keyboardWillChangeFrameNotification)
            .merge(with: center.publisher(for: UIResponder.keyboardWillHideNotification),
                   center.publisher(for: UIResponder.keyboardDidHideNotification))
            .sink { [weak self] note in self?.keyboardMoved(note) }
            .store(in: &watchers)
        center.publisher(for: UIApplication.didReceiveMemoryWarningNotification)
            .sink { [weak self] _ in self?.closeOthers() }
            .store(in: &watchers)
    }

    private var current: Page { site(tab) }

    private static func url(_ path: String) -> URL {
        URL(string: path, relativeTo: URL(string: "https://www.instagram.com"))?.absoluteURL
            ?? URL(string: "https://www.instagram.com/")!
    }

    /// La page d'un menu, créée au premier appel.
    private func site(_ tab: Tab) -> Page {
        if let page = pages[tab] { return page }
        let page = Page(tab: tab, url: Browser.url(tab.root(me)))
        page.state.bar = !me.isEmpty
        pages[tab] = page
        page.view.configuration.userContentController.add(self, name: "dose")
        page.view.navigationDelegate = self
        page.view.uiDelegate = self
        page.refresh.addTarget(self, action: #selector(pulled), for: .valueChanged)
        page.install(["window.__doseConfig = \(settings);", script])
        page.view.publisher(for: \.isLoading)
            .sink { [weak self, weak page] value in
                guard let self, let page else { return }
                if page.tab == self.tab { self.loading = value }
                if !value {
                    page.refresh.endRefreshing()
                    if page.view.url != nil, !page.state.ready {
                        page.state.ready = true
                        self.publish(page)
                    }
                    self.loaded(page)
                }
            }
            .store(in: &page.watchers)
        return page
    }

    private func owner(of view: WKWebView?) -> Page? { pages.values.first { $0.view === view } }

    /// Montre l'état de la page affichée.
    private func publish(_ page: Page) {
        guard page.tab == tab else { return }
        if now != page.state { now = page.state }
        if failed != page.failed { failed = page.failed }
    }

    // MARK: Menus

    /// Ouvre un menu, à sa première page ou à une adresse précise.
    func select(_ next: Tab, path: String? = nil, way: CGFloat = 0) {
        // Pas encore connecté : tout se passe dans la première page.
        guard next == .home || !me.isEmpty else { return current.go(path ?? next.root(me)) }
        guard next != tab else {
            if let path { current.go(path) } else { current.run("top()") }
            return
        }
        let old = current
        let new = site(next)
        old.leave()
        tab = next
        publish(new)
        loading = new.view.isLoading
        stage.show(new.box, way: way)
        new.enter()
        if new.view.url == nil {
            load(Browser.url(path ?? next.root(me)), in: new)
        } else if new.dead {
            new.dead = false
            new.view.reload()
        } else if let path, path != new.state.path {
            if new.view.isLoading { load(Browser.url(path), in: new) } else { new.go(path) }
        }
        if next == .direct { unread = "" }
        if !roomy { closeOthers(keep: old.tab) }
    }

    /// Une fois l'accueil chargé, les messages puis le profil se préparent derrière : ils s'ouvrent sans attendre.
    private func loaded(_ page: Page) {
        guard roomy, page.view.url != nil, !me.isEmpty else { return }
        for next in [Tab.direct, .profile] where pages[next] == nil && !warmed.contains(next) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in self?.warm(next) }
            return
        }
    }

    private func warm(_ next: Tab) {
        guard pages[next] == nil, !me.isEmpty, !paused, !now.signingIn else { return }
        // Jamais pendant que le doigt fait défiler : préparer une page demande beaucoup à l'iPhone.
        let scroll = current.view.scrollView
        if scroll.isDragging || scroll.isDecelerating {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.warm(next) }
            return
        }
        warmed.insert(next)
        let page = site(next)
        page.view.setAllMediaPlaybackSuspended(true)
        stage.warm(page.box)
        load(Browser.url(next.root(me)), in: page)
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self, weak page] in
            guard let self, let page, page.tab != self.tab, page.box.superview != nil else { return }
            page.keepCover()
            self.stage.cool(page.box)
        }
    }

    private func closeOthers(keep: Tab? = nil) {
        for (name, page) in pages where name != tab && name != keep {
            page.close()
            pages[name] = nil
        }
    }

    // MARK: Réglages et conversations

    func apply(_ config: WebConfig) {
        guard let data = try? JSONEncoder().encode(config),
              let json = String(data: data, encoding: .utf8) else { return }
        settings = json
        paused = config.paused
        for page in pages.values {
            page.install(["window.__doseConfig = \(json);", script])
            page.run("apply(\(json))")
        }
        if !paused, let home = pages[.home], !home.view.isLoading { loaded(home) }
    }

    /// Fond et couleurs de la conversation ouverte.
    func wear(_ look: String) { current.run("wear(\(look))") }

    func search() { current.run("search()") }

    // MARK: Adresses

    private func load(_ url: URL, in page: Page) {
        page.failed = false
        page.dead = false
        page.lastURL = url
        publish(page)
        #if DEBUG
        if let html = Browser.trial {
            // Pas loadHTMLString : WebKit n'y garde pas d'historique, et « retour » n'y ferait rien.
            page.view.loadSimulatedRequest(URLRequest(url: url), responseHTML: html)
            return
        }
        #endif
        page.view.load(URLRequest(url: url))
    }

    #if DEBUG
    /// Essai sur l'iPhone virtuel : un faux compte à la place du site.
    private static let trial = ProcessInfo.processInfo.environment["DOSE_ESSAI"]
        .flatMap { try? String(contentsOfFile: $0, encoding: .utf8) }
    #endif

    var opened: Bool { current.view.url != nil || loading }

    func open(_ url: URL) {
        if tab != .home { select(.home) }
        load(url, in: current)
    }

    func openHome() { open(Browser.url("/")) }

    func openMessages() {
        if me.isEmpty { open(Browser.url(Tab.direct.root(me))) } else { select(.direct) }
    }

    func back() {
        if me.isEmpty || !Browser.isInstagram(current.view.url ?? Browser.url("/")) {
            if current.view.canGoBack { current.view.goBack() } else { openHome() }
        } else {
            current.run("back()")
        }
    }

    func reload() {
        if current.failed || current.view.url == nil { load(current.lastURL, in: current) } else { current.view.reload() }
    }

    func forgetEverything() {
        WKWebsiteDataStore.default().removeData(
            ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast
        ) { [weak self] in
            Task { @MainActor in
                self?.signedOut()
                self?.openHome()
            }
        }
    }

    /// Plus de compte connecté : il ne reste que la page de connexion.
    private func signedOut() {
        if me.isEmpty { return }
        me = ""
        unread = ""
        warmed = []
        closeOthers()
    }

    static func isInstagram(_ url: URL) -> Bool {
        guard url.scheme == "https", let host = url.host else { return false }
        return host == "instagram.com" || host.hasSuffix(".instagram.com")
    }

    private func keyboardMoved(_ note: Notification) {
        let frame = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect ?? .zero
        let hiding = note.name != UIResponder.keyboardWillChangeFrameNotification || frame.isEmpty
        let height = hiding ? 0 : max(0, UIScreen.main.bounds.maxY - frame.minY)
        guard height != keyboard else { return }
        let time = note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
        withAnimation(.easeOut(duration: max(time, 0.2))) { keyboard = height }
        current.run("keyboard(\(height > 0))")
        // iOS décale parfois la page pour montrer le champ, et l'oublie ensuite.
        let scroll = current.view.scrollView
        if !current.state.chat.isEmpty { scroll.setContentOffset(CGPoint(x: 0, y: -scroll.adjustedContentInset.top), animated: false) }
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

    private func failedLoading(_ view: WKWebView, _ error: Error) {
        // Une navigation annulée ou bloquée par nos filtres n'est pas une panne.
        let error = error as NSError
        guard let page = owner(of: view), error.domain == NSURLErrorDomain, error.code != NSURLErrorCancelled else { return }
        if let url = error.userInfo[NSURLErrorFailingURLErrorKey] as? URL { page.lastURL = url }
        page.failed = true
        publish(page)
    }
}

extension Browser: WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let page = owner(of: message.webView) else { return }
        let flag = { (name: String) in body[name] as? Bool ?? false }
        let text = { (name: String) in body[name] as? String ?? "" }
        switch body["type"] as? String {
        case "video":
            onVideo()
        case "page":
            page.state.path = text("path")
            page.state.reel = flag("reel")
            page.state.noVideo = flag("noVideo")
            page.state.bar = flag("bar")
            page.state.search = flag("search")
            page.state.login = flag("login")
            page.state.back = flag("back")
            page.state.ready = page.state.ready || flag("ready")
            page.settle()
            publish(page)
            if page.state.signingIn, page.tab == tab, !me.isEmpty, page.state.login { signedOut() }
        case "turn":
            if page.tab == tab { page.turn(body["way"] as? Int == -1 ? -1 : 1) }
        case "arrived":
            page.arrived()
        case "chat":
            page.state.chat = text("id")
            page.state.person = text("name")
            page.settle()
            publish(page)
        case "me":
            let name = text("name")
            guard !name.isEmpty, name.allSatisfy({ $0.isLetter || $0.isNumber || "._".contains($0) }) else { return }
            if name != me { // première connexion, ou autre compte
                me = name
                warmed = []
                closeOthers()
                loaded(page)
            }
            unread = tab == .direct ? "" : text("unread")
        case "open":
            guard page.tab == tab, let next = Tab(rawValue: text("tab")),
                  text("path").hasPrefix("/"), !text("path").hasPrefix("//") else { return }
            select(next, path: text("path"), way: 1)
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
            if staysHere(url), let page = owner(of: webView) { load(url, in: page) } else { UIApplication.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        guard let page = owner(of: webView) else { return }
        page.failed = false
        // Sur Instagram, c'est dose.js qui donne l'adresse. Ailleurs (Facebook), elle vient d'ici.
        if let url = webView.url, !Browser.isInstagram(url) {
            page.state = PageState(path: url.path, bar: false, ready: true)
        } else {
            page.state.ready = false
        }
        // Une page neuve : elle redira quelle conversation est ouverte, et reprendra ses couleurs.
        page.state.chat = ""
        page.state.person = ""
        publish(page)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        failedLoading(webView, error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failedLoading(webView, error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard let page = owner(of: webView) else { return }
        if page.tab == tab { webView.reload() } else { page.dead = true }
    }
}

struct WebContainer: UIViewRepresentable {
    let browser: Browser
    let dark: Bool

    func makeUIView(context: Context) -> Stage { browser.stage }

    func updateUIView(_ stage: Stage, context: Context) {
        // Le site d'Instagram suit ce réglage pour passer en clair ou en sombre.
        stage.overrideUserInterfaceStyle = dark ? .dark : .light
    }
}
