import Charts
import PhotosUI
import SwiftUI

/// "Progresso" in the Volt Fit layout (the Medidas screen of the Android app): measurement tiles that act as
/// tabs, the weight goal, the evolution chart, then grouped lists for photos, training, indicators and records.
struct ProgressTabView: View {
    @Environment(AppStore.self) private var store
    @State private var metric: MetricKind = .weight
    @State private var period: ChartPeriod = .threeMonths
    @State private var sheet: MetricsSheetMode?
    @State private var entries: [MetricEntryRow] = []
    @State private var showPhotos = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: Theme.Space.six) {
                    WeeklyReport()
                    MetricTabs(metric: $metric)
                    GoalCard()
                    ChartCard(metric: metric, period: $period)
                    PhotosGroup { showPhotos = true }
                    TrainingGroup()
                    IndicatorsGroup()
                    RecordsGroup(entries: entries, onNew: { sheet = .new }, onEdit: { sheet = .edit($0) })
                    Button("Registrar medidas") { sheet = .new }.buttonStyle(.fitgenOutline)
                }
                .padding(.horizontal, Theme.gutter)
                .padding(.top, Theme.Space.two)
                .padding(.bottom, Theme.Space.eight)
            }
            .scrollsToTop(onSelecting: .progress)
            .task { await reload() }
            .refreshable { await reload() }
            .screen()
            .tabTitle("PROGRESSO")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { sheet = .new } label: { Image(systemName: "plus") }.accessibilityLabel("Registrar medidas")
                }
            }
            .navigationDestination(isPresented: $showPhotos) { ProgressPhotosView() }
            .sheet(item: $sheet, onDismiss: { Task { await reload() } }) { mode in MetricsSheet(mode: mode) }
        }
    }

    private func reload() async {
        async let h: Void = store.loadHistory()
        async let a: Void = store.loadMetrics()
        async let b: [MetricEntryRow]? = try? store.metricEntries()
        _ = await (a, h)
        if let rows = await b { entries = rows }
    }
}

extension MetricKind {
    /// Tile glyph and color, the same everywhere the measurement appears.
    var symbol: String {
        switch self { case .weight: "scalemass.fill"; case .fat: "drop.halffull"; case .muscle: "dumbbell.fill"; case .waist: "ruler.fill" }
    }
    var color: Color {
        switch self { case .weight: Theme.Tile.orange; case .fat: Theme.Tile.purple; case .muscle: Theme.Tile.blue; case .waist: Theme.Tile.green }
    }
}

// MARK: - Weekly report

