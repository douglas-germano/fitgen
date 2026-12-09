import SwiftUI

struct WorkoutsView: View {
    @Environment(AppStore.self) private var store
    @State private var player: PlayerRoute?
    @State private var generating = false
    @State private var error: String?
    @State private var pickerOpen = false
    @State private var pendingRoute: PlayerRoute?
    @State private var records: [PersonalRecord] = []
    @State private var outdoorOpen = false
    @State private var confirmGenerate = false
    @State private var route: WorkoutRoute?

    enum WorkoutRoute: Hashable { case history, outdoorHistory, library, editor }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Space.five) {
                    switch store.plan {
                    case .idle, .loading:
                        LoadingView(cards: [140, 88, 88])
                    case .failed(let message):
                        ErrorCard(message: message) { Task { await store.loadPlan() } }
                    case .loaded(nil):
                        emptyPlan
                    case .loaded(let plan?):
                        planContent(plan)
                    }
                }
                .padding(.horizontal, Theme.gutter)
                .padding(.bottom, Theme.Space.eight)
            }
            .scrollsToTop(onSelecting: .workout)
            .task { await loadRecords() }
            .refreshable {
                async let a: Void = store.loadPlan()
                async let b: Void = store.loadHistory()
                async let c: Void = store.loadActiveSession()
                async let d: Void = loadRecords()
                _ = await (a, b, c, d)
            }
            .sheet(isPresented: $pickerOpen, onDismiss: {
                if let route = pendingRoute { pendingRoute = nil; player = route }
            }) {
                if let plan = store.plan.value ?? nil {
                    DayPickerSheet(plan: plan) { day in
                        pendingRoute = PlayerRoute(planId: plan.id, day: day)
                        pickerOpen = false
                    }
                    .presentationDetents([.medium, .large])
                }
            }
            .screen()
            .ottoButton()
            .tabTitle("TREINO")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { route = .history } label: { Image(systemName: "clock.arrow.circlepath") }
                        .accessibilityLabel("Histórico")
                }
            }
            .navigationDestination(item: $route) { route in
                switch route {
                case .history: HistoryView()
                case .outdoorHistory: OutdoorHistoryView()
                case .library: ExerciseLibraryView()
                case .editor:
                    if let plan = store.plan.value ?? nil { PlanEditorView(plan: plan) }
                }
            }
            .fullScreenCover(item: $player) { route in WorkoutPlayerView(planId: route.planId, day: route.day) }
            .fullScreenCover(isPresented: $outdoorOpen) { OutdoorRecorderView() }
            .alert("Não foi possível gerar o plano", isPresented: .constant(error != nil)) {
                Button("OK") { error = nil }
            } message: { Text(error ?? "") }
        }
    }

    private var emptyPlan: some View {
        VStack(alignment: .leading, spacing: Theme.Space.four) {
            CPhotoCard(title: "Nenhum plano ativo", category: "Coach IA",
                       caption: "O Otto cria um plano a partir do seu objetivo e dos dias que você tem livres.",
                       meta: "Leva 1 minuto", badge: "Novo", live: false, symbol: "sparkles", trailingSymbol: nil)
            Button { generate() } label: {
                HStack { if generating { ProgressView().tint(Theme.onAccent) }; Text(generating ? "Gerando…" : "Gerar plano com IA") }
            }
            .buttonStyle(.fitgenPrimary)
            .disabled(generating)
        }
    }

    @ViewBuilder private func planContent(_ plan: WorkoutPlan) -> some View {
        todayCard(plan)

        let progress = store.weekProgress
        let streak = store.streaks?.workoutStreak ?? 0
        CMetricRow(items: [
            CMetric(value: "\(progress.done)", unit: progress.planned > 0 ? "de \(progress.planned)" : nil, label: "Treinos na semana"),
            CMetric(value: "\(streak)", unit: streak == 1 ? "dia" : "dias", label: "Sequência"),
            CMetric(value: "\(records.count)", unit: nil, label: "Recordes recentes"),
        ])

        if let active = store.activeSession, active.workoutDayId != plan.today?.id,
           let day = plan.days.first(where: { $0.id == active.workoutDayId }) {
            Button { player = PlayerRoute(planId: plan.id, day: day) } label: {
                Label("Retomar \(day.title)", systemImage: "play.fill")
            }
            .buttonStyle(.fitgenOutline)
        }

        VGroupTitle(title: "Plano da semana", action: "Editar", onAction: { route = .editor })
            .padding(.top, Theme.Space.two)

        ForEach(plan.sortedDays) { day in
            let isToday = day.dayOfWeek == Weekday.today.apiName
            let done = trainedThisWeek(day)
            NavigationLink {
                DayDetailView(day: day, isToday: isToday) { player = PlayerRoute(planId: plan.id, day: day) }
            } label: {
                CPhotoCard(title: day.shortTitle, category: Weekday(apiName: day.dayOfWeek)?.long ?? "Treino",
                           caption: day.exercises.prefix(3).map(\.name).joined(separator: ", "),
                           meta: "\(day.exercises.count) exercícios · \(day.minutes) min",
                           badge: done ? "Feito" : isToday ? "Hoje" : nil, live: isToday && !done,
                           symbol: day.symbol, cover: day.cover, trailingSymbol: "chevron.right")
            }
            .buttonStyle(PressScale())
        }

        if !records.isEmpty { RecordsCard(records: records).padding(.top, Theme.Space.two) }

        VGroup(title: "Mais") {
            VGroupRow("figure.run", title: "Gravar atividade ao ar livre", caption: "Corrida, caminhada e pedal com GPS") { outdoorOpen = true }
            VGroupRow("map", title: "Histórico ao ar livre", caption: "Percursos, distância e ritmo") { route = .outdoorHistory }
            VGroupRow("books.vertical", title: "Biblioteca de exercícios", caption: "Como fazer, dicas e erros comuns") { route = .library }
            VGroupRow("slider.horizontal.3", title: "Editar plano", caption: "Renomear e ajustar exercícios") { route = .editor }
        }
        .padding(.top, Theme.Space.two)

        Button { confirmGenerate = true } label: {
            HStack { if generating { ProgressView().tint(Theme.accent) }; Text(generating ? "Gerando novo plano…" : "Gerar novo plano com IA") }
        }
        .buttonStyle(.fitgenOutline)
        .disabled(generating)
        .alert("Gerar novo plano?", isPresented: $confirmGenerate) {
            Button("Cancelar", role: .cancel) {}
            Button("Gerar plano") { generate() }
        } message: {
            Text("O Otto vai substituir seu plano atual por um novo. O histórico dos seus treinos continua salvo.")
        }
    }

    @ViewBuilder private func todayCard(_ plan: WorkoutPlan) -> some View {
        if let day = plan.today {
            let active = store.activeSession?.workoutDayId == day.id
            let done = store.trained(on: .now) && !active
            NavigationLink {
                DayDetailView(day: day, isToday: true) { player = PlayerRoute(planId: plan.id, day: day) }
            } label: {
                CPhotoCard(title: day.title, category: (day.focus ?? "Treino de hoje").capitalized,
                           caption: day.exercises.prefix(3).map(\.name).joined(separator: ", "),
                           meta: "\(day.exercises.count) exercícios · \(day.minutes) min",
                           badge: done ? "Concluído" : active ? "Em andamento" : "Próximo", live: !done,
                           symbol: day.symbol, cover: day.cover, trailingSymbol: "chevron.right")
            }
            .buttonStyle(PressScale())
            if done {
                Button("Escolher outro treino") { pickerOpen = true }.buttonStyle(.fitgenOutline)
            } else {
                Button { player = PlayerRoute(planId: plan.id, day: day) } label: {
                    Label(active ? "Retomar treino" : "Começar treino", systemImage: "play.fill")
                }
                .buttonStyle(.fitgenPrimary)
            }
        } else {
            CPhotoCard(title: "Descanso", category: "Recuperação",
                       caption: plan.next.map { "Próximo: \(Format.relativeDay($0.date).lowercased()) · \($0.day.title)" } ?? "Aproveite para recuperar.",
                       meta: Format.dayMonth(.now), badge: "Hoje", live: false, symbol: "moon.zzz", trailingSymbol: nil)
            Button("Treinar mesmo assim") { pickerOpen = true }.buttonStyle(.fitgenOutline)
        }
    }

    private func loadRecords() async {
        records = (try? await APIClient.shared.get("/exercises/records/recent")) ?? []
    }

    private func trainedThisWeek(_ day: WorkoutDay) -> Bool {
        guard let weekday = Weekday(apiName: day.dayOfWeek),
              let start = Calendar.mondayFirst.dateInterval(of: .weekOfYear, for: .now)?.start,
              let date = Calendar.current.date(byAdding: .day, value: weekday.mondayIndex, to: start) else { return false }
        return store.trained(on: date)
    }

    private func generate() {
        generating = true
        Task {
            do { try await store.generatePlan() }
            catch let e as APIError where e.isPremiumRequired { error = "Gerar um novo plano faz parte do FitGen Premium." }
            catch { self.error = error.localizedDescription }
            generating = false
        }
    }
}

