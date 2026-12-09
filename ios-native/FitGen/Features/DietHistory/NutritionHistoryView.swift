import Charts
import SwiftUI

// MARK: - Models

struct NutritionHistoryDay: Decodable, Sendable, Identifiable {
    let date: String
    let calories: Double
    let protein: Double
    let carbs: Double
    let fats: Double
    let mealsCount: Int
    var id: String { date }
    var day: Date? { ISODate.parse(date) }

    enum CodingKeys: String, CodingKey { case date, calories, protein, carbs, fats, mealsCount }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        calories = c.number(.calories) ?? 0
        protein = c.number(.protein) ?? 0
        carbs = c.number(.carbs) ?? 0
        fats = c.number(.fats) ?? 0
        mealsCount = Int(c.number(.mealsCount) ?? 0)
    }
}

struct NutritionHistory: Decodable, Sendable {
    let data: [NutritionHistoryDay]
    let avgCalories: Double?

    enum CodingKeys: String, CodingKey { case data, summary }
    enum SummaryKeys: String, CodingKey { case avgCalories }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        data = (try? c.decodeIfPresent([NutritionHistoryDay].self, forKey: .data)) ?? []
        if let s = try? c.nestedContainer(keyedBy: SummaryKeys.self, forKey: .summary) {
            avgCalories = s.number(.avgCalories)
        } else {
            avgCalories = nil
        }
    }
}

extension AppStore {
    func fetchNutritionHistory(days: Int) async throws -> NutritionHistory {
        let from = Calendar.current.date(byAdding: .day, value: -(days - 1), to: Date()) ?? Date()
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return try await APIClient.shared.get("/nutrition/history?period=dia&start_date=\(f.string(from: from))")
    }
}

// MARK: - View

struct NutritionHistoryView: View {
    @Environment(AppStore.self) private var store
    @State private var range = 7
    @State private var history: NutritionHistory?
    @State private var error: String?
    @State private var loading = true

    init() {}

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.six) {
                VChips(options: [7, 30, 90], selection: $range) { "\($0) dias" }

                if loading && history == nil {
                    LoadingView(cards: [140, 88, 88])
                } else if let error, history == nil {
                    CPanel { Text(error).font(.inter(14)).foregroundStyle(Theme.inkMuted) }
                } else if let history {
                    content(history)
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .screen()
        .navigationTitle("HISTÓRICO ALIMENTAR")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task(id: range) { await load() }
    }

    private func load() async {
        loading = true
        do {
            history = try await store.fetchNutritionHistory(days: range)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
        loading = false
    }

    @ViewBuilder private func content(_ h: NutritionHistory) -> some View {
        let records = h.data
        let meals = records.reduce(0) { $0 + $1.mealsCount }
        CMetricRow(items: [
            CMetric(value: Format.int(h.avgCalories ?? 0), unit: "kcal", label: "Média por dia"),
            CMetric(value: "\(meals)", label: "Refeições"),
            CMetric(value: "\(records.count)", label: "Dias registrados"),
        ])
        if records.isEmpty {
            CPanel {
                VStack(spacing: 8) {
                    Image(systemName: "fork.knife").font(.title).foregroundStyle(Theme.accent)
                    Text("Nenhuma refeição registrada neste período.")
                        .font(.inter(14)).multilineTextAlignment(.center).foregroundStyle(Theme.inkMuted)
                }
                .frame(maxWidth: .infinity, minHeight: 100)
            }
        } else {
            let recent = records.suffix(7).compactMap { r in r.day.map { (date: $0, kcal: r.calories) } }
            CSection(title: "Calorias por dia") {
                Chart(recent, id: \.date) { p in
                    BarMark(x: .value("Dia", p.date, unit: .day), y: .value("kcal", p.kcal))
                        .foregroundStyle(Calendar.current.isDateInToday(p.date) ? Theme.accent : Theme.accentDim).cornerRadius(6)
                }
                .cinematicChartAxes(xFormat: .dateTime.day().month(.defaultDigits))
                .frame(height: 180)
            }
            CSection(title: "Dias") {
                VStack(spacing: 0) {
                    ForEach(Array(records.reversed().enumerated()), id: \.element.id) { index, r in
                        if index > 0 { Rectangle().fill(Theme.borderSubtle).frame(height: 1) }
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(r.day.map(Format.dayMonth) ?? r.date).font(.oswald(16, .semibold)).foregroundStyle(Theme.ink)
                                Text("\(r.mealsCount) \(r.mealsCount == 1 ? "refeição" : "refeições") · P \(Format.int(r.protein)) · C \(Format.int(r.carbs)) · G \(Format.int(r.fats)) g")
                                    .font(.inter(11, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                            }
                            Spacer()
                            HStack(alignment: .firstTextBaseline, spacing: 3) {
                                Text(Format.int(r.calories)).font(.oswald(20, .semibold)).foregroundStyle(Theme.ink)
                                Text("kcal").font(.oswald(12, .medium)).foregroundStyle(Theme.inkMuted)
                            }
                        }
                        .padding(.vertical, 10)
                    }
                }
            }
        }
    }
}
