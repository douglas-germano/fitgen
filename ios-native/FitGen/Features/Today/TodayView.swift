import SwiftUI

/// "Resumo" in the Volt Fit layout (same kit as the Android app): greeting, today's workout with one volt
/// call to action, three metric tiles, then grouped lists for the day, the week and trends.
struct TodayView: View {
    @Environment(AppStore.self) private var store
    @Binding var tab: AppTab
    @State private var showProfile = false
    @State private var showMeal = false
    @State private var player: PlayerRoute?
    @State private var route: TodayRoute?
    @State private var showCoach = false

    enum TodayRoute: Hashable { case hydration, achievements, notifications }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: Theme.Space.six) {

                    TodayWorkoutCard(player: $player, tab: $tab)

                    MetricTiles(tab: $tab, route: $route)

                    DayGroup(showMeal: $showMeal, showCoach: $showCoach)

                    WeekGroup(tab: $tab, player: $player)

                    let unlocked = store.achievements.filter(\.unlocked).count
                    VHeaderCard(title: "Minhas medalhas", value: store.achievements.isEmpty ? nil : "\(unlocked) de \(store.achievements.count)") {
                        route = .achievements
                    }

                    TrendsGroup(tab: $tab)
                }
                .padding(.horizontal, Theme.gutter)
                .padding(.top, Theme.Space.two)
                .padding(.bottom, Theme.Space.eight)
            }
            .scrollsToTop(onSelecting: .summary)
            .refreshable { await store.loadToday() }
            .screen()
            .tabTitle("FITGEN")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { showProfile = true } label: {
                        Avatar(name: store.profile.value?.name ?? "", url: store.profile.value?.profilePicture, size: 32)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Perfil")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { route = .notifications } label: {
                        Image(systemName: "bell")
                            .overlay(alignment: .topTrailing) {
                                Circle().fill(Theme.accent).frame(width: 7, height: 7).offset(x: 2, y: -1)
                            }
                    }
                    .accessibilityLabel("Notificações")
                }
            }
            .navigationDestination(item: $route) { route in
                switch route {
                case .hydration: HydrationView()
                case .achievements: AchievementsView()
                case .notifications: NotificationsView()
                }
            }
            .sheet(isPresented: $showProfile) { ProfileView() }
            .fullScreenCover(isPresented: $showCoach) { CoachView() }
            .sheet(isPresented: $showMeal) { MealLoggerSheet() }
            .fullScreenCover(item: $player) { route in WorkoutPlayerView(planId: route.planId, day: route.day) }
        }
    }
}

struct PlayerRoute: Identifiable, Hashable {
    let planId: String
    let day: WorkoutDay
    var id: String { day.id }
}

// MARK: - Workout