struct PersonalRecord: Decodable, Identifiable, Sendable {
    let exerciseLibraryId: String
    let name: String
    let weightKg: Double
    let previousKg: Double
    let achievedAt: String
    var id: String { exerciseLibraryId }

    enum CodingKeys: String, CodingKey { case exerciseLibraryId, name, weightKg, previousKg, achievedAt }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        exerciseLibraryId = try c.string(.exerciseLibraryId) ?? UUID().uuidString
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? "Exercício"
        weightKg = c.number(.weightKg) ?? 0
        previousKg = c.number(.previousKg) ?? 0
        achievedAt = try c.decodeIfPresent(String.self, forKey: .achievedAt) ?? ""
    }
}

private struct RecordsCard: View {
    let records: [PersonalRecord]

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.three) {
            VGroupTitle(title: "Recordes recentes")
            ForEach(records) { record in
                let thumb = LibraryCache.shared.items?.first { $0.id == record.exerciseLibraryId }?.animationUrl
                HStack(spacing: Theme.Space.three) {
                    Group {
                        if thumb != nil {
                            ExerciseAnimation(url: thumb, size: 48, animating: false)
                        } else {
                            CPhoto(systemImage: "trophy")
                        }
                    }
                    .frame(width: 68, height: 48)
                    .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.sm, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(record.name).font(.oswald(16, .medium, relativeTo: .headline)).foregroundStyle(Theme.ink).lineLimit(1)
                        Text(ago(record.achievedAt)).font(.inter(11, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("\(Format.decimal(record.weightKg)) kg").font(.metric(18)).foregroundStyle(Theme.ink)
                        Text("+\(Format.decimal(max(0, record.weightKg - record.previousKg))) kg")
                            .font(.inter(11, .semibold, relativeTo: .caption)).foregroundStyle(Theme.accent)
                    }
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func ago(_ text: String) -> String {
        guard let date = ISODate.parse(text) else { return "" }
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "pt_BR")
        formatter.unitsStyle = .full
        return formatter.localizedString(for: date, relativeTo: .now)
    }
}

private struct DayPickerSheet: View {
    let plan: WorkoutPlan
    let onPick: (WorkoutDay) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Space.three) {
                    Text("Qual treino você quer fazer?").font(.inter(13)).foregroundStyle(Theme.inkMuted)
                        .padding(.horizontal, Theme.Space.two)
                    ForEach(plan.sortedDays) { day in
                        Button { onPick(day) } label: {
                            CPlanRow(title: day.title,
                                     subtitle: "\(Weekday(apiName: day.dayOfWeek)?.long ?? "") · \(day.exercises.count) exercícios · \(day.minutes) min",
                                     chevron: false) { CPhoto(cover: day.cover) }
                                .overlay(alignment: .trailing) {
                                    Image(systemName: "play.fill").font(.system(size: 14)).foregroundStyle(Theme.accent)
                                }
                                .padding(Theme.Space.three)
                                .background(Theme.surfaceCard, in: RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous).strokeBorder(Theme.borderSubtle))
                        }
                        .buttonStyle(PressScale())
                    }
                }
                .padding(Theme.gutter)
            }
            .screen()
            .navigationTitle("ESCOLHER TREINO")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarLeading) { Button("Fechar") { dismiss() } } }
        }
    }
}

