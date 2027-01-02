import Combine
import UIKit
import WebKit

/// Les menus de la barre du bas. Chacun a sa propre fenêtre du site, qui reste ouverte.
enum Tab: String, CaseIterable, Identifiable {
    case home, reels, direct, profile

    var id: String { rawValue }

    var name: String {
        switch self {
        case .home: return "Accueil"
        case .reels: return "Reels"
        case .direct: return "Messages"
        case .profile: return "Profil"
        }
    }

    /// Nom de l'icône dans les images de l'appli (galerie Phosphor).
    var icon: String {
        switch self {
        case .home: return "house"
        case .reels: return "monitor-play"
        case .direct: return "paper-plane-tilt"
        case .profile: return "user-circle"
        }
    }

    func root(_ me: String) -> String {
        switch self {
        case .home: return "/"
        case .reels: return "/reels/"
        case .direct: return "/direct/inbox/"
        case .profile: return me.isEmpty ? "/" : "/\(me)/"
        }
    }

    /// Les Reels n'ont leur menu que si les réglages les laissent ouverts.
    static func visible(_ options: Options) -> [Tab] {
        options.reels == .all ? allCases : [.home, .direct, .profile]
    }
}

/// Ce que dose.js dit de la page.
struct PageState: Equatable {
    var path = "/"
    var reel = false
    var noVideo = false
    /// La barre du bas a sa place sur cette page.
    var bar = true
    /// La loupe n'a pas pu être placée dans la page : l'appli la montre en haut.
    var search = false
    /// Le site n'a pas mis de flèche de retour : l'appli montre la sienne.
    var back = false
    /// La page a quelque chose à montrer.
    var ready = false
    /// Le site demande de se connecter.
    var login = false
    /// La conversation ouverte et le nom de la personne.
    var chat = ""
    var person = ""

    var inMessages: Bool { path.hasPrefix("/direct") || path.hasPrefix("/u/direct") }
    var inStory: Bool { path.hasPrefix("/stories/") }
    var signingIn: Bool {
        login || ["/accounts/login", "/accounts/emailsignup", "/accounts/password", "/accounts/onetap",
                  "/challenge", "/auth_platform"].contains { path.hasPrefix($0) }
    }
}

/// Sans la barre « précédent, suivant, OK » d'iOS : elle éloignait du clavier la ligne où l'on écrit.
final class SiteView: WKWebView {
    override var inputAccessoryView: UIView? { nil }
}

/// Une fenêtre du site, avec son image quand on la quitte.
@MainActor
final class Page {
    let tab: Tab
    let view: SiteView
    /// Ce qui glisse à l'écran : la page et, le temps qu'elle se redessine, son image.
    let box = UIView()
    let refresh = UIRefreshControl()
    var state = PageState()
    var failed = false
    /// iOS a fermé la page pour libérer de la mémoire : elle se recharge quand on y revient.
    var dead = false
    var lastURL: URL
    var watchers: Set<AnyCancellable> = []
    private var cover: UIView?
    /// L'ancienne page et le sens du glissement, le temps que la nouvelle se dessine.
    private var turning: (old: UIView, way: CGFloat)?
    private var slide: UIViewPropertyAnimator?

