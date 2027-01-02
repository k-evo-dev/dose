import Foundation

enum ReelMode: String, Codable { case block, single, all }
enum Look: String, Codable { case light, dark, custom }
enum PhotoMode: String, Codable { case color, evening, always }

/// Tous les réglages. Les durées sont en minutes, 0 veut dire « aucune limite ».
struct Options: Codable, Equatable {
    var reels = ReelMode.single
    var minutes = 30
    var videos = 10
    /// « Ignorer la limite » est proposé quand le temps est fini.
    var extra = true
    var night = true
    var nightStart = 22 * 60 + 30
    var nightEnd = 7 * 60
    var messagesAlways = true
    var hideAds = true
    var hideSuggestions = true
    var look = Look.light
    var color = "#FFF1DC"
    var photos = PhotoMode.color
    var showRemaining = true
}

enum Preset: String, CaseIterable, Identifiable {
    case light, balanced, strict

    var id: String { rawValue }

    var name: String {
        switch self {
        case .light: return "Léger"
        case .balanced: return "Équilibré"
        case .strict: return "Strict"
        }
    }

    var summary: String {
        switch self {
        case .light: return "1 heure et 30 vidéos par jour, sans blocage la nuit."
        case .balanced: return "30 minutes et 10 vidéos par jour, bloqué de 22 h 30 à 7 h."
        case .strict: return "15 minutes et 5 vidéos par jour, aucun Reel, bloqué de 21 h 30 à 7 h 30."
        }
    }

    /// Change les limites sans toucher à l'apparence.
    func apply(to options: Options) -> Options {
        var new = options
        new.hideAds = true
        new.hideSuggestions = true
        new.messagesAlways = true
        switch self {
        case .light:
            (new.reels, new.minutes, new.videos, new.extra, new.night) = (ReelMode.single, 60, 30, true, false)
        case .balanced:
            (new.reels, new.minutes, new.videos, new.extra, new.night) = (ReelMode.single, 30, 10, true, true)
            (new.nightStart, new.nightEnd) = (22 * 60 + 30, 7 * 60)
        case .strict:
            (new.reels, new.minutes, new.videos, new.extra, new.night) = (ReelMode.block, 15, 5, false, true)
            (new.nightStart, new.nightEnd) = (21 * 60 + 30, 7 * 60 + 30)
        }
        return new
    }

    static func matching(_ options: Options) -> Preset? {
        allCases.first { $0.apply(to: options) == options }
    }
}

struct DayUse: Codable, Equatable {
    var seconds = 0
    var videos = 0
    /// Ancienne rallonge de 5 minutes, encore lue dans les jours déjà enregistrés.
    var extra = false
    /// Minutes ajoutées avec « Ignorer la limite ».
    var bonus: Int?
}

struct Day: Identifiable {
    let date: Date
    let use: DayUse
    var id: Date { date }
}

/// Réglages et compteurs, gardés seulement sur le téléphone.
@MainActor
final class Store: ObservableObject {
    @Published var options: Options { didSet { save(options, "options") } }
    @Published private(set) var days: [String: DayUse]
    /// Fond et couleurs choisis, conversation par conversation.
    @Published var looks: [String: ChatLook] { didSet { save(looks, "looks") } }
    @Published var welcomed: Bool { didSet { UserDefaults.standard.set(welcomed, forKey: "welcomed") } }
    @Published private(set) var now = Date()

    init() {
        options = Store.load("options") ?? Options()
        days = Store.load("days") ?? [:]
        looks = Store.load("looks") ?? [:]
        welcomed = UserDefaults.standard.bool(forKey: "welcomed")
        // On garde deux mois de bilan.
        if let limit = Calendar.current.date(byAdding: .day, value: -60, to: Date()) {
            let oldest = Store.key(limit)
            days = days.filter { $0.key >= oldest }
        }
        #if DEBUG
        // Essai sur l'iPhone virtuel : la limite du jour est déjà atteinte.
        if ProcessInfo.processInfo.environment["DOSE_LIMITE"] != nil { days[Store.key(now)] = DayUse(seconds: options.minutes * 60) }
        #endif
    }

