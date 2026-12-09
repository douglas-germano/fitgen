import SwiftUI

/// GET /exercises/library/:id/history?page=N
struct LibraryHistoryPage: Decodable, Sendable {
    struct Session: Decodable, Sendable, Identifiable {
        struct SetLog: Decodable, Sendable {
            let setNumber: Int
            let reps: Int
            let weightKg: Double?
            enum CodingKeys: String, CodingKey { case setNumber, reps, weightKg }
            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                setNumber = Int(c.number(.setNumber) ?? 0)
                reps = Int(c.number(.reps) ?? 0)
                weightKg = c.number(.weightKg)
            }
        }
        let id: String
        let startedAt: String?
        let sets: [SetLog]
        enum CodingKeys: String, CodingKey { case id, startedAt, sets }
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.string(.id) ?? UUID().uuidString
            startedAt = try c.decodeIfPresent(String.self, forKey: .startedAt)
            sets = (try? c.decodeIfPresent([SetLog].self, forKey: .sets)) ?? []
        }
    }
    let sessions: [Session]
    let hasMore: Bool
    enum CodingKeys: String, CodingKey { case sessions, hasMore }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        sessions = (try? c.decodeIfPresent([Session].self, forKey: .sessions)) ?? []
        hasMore = (try? c.decodeIfPresent(Bool.self, forKey: .hasMore)) ?? false
    }
}

extension AppStore {
    func libraryHistory(id: String, page: Int) async throws -> LibraryHistoryPage {
        try await APIClient.shared.get("/exercises/library/\(id)/history?page=\(page)")
    }
}

struct ExerciseDetailView: View {
    let exercise: LibraryExercise