struct DayDetailView: View {
    let day: WorkoutDay
    var isToday = false
    let onStart: () -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let sets = day.exercises.reduce(0) { $0 + $1.sets }
        let groups = Array(NSOrderedSet(array: day.exercises.compactMap(\.muscleGroup).map { $0.lowercased() })) as? [String] ?? []
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                CHero(symbol: day.symbol, cover: day.cover, badge: isToday ? "Treino de hoje" : Weekday(apiName: day.dayOfWeek)?.long, live: isToday)
                VStack(alignment: .leading, spacing: Theme.Space.four) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(day.title.uppercased()).font(.cScreenTitle).foregroundStyle(Theme.ink)
                            .lineLimit(2).minimumScaleFactor(0.5)
                        Text((day.focus ?? Weekday(apiName: day.dayOfWeek)?.long ?? "Treino").capitalized)
                            .font(.oswald(19, .medium, relativeTo: .title3)).foregroundStyle(Theme.accent)
                    }
                    HStack(spacing: Theme.Space.four) {
                        Label("\(day.minutes) min", systemImage: "clock")
                        Label("\(day.exercises.count) exercícios", systemImage: "bolt")
                    }
                    .font(.inter(12, relativeTo: .caption)).foregroundStyle(Theme.inkBody)
                    if !groups.isEmpty {
                        Text("Foco em \(ListFormatter.localizedString(byJoining: groups)). Controle a descida e respeite o descanso entre as séries.")
                            .font(.inter(13, relativeTo: .body)).foregroundStyle(Theme.inkBody).lineSpacing(4)
                    }
                    CMetricRow(items: [
                        CMetric(value: "\(day.exercises.count)", label: "Exercícios"),
                        CMetric(value: "\(sets)", label: "Séries"),
                        CMetric(value: "\(day.minutes)", unit: "min", label: "Duração"),
                    ])
                    VGroupTitle(title: "Exercícios").padding(.top, Theme.Space.one)
                    VStack(spacing: Theme.Space.two) {
                        ForEach(Array(day.exercises.enumerated()), id: \.element.id) { index, exercise in
                            NavigationLink { PlanExerciseDetail(exercise: exercise) } label: {
                                CPlanRow(title: "\(index + 1). \(exercise.name)", subtitle: exercise.line) {
                                    if exercise.animationUrl != nil {
                                        ExerciseAnimation(url: exercise.animationUrl, size: 48, animating: false)
                                            .frame(maxWidth: .infinity, maxHeight: .infinity).background(Theme.ink)
                                    } else {
                                        CPhoto(systemImage: "dumbbell")
                                    }
                                }
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.horizontal, Theme.gutter)
                .padding(.top, -24)
                .padding(.bottom, 100)
            }
        }
        .ignoresSafeArea(edges: .top)
        .screen()
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
        .safeAreaInset(edge: .bottom) {
            Button {
                dismiss()
                onStart()
            } label: {
                Label("Iniciar treino", systemImage: "play.fill")
            }
            .buttonStyle(.fitgenPrimary)
            .padding(.horizontal, Theme.gutter).padding(.bottom, 8)
            .background(LinearGradient(colors: [Theme.bg.opacity(0), Theme.bg], startPoint: .top, endPoint: .center))
        }
    }
}

