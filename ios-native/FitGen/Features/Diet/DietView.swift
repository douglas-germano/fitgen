import SwiftUI

/// "Dieta" in the Volt Fit layout (same as the Android app): today's calories with the week, macros,
/// today's meals as a grouped list, water with quick adds, then the meal plan, shopping list and history.
struct DietView: View {
    @Environment(AppStore.self) private var store
    @State private var showLogger = false
    @State private var editing: LoggedMeal?
    @State private var route: DietRoute?

    enum DietRoute: Hashable { case plan, shopping, history, hydration }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: Theme.Space.six) {
                    CaloriesCard()
                    MacrosCard { route = .plan }
                    MealsGroup(onAdd: { showLogger = true }, onEdit: { editing = $0 })
                    WaterCard { route = .hydration }
                    PlanGroup(route: $route)
                    Button { showLogger = true } label: { Label("Registrar refeição", systemImage: "camera") }
                        .buttonStyle(.fitgenPrimary)
                }
                .padding(.horizontal, Theme.gutter)
                .padding(.top, Theme.Space.two)
                .padding(.bottom, Theme.Space.eight)
            }
            .scrollsToTop(onSelecting: .diet)
            .refreshable {
                async let a: Void = store.loadNutrition()
                async let b: Void = store.loadDietPlan()
                async let c: Void = store.loadHydration()
                _ = await (a, b, c)
            }
            .screen()
            .tabTitle("DIETA")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showLogger = true } label: { Image(systemName: "plus") }
                        .accessibilityLabel("Registrar refeição")
                }
            }
            .navigationDestination(item: $route) { route in
                switch route {
                case .plan: DietPlanView()
                case .shopping: ShoppingListView()
                case .history: NutritionHistoryView()
                case .hydration: HydrationView()
                }
            }
            .sheet(isPresented: $showLogger) { MealLoggerSheet() }
            .sheet(item: $editing) { meal in MealEditorSheet(meal: meal) }
        }
    }
}

private func percent(_ value: Double, of goal: Double?) -> Double {
    guard let goal, goal > 0 else { return 0 }
    return value / goal
}

// MARK: - Calories

private struct CaloriesCard: View {
    @Environment(AppStore.self) private var store
    /// kcal per local day, keyed "yyyy-MM-dd" (the API's dates are calendar days, not instants).
    @State private var week: [String: Double] = [:]

