import SwiftUI

@main
struct FitGenApp: App {
    @UIApplicationDelegateAdaptor(OttoAppDelegate.self) private var appDelegate
    @State private var session = Session()
    @State private var store = AppStore()
    @State private var community = CommunityStore()
    @State private var links = DeepLinks()
    @AppStorage("appearance") private var appearance = "system"

    init() {
        // FitGen Cinematic in UIKit-drawn chrome: Oswald titles on the near-black background, amber tab.
        let bg = UIColor(hex: 0x0A0908), ink = UIColor(hex: 0xF5F0E8), muted = UIColor(hex: 0xA8A096)
        let nav = UINavigationBarAppearance()
        if #available(iOS 26, *) {
            // No bar fill: content scrolls under a soft, nearly clear edge blur and the title and buttons
            // sit on their own glass, so the blur only shows behind the top controls.
            nav.configureWithDefaultBackground()
        } else {
            nav.configureWithTransparentBackground()
            nav.backgroundEffect = UIBlurEffect(style: .systemUltraThinMaterialDark)
            nav.backgroundColor = bg.withAlphaComponent(0.25)
        }
        nav.shadowColor = .clear
        if let large = UIFont(name: "Oswald-Bold", size: 36), let inline = UIFont(name: "Oswald-SemiBold", size: 19) {
            nav.largeTitleTextAttributes = [.font: UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: large), .foregroundColor: ink, .kern: 1.5]
            nav.titleTextAttributes = [.font: UIFontMetrics(forTextStyle: .headline).scaledFont(for: inline), .foregroundColor: ink]
        }
        UINavigationBar.appearance().standardAppearance = nav
        UINavigationBar.appearance().scrollEdgeAppearance = nav
        UINavigationBar.appearance().compactAppearance = nav

        let tab = UITabBarAppearance()
        tab.configureWithOpaqueBackground()
        tab.backgroundColor = bg
        tab.shadowColor = UIColor(hex: 0x24201C)
        let label = UIFont(name: "Inter-Medium", size: 11) ?? .systemFont(ofSize: 11, weight: .medium)
        for item in [tab.stackedLayoutAppearance, tab.inlineLayoutAppearance, tab.compactInlineLayoutAppearance] {
            item.normal.iconColor = muted
            item.normal.titleTextAttributes = [.foregroundColor: muted, .font: label]
            item.selected.iconColor = UIColor(hex: 0xF2B23A)
            item.selected.titleTextAttributes = [.foregroundColor: UIColor(hex: 0xF2B23A), .font: label]
        }
        UITabBar.appearance().standardAppearance = tab
        UITabBar.appearance().scrollEdgeAppearance = tab
        UITableView.appearance().backgroundColor = bg
    }

    var body: some Scene {
        WindowGroup {
            Group {
                switch session.status {
                case .signedIn: SignedInGate()
                case .signedOut: WelcomeView()
                }
            }
            .environment(session)
            .environment(store)
            .environment(community)
            .environment(links)
            .onOpenURL { links.open($0) }
            .tint(Theme.accent)
            // Cinematic is dark only.
            .preferredColorScheme(.dark)
            // Inter for every Text that doesn't set its own font.
            .font(.inter(15, relativeTo: .body))
            .onChange(of: session.status) { _, status in
                if status == .signedOut { store.clear(); community.clear() }
            }
        }
    }

    private static func scheme(for value: String) -> ColorScheme? {
        switch value {
        case "light": .light
        case "dark": .dark
        default: nil
        }
    }
}

/// Labeled tabs, like Apple Fitness (Community hidden while `AppTab.communityEnabled` is false).
struct MainTabView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.scenePhase) private var scenePhase
    @Environment(DeepLinks.self) private var links
    @State private var tab: AppTab = .summary

    var body: some View {
        TabView(selection: $tab) {
            Tab("Início", systemImage: "house", value: AppTab.summary) {
                TodayView(tab: $tab)
            }
            Tab("Treino", systemImage: "dumbbell.fill", value: AppTab.workout) {
                WorkoutsView()
            }
            if AppTab.communityEnabled {
                Tab("Comunidade", systemImage: "person.2.fill", value: AppTab.community) {
                    CommunityView()
                }
            }
            Tab("Dieta", systemImage: "fork.knife", value: AppTab.diet) {
                DietView()
            }
            Tab("Progresso", systemImage: "chart.line.uptrend.xyaxis", value: AppTab.progress) {
                ProgressTabView()
            }
        }
        .environment(\.selectedTab, tab)
        .task {
            OttoNotificationScheduler.refresh()
            await store.loadToday()
            await store.health.autoImportBodyMetrics(store: store)
        }
        .onChange(of: OttoActions.shared.pending) { _, destination in
            switch destination {
            case .workout: tab = .workout
            case .diet: tab = .diet
            case nil: return
            }
            OttoActions.shared.pending = nil
        }
        .onChange(of: links.pending, initial: true) { _, route in
            if route != nil, AppTab.communityEnabled { tab = .community }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { OttoAppDelegate.scheduleBackgroundRefresh() }
            if phase == .active {
                OttoNotificationScheduler.refresh()
                Task { await store.health.autoImportBodyMetrics(store: store) }
            }
        }
    }
}

enum AppTab: Hashable {
    case summary, workout, community, diet, progress

    /// Community is off while it is reworked on its own branch; its tab and deep links are hidden.
    static let communityEnabled = false
}