/// Activity Report: minutes trained this week, change vs last week, Mon–Sun bars and three key numbers.
private struct WeeklyReport: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let calendar = Calendar.mondayFirst
        let start = calendar.dateInterval(of: .weekOfYear, for: .now)?.start ?? .now
        let lastStart = calendar.date(byAdding: .day, value: -7, to: start) ?? start
        let sessions = store.history.value ?? []
        let minutes: [Double] = (0..<7).map { offset in
            let day = calendar.date(byAdding: .day, value: offset, to: start)!
            return Double(sessions.filter { $0.date.map { calendar.isDate($0, inSameDayAs: day) } ?? false }
                .reduce(0) { $0 + $1.durationSeconds }) / 60
        }
        let total = minutes.reduce(0, +)
        let lastWeek = Double(sessions.filter { ($0.date ?? .distantPast) >= lastStart && ($0.date ?? .distantPast) < start }
            .reduce(0) { $0 + $1.durationSeconds }) / 60
        let todayIndex = (calendar.component(.weekday, from: .now) + 5) % 7
        let progress = store.weekProgress
        let streak = store.streaks?.workoutStreak ?? 0

        VStack(spacing: Theme.Space.four) {
            CPanel {
                HStack(alignment: .top) {
                    Text("Minutos de treino na semana").font(.inter(12, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                    Spacer()
                    if lastWeek > 0 {
                        let change = (total - lastWeek) / lastWeek * 100
                        CTrendBadge(text: "\(Int(abs(change).rounded()))%", up: change >= 0)
                    }
                }
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(Format.int(total)).font(.oswald(40, .bold, relativeTo: .largeTitle)).foregroundStyle(Theme.ink)
                        .contentTransition(.numericText())
                    Text("min").font(.oswald(15, .medium, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                }
                CWeekChart(values: minutes, selected: todayIndex)
                    .padding(.top, Theme.Space.two)
            }
            CMetricRow(items: [
                CMetric(value: "\(progress.done)", unit: progress.planned > 0 ? "de \(progress.planned)" : nil, label: "Treinos"),
                CMetric(value: "\(streak)", unit: streak == 1 ? "dia" : "dias", label: "Sequência"),
                CMetric(value: store.latestWeight.map { Format.decimal($0) } ?? "—", unit: "kg", label: "Peso atual"),
            ])
        }
    }
}

// MARK: - Measurement tabs

private struct MetricTabs: View {
    @Environment(AppStore.self) private var store
    @Binding var metric: MetricKind

    var body: some View {
        HStack(alignment: .top, spacing: Theme.Space.two) {
            ForEach(MetricKind.allCases) { kind in
                VTile(systemImage: kind.symbol, color: kind.color, title: kind.title, value: value(kind),
                      selected: metric == kind) {
                    withAnimation(.snappy) { metric = kind }
                }
                .accessibilityAddTraits(metric == kind ? [.isSelected] : [])
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .sensoryFeedback(.selection, trigger: metric)
    }

    private func value(_ kind: MetricKind) -> String {
        let latest = kind == .weight ? store.latestWeight : store.metricHistory[kind]?.last?.value
        guard let latest else { return "—" }
        return kind.unit == "%" ? "\(Format.decimal(latest))%" : "\(Format.decimal(latest)) \(kind.unit)"
    }
}

// MARK: - Goal

private struct GoalCard: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let weights = store.metricHistory[.weight] ?? []
        let target = store.profile.value?.targetWeightKg
        let current = store.latestWeight
        let start = weights.first?.value ?? current

        if let target, let current, let start {
            let total = abs(start - target)
            let done = total > 0 ? min(max((start - current) / (start - target), 0), 1) : 1
            let left = current - target
            VHeaderCard(title: "Meta de peso", value: "\(Int((done * 100).rounded()))% concluído") {
                VStack(alignment: .leading, spacing: Theme.Space.three) {
                    if abs(left) < 0.1 {
                        Text("Meta alcançada!").font(.vTitleLg).foregroundStyle(Theme.voltInk)
                    } else {
                        HStack(alignment: .firstTextBaseline, spacing: Theme.Space.two) {
                            Text("\(Format.decimal(abs(left))) kg").font(.metric(30)).foregroundStyle(Theme.ink)
                            Text(left > 0 ? "para perder" : "para ganhar").font(.vBody).foregroundStyle(Theme.inkMuted)
                        }
                    }
                    VProgressBar(progress: done, height: 10)
                    HStack {
                        Text("Início \(Format.decimal(start)) kg")
                        Spacer()
                        Text("Meta \(Format.decimal(target)) kg")
                    }
                    .font(.vLabel).foregroundStyle(Theme.inkMuted)
                }
                .padding(.horizontal, Theme.Space.four)
                .padding(.bottom, Theme.Space.four)
            }
        } else {
            VGroup {
                VGroupRow("target", title: target == nil ? "Defina seu peso meta" : "Registre seu peso",
                          caption: target == nil ? "No seu perfil, para acompanhar o progresso" : "Para ver quanto falta até a meta")
            }
        }
    }
}

// MARK: - Chart

enum ChartPeriod: String, CaseIterable, Identifiable {
    case month = "1M", threeMonths = "3M", sixMonths = "6M", year = "1A", all = "Tudo"
    var id: String { rawValue }
    var days: Int? {
        switch self { case .month: 30; case .threeMonths: 90; case .sixMonths: 180; case .year: 365; case .all: nil }
    }
}

private struct ChartCard: View {
    @Environment(AppStore.self) private var store
    let metric: MetricKind
    @Binding var period: ChartPeriod

    var body: some View {
        let all = (store.metricHistory[metric] ?? []).compactMap { p in p.day.map { (date: $0, value: p.value) } }
        let cutoff = period.days.map { Date.now.addingTimeInterval(-Double($0) * 86400) } ?? .distantPast
        let points = all.filter { $0.date >= cutoff }
        let trend = Self.trend(points)
        let color = metric.color

        VHeaderCard(title: "Evolução de \(metric.title.lowercased())", value: deltaText(trend)) {
            VStack(alignment: .leading, spacing: Theme.Space.four) {
                VChips(options: ChartPeriod.allCases, selection: $period) { $0.rawValue }

                if let last = points.last {
                    HStack(alignment: .firstTextBaseline, spacing: Theme.Space.one) {
                        Text(Format.decimal(last.value)).font(.metric(34)).foregroundStyle(Theme.ink)
                            .contentTransition(.numericText())
                        Text(metric.unit).font(.jakarta(17, .semibold)).foregroundStyle(Theme.inkMuted)
                        Spacer()
                        Text(last.date.formatted(.dateTime.day().month(.abbreviated).locale(Locale(identifier: "pt_BR"))))
                            .font(.vLabel).foregroundStyle(Theme.inkMuted)
                    }
                    Chart {
                        ForEach(points, id: \.date) { p in
                            PointMark(x: .value("Data", p.date), y: .value(metric.title, p.value))
                                .foregroundStyle(color.opacity(0.35)).symbolSize(28)
                        }
                        // Smoothed trend: daily noise (water, salt) hides the real direction.
                        ForEach(trend, id: \.date) { p in
                            LineMark(x: .value("Data", p.date), y: .value("Tendência", p.value))
                                .interpolationMethod(.catmullRom).foregroundStyle(color)
                                .lineStyle(StrokeStyle(lineWidth: 3, lineCap: .round))
                        }
                        if let end = trend.last {
                            PointMark(x: .value("Data", end.date), y: .value("Tendência", end.value))
                                .foregroundStyle(color).symbolSize(90)
                        }
                    }
                    .chartYScale(domain: .automatic(includesZero: false))
                    .chartXAxis {
                        AxisMarks(values: .automatic(desiredCount: 4)) { _ in
                            AxisValueLabel(format: .dateTime.day().month(.abbreviated)).font(.vCaption).foregroundStyle(Theme.inkMuted)
                        }
                    }
                    .chartYAxis {
                        AxisMarks(position: .trailing, values: .automatic(desiredCount: 4)) { _ in
                            AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [3, 4])).foregroundStyle(Theme.line)
                            AxisValueLabel().font(.vCaption).foregroundStyle(Theme.inkMuted)
                        }
                    }
                    .frame(height: 190)
                    HStack(spacing: Theme.Space.four) {
                        legend(color.opacity(0.35), "Registros", dot: true)
                        legend(color, "Tendência", dot: false)
                    }
                } else if !store.metricsLoaded {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 190)
                } else {
                    Text(all.isEmpty ? "Nenhum registro de \(metric.title.lowercased()) ainda. Use o + para registrar." : "Nenhum registro neste período.")
                        .font(.vBody).foregroundStyle(Theme.inkMuted)
                        .frame(maxWidth: .infinity, minHeight: 100)
                }
            }
            .padding(.horizontal, Theme.Space.four)
            .padding(.bottom, Theme.Space.four)
        }
    }

    private func deltaText(_ trend: [(date: Date, value: Double)]) -> String? {
        guard trend.count > 1, let first = trend.first, let end = trend.last else { return nil }
        let delta = end.value - first.value
        if abs(delta) < 0.05 { return "Estável" }
        return "\(delta > 0 ? "+" : "−")\(Format.decimal(abs(delta))) \(metric.unit)"
    }

    private func legend(_ color: Color, _ text: String, dot: Bool) -> some View {
        HStack(spacing: 6) {
            if dot { Circle().fill(color).frame(width: 8, height: 8) } else { Capsule().fill(color).frame(width: 16, height: 3) }
            Text(text).font(.vCaption).foregroundStyle(Theme.inkMuted)
        }
    }

    /// Exponentially weighted moving average (α = 0.25), like trend-weight apps.
    static func trend(_ points: [(date: Date, value: Double)]) -> [(date: Date, value: Double)] {
        var result: [(date: Date, value: Double)] = []
        var current: Double?
        for p in points {
            current = current.map { $0 + 0.25 * (p.value - $0) } ?? p.value
            result.append((p.date, current!))
        }
        return result
    }
}