    var body: some View {
        let kcal = store.nutrition.value?.totals.calories ?? 0
        let goal = store.calorieGoal
        CPanel {
            HStack(alignment: .top) {
                Text("Calorias de hoje").font(.inter(12, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                Spacer()
                if let goal { CTrendBadge(text: "\(Int((percent(kcal, of: goal) * 100).rounded()))% da meta", up: true) }
            }
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(Format.int(kcal)).font(.oswald(40, .bold, relativeTo: .largeTitle)).foregroundStyle(Theme.ink)
                    .contentTransition(.numericText())
                Text(goal.map { "kcal de \(Format.int($0))" } ?? "kcal").font(.oswald(15, .medium, relativeTo: .caption))
                    .foregroundStyle(Theme.inkMuted)
            }
            if let goal {
                // Over the goal is shown neutrally, never in alarm red.
                Text(kcal <= goal ? "Restam \(Format.int(goal - kcal)) kcal" : "\(Format.int(kcal - goal)) kcal acima da meta")
                    .font(.inter(12, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
            } else {
                Text("Complete peso, altura e idade no perfil ou peça um plano ao Otto para ter uma meta.")
                    .font(.inter(12, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
            }
            WeekCalories(todayKcal: kcal, goal: goal, values: week).padding(.top, Theme.Space.two)
        }
        // Reload when today's total changes, so the week stays in step after logging a meal.
        .task(id: kcal) { await loadWeek() }
    }

    private func loadWeek() async {
        guard let history = try? await store.fetchNutritionHistory(days: 7) else { return }
        week = Dictionary(history.data.map { (String($0.date.prefix(10)), $0.calories) }, uniquingKeysWith: +)
    }
}

/// Mon–Sun: a small volt ring per day (kcal vs goal), today on a chip, plus the week's average.
private struct WeekCalories: View {
    let todayKcal: Double
    let goal: Double?
    let values: [String: Double]

    var body: some View {
        let start = Calendar.mondayFirst.dateInterval(of: .weekOfYear, for: .now)?.start ?? .now
        let days = (0..<7).map { Calendar.current.date(byAdding: .day, value: $0, to: start)! }
        let kcal: (Date) -> Double? = { day in
            if Calendar.current.isDateInToday(day) { return todayKcal }
            return day > .now ? nil : values[Self.key(day)]
        }
        let logged = days.compactMap { kcal($0) }.filter { $0 > 0 }

        let todayIndex = days.firstIndex { Calendar.current.isDateInToday($0) }
        VStack(alignment: .leading, spacing: Theme.Space.two) {
            CWeekChart(values: days.map { kcal($0) ?? 0 }, selected: todayIndex, height: 90)
            if !logged.isEmpty {
                Text("Média da semana: \(Format.int(logged.reduce(0, +) / Double(logged.count))) kcal")
                    .font(.inter(11, .medium, relativeTo: .caption2)).foregroundStyle(Theme.inkMuted)
            }
        }
    }

    private static func key(_ date: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
}

// MARK: - Macros

private struct MacrosCard: View {
    @Environment(AppStore.self) private var store
    var openPlan: () -> Void

    var body: some View {
        let totals = store.nutrition.value?.totals ?? Macros()
        let targets = (store.dietPlan.value ?? nil)?.macroTargets
        VStack(alignment: .leading, spacing: Theme.Space.two) {
            VGroupTitle(title: "Macronutrientes", action: targets == nil ? "Criar plano" : "Ver plano", onAction: openPlan)
            CMetricRow(items: [
                CMetric(value: Format.int(totals.protein), unit: "g", label: targets.map { "Proteína · \(Format.int($0.protein))" } ?? "Proteína"),
                CMetric(value: Format.int(totals.carbs), unit: "g", label: targets.map { "Carbo · \(Format.int($0.carbs))" } ?? "Carboidratos"),
                CMetric(value: Format.int(totals.fats), unit: "g", label: targets.map { "Gordura · \(Format.int($0.fats))" } ?? "Gorduras"),
            ])
        }
    }

    private func macro(_ title: String, _ value: Double, _ goal: Double?, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.two) {
            VStack(alignment: .leading, spacing: 2) {
                Text("\(Format.int(value)) g").font(.jakarta(18, .bold, relativeTo: .headline)).monospacedDigit()
                    .foregroundStyle(Theme.ink).lineLimit(1).minimumScaleFactor(0.7)
                Text(goal.map { "\(title) · \(Format.int($0)) g" } ?? title)
                    .font(.jakarta(12, relativeTo: .caption)).foregroundStyle(Theme.inkMuted).lineLimit(1).minimumScaleFactor(0.8)
            }
            VProgressBar(progress: percent(value, of: goal), color: color, track: Theme.surfaceChip, height: 6)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Meals

private struct MealsGroup: View {
    @Environment(AppStore.self) private var store
    let onAdd: () -> Void
    let onEdit: (LoggedMeal) -> Void

    var body: some View {
        let meals = (store.nutrition.value?.meals ?? []).sorted { ($0.createdAt ?? "") < ($1.createdAt ?? "") }
        VGroup(title: "Refeições de hoje") {
            if meals.isEmpty {
                VGroupRow("fork.knife", title: "Nenhuma refeição registrada", caption: "Tire uma foto ou descreva o que você comeu", action: onAdd)
            } else {
                ForEach(meals) { meal in
                    VGroupRow(meal.type.symbol.replacingOccurrences(of: ".fill", with: ""), title: meal.name,
                              caption: [meal.type.label, time(meal)].compactMap { $0 }.joined(separator: " · "),
                              value: "\(Format.int(meal.calories)) kcal") { onEdit(meal) }
                }
                VGroupRow("plus.circle", title: "Adicionar refeição", chevron: false, action: onAdd)
            }
        }
    }

    private func time(_ meal: LoggedMeal) -> String? {
        guard let raw = meal.createdAt, let date = ISODate.parse(raw) else { return nil }
        return date.formatted(.dateTime.hour().minute().locale(Locale(identifier: "pt_BR")))
    }
}

// MARK: - Water

private struct WaterCard: View {
    @Environment(AppStore.self) private var store
    var openDetails: () -> Void
    @State private var saving = false

    var body: some View {
        let water = store.hydration.value
        let liters = Format.liters(water?.totalIntakeMl ?? 0)
        VHeaderCard(title: "Água", value: water.map { "\(liters) de \(Format.liters($0.dailyGoalMl)) L" } ?? "\(liters) L", action: openDetails) {
            VStack(alignment: .leading, spacing: Theme.Space.three) {
                VProgressBar(progress: water.map { $0.totalIntakeMl / max($0.dailyGoalMl, 1) } ?? 0,
                             color: Theme.accent, track: Theme.accentDim, height: 8)
                HStack(spacing: Theme.Space.two) {
                    ForEach([200, 300, 500], id: \.self) { ml in
                        Button {
                            saving = true
                            Task { try? await store.logWater(ml); saving = false }
                        } label: {
                            Text("+\(ml) ml").font(.inter(13, .medium, relativeTo: .subheadline))
                                .foregroundStyle(Theme.ink)
                                .frame(maxWidth: .infinity, minHeight: 36)
                                .background(Theme.surfaceCard, in: Capsule())
                                .overlay(Capsule().strokeBorder(Theme.borderControl))
                        }
                        .buttonStyle(PressScale())
                        .disabled(saving)
                    }
                }
                .sensoryFeedback(.success, trigger: water?.totalIntakeMl)
            }
            .padding(.horizontal, Theme.Space.four)
            .padding(.bottom, Theme.Space.four)
        }
    }
}

// MARK: - Plan

private struct PlanGroup: View {
    @Environment(AppStore.self) private var store
    @Binding var route: DietView.DietRoute?

    var body: some View {
        let plan = store.dietPlan.value ?? nil
        VGroup(title: "Plano alimentar") {
            VGroupRow(title: plan == nil ? "Peça um plano ao Otto" : "Cardápio da semana",
                      caption: plan == nil ? "Um cardápio com base nas suas preferências" : "Refeições e metas montadas pelo Otto",
                      action: { route = .plan }) {
                Image("OttoAvatar").resizable().scaledToFill().frame(width: 26, height: 26).clipShape(Circle())
            }
            if let plan, plan.shoppingListCount > 0 {
                VGroupRow("basket", title: "Lista de compras", value: "\(plan.shoppingListCount) itens") { route = .shopping }
            }
            VGroupRow("clock.arrow.circlepath", title: "Histórico alimentar", caption: "Média de calorias dos últimos dias") { route = .history }
        }
    }
}