extension WorkoutDay {
    /// Silhouette for the warm photo placeholder, from the day's focus.
    var symbol: String {
        let text = "\(focus ?? "") \(name ?? "")".lowercased()
        if text.contains("cardio") || text.contains("corrida") || text.contains("hiit") { return "figure.run" }
        if text.contains("perna") || text.contains("glúteo") || text.contains("inferior") { return "figure.strengthtraining.functional" }
        if text.contains("core") || text.contains("abdom") || text.contains("mobilidade") { return "figure.core.training" }
        return "figure.strengthtraining.traditional"
    }

    /// Cover photo for the day: the first muscle named in its name or focus, else in its exercise names,
    /// else the full-body deadlift.
    var cover: String {
        Covers.name(for: "\(name ?? "") \(focus ?? "")", exercises: exercises.map(\.name).joined(separator: " "))
    }
}

/// Cover photos (Assets/Covers) picked from a workout's text.
enum Covers {
    private static let rules: [(String, [String])] = [
        ("cardio", ["cardio", "corrida", "hiit", "esteira", "aeróbic", "aerobic", "caminhada", "bike", "ciclismo"]),
        ("mobilidade", ["mobilidade", "alongamento", "flexibilidade"]),
        ("core", ["core", "abdom", "abdôm"]),
        ("pernas", ["perna", "quadríceps", "quadriceps", "inferior", "lower"]),
        ("gluteos", ["glúteo", "gluteo", "posterior"]),
        ("peito", ["peito", "peitoral", "chest", "push", "empurrar"]),
        ("costas", ["costas", "dorsal", "back", "pull", "puxar"]),
        ("ombros", ["ombro", "deltoide", "shoulder"]),
        ("bracos", ["braço", "braco", "bíceps", "biceps", "tríceps", "triceps", "arm"]),
    ]

