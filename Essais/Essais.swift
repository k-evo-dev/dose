import XCTest

/// Touche l'écran de l'iPhone virtuel comme le ferait un doigt, avec le faux compte de Web/essai.html.
/// Les lignes « MESURE » sont reprises dans le résumé de GitHub.
final class Essais: XCTestCase {
    private let app = XCUIApplication()
    private var page: XCUIElement { app.webViews.firstMatch }

    override func setUp() {
        continueAfterFailure = true
    }

    private func open(trial: Bool = true, welcomed: Bool = true, _ more: [String: String] = [:]) {
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        // Toujours midi pour l'appli, sinon le blocage de nuit cache tout.
        let zone = String(format: "Etc/GMT%+d", calendar.component(.hour, from: Date()) - 12)
        app.launchArguments = ["-welcomed", welcomed ? "YES" : "NO", "-AppleLanguages", "(fr)", "-AppleLocale", "fr_FR"]
        app.launchEnvironment = ["TZ": zone].merging(more) { $1 }
        if trial { app.launchEnvironment["DOSE_ESSAI"] = root.appendingPathComponent("Web/essai.html").path }
        app.launch()
    }

    private func photo(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func menu(_ name: String) -> XCUIElement { app.buttons["menu-" + name] }

    /// Un élément de la page qui porte exactement ce texte.
    private func text(_ label: String) -> XCUIElement {
        page.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    /// Attend un élément et note le temps qu'il a mis.
    @discardableResult
    private func see(_ element: XCUIElement, _ what: String, within seconds: TimeInterval = 20) -> Bool {
        let start = Date()
        let found = element.waitForExistence(timeout: seconds)
        print("MESURE \(what) : \(found ? String(format: "%.2f s", Date().timeIntervalSince(start)) : "ABSENT")")
        XCTAssertTrue(found, what)
        return found
    }

    private func gone(_ element: XCUIElement, _ what: String) {
        let hidden = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
        XCTAssertEqual(XCTWaiter().wait(for: [hidden], timeout: 15), .completed, what)
    }

    func test4Menus() {
        open()
        let home = menu("home"), direct = menu("direct"), profile = menu("profile")
        guard see(home, "barre du bas", within: 90) else { return photo("erreur-menus") }
        see(page.buttons["Rechercher"], "loupe sur l'accueil")
        sleep(25) // les autres menus se préparent derrière
        photo("1-accueil")
        let place = home.frame
        page.swipeUp()
        page.swipeUp()
        XCTAssertEqual(home.frame, place, "la barre bouge quand on défile")
        photo("2-fil")
        direct.tap()
        see(text("Ami 3"), "messages après l'appui", within: 15)
        photo("3-messages")
        profile.tap()
        let likes = page.buttons["J\u{2019}aime"]
        see(likes, "profil après l'appui", within: 15)
        sleep(2)
        photo("4-profil")
        likes.tap()
        sleep(3)
        XCTAssertTrue(page.buttons["Modifier"].exists, "les J'aime sortent du profil")
        XCTAssertTrue(profile.isSelected, "les J'aime changent de menu")
        XCTAssertEqual(page.buttons.matching(NSPredicate(format: "label == %@", "Modifier")).count, 1, "le profil s'affiche deux fois")
        photo("5-jaime")
        page.buttons["Republiés"].tap()
        sleep(4)
        XCTAssertEqual(page.buttons.matching(NSPredicate(format: "label == %@", "Modifier")).count, 1, "les Republiés sortent du profil")
        photo("18-republies")
        page.buttons["Suggestions de comptes à suivre"].tap()
        see(text("Découvrir des personnes"), "contacts", within: 10)
        sleep(1)
        photo("19-contacts")
        XCTAssertTrue(profile.isHittable, "pas de barre du bas dans les contacts")
        text("Retour").tap()
        sleep(3)
        photo("20-retour")
        see(page.buttons["Modifier"], "retour au profil", within: 10)
        XCTAssertTrue(profile.isSelected, "le retour change de menu")
        home.tap()
        see(page.buttons["Rechercher"], "retour à l'accueil", within: 15)
        direct.tap()
        profile.tap()
        home.tap() // trois appuis rapides
        sleep(2)
        XCTAssertTrue(home.isSelected, "accueil après trois appuis rapides")
        photo("6-appuis-rapides")
    }

    func test3Conversation() {
        open()
        guard see(menu("direct"), "barre du bas", within: 90) else { return photo("erreur-conversation") }
        sleep(15)
        menu("direct").tap()
        guard see(text("Ami 0"), "liste des messages") else { return photo("erreur-liste") }
        text("Ami 0").tap()
        let field = page.textViews.firstMatch
        guard see(field, "conversation", within: 15) else { return photo("erreur-conversation") }
        gone(menu("direct"), "la barre reste dans la conversation")
        sleep(2)
        photo("7-conversation")

        let picture = page.buttons["Photo reçue"]
        if see(picture, "photo reçue") {
            picture.tap()
            see(page.images["Photo en grand"], "photo ouverte en un seul appui", within: 6)
            photo("8-photo")
            if page.images["Photo en grand"].exists { page.images["Photo en grand"].tap() }
            sleep(1)
        }

        field.tap()
        let keyboard = app.keyboards.firstMatch
        if see(keyboard, "clavier") {
            sleep(2)
            let gap = keyboard.frame.minY - field.frame.maxY
            // Le clavier est mesuré sans ses suggestions de mots, hautes de 45 points environ.
            print("MESURE écart entre le texte et les touches : \(gap) points")
            XCTAssertLessThan(gap, 75, "trop d'espace sous la ligne où l'on écrit")
            XCTAssertEqual(app.toolbars.count, 0, "la barre « OK » d'iOS est revenue au-dessus du clavier")
            XCTAssertGreaterThan(gap, 0, "le clavier couvre la ligne où l'on écrit")
            photo("9-clavier")
            let from = page.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
            from.press(forDuration: 0.05, thenDragTo: page.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8)))
            gone(keyboard, "le clavier ne se baisse pas")
            sleep(1)
            print("MESURE bas de la ligne de texte : \(field.frame.maxY) sur \(app.frame.maxY)")
            XCTAssertGreaterThan(field.frame.maxY, app.frame.maxY - 90, "la ligne de texte ne redescend pas")
            photo("10-clavier-baisse")
        }

        app.buttons["Fond et couleurs"].tap()
        let colors = app.buttons.matching(NSPredicate(format: "label == %@", "Couleur 2"))
        see(colors.firstMatch, "choix du fond")
        for index in 0..<min(2, colors.count) { colors.element(boundBy: index).tap() }
        photo("11-fond")
        app.buttons["OK"].tap()
        sleep(2)
        photo("12-conversation-decoree")
    }

    func test2Limite() {
        open(["DOSE_LIMITE": "1"])
        let ignore = app.buttons["Ignorer la limite"]
        guard see(ignore, "limite du jour", within: 60) else { return photo("erreur-limite") }
        photo("13-limite")
        app.buttons["Ouvrir mes messages"].tap()
        see(text("Ami 3"), "messages après la limite", within: 40)
        menu("home").tap()
        see(ignore, "la limite bloque encore l'accueil", within: 10)
        ignore.tap()
        see(app.buttons["15 minutes"], "choix du temps", within: 10)
        photo("14-choix")
        app.buttons["15 minutes"].tap()
        gone(ignore, "l'écran de la limite reste")
        sleep(2)
        photo("15-apres-limite")
    }

    /// Le premier écran, puis le vrai site d'Instagram sans compte.
    func test1Ouverture() {
        open(trial: false, welcomed: false)
        let start = app.buttons["Ouvrir Instagram"]
        guard see(start, "premier écran", within: 60) else { return photo("erreur-ouverture") }
        photo("16-bienvenue")
        start.tap()
        sleep(40)
        photo("17-instagram")
        XCTAssertEqual(app.state, .runningForeground, "l'appli s'est fermée")
    }
}