private struct TodayWorkoutCard: View {
    @Environment(AppStore.self) private var store
    @Binding var player: PlayerRoute?
    @Binding var tab: AppTab

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.four) {
            content
        }
    }

    @ViewBuilder private var content: some View {
        switch store.plan {
        case .idle, .loading:
            ProgressView().frame(maxWidth: .infinity, minHeight: 60)
        case .failed(let message):
            Text(message).font(.vBody).foregroundStyle(Theme.inkMuted)
        case .loaded(nil):
            VStack(alignment: .leading, spacing: Theme.Space.three) {
                photoCard(title: "Seu plano", category: "Coach IA", caption: "O Otto monta um plano de treino para o seu objetivo.",
                          meta: "Leva 1 minuto", badge: "Novo", live: false, symbol: "sparkles")
                Button("Criar meu plano") { tab = .workout }.buttonStyle(.fitgenPrimary)
            }
        case .loaded(let plan?):
            if let active = store.activeSession, let day = plan.days.first(where: { $0.id == active.workoutDayId }) {
                photoCard(title: day.title, category: day.focus ?? "Treino de hoje", caption: "Treino em andamento.",
                          meta: Format.minutes(active.elapsedSeconds), badge: "Em andamento", live: true, symbol: "figure.strengthtraining.traditional",
                          cover: day.cover)
                Button("Retomar treino") { player = PlayerRoute(planId: plan.id, day: day) }.buttonStyle(.fitgenPrimary)
            } else if let day = plan.today {
                if store.trained(on: .now) {
                    photoCard(title: day.title, category: day.focus ?? "Treino de hoje", caption: "Treino concluído. Bom trabalho!",
                              meta: "\(day.exercises.count) exercícios", badge: "Concluído", live: false, symbol: "checkmark",
                              cover: day.cover)
                } else {
                    photoCard(title: day.title, category: day.focus ?? "Treino de hoje",
                              caption: day.exercises.prefix(3).map(\.name).joined(separator: ", "),
                              meta: "\(day.exercises.count) exercícios · \(day.minutes) min", badge: "Hoje", live: true,
                              symbol: "figure.strengthtraining.traditional", cover: day.cover)
                    Button {
                        player = PlayerRoute(planId: plan.id, day: day)
                    } label: { Label("Começar treino", systemImage: "play.fill") }
                    .buttonStyle(.fitgenPrimary)
                }
            } else {
                photoCard(title: "Descanso", category: "Recuperação",
                          caption: plan.next.map { "Próximo: \(Format.relativeDay($0.date).lowercased()) · \($0.day.title)" } ?? "Aproveite para recuperar.",
                          meta: Format.dayMonth(.now), badge: "Hoje", live: false, symbol: "moon.zzz")
            }
        }
    }

    private func photoCard(title: String, category: String, caption: String, meta: String,
                           badge: String, live: Bool, symbol: String, cover: String? = nil) -> some View {
        Button { tab = .workout } label: {
            CPhotoCard(title: title, category: category.capitalized, caption: caption, meta: meta,
                       badge: badge, live: live, symbol: symbol, cover: cover)
        }
        .buttonStyle(PressScale())
    }
}

// MARK: - Tiles

private struct MetricTiles: View {
    @Environment(AppStore.self) private var store
    @Binding var tab: AppTab
    @Binding var route: TodayView.TodayRoute?

    var body: some View {
        let kcal = store.nutrition.value?.totals.calories ?? 0
        let water = store.hydration.value
        let protein = store.nutrition.value?.totals.protein ?? 0
        CMetricRow(items: [
            CMetric(value: Format.int(kcal), unit: "kcal",
                    label: store.calorieGoal.map { "Calorias · meta \(Format.int($0))" } ?? "Calorias") { tab = .diet },
            CMetric(value: Format.liters(water?.totalIntakeMl ?? 0), unit: "L",
                    label: water.map { "Água · meta \(Format.liters($0.dailyGoalMl))" } ?? "Água") { route = .hydration },
            CMetric(value: Format.int(protein), unit: "g",
                    label: store.proteinGoal.map { "Proteína · \(Format.int($0))" } ?? "Proteína") { tab = .diet },
        ])
    }
}

// MARK: - Day

private struct DayGroup: View {
    @Environment(AppStore.self) private var store
    @Binding var showMeal: Bool
    @Binding var showCoach: Bool
    @State private var addingWater = false

    var body: some View {
        VGroup(title: "Hoje") {
            if let today = store.health.today {
                VGroupRow("figure.walk", title: "Passos", caption: "\(Format.decimal(today.distanceKm)) km · Saúde",
                          value: Format.int(today.steps))
                VGroupRow("bolt.heart", title: "Energia ativa", caption: "Saúde", value: "\(Format.int(today.activeKcal)) kcal")
            } else if store.health.available {
                VGroupRow("heart.text.square", title: "Conectar ao app Saúde", caption: "Veja passos e energia ativa aqui") {
                    Task { await store.health.connect() }
                }
            }
            VGroupRow("fork.knife", title: "Registrar refeição", caption: "Foto, texto ou busca") { showMeal = true }
            VGroupRow("drop", title: addingWater ? "Salvando…" : "Beber 250 ml de água", chevron: false) {
                guard !addingWater else { return }
                addingWater = true
                Task {
                    try? await store.logWater(250)
                    addingWater = false
                }
            }
            .sensoryFeedback(.success, trigger: store.hydration.value?.totalIntakeMl)
            VGroupRow(title: "Converse com o Otto", caption: "Tire dúvidas sobre seu treino e sua dieta", action: { showCoach = true }) {
                Image("OttoAvatar").resizable().scaledToFill().frame(width: 26, height: 26).clipShape(Circle())
            }
        }
    }
}