    @Environment(AppStore.self) private var store
    @State private var sessions: [LibraryHistoryPage.Session] = []
    @State private var page = 0
    @State private var hasMore = false
    @State private var loadingHistory = false
    @State private var historyError: String?
    @State private var premiumRequired = false
    @State private var started = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.six) {
                ExerciseAnimation(url: exercise.animationUrl, size: nil, animating: true, cornerRadius: Theme.Radius.group)
                    .aspectRatio(1, contentMode: .fit)
                    .frame(maxWidth: .infinity)
                    .overlay(RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous).strokeBorder(Theme.borderSubtle))
                    .accessibilityElement().accessibilityLabel("Demonstração de \(exercise.name)")

                VStack(alignment: .leading, spacing: Theme.Space.three) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(exercise.name.uppercased()).font(.oswald(32, .bold, relativeTo: .largeTitle)).foregroundStyle(Theme.ink)
                            .lineLimit(3).minimumScaleFactor(0.6)
                        if let muscle = exercise.muscleGroups.first {
                            Text(ExerciseLabels.muscle(muscle)).font(.oswald(18, .medium)).foregroundStyle(Theme.accent)
                        }
                    }
                    FlowLayout(spacing: 8) {
                        ForEach(Array(tags.enumerated()), id: \.offset) { index, tag in CTag(text: tag) }
                    }
                    if let d = exercise.description, !d.isEmpty {
                        Text(d).font(.inter(14, relativeTo: .body)).foregroundStyle(Theme.inkBody).lineSpacing(4)
                    }
                }

                if !exercise.instructions.isEmpty {
                    CSection(title: "Como fazer") {
                        VStack(alignment: .leading, spacing: Theme.Space.three) {
                            ForEach(Array(exercise.instructions.enumerated()), id: \.offset) { i, step in
                                HStack(alignment: .top, spacing: Theme.Space.three) {
                                    CStepNumber(number: i + 1)
                                    Text(step).font(.inter(14)).foregroundStyle(Theme.inkBody)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                }
                            }
                        }
                    }
                }
                bullets("Dicas", icon: "lightbulb", items: exercise.tips)
                bullets("Erros comuns", icon: "exclamationmark.circle", items: exercise.commonMistakes)
                history
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .screen()
        .navigationTitle("EXERCÍCIO")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard !started else { return }
            started = true
            await loadMore()
        }
    }

    // MARK: Tags

    /// Secondary muscles, equipment, level and category (the lead muscle is the amber subtitle).
    private var tags: [String] {
        var out = exercise.muscleGroups.dropFirst().map(ExerciseLabels.muscle)
        out += exercise.equipmentNeeded.map(ExerciseLabels.gear)
        out.append(ExerciseLabels.level(exercise.difficultyLevel))
        out.append(ExerciseLabels.category(exercise.category))
        return out
    }

    @ViewBuilder
    private func bullets(_ title: String, icon: String, items: [String]) -> some View {
        if !items.isEmpty {
            CSection(title: title) {
                VStack(alignment: .leading, spacing: Theme.Space.three) {
                    ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                        HStack(alignment: .top, spacing: Theme.Space.three) {
                            Image(systemName: icon).font(.system(size: 15)).foregroundStyle(Theme.accent).frame(width: 24)
                            Text(item).font(.inter(14)).foregroundStyle(Theme.inkBody).frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }
            }
        }
    }

    // MARK: History

    @ViewBuilder
    private var history: some View {
        VStack(alignment: .leading, spacing: Theme.Space.three) {
            VGroupTitle(title: "Seu histórico")
            if premiumRequired {
                CPanel {
                    Label("O histórico deste exercício faz parte do FitGen Premium.", systemImage: "lock")
                        .font(.inter(14)).foregroundStyle(Theme.inkBody)
                }
            } else {
                ForEach(sessions) { session in
                    CPanel {
                        Text(session.startedAt.flatMap(ISODate.parse).map(Format.dayMonth)?.uppercased() ?? "TREINO")
                            .font(.oswald(15, .semibold)).foregroundStyle(Theme.accent)
                        ForEach(Array(session.sets.enumerated()), id: \.offset) { _, set in
                            HStack {
                                Text("SÉRIE \(set.setNumber)").font(.inter(11, .semibold)).tracking(1.2).foregroundStyle(Theme.inkMuted)
                                Spacer()
                                Text(setText(set)).font(.oswald(16, .medium)).monospacedDigit().foregroundStyle(Theme.ink)
                            }
                        }
                    }
                }
                if sessions.isEmpty && !loadingHistory && historyError == nil {
                    CPanel {
                        Text("As séries aparecem aqui depois que você finalizar um treino com este exercício.")
                            .font(.inter(13)).foregroundStyle(Theme.inkMuted)
                    }
                }
                if let historyError {
                    Text(historyError).font(.inter(12)).foregroundStyle(Theme.inkMuted)
                }
                if loadingHistory {
                    ProgressView().frame(maxWidth: .infinity)
                } else if hasMore || historyError != nil {
                    Button(historyError != nil ? "Tentar novamente" : "Ver mais") { Task { await loadMore() } }
                        .buttonStyle(.fitgenOutline)
                }
            }
        }
    }

    private func setText(_ set: LibraryHistoryPage.Session.SetLog) -> String {
        if let w = set.weightKg, w > 0 { return "\(Format.decimal(w)) kg × \(set.reps)" }
        return "\(set.reps) reps"
    }

    private func loadMore() async {
        guard !loadingHistory else { return }
        loadingHistory = true
        historyError = nil
        defer { loadingHistory = false }
        do {
            let next = try await store.libraryHistory(id: exercise.id, page: page + 1)
            sessions += next.sessions
            page += 1
            hasMore = next.hasMore
        } catch let e as APIError where e.isPremiumRequired {
            premiumRequired = true
        } catch {
            historyError = "Não foi possível carregar o histórico."
        }
    }
}

private struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(proposal.width ?? .infinity, subviews).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let result = arrange(bounds.width, subviews)
        for (i, origin) in result.origins.enumerated() {
            subviews[i].place(at: CGPoint(x: bounds.minX + origin.x, y: bounds.minY + origin.y), proposal: .unspecified)
        }
    }

    private func arrange(_ width: CGFloat, _ subviews: Subviews) -> (size: CGSize, origins: [CGPoint]) {
        var origins: [CGPoint] = []
        var x: CGFloat = 0, y: CGFloat = 0, rowHeight: CGFloat = 0, maxX: CGFloat = 0
        for sub in subviews {
            let s = sub.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > width { x = 0; y += rowHeight + spacing; rowHeight = 0 }
            origins.append(CGPoint(x: x, y: y))
            x += s.width + spacing
            rowHeight = max(rowHeight, s.height)
            maxX = max(maxX, x - spacing)
        }
        return (CGSize(width: maxX, height: y + rowHeight), origins)
    }
}