// MARK: - Photos

private struct PhotosGroup: View {
    @Environment(AppStore.self) private var store
    var open: () -> Void
    @State private var photos: [ProgressPhoto] = []

    var body: some View {
        let latest = Array(photos.sorted { $0.takenAt > $1.takenAt }.prefix(3))
        VHeaderCard(title: "Fotos de progresso", value: photos.isEmpty ? nil : "\(photos.count) \(photos.count == 1 ? "foto" : "fotos")", action: open) {
            Group {
                if latest.isEmpty {
                    Button(action: open) {
                        HStack(spacing: Theme.Space.three) {
                            Image(systemName: "camera").font(.system(size: 18, weight: .semibold)).foregroundStyle(Theme.voltInk)
                                .frame(width: 44, height: 44).background(Theme.voltSoft, in: Circle())
                            Text("Registre sua evolução com fotos privadas")
                                .font(.vBody).foregroundStyle(Theme.inkMuted).multilineTextAlignment(.leading)
                            Spacer(minLength: 0)
                        }
                    }
                    .buttonStyle(.plain)
                } else {
                    HStack(spacing: Theme.Space.two) {
                        ForEach(latest) { PhotoThumb(photo: $0) }
                        ForEach(0..<(3 - latest.count), id: \.self) { _ in
                            Color.clear.aspectRatio(3 / 4, contentMode: .fit)
                        }
                    }
                    .contentShape(Rectangle())
                    .onTapGesture(perform: open)
                }
            }
            .padding(.horizontal, Theme.Space.four)
            .padding(.bottom, Theme.Space.four)
        }
        .task { if let list = try? await store.progressPhotos() { photos = list } }
    }
}