// MARK: - Week

private struct WeekGroup: View {
    @Environment(AppStore.self) private var store
    @Binding var tab: AppTab
    @Binding var player: PlayerRoute?

    var body: some View {
        let progress = store.weekProgress
        let streak = store.streaks?.workoutStreak ?? 0
        let plan = store.plan.value ?? nil
        VGroup(title: "Esta semana", action: plan == nil ? nil : "Ver plano", onAction: { tab = .workout }) {
            VGroupRow("flame", title: "Sequência", value: "\(streak) \(streak == 1 ? "dia" : "dias")")
            VGroupRow("heart", title: "Treinos na semana",
                      value: progress.planned > 0 ? "\(progress.done) de \(progress.planned)" : "\(progress.done)") { tab = .workout }
            if let plan, let next = plan.next {
                VGroupRow("calendar", title: next.day.title,
                          caption: "\(Format.relativeDay(next.date)) · \(next.day.exercises.count) exercícios · \(next.day.minutes) min") {
                    tab = .workout
                }
            } else if plan == nil {
                VGroupRow("calendar", title: "Criar plano de treino", caption: "Gere um plano com a IA na aba Treino") { tab = .workout }
            }
        }
    }
}

// MARK: - Trends

private struct TrendsGroup: View {
    @Environment(AppStore.self) private var store
    @Binding var tab: AppTab

    var body: some View {
        let rows = trends
        VGroup(title: "Tendências", action: "Progresso", onAction: { tab = .progress }) {
            if rows.isEmpty {
                VGroupRow("scalemass", title: "Registre seu peso", caption: "Veja como você evolui semana a semana") { tab = .progress }
            } else {
                ForEach(rows, id: \.title) { row in
                    VGroupRow(row.symbol, title: row.title, caption: row.caption, value: row.value)
                }
            }
        }
    }

    private struct Row { let title: String; let value: String; let symbol: String; let caption: String? }

    private var trends: [Row] {
        var rows: [Row] = []
        if let weights = store.metricHistory[.weight], let last = weights.last {
            let first = weights.count > 1 ? weights[max(0, weights.count - 5)].value : last.value
            let delta = last.value - first
            let caption = abs(delta) < 0.05 ? "Estável" : "\(delta > 0 ? "+" : "−")\(Format.decimal(abs(delta))) kg nos últimos registros"
            rows.append(Row(title: "Peso", value: "\(Format.decimal(last.value)) kg", symbol: "scalemass", caption: caption))
        }
        let sessions = store.strengthSessions
        if !sessions.isEmpty {
            let fourWeeks = sessions.filter { ($0.date ?? .distantPast) > Date.now.addingTimeInterval(-28 * 86400) }.count
            rows.append(Row(title: "Treinos por semana", value: Format.decimal(Double(fourWeeks) / 4), symbol: "dumbbell", caption: "Média das últimas 4 semanas"))
            let avg = sessions.prefix(10).map(\.durationSeconds).reduce(0, +) / max(1, min(10, sessions.count))
            rows.append(Row(title: "Duração média", value: "\(avg / 60) min", symbol: "timer", caption: "Últimos 10 treinos"))
        }
        if let streaks = store.streaks, streaks.hydrationStreak > 0 {
            rows.append(Row(title: "Água em dia", value: "\(streaks.hydrationStreak) dias", symbol: "drop", caption: nil))
        }
        return rows
    }
}
