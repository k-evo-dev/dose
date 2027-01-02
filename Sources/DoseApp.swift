import SwiftUI

@main
struct DoseApp: App {
    @StateObject private var store = Store()
    @StateObject private var browser = Browser()

    var body: some Scene {
        WindowGroup {
            MainView()
                .environmentObject(store)
                .environmentObject(browser)
                .tint(.violet)
        }
    }
}

enum Gate { case night, time, videos }

/// La conversation dont on change le fond.
struct Chat: Identifiable {
    let id: String
    let person: String
}

struct MainView: View {
    @EnvironmentObject private var store: Store
    @EnvironmentObject private var browser: Browser
    @Environment(\.scenePhase) private var phase
    @State private var settings = false
    @State private var dressing: Chat?
    @State private var warning = false
    @State private var started = false

    @State private var clock = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    /// Ce qui bloque Instagram en ce moment.
    private var gate: Gate? {
        if browser.now.signingIn { return nil }
        if !freeMessages {
            if store.isNight { return .night }
            if store.remaining == 0 { return .time }
        }
        return browser.now.noVideo ? .videos : nil
    }

    private var freeMessages: Bool { store.options.messagesAlways && browser.now.inMessages }

    private var counting: Bool {
        phase == .active && store.welcomed && !settings && gate == nil && !browser.failed
            && !browser.now.signingIn && !freeMessages
    }

    private var config: WebConfig {
        WebConfig(reels: store.options.reels, ads: store.options.hideAds,
                  suggestions: store.options.hideSuggestions, grey: store.greyPhotos,
                  color: store.options.look == .custom ? store.options.color : nil,
                  videosLeft: store.videosLeft,
                  paused: gate == .night || gate == .time || settings || !store.welcomed)
    }

    /// Les stories prennent tout l'écran, sans la barre du haut.
    private var story: Bool { browser.now.inStory && gate == nil && !browser.failed }

    private var oneReel: Bool { browser.now.reel && store.options.reels == .single && gate == nil && browser.keyboard == 0 }

    private var bar: Bool { browser.now.bar && gate == nil && !browser.failed && browser.keyboard == 0 && !oneReel }

    private var background: Color {
        if story { return .black }
        switch store.options.look {
        case .light: return .white
        case .dark: return Color(hex: "#0C1014")
        case .custom: return Color(hex: store.options.color)
        }
    }

    private var dark: Bool {
        store.options.look == .dark || store.options.look == .custom && !Color.isLight(store.options.color)
    }

    /// La conversation ouverte et son apparence, à envoyer à la page quand l'une des deux change.
    private struct Dress: Equatable {
        let chat: String
        let look: ChatLook?
    }
    private var dress: Dress { Dress(chat: browser.now.chat, look: store.looks[browser.now.chat]) }

    var body: some View {
        content
            .preferredColorScheme(!store.welcomed || dark || story ? .dark : .light)
            .onAppear(perform: start)
            .onChange(of: config) { browser.apply($0) }
            .onChange(of: dress) { wear($0) }
            .onChange(of: phase) { if $0 != .active { store.keep() } }
            .onReceive(clock) { _ in tick() }
            .onOpenURL(perform: open)
            .sheet(isPresented: $settings) { SettingsView() }
            .sheet(item: $dressing) { ChatLookView(chat: $0.id, person: $0.person).presentationDetents([.medium, .large]) }
    }

    @ViewBuilder private var content: some View {
        if store.welcomed {
            VStack(spacing: 0) {
                if !story { topBar }
                ZStack(alignment: .top) {
                    WebContainer(browser: browser, dark: dark)
                        .accessibilityHidden(gate != nil || browser.failed)
                    if browser.loading {
                        GeometryReader { geo in
                            Color.sun.frame(width: geo.size.width * browser.progress, height: 3)
                        }
                        .frame(height: 3)
                        .accessibilityHidden(true)
                    }
                    if let gate {
                        GateView(gate: gate)
                    } else if browser.failed {
                        FailureView()
                    }
                    if warning { warningBanner }
                }
                if oneReel { ReelBar() }
            }
            .padding(.bottom, browser.keyboard)
            .background(background.ignoresSafeArea())
            // La place du clavier est réservée par la marge ci-dessus.
            .ignoresSafeArea(edges: .bottom)
            .overlay { bottomBar.ignoresSafeArea(.keyboard) }
        } else {
            WelcomeView()
        }
    }