// MARK: - Training

private struct TrainingGroup: View {
    @Environment(AppStore.self) private var store
    @State private var volume: WeeklyVolume?
    @State private var records: [RecentRecord] = []
    @State private var loaded = false

    var body: some View {
        VGroup(title: "Treino") {
            if !loaded {
                VGroupRow("chart.bar", title: "Carregando…")
            } else {
                if let volume, volume.volumeKg > 0 {
                    let pct = volume.changePercentage
                    VGroupRow("chart.bar", title: "Volume na semana",
                              caption: "\(pct >= 0 ? "+" : "−")\(Format.int(abs(pct)))% vs. semana anterior",
                              value: "\(Format.int(volume.volumeKg)) kg")
                }
                ForEach(records.prefix(3)) { record in
                    VGroupRow("trophy", title: record.name,
                              caption: record.previousKg.flatMap { $0 > 0 ? "Antes \(Format.decimal($0)) kg" : nil } ?? "Novo recorde",
                              value: "\(Format.decimal(record.weightKg)) kg")
                }
                if (volume?.volumeKg ?? 0) <= 0 && records.isEmpty {
                    VGroupRow("dumbbell", title: "Sem treinos ainda", caption: "Treine para ver seu volume e recordes aqui")
                }
            }
        }
        .task {
            async let v = store.fetchWeeklyVolume()
            async let r = store.fetchRecentRecords()
            volume = await v
            records = await r
            loaded = true
        }
    }
}

// MARK: - Indicators