    /// The first muscle named in `text` wins ("Peito, Tríceps e Core" is chest), then the exercise names,
    /// then the full-body deadlift.
    static func name(for text: String, exercises: String = "") -> String {
        let text = text.lowercased()
        if text.contains("full") || text.contains("corpo inteiro") { return "cover-fullbody" }
        return firstMention(in: text) ?? firstMention(in: exercises.lowercased()) ?? "cover-fullbody"
    }

    private static func firstMention(in text: String) -> String? {
        var best: (cover: String, at: String.Index)?
        for (cover, words) in rules {
            for word in words {
                guard let range = text.range(of: word) else { continue }
                if best == nil || range.lowerBound < best!.at { best = (cover, range.lowerBound) }
            }
        }
        return best.map { "cover-\($0.cover)" }
    }
}

struct HistoryView: View {
    @Environment(AppStore.self) private var store

    /// Sessions grouped by the Monday of their week, newest week first.
    private var weeks: [(start: Date, sessions: [SessionSummary])] {
        var calendar = Calendar(identifier: .gregorian)
        calendar.firstWeekday = 2
        let sessions = store.history.value ?? []
        let grouped = Dictionary(grouping: sessions) { session in
            calendar.dateInterval(of: .weekOfYear, for: session.date ?? .distantPast)?.start ?? .distantPast
        }
        return grouped.map { ($0.key, $0.value) }.sorted { $0.start > $1.start }
    }