    private var topBar: some View {
        TopBar(background: background,
               search: browser.now.search && gate == nil ? { browser.search() } : nil,
               dress: !browser.now.chat.isEmpty && gate == nil
                   ? { dressing = Chat(id: browser.now.chat, person: browser.now.person) } : nil) { settings = true }
    }

    /// À la hauteur de la vraie appli : un peu dans la zone du trait, en bas des iPhone sans bouton.
    private var bottomBar: some View {
        GeometryReader { geo in
            GlassBar()
                .padding(.bottom, geo.safeAreaInsets.bottom > 0 ? -12 : 10)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                .opacity(bar ? 1 : 0)
                .allowsHitTesting(bar)
                .accessibilityHidden(!bar)
                .animation(.easeOut(duration: 0.15), value: bar)
        }
    }

    private var warningBanner: some View {
        Text("Plus que 5 minutes aujourd’hui")
            .font(.subheadline.weight(.semibold))
            .foregroundColor(.ink)
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .background(Color.sun, in: Capsule())
            .padding(.top, 12)
            .onTapGesture { warning = false }
    }

    private func start() {
        guard !started else { return }
        started = true
        browser.onVideo = { [weak store] in store?.addVideo() }
        browser.apply(config)
        // Un lien dose:// a pu ouvrir une page avant l'affichage.
        if !browser.opened { browser.openHome() }
    }

    private func wear(_ dress: Dress) {
        guard !dress.chat.isEmpty else { return }
        let look = dress.look ?? ChatLook()
        browser.wear(look.json(photo: look.wall == ChatLook.photo ? Wallpaper.load(dress.chat) : nil))
    }

    private func tick() {
        guard phase == .active else { return }
        store.tick(counting: counting)
        // Après « Ignorer la limite » pour 5 minutes, le prévenir tout de suite n'aurait pas de sens.
        if counting, store.remaining == 300, store.options.minutes > 5, store.today.bonus == nil, !store.today.extra {
            warning = true
            UIAccessibility.post(notification: .announcement, argument: "Plus que 5 minutes aujourd’hui")
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { warning = false }
        }
    }

    // dose://instagram, dose://messages ou dose://open?u=<lien encodé>
    private func open(_ link: URL) {
        browser.apply(config)
        if link.host == "messages" {
            browser.openMessages()
        } else if link.host == "open",
                  let value = URLComponents(url: link, resolvingAgainstBaseURL: false)?
                    .queryItems?.first(where: { $0.name == "u" })?.value,
                  let target = URL(string: value), Browser.isInstagram(target) {
            browser.open(target)
        }
    }
}

/// Toujours de la même hauteur : la page n'a pas à se redessiner quand on défile.
struct TopBar: View {
    @EnvironmentObject private var store: Store
    let background: Color
    let search: (() -> Void)?
    let dress: (() -> Void)?
    let openSettings: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            if store.options.showRemaining, let left = store.remaining {
                DoseLevel(level: Double(left) / Double(store.options.minutes * 60))
                    .frame(width: 16, height: 18)
                    .accessibilityHidden(true)
                Text(left < 60 ? "moins d’une minute" : "\(left / 60) min")
                    .font(.system(size: 17, weight: .semibold))
                    .monospacedDigit()
                    .accessibilityLabel(left < 60 ? "Moins d’une minute restante" : "\(left / 60) minutes restantes")
            }
            Spacer()
            if let search { button("magnifying-glass", "Rechercher", search) }
            if let dress { button("palette", "Fond et couleurs", dress) }
            button("sliders-horizontal", "Réglages", openSettings)
        }
        .foregroundColor(.primary)
        .padding(.leading, 16)
        .padding(.trailing, 6)
        .background(background)
    }

    private func button(_ icon: String, _ name: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Icon(name: icon, size: 21).frame(width: 44, height: 34).contentShape(Rectangle())
        }
        .accessibilityLabel(name)
    }
}

struct ReelBar: View {
    @EnvironmentObject private var store: Store
    @EnvironmentObject private var browser: Browser

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text("Un seul Reel").font(.body.weight(.semibold))
                if store.options.videos > 0 {
                    Text("\(store.today.videos) sur \(store.options.videos) vidéos aujourd’hui").font(.subheadline)
                }
            }
            Spacer()
            Button("Retour") { browser.back() }
                .buttonStyle(MainButton(wide: false))
        }
        .foregroundColor(.white)
        .padding(.horizontal, 20)
        .padding(.top, 12)
        .padding(.bottom, 30)
        .background(Color.ink)
    }
}
