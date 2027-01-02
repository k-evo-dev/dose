import SwiftUI

/// Une icône de la galerie Phosphor, la même pour toute l'appli.
struct Icon: View {
    let name: String
    var size: CGFloat = 24

    var body: some View {
        Image(name).resizable().scaledToFit().frame(width: size, height: size)
    }
}

/// La barre du bas, en verre et sans texte, posée sur la page : elle ne bouge jamais quand on défile.
/// On touche une icône, ou on fait glisser la pastille jusqu'à elle.
struct GlassBar: View {
    @EnvironmentObject private var store: Store
    @EnvironmentObject private var browser: Browser
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Position du doigt pendant le glissement. Revient à rien si le geste est interrompu.
    @GestureState private var finger: CGFloat?

    private let slot: CGFloat = 66
    private var tabs: [Tab] { Tab.visible(store.options) }

    /// L'icône sous la pastille : la seule qui est pleine.
    private var shown: Tab { finger.flatMap(tab(at:)) ?? browser.tab }

    private func tab(at x: CGFloat) -> Tab? { tabs[min(max(Int(x / slot), 0), tabs.count - 1)] }

    /// Bord gauche de la pastille : sous le doigt, ou sous l'icône choisie.
    private var bubble: CGFloat {
        if let finger { return min(max(finger - slot / 2, 0), slot * CGFloat(tabs.count - 1)) }
        return slot * CGFloat(tabs.firstIndex(of: shown) ?? 0)
    }

    var body: some View {
        HStack(spacing: 0) {
            ForEach(tabs) { tab in
                Button { open(tab) } label: { label(tab) }
                    .buttonStyle(.plain)
                    .accessibilityLabel(tab.name)
                    .accessibilityIdentifier("menu-" + tab.rawValue)
                    .accessibilityValue(tab == .direct && !browser.unread.isEmpty ? "\(browser.unread) non lus" : "")
                    .accessibilityAddTraits(browser.tab == tab ? .isSelected : [])
            }
        }
        .background(alignment: .leading) {
            Capsule()
                .fill(Color.primary.opacity(0.12))
                .frame(width: slot)
                .offset(x: bubble)
        }
        .contentShape(Capsule())
        .highPriorityGesture(slide)
        .animation(reduceMotion ? nil : .interactiveSpring(response: 0.25, dampingFraction: 0.8), value: finger)
        .animation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.85), value: shown)
        .padding(4)
        .liquidGlass()
        .onChange(of: shown) { _ in UISelectionFeedbackGenerator().selectionChanged() }
    }

    private var slide: some Gesture {
        DragGesture(minimumDistance: 8)
            .updating($finger) { value, finger, _ in finger = value.location.x }
            .onEnded { value in
                if let tab = tab(at: value.location.x), tab != browser.tab { open(tab) }
            }
    }

    private func label(_ tab: Tab) -> some View {
        Icon(name: shown == tab ? tab.icon + "-fill" : tab.icon)
            .foregroundColor(.primary)
            .overlay(alignment: .topTrailing) {
                if tab == .direct, !browser.unread.isEmpty {
                    Text(browser.unread)
                        .font(.system(size: 11, weight: .bold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 4)
                        .frame(minWidth: 16, minHeight: 16)
                        .background(Color(hex: "#FF3040"), in: Capsule())
                        .offset(x: 8, y: -6)
                }
            }
            .frame(width: slot, height: 44)
            .contentShape(Capsule())
    }

    /// Dans le sens de la barre : la nouvelle page arrive du côté de son icône.
    private func open(_ tab: Tab) {
        let from = tabs.firstIndex(of: browser.tab) ?? 0, to = tabs.firstIndex(of: tab) ?? 0
        browser.select(tab, way: to > from ? 1 : to < from ? -1 : 0)
    }
}

extension View {
    /// Liquid Glass d'Apple à partir d'iOS 26, verre dépoli avant.
    @ViewBuilder func liquidGlass() -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            glassEffect(.regular, in: .capsule)
        } else {
            frostedGlass()
        }
        #else
        frostedGlass()
        #endif
    }

    private func frostedGlass() -> some View {
        background(.ultraThinMaterial, in: Capsule())
            .overlay { Capsule().strokeBorder(Color.primary.opacity(0.12), lineWidth: 1) }
            .shadow(color: .black.opacity(0.16), radius: 14, y: 6)
    }
}
