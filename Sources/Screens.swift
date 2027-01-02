import SwiftUI

// MARK: Style

extension Color {
    static let violet = Color(hex: "#6B4FD8")
    static let sun = Color(hex: "#FFC93C")
    static let ink = Color(hex: "#2A1A3E")
    static let mist = Color(hex: "#DCCFF2")

    private static func parts(_ hex: String) -> (Double, Double, Double) {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0xFFFFFF
        return (Double((value >> 16) & 255) / 255, Double((value >> 8) & 255) / 255, Double(value & 255) / 255)
    }

    init(hex: String) {
        let (red, green, blue) = Color.parts(hex)
        self.init(red: red, green: green, blue: blue)
    }

    /// Même calcul que palette() dans Web/dose.js.
    static func isLight(_ hex: String) -> Bool {
        let (red, green, blue) = parts(hex)
        return (0.299 * red + 0.587 * green + 0.114 * blue) * 255 > 140
    }

    var hex: String {
        var (red, green, blue, alpha): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
        UIColor(self).getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        let byte = { (part: CGFloat) in Int((min(max(part, 0), 1) * 255).rounded()) }
        return String(format: "#%02X%02X%02X", byte(red), byte(green), byte(blue))
    }
}

/// Le D de Dose.
struct LetterD: Shape {
    func path(in rect: CGRect) -> Path {
        let radius = rect.height / 2
        let turn = max(rect.minX, rect.maxX - radius)
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: turn, y: rect.minY))
        path.addArc(center: CGPoint(x: turn, y: rect.midY), radius: radius,
                    startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// Le D se vide à mesure que le temps du jour passe.
struct DoseLevel: View {
    let level: Double

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .bottom) {
                Color.violet
                Color.sun.frame(height: geo.size.height * min(max(level, 0), 1))
            }
            .clipShape(LetterD())
        }
    }
}

struct MainButton: ButtonStyle {
    var wide = true
    var filled = true
    var narrow = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundColor(filled ? .ink : .white)
            .padding(.horizontal, narrow ? 4 : 24)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: 50)
            .background(filled ? Color.sun : Color.clear, in: Capsule())
            .overlay { if !filled { Capsule().stroke(Color.mist, lineWidth: 2) } }
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

/// Mise en page commune aux écrans violets.
struct InkScreen<Content: View>: View {
    let level: Double
    let title: String
    let text: String
    @ViewBuilder let content: Content

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    DoseLevel(level: level)
                        .frame(width: 84, height: 92)
                        .padding(.bottom, 18)
                        .accessibilityHidden(true)
                    Text(title)
                        .font(.largeTitle.weight(.bold))
                        .accessibilityAddTraits(.isHeader)
                    Text(text).foregroundColor(.mist).padding(.bottom, 14)
                    content
                }
                .padding(26)
                .frame(maxWidth: 520, minHeight: geo.size.height, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
        }
        .foregroundColor(.white)
        .background(Color.ink.ignoresSafeArea())
    }
}

// MARK: Écrans

struct WelcomeView: View {
    @EnvironmentObject private var store: Store
    @State private var choice = Preset.balanced

    var body: some View {
        InkScreen(level: 0.55, title: "Ta dose d’Instagram, pas plus",
                  text: "Choisis un mode pour commencer. Tout se change ensuite dans les réglages.") {
            ForEach(Preset.allCases) { preset in
                Button { choice = preset } label: {
                    HStack(alignment: .top, spacing: 14) {
                        Icon(name: choice == preset ? "check-circle-fill" : "circle")
                            .foregroundColor(choice == preset ? .sun : .mist)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(preset.name).font(.title3.weight(.semibold))
                            Text(preset.summary).font(.subheadline).foregroundColor(.mist)
                        }
                        Spacer(minLength: 0)
                    }
                    .multilineTextAlignment(.leading)
                    .padding(.vertical, 8)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(choice == preset ? .isSelected : [])
            }
            Button("Ouvrir Instagram") {
                store.options = choice.apply(to: store.options)
                store.welcomed = true
            }
            .buttonStyle(MainButton())
            .padding(.top, 14)
        }
    }
}

struct GateView: View {
    @EnvironmentObject private var store: Store
    @EnvironmentObject private var browser: Browser
    @State private var choosing = false
    let gate: Gate
    let openMessages: () -> Void

    private var title: String {
        switch gate {
        case .night: return "Instagram dort jusqu’à \(Store.hour(store.options.nightEnd))"
        case .time: return "Ta dose du jour est finie"
        case .videos: return "Plus de vidéos aujourd’hui"
        }
    }

    private var text: String {
        switch gate {
        case .night:
            return "Tu as choisi de le bloquer de \(Store.hour(store.options.nightStart)) à \(Store.hour(store.options.nightEnd))."
        case .time:
            return "Instagram revient \(store.reopening)."
                + (store.options.messagesAlways ? " Tu peux encore ouvrir tes messages." : "")
        case .videos:
            return "Tu as atteint ta limite de \(store.options.videos) vidéos. Les photos et les messages restent ouverts."
        }
    }

    var body: some View {
        InkScreen(level: gate == .night ? 0.3 : 0, title: title, text: text) {
            if gate == .videos {
                Button("Revenir en arrière") { browser.back() }.buttonStyle(MainButton())
            } else if store.options.messagesAlways {
                Button("Ouvrir mes messages", action: openMessages).buttonStyle(MainButton())
            }
            if gate == .time, store.options.extra { ignore }
        }
    }

    @ViewBuilder private var ignore: some View {
        if choosing {
            Text("Encore combien de temps ?").font(.headline).padding(.top, 10)
            HStack(spacing: 10) {
                ForEach([(5, "5 min"), (15, "15 min"), (60, "1 h")], id: \.0) { minutes, name in
                    Button(name) { store.ignoreLimit(minutes: minutes) }
                        .buttonStyle(MainButton(filled: false, narrow: true))
                        .accessibilityLabel(minutes == 60 ? "1 heure" : "\(minutes) minutes")
                }
            }
        } else {
            Button("Ignorer la limite") { withAnimation(.easeOut(duration: 0.2)) { choosing = true } }
                .buttonStyle(MainButton(filled: false))
        }
    }
}

struct FailureView: View {
    @EnvironmentObject private var browser: Browser

    var body: some View {
        InkScreen(level: 0, title: "Instagram ne s’ouvre pas",
                  text: "Vérifie ta connexion internet, puis réessaie.") {
            Button("Réessayer") { browser.reload() }.buttonStyle(MainButton())
        }
    }
}