    // MARK: Compteurs

    var today: DayUse { days[Store.key(now)] ?? DayUse() }

    /// Secondes restantes aujourd'hui, ou nil sans limite.
    var remaining: Int? {
        guard options.minutes > 0 else { return nil }
        return max(0, options.minutes * 60 + (today.extra ? 300 : 0) + (today.bonus ?? 0) * 60 - today.seconds)
    }

    var videosLeft: Bool { options.videos == 0 || today.videos < options.videos }

    /// Temps écoulé depuis le dernier passage, pas encore compté en entier.
    private var waiting = 0.0

    /// Compte le temps réel : même si l'appli prend du retard, aucune seconde n'est perdue.
    func tick(counting: Bool) {
        let before = now
        now = Date()
        guard counting else { return waiting = 0 }
        let passed = now.timeIntervalSince(before)
        waiting += passed > 0 && passed < 5 ? passed : 1 // l'iPhone était en veille, ou a changé d'heure
        let whole = Int(waiting)
        guard whole > 0 else { return }
        waiting -= Double(whole)
        let old = today.seconds
        change { $0.seconds += whole }
        if old / 10 != today.seconds / 10 { keep() } // pas d'écriture à chaque seconde
    }

    func addVideo() {
        change { $0.videos += 1 }
        keep()
    }

    /// « Ignorer la limite » : des minutes en plus, seulement pour aujourd'hui.
    func ignoreLimit(minutes: Int) {
        // Le temps passé dans les messages après la limite ne doit pas manger ces minutes.
        let limit = options.minutes * 60 + (today.extra ? 300 : 0) + (today.bonus ?? 0) * 60
        let over = (max(0, today.seconds - limit) + 59) / 60
        change { $0.bonus = ($0.bonus ?? 0) + over + minutes }
        keep()
    }

    private func change(_ edit: (inout DayUse) -> Void) {
        var day = today
        edit(&day)
        days[Store.key(now)] = day
    }

    /// Enregistre les compteurs.
    func keep() { save(days, "days") }

    /// Les sept derniers jours, du plus ancien à aujourd'hui.
    var week: [Day] {
        (0..<7).reversed().compactMap { back in
            guard let date = Calendar.current.date(byAdding: .day, value: -back, to: now) else { return nil }
            return Day(date: date, use: days[Store.key(date)] ?? DayUse())
        }
    }

    // MARK: Heures

    private var minuteOfDay: Int {
        let time = Calendar.current.dateComponents([.hour, .minute], from: now)
        return (time.hour ?? 0) * 60 + (time.minute ?? 0)
    }

    var isNight: Bool {
        guard options.night, options.nightStart != options.nightEnd else { return false }
        let minute = minuteOfDay
        return options.nightStart < options.nightEnd
            ? (options.nightStart..<options.nightEnd).contains(minute)
            : minute >= options.nightStart || minute < options.nightEnd
    }

    var greyPhotos: Bool {
        switch options.photos {
        case .color: return false
        case .always: return true
        case .evening: return minuteOfDay >= 20 * 60 || minuteOfDay < 6 * 60
        }
    }

    /// Quand Instagram rouvre après la limite du jour.
    var reopening: String {
        options.night && options.nightStart > options.nightEnd
            ? "demain à \(Store.hour(options.nightEnd))" : "demain"
    }

    static func hour(_ minutes: Int) -> String {
        let rest = minutes % 60
        return rest == 0 ? "\(minutes / 60) h" : "\(minutes / 60) h \(String(format: "%02d", rest))"
    }

    // MARK: Enregistrement

    private static let dayFormat: DateFormatter = {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.dateFormat = "yyyy-MM-dd"
        return format
    }()

    private static func key(_ date: Date) -> String { dayFormat.string(from: date) }

    private static func load<T: Decodable>(_ key: String) -> T? {
        UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
    }

    private func save<T: Encodable>(_ value: T, _ key: String) {
        UserDefaults.standard.set(try? JSONEncoder().encode(value), forKey: key)
    }
}