    init(tab: Tab, url: URL) {
        self.tab = tab
        lastURL = url
        state.path = url.path.isEmpty ? "/" : url.path
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        // Le site démarre ses vidéos sans le son. Ceci permet à dose.js de le garder une fois activé.
        config.mediaTypesRequiringUserActionForPlayback = []
        // Sans ce suffixe, le site ne reconnaît pas toujours Safari.
        config.applicationNameForUserAgent = "Version/17.0 Mobile/15E148 Safari/604.1"
        if #available(iOS 17.0, *) {
            // Hors de l'écran, les messages restent à jour au ralenti. Les autres pages s'arrêtent.
            config.preferences.inactiveSchedulingPolicy = tab == .direct ? .throttle : .suspend
        }
        view = SiteView(frame: CGRect(x: 0, y: 0, width: 390, height: 700), configuration: config)
        view.allowsBackForwardNavigationGestures = true
        view.allowsLinkPreview = false // l'aperçu des liens au long appui fait « page web »
        view.scrollView.refreshControl = refresh
        view.isOpaque = false
        view.backgroundColor = .clear
        box.frame = view.frame
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        box.addSubview(view)
        // La page suit déjà le clavier (voir MainView). Sans ceci, WebKit la décale une deuxième fois.
        for name in [UIResponder.keyboardWillShowNotification, UIResponder.keyboardWillHideNotification,
                     UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardDidChangeFrameNotification] {
            NotificationCenter.default.removeObserver(view, name: name, object: nil)
        }
    }

    func install(_ scripts: [String]) {
        let controller = view.configuration.userContentController
        controller.removeAllUserScripts()
        var first = "window.__doseTab = \"\(tab.rawValue)\";"
        #if DEBUG
        // L'ordinateur qui fait tourner l'iPhone virtuel est trop lent pour lire les vidéos du faux compte.
        if ProcessInfo.processInfo.environment["DOSE_ESSAI"] != nil { first += "window.__calme = true;" }
        #endif
        for source in [first] + scripts {
            controller.addUserScript(
                WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
    }

    /// Appelle une fonction de dose.js.
    func run(_ call: String) {
        view.evaluateJavaScript("window.__dose && window.__dose.\(call); null", completionHandler: nil)
    }

    func go(_ path: String) {
        guard let data = try? JSONEncoder().encode(path), let text = String(data: data, encoding: .utf8) else { return }
        run("go(\(text))")
    }

    /// Dans une conversation ou une story, tirer vers le bas ne recharge pas la page.
    func settle() {
        let fixed = !state.chat.isEmpty || state.inStory
        view.scrollView.bounces = !fixed
        let wanted = fixed ? nil : refresh
        if view.scrollView.refreshControl !== wanted { view.scrollView.refreshControl = wanted }
    }

    // MARK: Ouvrir et fermer une page dans un menu

    /// `way` : 1 pour une page qui s'ouvre, -1 pour un retour. L'ancienne reste affichée jusqu'à `arrived`.
    func turn(_ way: CGFloat) {
        endTurn()
        guard view.window != nil, !UIAccessibility.isReduceMotionEnabled,
              let old = view.snapshotView(afterScreenUpdates: false) else { return }
        old.frame = box.bounds
        old.isUserInteractionEnabled = false
        box.addSubview(old)
        turning = (old, way)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self, weak old] in
            if let self, let old, self.turning?.old === old, self.slide == nil { self.arrived() }
        }
    }

    /// La nouvelle page est dessinée : elle glisse à sa place.
    func arrived() {
        guard let (old, way) = turning, slide == nil else { return }
        let width = box.bounds.width
        if way > 0 { box.bringSubviewToFront(view) }
        view.transform = CGAffineTransform(translationX: way > 0 ? width : -width * 0.3, y: 0)
        let slide = UIViewPropertyAnimator(duration: 0.32, dampingRatio: 1) { [view] in
            view.transform = .identity
            old.transform = CGAffineTransform(translationX: way > 0 ? -width * 0.3 : width, y: 0)
        }
        slide.addCompletion { [weak self] _ in self?.endTurn() }
        self.slide = slide
        slide.startAnimation()
    }

    private func endTurn() {
        guard let old = turning?.old else { return }
        turning = nil
        if let slide, slide.state == .active {
            slide.stopAnimation(true)
        }
        slide = nil
        view.transform = .identity
        old.removeFromSuperview()
    }

    /// La page quitte l'écran : on garde son image, et ses vidéos s'arrêtent.
    func leave() {
        view.endEditing(true)
        endTurn()
        keepCover()
        view.setAllMediaPlaybackSuspended(true)
    }

    func keepCover() {
        cover?.removeFromSuperview()
        cover = box.snapshotView(afterScreenUpdates: false)
    }

    /// La page revient : son image la couvre le temps qu'elle se redessine.
    func enter() {
        view.setAllMediaPlaybackSuspended(false)
        guard let cover else { return }
        self.cover = nil
        guard cover.bounds.size == box.bounds.size, !dead else { return }
        cover.isUserInteractionEnabled = false
        box.addSubview(cover)
        UIView.animate(withDuration: 0.12, delay: 0.4, options: .allowUserInteraction) {
            cover.alpha = 0
        } completion: { _ in
            cover.removeFromSuperview()
        }
    }

    func close() {
        watchers.removeAll()
        view.stopLoading()
        view.configuration.userContentController.removeAllScriptMessageHandlers()
        box.removeFromSuperview()
    }
}

/// Montre une page et fait glisser d'un menu à l'autre.
final class Stage: UIView {
    private var shown: UIView?
    private var move: UIViewPropertyAnimator?

    override init(frame: CGRect) {
        super.init(frame: frame)
        clipsToBounds = true
    }

    required init?(coder: NSCoder) { fatalError("non utilisé") }

    /// `way` : 1 quand la nouvelle page arrive de la droite, -1 de la gauche, 0 sans glisser.
    func show(_ box: UIView, way: CGFloat) {
        finish()
        let old = shown
        shown = box
        place(box)
        box.accessibilityElementsHidden = false
        addSubview(box) // au-dessus
        guard let old, old !== box else { return }
        guard way != 0, window != nil, !UIAccessibility.isReduceMotionEnabled else { return old.removeFromSuperview() }
        box.transform = CGAffineTransform(translationX: way * bounds.width, y: 0)
        let move = UIViewPropertyAnimator(duration: 0.3, dampingRatio: 1) {
            box.transform = .identity
            old.transform = CGAffineTransform(translationX: -way * self.bounds.width, y: 0)
        }
        move.addCompletion { [weak self] _ in
            old.transform = .identity
            if self?.shown !== old { old.removeFromSuperview() }
        }
        self.move = move
        move.startAnimation()
    }

    /// Prépare une page derrière celle que l'on regarde.
    func warm(_ box: UIView) {
        guard box !== shown else { return }
        place(box)
        box.accessibilityElementsHidden = true
        insertSubview(box, at: 0)
    }

    func cool(_ box: UIView) {
        if box !== shown { box.removeFromSuperview() }
    }

    /// Un nouvel appui pendant le glissement : on le termine d'abord.
    private func finish() {
        guard let move, move.state == .active else { return }
        move.stopAnimation(false)
        move.finishAnimation(at: .end)
        self.move = nil
    }

    private func place(_ box: UIView) {
        box.bounds = CGRect(origin: .zero, size: bounds.size)
        box.center = CGPoint(x: bounds.midX, y: bounds.midY)
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        subviews.forEach(place)
    }
}