private struct IndicatorsGroup: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let profile = store.profile.value
        let health = store.health
        let bmi: Double? = {
            guard let weight = store.latestWeight, let h = profile?.heightCm, h > 0 else { return nil }
            return weight / pow(h / 100, 2)
        }()
        VGroup(title: "Indicadores") {
            VGroupRow("figure", title: "IMC", caption: bmi.map(Self.bmiLabel), value: bmi.map { Format.decimal($0) } ?? "—")
            VGroupRow("flame", title: "Metabolismo basal", caption: "Energia em repouso", value: profile?.bmr.map { "\(Format.int($0)) kcal" } ?? "—")
            VGroupRow("bolt", title: "Gasto diário", caption: "Com sua rotina de atividade", value: profile?.tdee.map { "\(Format.int($0)) kcal" } ?? "—")
            if health.available {
                if health.connected {
                    VGroupRow("heart.text.square", title: "App Saúde", caption: syncStatus(health),
                              value: health.bodySyncRunning ? "Sincronizando…" : nil)
                } else {
                    VGroupRow("heart.text.square", title: "Conectar ao app Saúde",
                              caption: "Traga peso e gordura da sua balança automaticamente") {
                        Task {
                            await health.connect()
                            await health.autoImportBodyMetrics(store: store, force: true)
                        }
                    }
                }
            }
        }
    }

    private func syncStatus(_ health: HealthService) -> String {
        guard let last = health.lastBodySync else { return "Peso e gordura sincronizam automaticamente" }
        let time = last.formatted(.relative(presentation: .named).locale(Locale(identifier: "pt_BR")))
        return "Sincronizado \(time)" + (health.lastBodySyncCount > 0 ? " · \(health.lastBodySyncCount) novo(s)" : "")
    }

    private static func bmiLabel(_ bmi: Double) -> String {
        switch bmi {
        case ..<18.5: "Abaixo do peso"
        case ..<25: "Peso normal"
        case ..<30: "Sobrepeso"
        default: "Obesidade"
        }
    }
}

// MARK: - Records

struct MetricEntryRow: Decodable, Identifiable, Sendable, Hashable {
    let id: String
    let recordedAt: String
    let weightKg: Double?
    let bodyFatPercentage: Double?
    let muscleMassKg: Double?
    let waistCm: Double?
    let notes: String?

    enum CodingKeys: String, CodingKey { case id, recordedAt, weightKg, bodyFatPercentage, muscleMassKg, waistCm, notes }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.string(.id) ?? UUID().uuidString
        recordedAt = try c.decodeIfPresent(String.self, forKey: .recordedAt) ?? ""
        weightKg = c.number(.weightKg)
        bodyFatPercentage = c.number(.bodyFatPercentage)
        muscleMassKg = c.number(.muscleMassKg)
        waistCm = c.number(.waistCm)
        notes = try c.decodeIfPresent(String.self, forKey: .notes)
    }
    var date: Date? { ISODate.parse(recordedAt) }
}

extension AppStore {
    func metricEntries() async throws -> [MetricEntryRow] {
        try await APIClient.shared.get("/metrics/entries?limit=60")
    }

    func updateMetric(id: String, _ entry: MetricsEntry) async throws {
        let _: Empty = try await APIClient.shared.send("/metrics/\(id)", method: "PUT", json: entry)
        await loadMetrics()
        await loadProfile()
    }

    func deleteMetric(id: String) async throws {
        try await APIClient.shared.sendNoContent("/metrics/\(id)", method: "DELETE")
        await loadMetrics()
        await loadProfile()
    }
}

private struct RecordsGroup: View {
    let entries: [MetricEntryRow]
    let onNew: () -> Void
    let onEdit: (MetricEntryRow) -> Void
    @State private var showAll = false

    var body: some View {
        VGroup(title: "Registros", action: entries.count > 5 ? (showAll ? "Ver menos" : "Ver todos") : nil,
               onAction: { withAnimation { showAll.toggle() } }) {
            if entries.isEmpty {
                VGroupRow("scalemass", title: "Nenhum registro ainda", caption: "Registre suas medidas para acompanhar a evolução", action: onNew)
            } else {
                ForEach(showAll ? entries : Array(entries.prefix(5))) { entry in
                    VGroupRow("scalemass", title: entry.date.map(Format.dayMonth) ?? "—",
                              caption: details(entry).nilIfEmpty,
                              value: entry.weightKg.map { "\(Format.decimal($0)) kg" }) { onEdit(entry) }
                }
            }
        }
    }

