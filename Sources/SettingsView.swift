import Charts
import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var store: Store
    @EnvironmentObject private var browser: Browser
    @Environment(\.dismiss) private var dismiss
    @State private var confirming = false

    private let colors = ["#FFF1DC", "#E3F1E6", "#E2ECF9", "#F9E3EA", "#22303A"]

    private var preset: Binding<Preset?> {
        Binding(get: { Preset.matching(store.options) },
                set: { if let new = $0 { store.options = new.apply(to: store.options) } })
    }

    private func time(_ path: WritableKeyPath<Options, Int>) -> Binding<Date> {
        Binding(
            get: {
                let minutes = store.options[keyPath: path]
                return Calendar.current.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: Date()) ?? Date()
            },
            set: {
                let parts = Calendar.current.dateComponents([.hour, .minute], from: $0)
                store.options[keyPath: path] = (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
            })
    }

    private var customColor: Binding<Color> {
        Binding(get: { Color(hex: store.options.color) }, set: { store.options.color = $0.hex })
    }

    var body: some View {
        NavigationStack {
            Form {
                modeSection
                reelsSection
                limitsSection
                nightSection
                feedSection
                lookSection
                followSection
                helpSection
            }
            .navigationTitle("Réglages")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("OK") { dismiss() } }
            }
        }
        .tint(.violet)
    }

    private var modeSection: some View {
        Section {
            Picker("Mode", selection: preset) {
                ForEach(Preset.allCases) { Text($0.name).tag(Optional($0)) }
            }
            .pickerStyle(.segmented)
        } header: {
            Text("Mode")
        } footer: {
            Text(Preset.matching(store.options)?.summary ?? "Réglages personnalisés.")
        }
    }

    private var reelsSection: some View {
        Section {
            Picker("Reels", selection: $store.options.reels) {
                Text("Tout bloquer").tag(ReelMode.block)
                Text("Un seul à la fois").tag(ReelMode.single)
                Text("Ne rien bloquer").tag(ReelMode.all)
            }
            .pickerStyle(.inline)
            .labelsHidden()
        } header: {
            Text("Reels")
        } footer: {
            Text("« Un seul à la fois » ouvre le Reel touché ou reçu en message, sans passer au suivant.")
        }
    }

    private var limitsSection: some View {
        Section("Limites par jour") {
            Picker("Temps", selection: $store.options.minutes) {
                Text("Aucune").tag(0)
                ForEach([5, 10, 15, 20, 30, 45, 60, 90, 120], id: \.self) { Text("\($0) min").tag($0) }
            }
            Picker("Vidéos", selection: $store.options.videos) {
                Text("Aucune").tag(0)
                ForEach([3, 5, 10, 15, 20, 30, 50], id: \.self) { Text("\($0)").tag($0) }
            }
            Toggle("Pouvoir ignorer la limite de temps", isOn: $store.options.extra)
        }
    }

    private var nightSection: some View {
        Section {
            Toggle("Bloquer la nuit", isOn: $store.options.night)
            if store.options.night {
                DatePicker("De", selection: time(\.nightStart), displayedComponents: .hourAndMinute)
                DatePicker("À", selection: time(\.nightEnd), displayedComponents: .hourAndMinute)
            }
            Toggle("Garder l’accès aux messages", isOn: $store.options.messagesAlways)
        } header: {
            Text("Nuit et messages")
        } footer: {
            Text("La nuit et après la limite, un bouton permet encore d’ouvrir tes messages. Le temps passé dedans compte dans ta limite.")
        }
    }

    private var feedSection: some View {
        Section("Fil") {
            Toggle("Masquer les pubs", isOn: $store.options.hideAds)
            Toggle("Masquer les suggestions", isOn: $store.options.hideSuggestions)
        }
    }

    private var lookSection: some View {
        Section("Apparence") {
            Picker("Thème", selection: $store.options.look) {
                Text("Clair").tag(Look.light)
                Text("Sombre").tag(Look.dark)
                Text("Couleur").tag(Look.custom)
            }
            .pickerStyle(.segmented)
            if store.options.look == .custom {
                HStack(spacing: 12) {
                    ForEach(colors, id: \.self) { color in
                        Button { store.options.color = color } label: {
                            Circle()
                                .fill(Color(hex: color))
                                .overlay(Circle().stroke(Color.primary.opacity(0.2)))
                                .padding(4)
                                .overlay { if store.options.color == color { Circle().stroke(Color.violet, lineWidth: 3) } }
                                .frame(width: 40, height: 44)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Couleur \((colors.firstIndex(of: color) ?? 0) + 1)")
                        .accessibilityAddTraits(store.options.color == color ? .isSelected : [])
                    }
                }
                ColorPicker("Autre couleur", selection: customColor, supportsOpacity: false)
            }
            Picker("Photos en noir et blanc", selection: $store.options.photos) {
                Text("Jamais").tag(PhotoMode.color)
                Text("Le soir").tag(PhotoMode.evening)
                Text("Toujours").tag(PhotoMode.always)
            }
        }
    }

    private var followSection: some View {
        Section("Suivi") {
            Toggle("Temps restant en haut de l’écran", isOn: $store.options.showRemaining)
            NavigationLink("Bilan de la semaine") { WeekView() }
        }
    }

    private var helpSection: some View {
        Section {
            NavigationLink("Ouvrir Dose Insta à la place d’Instagram") { ReplaceView() }
            Button("Effacer mes données Instagram", role: .destructive) { confirming = true }
                .confirmationDialog("Tu seras déconnecté d’Instagram dans Dose Insta.", isPresented: $confirming,
                                    titleVisibility: .visible) {
                    Button("Effacer et se déconnecter", role: .destructive) {
                        browser.forgetEverything()
                        dismiss()
                    }
                }
        } footer: {
            Text("Dose Insta n’est pas liée à Instagram ni à Meta. Tes réglages et ton bilan restent sur ton téléphone. Version \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
        }
    }
}

struct WeekView: View {
    @EnvironmentObject private var store: Store

    private var minutes: Int { store.week.reduce(0) { $0 + $1.use.seconds } / 60 }
    private var videos: Int { store.week.reduce(0) { $0 + $1.use.videos } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 32) {
                chart(title: minutes < 60 ? "\(minutes) min" : Store.hour(minutes),
                      text: "sur Instagram ces 7 derniers jours, en minutes par jour",
                      limit: store.options.minutes) { $0.seconds / 60 }
                chart(title: videos < 2 ? "\(videos) vidéo" : "\(videos) vidéos",
                      text: "regardées plus de 3 secondes, par jour",
                      limit: store.options.videos) { $0.videos }
            }
            .padding(20)
        }
        .navigationTitle("Ta semaine")
    }

    private func chart(title: String, text: String, limit: Int, value: @escaping (DayUse) -> Int) -> some View {
        let most = store.week.map { value($0.use) }.max() ?? 0
        return VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.largeTitle.weight(.bold))
            Text(text).font(.subheadline).foregroundColor(.secondary)
            Chart {
                ForEach(store.week) { day in
                    BarMark(x: .value("Jour", day.date, unit: .day),
                            y: .value("Total", value(day.use)), width: .fixed(22))
                        .foregroundStyle(Color.violet)
                        .cornerRadius(4)
                }
                if limit > 0 {
                    RuleMark(y: .value("Limite", limit))
                        .lineStyle(StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                        .foregroundStyle(Color.primary)
                        .annotation(position: .top, alignment: .trailing) {
                            Text("limite \(limit)").font(.caption).foregroundColor(.secondary)
                        }
                }
            }
            .chartYScale(domain: 0...(max(most, limit, 5) * 6 / 5 + 1))
            .chartXAxis {
                AxisMarks(values: .stride(by: .day)) { _ in
                    AxisValueLabel(format: .dateTime.weekday(.narrow), centered: true)
                }
            }
            .frame(height: 180)
            .padding(.top, 10)
        }
    }
}

struct ReplaceView: View {
    private let steps = [
        "Ouvre l’appli Raccourcis, puis l’onglet Automatisation.",
        "Touche +, puis « App ». Choisis Instagram et « Est ouverte ».",
        "Choisis « Exécuter immédiatement ».",
        "Ajoute l’action « Ouvrir les URL » et écris dose://instagram."
    ]

    var body: some View {
        Form {
            Section {
                ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                    Label { Text(step) } icon: { Text("\(index + 1)").fontWeight(.semibold) }
                }
                Button("Copier dose://instagram") { UIPasteboard.general.string = "dose://instagram" }
            } footer: {
                Text("Quand tu toucheras Instagram, ton iPhone ouvrira Dose Insta. Tu peux aussi supprimer l’appli Instagram.")
            }
        }
        .navigationTitle("Remplacer Instagram")
        .navigationBarTitleDisplayMode(.inline)
    }
}
