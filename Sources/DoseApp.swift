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

struct MainView: View {
    @EnvironmentObject private var store: Store
    @EnvironmentObject private var browser: Browser
    @Environment(\.scenePhase) private var phase
    @State private var settings = false
    @State private var warning = false
    @State private var started = false

    @State private var clock = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    /// Ce qui bloque Instagram en ce moment.
    private var gate: Gate? {
        if browser.signingIn { return nil }
        if !(store.options.messagesAlways && browser.inMessages) {
            if store.isNight { return .night }
            if store.remaining == 0 { return .time }
        }
        return browser.noVideo ? .videos : nil
    }

    private var counting: Bool {
        phase == .active && store.welcomed && !settings && gate == nil && !browser.failed
            && !browser.signingIn && !(store.options.messagesAlways && browser.inMessages)
    }

    private var config: WebConfig {
        WebConfig(reels: store.options.reels, ads: store.options.hideAds,
                  suggestions: store.options.hideSuggestions, grey: store.greyPhotos,
                  color: store.options.look == .custom ? store.options.color : nil,
                  videosLeft: store.videosLeft,
                  paused: gate == .night || gate == .time || settings || !store.welcomed)
    }

    /// Les stories prennent tout l'écran, sans la barre du haut.
    private var story: Bool { browser.inStory && gate == nil && !browser.failed }

    /// La barre du haut prend moins de place quand on descend, et devant un Reel.
    private var small: Bool { (browser.small || browser.reel) && gate == nil && !browser.failed }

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

    var body: some View {
        content
            .preferredColorScheme(!store.welcomed || dark || story ? .dark : .light)
            .onAppear(perform: start)
            .onChange(of: config) { browser.apply($0) }
            .onReceive(clock) { _ in tick() }
            .onOpenURL(perform: open)
            .sheet(isPresented: $settings) { SettingsView() }
    }

    @ViewBuilder private var content: some View {
        if store.welcomed {
            VStack(spacing: 0) {
                if !story { TopBar(background: background, small: small) { settings = true } }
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
                if browser.reel, store.options.reels == .single, gate == nil, browser.keyboard == 0 { ReelBar() }
            }
            .padding(.bottom, browser.keyboard)
            .animation(.easeOut(duration: 0.2), value: small)
            .background(background.ignoresSafeArea())
            // La place du clavier est réservée par la marge ci-dessus.
            .ignoresSafeArea(edges: .bottom)
        } else {
            WelcomeView()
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
        if browser.view.url == nil, !browser.loading { browser.openHome() }
    }

    private func tick() {
        guard phase == .active else { return }
        store.tick(counting: counting)
        if counting, store.remaining == 300, store.options.minutes > 5, !store.today.extra {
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

struct TopBar: View {
    @EnvironmentObject private var store: Store
    let background: Color
    let small: Bool
    let openSettings: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            if store.options.showRemaining, let left = store.remaining {
                DoseLevel(level: Double(left) / Double(store.options.minutes * 60))
                    .frame(width: small ? 12 : 22, height: small ? 13 : 24)
                    .accessibilityHidden(true)
                Text(left < 60 ? "moins d’une minute" : "\(left / 60) min")
                    .font((small ? Font.caption2 : .subheadline).weight(.semibold))
                    .monospacedDigit()
                    .accessibilityLabel(left < 60 ? "Moins d’une minute restante" : "\(left / 60) minutes restantes")
            }
            Spacer()
            Button(action: openSettings) {
                Image(systemName: "slider.horizontal.3")
                    .font((small ? Font.caption2 : .body).weight(.semibold))
                    .frame(width: 48, height: small ? 22 : 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Réglages")
        }
        .foregroundColor(.primary)
        .padding(.leading, 16)
        .padding(.trailing, 4)
        .background(background)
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
