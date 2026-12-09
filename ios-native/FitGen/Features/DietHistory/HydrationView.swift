import Charts
import SwiftUI

extension AppStore {
    func fetchHydrationHistory() async throws -> [HistoryPoint] {
        try await APIClient.shared.get("/hydration/history")
    }

    func setWaterGoal(_ ml: Int) async throws {
        struct Body: Encodable { let goalAmountMl: Int }
        let _: Empty = try await APIClient.shared.send("/hydration/goal", method: "POST", json: Body(goalAmountMl: ml))
        await loadHydration()
    }
}

struct HydrationView: View {
    @Environment(AppStore.self) private var store
    @State private var history: [HistoryPoint] = []
    @State private var busy = false
    @State private var errorMessage: String?
    @State private var showCustom = false
    @State private var showGoal = false
    @State private var customText = ""
    @State private var goalText = ""
    @State private var haptic = 0

    init() {}

    private var total: Double { store.hydration.value?.totalIntakeMl ?? 0 }
    private var goal: Double { store.hydration.value?.dailyGoalMl ?? 0 }
    private var progress: Double { goal > 0 ? total / goal : 0 }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.six) {
                todayCard
                HStack(spacing: 10) {
                    quick("Copo", "200 ml", "cup.and.saucer") { await add(200) }
                    quick("Garrafa", "500 ml", "waterbottle") { await add(500) }
                    quick("Outra", "quantidade", "plus") { customText = ""; showCustom = true }
                }
                chartCard
                VGroup {
                    VGroupRow("target", title: "Meta diária", value: "\(Format.liters(goal)) L") {
                        goalText = String(Int(goal)); showGoal = true
                    }
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .screen()
        .navigationTitle("HIDRATAÇÃO")
        .navigationBarTitleDisplayMode(.inline)
        .sensoryFeedback(.success, trigger: haptic)
        .refreshable { await reload() }
        .task { await reload() }
        .alert("Outra quantidade", isPresented: $showCustom) {
            TextField("Ex: 350", text: $customText).keyboardType(.numberPad)
            Button("Adicionar") {
                if let ml = Int(customText.trimmingCharacters(in: .whitespaces)), ml > 0 { Task { await add(ml) } }
            }
            Button("Cancelar", role: .cancel) {}
        } message: { Text("Quantos ml você bebeu?") }
        .alert("Meta diária", isPresented: $showGoal) {
            TextField("Meta em ml", text: $goalText).keyboardType(.numberPad)
            Button("Salvar") {
                if let ml = Int(goalText.trimmingCharacters(in: .whitespaces)), ml > 0 { Task { await saveGoal(ml) } }
            }
            Button("Cancelar", role: .cancel) {}
        } message: { Text("Informe a meta em ml.") }
        .alert("Erro", isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(errorMessage ?? "") }
    }

    private var todayCard: some View {
        CPanel {
            HStack(alignment: .center, spacing: Theme.Space.five) {
                VStack(alignment: .leading, spacing: 6) {
                    CEyebrow(text: "Hoje")
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(Format.liters(total)).font(.oswald(44, .bold)).foregroundStyle(Theme.ink).contentTransition(.numericText())
                        Text("L").font(.oswald(20, .medium)).foregroundStyle(Theme.inkMuted)
                    }
                    if goal > 0 {
                        HStack(spacing: 8) {
                            CTrendBadge(text: "\(Int((progress * 100).rounded()))% da meta", up: true)
                            Text("de \(Format.liters(goal)) L").font(.inter(12)).foregroundStyle(Theme.inkMuted)
                        }
                    }
                }
                Spacer(minLength: 0)
                ZStack {
                    Ring(progress: progress, color: Theme.accent, lineWidth: 10)
                    Image(systemName: "drop").font(.system(size: 26)).foregroundStyle(Theme.accent)
                }
                .frame(width: 96, height: 96)
            }
            ProgressLine(progress: progress, color: Theme.accent)
        }
    }

    private func quick(_ title: String, _ subtitle: String, _ icon: String, action: @escaping () async -> Void) -> some View {
        let shape = RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous)
        return Button { Task { await action() } } label: {
            VStack(alignment: .leading, spacing: 6) {
                Image(systemName: icon).font(.system(size: 20)).foregroundStyle(Theme.accent)
                Text(title.uppercased()).font(.oswald(16, .semibold)).foregroundStyle(Theme.ink)
                Text(subtitle).font(.inter(11)).foregroundStyle(Theme.inkMuted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(Theme.Space.three)
            .background(Theme.surfaceCard, in: shape)
            .overlay(shape.strokeBorder(Theme.borderControl))
            .contentShape(shape)
        }
        .buttonStyle(PressScale())
        .disabled(busy)
    }

    private var chartCard: some View {
        let points = history.suffix(7).compactMap { p in p.day.map { (date: $0, liters: p.value / 1000) } }
        return CSection(title: "Últimos 7 dias") {
            if points.isEmpty {
                Text("Sem registros ainda.").font(.inter(13)).foregroundStyle(Theme.inkMuted).frame(maxWidth: .infinity, minHeight: 80)
            } else {
                Chart(points, id: \.date) { p in
                    BarMark(x: .value("Dia", p.date, unit: .day), y: .value("Litros", p.liters))
                        .foregroundStyle(Calendar.current.isDateInToday(p.date) ? Theme.accent : Theme.accentDim)
                        .cornerRadius(6)
                    if goal > 0 {
                        RuleMark(y: .value("Meta", goal / 1000))
                            .foregroundStyle(Theme.inkMuted.opacity(0.6)).lineStyle(StrokeStyle(lineWidth: 1, dash: [4]))
                    }
                }
                .chartXAxis {
                    AxisMarks(values: .automatic(desiredCount: 7)) { _ in
                        AxisValueLabel(format: .dateTime.weekday(.narrow)).foregroundStyle(Theme.inkMuted)
                    }
                }
                .chartYAxis {
                    AxisMarks { _ in
                        AxisGridLine().foregroundStyle(Theme.borderSubtle)
                        AxisValueLabel().foregroundStyle(Theme.inkMuted)
                    }
                }
                .frame(height: 170)
            }
        }
    }

    private func reload() async {
        await store.loadHydration()
        history = (try? await store.fetchHydrationHistory()) ?? history
    }

    private func add(_ ml: Int) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            try await store.logWater(ml)
            haptic += 1
            await reload()
        } catch { errorMessage = error.localizedDescription }
    }

    private func saveGoal(_ ml: Int) async {
        do {
            try await store.setWaterGoal(ml)
            await reload()
        } catch { errorMessage = error.localizedDescription }
    }
}