    var body: some View {
        let sessions = store.history.value ?? []
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.six) {
                if sessions.isEmpty {
                    CPanel {
                        Text("Nenhum treino registrado ainda.").font(.inter(14)).foregroundStyle(Theme.inkMuted)
                    }
                } else {
                    let month = sessions.filter { Calendar.current.isDate($0.date ?? .distantPast, equalTo: .now, toGranularity: .month) }
                    CMetricRow(items: [
                        CMetric(value: "\(month.count)", label: "Treinos no mês"),
                        CMetric(value: "\(month.reduce(0) { $0 + $1.durationSeconds } / 60)", unit: "min", label: "Tempo no mês"),
                        CMetric(value: "\(sessions.count)", label: "No total"),
                    ])
                }
                ForEach(weeks, id: \.start) { week in
                    // Sum of the rounded row values, so the header always matches the rows below it.
                    let minutes = week.sessions.reduce(0) { $0 + max(1, Int((Double($1.durationSeconds) / 60).rounded())) }
                    VStack(alignment: .leading, spacing: Theme.Space.three) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(weekTitle(week.start)).font(.cSectionTitle).foregroundStyle(Theme.ink)
                            Spacer()
                            Text("\(week.sessions.count) \(week.sessions.count == 1 ? "treino" : "treinos") · \(minutes) min")
                                .font(.inter(12, .medium)).foregroundStyle(Theme.inkMuted)
                        }
                        .padding(.horizontal, Theme.Space.two)
                        VStack(spacing: Theme.Space.two) {
                            ForEach(week.sessions) { session in row(session) }
                        }
                    }
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .screen()
        .navigationTitle("HISTÓRICO")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await store.loadHistory() }
    }

    @ViewBuilder private func row(_ session: SessionSummary) -> some View {
        let cover = session.outdoorType != nil ? "cover-cardio" : Covers.name(for: session.workoutName)
        let when = session.date.map { "\(Format.relativeDay($0)) · \(Format.dayMonth($0))" } ?? ""
        let kcal = session.calories.map { $0 > 0 ? " · \(Format.int($0)) kcal" : "" } ?? ""
        let shape = RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous)
        let label = CPlanRow(title: session.workoutName,
                             subtitle: "\(when) · \(Format.minutes(session.durationSeconds))\(kcal)",
                             chevron: session.fromHealth != true) { CPhoto(cover: cover) }
            .padding(Theme.Space.three)
            .background(Theme.surfaceCard, in: shape)
            .overlay(shape.strokeBorder(Theme.borderSubtle))
        if session.fromHealth == true {
            label
        } else if session.outdoorType != nil {
            NavigationLink { OutdoorDetailView(id: session.id) } label: { label }.buttonStyle(.plain)
        } else {
            NavigationLink { SessionDetailView(sessionId: session.id) } label: { label }.buttonStyle(.plain)
        }
    }

    private func weekTitle(_ start: Date) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.firstWeekday = 2
        if let current = calendar.dateInterval(of: .weekOfYear, for: .now)?.start {
            if start == current { return "Esta semana" }
            if let previous = calendar.date(byAdding: .weekOfYear, value: -1, to: current), start == previous { return "Semana passada" }
        }
        return "Semana de \(Format.dayMonth(start))"
    }
}

/// GET /exercises/sessions/:id — a past workout with its sets.
struct SessionDetail: Decodable, Sendable {
    struct SetLog: Decodable, Sendable, Identifiable {
        let setNumber: Int
        let reps: Int
        let weightKg: Double?
        var id: Int { setNumber }
        enum CodingKeys: String, CodingKey { case setNumber, reps, weightKg }
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            setNumber = Int(c.number(.setNumber) ?? 0)
            reps = Int(c.number(.reps) ?? 0)
            weightKg = c.number(.weightKg)
        }
    }
    struct ExerciseLogGroup: Decodable, Sendable, Identifiable {
        let exerciseId: String
        let name: String
        let sets: [SetLog]
        var id: String { exerciseId }
    }
    let workoutName: String
    let startedAt: String?
    let durationSeconds: Int
    let calories: Double?
    let totalSets: Int
    let totalVolumeKg: Double
    let exercises: [ExerciseLogGroup]

    enum CodingKeys: String, CodingKey { case workoutName, startedAt, durationSeconds, calories, totalSets, totalVolumeKg, exercises }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        workoutName = (try? c.decodeIfPresent(String.self, forKey: .workoutName)) ?? "Treino"
        startedAt = try? c.decodeIfPresent(String.self, forKey: .startedAt)
        durationSeconds = Int(c.number(.durationSeconds) ?? 0)
        calories = c.number(.calories)
        totalSets = Int(c.number(.totalSets) ?? 0)
        totalVolumeKg = c.number(.totalVolumeKg) ?? 0
        exercises = (try? c.decodeIfPresent([ExerciseLogGroup].self, forKey: .exercises)) ?? []
    }
}

struct SessionDetailView: View {
    let sessionId: String
    @State private var detail: SessionDetail?
    @State private var error: String?