    private func details(_ e: MetricEntryRow) -> String {
        [e.bodyFatPercentage.map { "Gordura \(Format.decimal($0))%" },
         e.muscleMassKg.map { "Músculo \(Format.decimal($0)) kg" },
         e.waistCm.map { "Cintura \(Format.decimal($0)) cm" },
         e.notes.flatMap { $0.isEmpty ? nil : $0 }].compactMap { $0 }.joined(separator: " · ")
    }
}

private extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

enum MetricsSheetMode: Identifiable {
    case new, edit(MetricEntryRow)
    var id: String { switch self { case .new: "new"; case .edit(let e): e.id } }
}

struct MetricsSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    var mode: MetricsSheetMode = .new
    @State private var weight: Double?
    @State private var fat: Double?
    @State private var muscle: Double?
    @State private var waist: Double?
    @State private var notes = ""
    @State private var saving = false
    @State private var confirmDelete = false
    @State private var error: String?

    private var editing: MetricEntryRow? { if case .edit(let e) = mode { e } else { nil } }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    field("Peso", "kg", $weight)
                } header: {
                    Text("OBRIGATÓRIO").font(.inter(11, .semibold)).tracking(1.5).foregroundStyle(Theme.inkMuted)
                }
                .listRowBackground(Theme.surfaceCard)
                Section {
                    field("Gordura", "%", $fat)
                    field("Músculo", "kg", $muscle)
                    field("Cintura", "cm", $waist)
                    TextField("Notas (ex: em jejum)", text: $notes).foregroundStyle(Theme.ink)
                } header: {
                    Text("OPCIONAL").font(.inter(11, .semibold)).tracking(1.5).foregroundStyle(Theme.inkMuted)
                }
                .listRowBackground(Theme.surfaceCard)
                if let error { Text(error).foregroundStyle(Theme.danger).listRowBackground(Theme.surfaceCard) }
                if editing != nil {
                    Section { Button("Excluir registro", role: .destructive) { confirmDelete = true } }
                        .listRowBackground(Theme.surfaceCard)
                }
            }
            .cinematicList()
            .screen()
            .navigationTitle(editing == nil ? "REGISTRAR MEDIDAS" : "EDITAR REGISTRO")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(saving ? "Salvando…" : "Salvar") { save() }.bold().disabled(saving || (weight ?? 0) <= 0)
                }
            }
            .confirmationDialog("Excluir este registro?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Excluir", role: .destructive) { delete() }
            }
            .onAppear {
                if let e = editing {
                    weight = e.weightKg; fat = e.bodyFatPercentage; muscle = e.muscleMassKg; waist = e.waistCm; notes = e.notes ?? ""
                } else {
                    weight = store.latestWeight
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func field(_ title: String, _ unit: String, _ value: Binding<Double?>) -> some View {
        HStack {
            Text(title).font(.inter(15, .medium)).foregroundStyle(Theme.ink)
            Spacer()
            TextField("—", value: value, format: .number.precision(.fractionLength(0...1)))
                .keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                .font(.oswald(22, .semibold)).foregroundStyle(Theme.ink).frame(width: 90)
            Text(unit).font(.oswald(14, .medium)).foregroundStyle(Theme.inkMuted).frame(width: 30, alignment: .leading)
        }
        .padding(.vertical, 2)
    }

    private func save() {
        guard let weight, weight > 0 else { return }
        if let fat, fat > 100 { error = "Gordura deve ficar entre 0 e 100%."; return }
        saving = true
        let entry = MetricsEntry(weightKg: weight, bodyFatPercentage: fat, muscleMassKg: muscle, waistCm: waist, notes: notes)
        Task {
            do {
                if let editing { try await store.updateMetric(id: editing.id, entry) } else { try await store.logMetrics(entry) }
                dismiss()
            } catch {
                self.error = error.localizedDescription
            }
            saving = false
        }
    }

    private func delete() {
        guard let editing else { return }
        Task {
            do { try await store.deleteMetric(id: editing.id); dismiss() }
            catch { self.error = error.localizedDescription }
        }
    }
}

