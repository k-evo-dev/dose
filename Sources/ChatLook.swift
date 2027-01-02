import PhotosUI
import SwiftUI

/// Fond et couleurs d'une conversation. Gardés seulement sur ce téléphone : l'autre personne ne les voit pas.
/// Une couleur s'écrit « #AABBCC », un dégradé « #AABBCC,#DDEEFF ». Vide : comme sur Instagram.
struct ChatLook: Codable, Equatable {
    static let photo = "photo"

    var wall = ""
    var mine = ""
    var theirs = ""

    static let walls = ["#FFF1DC,#FFD3E0", "#DCEBFF,#E9DCFF", "#DDF5E6,#CFE8F7", "#F3EFE6", "#2B1B45,#5A2A6E", "#0E2A3B,#17475C", "#1B1D24"]
    static let bubbles = ["#7A4DFB,#4A5CF6", "#FF7A59,#FF2D6F", "#FFB02E,#FF6B3D", "#18A874,#0E8E9E", "#2F80ED", "#E8478B", "#3A3F4B"]
    static let received = ["#FFFFFF", "#EFEFF3", "#FFE9C9", "#DDEBFF", "#DDF3E4", "#2A2E37"]

    static func colors(_ text: String) -> [Color] { text.split(separator: ",").map { Color(hex: String($0)) } }

    /// Encre lisible sur cette couleur.
    static func ink(_ text: String) -> Color { isLight(text) ? Color(hex: "#14101C") : .white }
    static func isLight(_ text: String) -> Bool {
        let parts = text.split(separator: ",").map(String.init)
        return parts.filter(Color.isLight).count * 2 > parts.count
    }

    private static func css(_ text: String) -> String {
        text.contains(",") ? "linear-gradient(160deg,\(text))" : text
    }

    /// Ce que dose.js applique dans la page.
    func json(photo: Data?) -> String {
        var look: [String: String] = [:]
        if wall == ChatLook.photo {
            if let photo { look["wall"] = "url(\"data:image/jpeg;base64,\(photo.base64EncodedString())\")" }
        } else if !wall.isEmpty { look["wall"] = ChatLook.css(wall) }
        if !mine.isEmpty {
            look["mine"] = ChatLook.css(mine)
            look["mineInk"] = ChatLook.isLight(mine) ? "#14101C" : "#FFFFFF"
        }
        if !theirs.isEmpty {
            look["theirs"] = ChatLook.css(theirs)
            look["theirsInk"] = ChatLook.isLight(theirs) ? "#14101C" : "#FFFFFF"
        }
        return (try? JSONEncoder().encode(look)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
    }
}

/// Les photos choisies comme fond, une par conversation.
enum Wallpaper {
    private static func file(_ chat: String) -> URL? {
        guard !chat.isEmpty, chat.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }) else { return nil }
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("fonds", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent(chat + ".jpg")
    }

    static func load(_ chat: String) -> Data? { file(chat).flatMap { try? Data(contentsOf: $0) } }

    /// Réduit la photo à la taille de l'écran avant de la garder.
    static func save(_ data: Data, for chat: String) -> Bool {
        guard let file = file(chat), let image = UIImage(data: data) else { return false }
        let scale = min(1, 1600 / max(image.size.width, image.size.height))
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let small = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.8) { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        return (try? small.write(to: file)) != nil
    }

    static func delete(_ chat: String) {
        if let file = file(chat) { try? FileManager.default.removeItem(at: file) }
    }
}