    var body: some View {
        Group {
            if let detail {
                content(detail)
            } else if let error {
                ScrollView { ErrorCard(message: error) { Task { await load() } }.padding(Theme.gutter) }
            } else {
                LoadingView()
            }
        }
        .screen()
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private func load() async {
        do { detail = try await APIClient.shared.get("/exercises/sessions/\(sessionId)"); error = nil }
        catch { if detail == nil { self.error = error.localizedDescription } }
    }

    private func content(_ d: SessionDetail) -> some View {
        let date = d.startedAt.flatMap(ISODate.parse)
        return ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                CHero(symbol: "figure.strengthtraining.traditional", cover: Covers.name(for: d.workoutName,
                      exercises: d.exercises.map(\.name).joined(separator: " ")), badge: "Concluído", live: false, height: 240)
                VStack(alignment: .leading, spacing: Theme.Space.five) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(d.workoutName.uppercased()).font(.cScreenTitle).foregroundStyle(Theme.ink)
                            .lineLimit(2).minimumScaleFactor(0.5)
                        if let date {
                            Text("\(Format.relativeDay(date)) · \(Format.dayMonth(date))\(d.calories.map { $0 > 0 ? " · \(Format.int($0)) kcal" : "" } ?? "")")
                                .font(.oswald(17, .medium)).foregroundStyle(Theme.accent)
                        }
                    }
                    CMetricRow(items: [
                        CMetric(value: Format.minutes(d.durationSeconds), label: "Tempo"),
                        CMetric(value: "\(d.totalSets)", label: "Séries"),
                        CMetric(value: d.totalVolumeKg > 0 ? Format.int(d.totalVolumeKg) : "—", unit: d.totalVolumeKg > 0 ? "kg" : nil, label: "Volume"),
                    ])
                    if d.exercises.isEmpty {
                        CPanel { Text("Nenhuma série registrada neste treino.").font(.inter(14)).foregroundStyle(Theme.inkMuted) }
                    }
                    ForEach(d.exercises) { exercise in
                        CPanel {
                            Text(exercise.name).font(.oswald(17, .semibold)).foregroundStyle(Theme.ink)
                            ForEach(exercise.sets) { set in
                                HStack {
                                    Text("SÉRIE \(set.setNumber)").font(.inter(11, .semibold)).tracking(1.2).foregroundStyle(Theme.inkMuted)
                                    Spacer()
                                    Text(line(set)).font(.oswald(17, .medium)).foregroundStyle(Theme.ink).monospacedDigit()
                                }
                                .padding(.vertical, 2)
                            }
                        }
                    }
                }
                .padding(.horizontal, Theme.gutter)
                .padding(.top, -24)
                .padding(.bottom, Theme.Space.eight)
            }
        }
        .ignoresSafeArea(edges: .top)
        .toolbarBackground(.hidden, for: .navigationBar)
    }

    private func line(_ set: SessionDetail.SetLog) -> String {
        if let kg = set.weightKg, kg > 0 { return "\(Format.decimal(kg)) kg × \(set.reps)" }
        return "\(set.reps) reps"
    }
}

struct ErrorCard: View {
    let message: String
    let retry: () -> Void
    var body: some View {
        CPanel {
            Label(message, systemImage: "wifi.exclamationmark").font(.inter(14)).foregroundStyle(Theme.inkBody)
            Button("Tentar novamente", action: retry).buttonStyle(.fitgenOutline)
        }
    }
}

/// Opens the library page of a plan exercise, loading the library entry by id.
struct PlanExerciseDetail: View {
    let exercise: Exercise
    @Environment(AppStore.self) private var store
    @State private var library: LibraryExercise?
    @State private var failed = false

    var body: some View {
        Group {
            if let library {
                ExerciseDetailView(exercise: library)
            } else if failed {
                ContentUnavailableView("Exercício sem página", systemImage: "dumbbell",
                                       description: Text("\(exercise.name) não está na biblioteca de exercícios."))
                    .screen()
            } else {
                LoadingView().screen()
            }
        }
        .task {
            let items = (try? await store.library()) ?? []
            library = items.first { $0.id == exercise.exerciseLibraryId } ?? items.first { $0.name == exercise.name }
            failed = library == nil
        }
    }
}