struct ChatLookView: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    let chat: String
    let person: String
    @State private var picked: PhotosPickerItem?
    @State private var photo: UIImage?

    private var look: Binding<ChatLook> {
        Binding(get: { store.looks[chat] ?? ChatLook() }, set: { store.looks[chat] = $0 == ChatLook() ? nil : $0 })
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 26) {
                    preview
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Fond").font(.headline)
                        row(ChatLook.walls, look.wall) { photoButton }
                    }
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Mes bulles").font(.headline)
                        row(ChatLook.bubbles, look.mine) { EmptyView() }
                    }
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Ses bulles").font(.headline)
                        row(ChatLook.received, look.theirs) { EmptyView() }
                    }
                    Text("Seulement pour cette conversation, et seulement dans Dose Insta : l’autre personne ne voit rien changer.")
                        .font(.footnote)
                        .foregroundColor(.secondary)
                }
                .padding(20)
            }
            .navigationTitle(person.isEmpty ? "Cette conversation" : person)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Réinitialiser") {
                        store.looks[chat] = nil
                        Wallpaper.delete(chat)
                        photo = nil
                    }
                    .disabled(store.looks[chat] == nil)
                }
                ToolbarItem(placement: .confirmationAction) { Button("OK") { dismiss() } }
            }
        }
        .tint(.violet)
        .onAppear { photo = Wallpaper.load(chat).flatMap(UIImage.init(data:)) }
        .onChange(of: picked) { item in
            guard let item else { return }
            Task { @MainActor in
                guard let data = try? await item.loadTransferable(type: Data.self), Wallpaper.save(data, for: chat) else { return }
                photo = Wallpaper.load(chat).flatMap(UIImage.init(data:))
                // Repasse par vide : une deuxième photo doit aussi s'afficher.
                look.wrappedValue.wall = ""
                look.wrappedValue.wall = ChatLook.photo
            }
        }
    }

    private var preview: some View {
        VStack(spacing: 8) {
            bubble("On se voit demain ?", mine: false)
            bubble("Oui, à neuf heures !", mine: true)
            bubble("Parfait", mine: false)
        }
        .padding(16)
        .frame(maxWidth: .infinity, minHeight: 190)
        .background {
            if look.wrappedValue.wall == ChatLook.photo, let photo {
                Image(uiImage: photo).resizable().scaledToFill()
            } else {
                paint(look.wrappedValue.wall, empty: Color(uiColor: .secondarySystemBackground))
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Aperçu de la conversation")
    }

    private func bubble(_ text: String, mine: Bool) -> some View {
        let color = mine ? look.wrappedValue.mine.isEmpty ? ChatLook.bubbles[0] : look.wrappedValue.mine : look.wrappedValue.theirs
        return Text(text)
            .foregroundColor(color.isEmpty ? .primary : ChatLook.ink(color))
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .background { paint(color, empty: Color(uiColor: .systemGray5)).clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous)) }
            .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
    }

    private func paint(_ text: String, empty: Color) -> LinearGradient {
        let colors = ChatLook.colors(text)
        return LinearGradient(colors: colors.isEmpty ? [empty] : colors, startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    private func row<Extra: View>(_ choices: [String], _ value: Binding<String>, @ViewBuilder extra: () -> Extra) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                swatch("", value, label: "Comme sur Instagram")
                extra()
                ForEach(Array(choices.enumerated()), id: \.offset) { index, choice in
                    swatch(choice, value, label: "Couleur \(index + 1)")
                }
                ColorPicker("Autre couleur", selection: Binding(
                    get: { ChatLook.colors(value.wrappedValue).first ?? .white }, set: { value.wrappedValue = $0.hex }),
                    supportsOpacity: false)
                    .labelsHidden()
                    .frame(width: 48, height: 48)
            }
            .padding(3)
        }
    }

    private func swatch(_ choice: String, _ value: Binding<String>, label: String) -> some View {
        Button { value.wrappedValue = choice } label: {
            paint(choice, empty: Color(uiColor: .secondarySystemBackground))
                .clipShape(Circle())
                .overlay { Circle().stroke(Color.primary.opacity(0.15)) }
                .overlay {
                    if choice.isEmpty { Rectangle().fill(Color.secondary).frame(width: 2, height: 30).rotationEffect(.degrees(45)) }
                }
                .padding(4)
                .overlay { if value.wrappedValue == choice { Circle().stroke(Color.violet, lineWidth: 3) } }
                .frame(width: 48, height: 48)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityAddTraits(value.wrappedValue == choice ? .isSelected : [])
    }

    private var photoButton: some View {
        PhotosPicker(selection: $picked, matching: .images) {
            ZStack {
                if let photo {
                    Image(uiImage: photo).resizable().scaledToFill().frame(width: 40, height: 40).clipShape(Circle())
                } else {
                    Circle().fill(Color(uiColor: .secondarySystemBackground)).frame(width: 40, height: 40)
                    Icon(name: "image-square", size: 20).foregroundColor(.primary)
                }
                if look.wrappedValue.wall == ChatLook.photo { Circle().stroke(Color.violet, lineWidth: 3) }
            }
            .frame(width: 48, height: 48)
        }
        .accessibilityLabel("Choisir une de mes photos")
    }
}
