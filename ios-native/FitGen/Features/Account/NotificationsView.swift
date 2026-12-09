import SwiftUI
import UIKit
import UserNotifications

// MARK: - Model

private struct AppNotification: Decodable, Identifiable, Sendable {
    let id: String
    let title: String
    let message: String
    let type: String
    var isRead: Bool
    let createdAt: String

    var date: Date? { NotificationDates.parse(createdAt) }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        if let s = try? c.decode(String.self, forKey: .id) { id = s }
        else if let n = try? c.decode(Int.self, forKey: .id) { id = String(n) }
        else { id = UUID().uuidString }
        title = (try? c.decode(String.self, forKey: .title)) ?? ""
        message = (try? c.decode(String.self, forKey: .message)) ?? ""
        type = (try? c.decode(String.self, forKey: .type)) ?? ""
        isRead = (try? c.decode(Bool.self, forKey: .isRead)) ?? false
        createdAt = (try? c.decode(String.self, forKey: .createdAt)) ?? ""
    }
    private enum Keys: String, CodingKey { case id, title, message, type, isRead, createdAt }

    var icon: (name: String, color: Color) {
        switch type {
        case "achievement": ("flame", Theme.accent)
        case "hydration": ("drop", Theme.accent)
        case "workout": ("dumbbell", Theme.accent)
        case "nutrition": ("fork.knife", Theme.accent)
        case "social": ("person.2", Theme.accent)
        default: ("bell", Theme.accent)
        }
    }
}

private enum NotificationDates {
    nonisolated(unsafe) private static let withFraction: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return f
    }()
    nonisolated(unsafe) private static let plain = ISO8601DateFormatter()
    static func parse(_ s: String) -> Date? {
        if let d = withFraction.date(from: s) ?? plain.date(from: s) { return d }
        // Naive timestamps from the server are UTC.
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "UTC")
        for format in ["yyyy-MM-dd'T'HH:mm:ss.SSSSSS", "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd HH:mm:ss"] {
            f.dateFormat = format
            if let d = f.date(from: s) { return d }
        }
        return nil
    }
}

// MARK: - Reminders

private enum ReminderKeys {
    static let workoutOn = "reminder.workout.enabled"
    static let workoutTime = "reminder.workout.minutes"
    static let waterOn = "reminder.water.enabled"
    static let prefix = "fitgen.reminder."
}

@MainActor
private enum ReminderScheduler {
    static let center = UNUserNotificationCenter.current()

    static func authorization() async -> UNAuthorizationStatus {
        await center.notificationSettings().authorizationStatus
    }

    /// Asks once; returns whether notifications are allowed.
    static func requestIfNeeded() async -> Bool {
        switch await authorization() {
        case .authorized, .provisional, .ephemeral: return true
        case .notDetermined: return (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
        default: return false
        }
    }

    static func clear(_ group: String) async {
        let pending = await center.pendingNotificationRequests()
        let ids = pending.map(\.identifier).filter { $0.hasPrefix(ReminderKeys.prefix + group) }
        center.removePendingNotificationRequests(withIdentifiers: ids)
    }

    private static let weekdays: [String: Int] = [
        "sunday": 1, "domingo": 1, "monday": 2, "segunda": 2, "segunda-feira": 2,
        "tuesday": 3, "terca": 3, "terça": 3, "terça-feira": 3, "wednesday": 4, "quarta": 4, "quarta-feira": 4,
        "thursday": 5, "quinta": 5, "quinta-feira": 5, "friday": 6, "sexta": 6, "sexta-feira": 6,
        "saturday": 7, "sabado": 7, "sábado": 7,
    ]

    static func scheduleWorkout(days: [WorkoutDay], minutes: Int) async {
        await clear("workout")
        for day in days {
            guard let weekday = weekdays[day.dayOfWeek.lowercased()] else { continue }
            let label = (day.focus ?? day.name)?.trimmingCharacters(in: .whitespaces)
            let content = UNMutableNotificationContent()
            content.title = "Hora de treinar"
            content.body = label.map { $0.isEmpty ? "O Otto separou seu treino de hoje 💪" : "O Otto separou seu treino de \($0.lowercased()) 💪" } ?? "O Otto separou seu treino de hoje 💪"
            content.sound = .default
            var comps = DateComponents()
            comps.weekday = weekday; comps.hour = minutes / 60; comps.minute = minutes % 60
            let request = UNNotificationRequest(
                identifier: "\(ReminderKeys.prefix)workout.\(weekday)", content: content,
                trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: true))
            try? await center.add(request)
        }
    }

    static func scheduleWater() async {
        await clear("water")
        let messages = [
            "Hora de se hidratar! O Otto separou um copo d'água pra você 💧",
            "Já bebeu água? Seu corpo agradece 💧",
            "Pausa rápida: um copo d'água e segue o dia 💪",
            "O Otto lembra: água é parte do treino 💧",
        ]
        for (index, hour) in stride(from: 9, through: 21, by: 2).enumerated() {
            let content = UNMutableNotificationContent()
            content.title = "Lembrete de água"
            content.body = messages[index % messages.count]
            content.sound = .default
            var comps = DateComponents(); comps.hour = hour; comps.minute = 0
            let request = UNNotificationRequest(
                identifier: "\(ReminderKeys.prefix)water.\(hour)", content: content,
                trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: true))
            try? await center.add(request)
        }
    }
}

struct OttoPreferences: Codable, Equatable, Sendable {
    var enabled: Bool
    var workout: Bool
    var water: Bool
    var nutrition: Bool
    var streak: Bool
    var quietStart: Int
    var quietEnd: Int
    var workoutMinutes: Int?

    func encode(to encoder: Encoder) throws {
        var fields = encoder.container(keyedBy: CodingKeys.self)
        try fields.encode(enabled, forKey: .enabled)
        try fields.encode(workout, forKey: .workout)
        try fields.encode(water, forKey: .water)
        try fields.encode(nutrition, forKey: .nutrition)
        try fields.encode(streak, forKey: .streak)
        try fields.encode(quietStart, forKey: .quietStart)
        try fields.encode(quietEnd, forKey: .quietEnd)
        if let workoutMinutes {
            try fields.encode(workoutMinutes, forKey: .workoutMinutes)
        } else {
            try fields.encodeNil(forKey: .workoutMinutes)
        }
    }

    enum CodingKeys: String, CodingKey {
        case enabled, workout, water, nutrition, streak, quietStart, quietEnd, workoutMinutes
    }
}

struct OttoNotificationPlan: Decodable, Sendable {
    struct Notice: Decodable, Identifiable, Sendable {
        let key: String
        let title: String
        let body: String
        let reason: String
        let fireAt: String
        let category: String?
        var id: String { key }
    }

    let preferences: OttoPreferences
    let delivery: String
    let learnedWorkoutMinutes: Int?
    let nudges: [Notice]
}

@MainActor
enum OttoNotificationScheduler {
    private static var refreshTask: Task<Void, Never>?

    static func refresh() {
        refreshTask?.cancel()
        refreshTask = Task { await run() }
    }

    /// Fetches Otto's plan and reschedules (also run by the background refresh task).
    static func refreshNow() async {
        refreshTask?.cancel()
        await run()
    }

    private static func run() async {
        do {
            guard let plan: OttoNotificationPlan = try? await APIClient.shared.get("/notifications/agent?platform=\(PushRegistration.platform)"),
                  !Task.isCancelled else { return }
            let center = ReminderScheduler.center
            let pending = await center.pendingNotificationRequests()
            var status = await ReminderScheduler.authorization()
            // Otto is on by default: ask once, the first time there is a plan to deliver.
            if status == .notDetermined, plan.preferences.enabled {
                _ = await ReminderScheduler.requestIfNeeded()
                status = await ReminderScheduler.authorization()
            }
            guard !Task.isCancelled else { return }
            let allowed = [.authorized, .provisional, .ephemeral].contains(status)
            let prefix = ReminderKeys.prefix + "otto."
            let obsolete = pending.filter {
                $0.identifier.hasPrefix(plan.preferences.enabled && allowed ? ReminderKeys.prefix : prefix)
            }
            center.removePendingNotificationRequests(withIdentifiers: obsolete.map(\.identifier))
            if allowed { PushRegistration.requestToken() }
            guard allowed, plan.preferences.enabled, plan.delivery == "local" else { return }
            for notice in plan.nudges {
                guard !Task.isCancelled else { return }
                guard let date = NotificationDates.parse(notice.fireAt), date > .now else { continue }
                let content = UNMutableNotificationContent()
                content.title = notice.title
                content.body = notice.body
                content.sound = .default
                content.categoryIdentifier = notice.category ?? "GENERIC"
                content.userInfo = ["otto_key": notice.key]
                let trigger = UNTimeIntervalNotificationTrigger(
                    timeInterval: max(1, date.timeIntervalSinceNow), repeats: false)
                try? await center.add(UNNotificationRequest(identifier: prefix + notice.key,
                                                           content: content, trigger: trigger))
            }
        }
    }

    static func clear() async {
        refreshTask?.cancel()
        await ReminderScheduler.clear("")
    }
}

// MARK: - View

struct NotificationsView: View {
    init() {}

    @State private var items: [AppNotification] = []
    @State private var loading = true
    @State private var loadError: String?
    @State private var markingAll = false


    private var unreadCount: Int { items.filter { !$0.isRead }.count }
    private var sorted: [AppNotification] { items.sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) } }
    private var today: [AppNotification] { sorted.filter { $0.date.map(Calendar.current.isDateInToday) ?? false } }
    private var earlier: [AppNotification] { sorted.filter { !($0.date.map(Calendar.current.isDateInToday) ?? false) } }

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                if loading && items.isEmpty {
                    LoadingView(cards: [72, 72, 72, 72, 72])
                } else if let loadError, items.isEmpty {
                    Card(title: "Não foi possível carregar") {
                        Text(loadError).font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted)
                        Button("Tentar novamente") { Task { await load() } }
                            .buttonStyle(.fitgenPrimaryCompact)
                    }
                } else if items.isEmpty {
                    CPanel {
                        VStack(spacing: 8) {
                            Image(systemName: "bell").font(.largeTitle).foregroundStyle(Theme.accent)
                            Text("Nenhuma notificação por enquanto").font(.inter(15, .semibold, relativeTo: .headline)).foregroundStyle(Theme.ink)
                            Text("Avisos sobre metas, conquistas e a comunidade aparecem aqui.")
                                .font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted).multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity).padding(.vertical, 12)
                    }
                } else {
                    section("Hoje", today)
                    section("Anteriores", earlier)
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .screen()
        .navigationTitle("NOTIFICAÇÕES")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink { NotificationSettingsView() } label: { Image(systemName: "gearshape") }
                    .accessibilityLabel("Configurações de notificações")
            }
            if unreadCount > 0 {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { Task { await markAll() } } label: {
                        if markingAll { ProgressView() } else { Image(systemName: "checkmark.circle") }
                    }
                    .accessibilityLabel("Marcar todas como lidas")
                    .disabled(markingAll)
                }
            }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    // MARK: List

    @ViewBuilder private func section(_ title: String, _ list: [AppNotification]) -> some View {
        if !list.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                VGroupTitle(title: title)
                VStack(spacing: 0) {
                    ForEach(Array(list.enumerated()), id: \.element.id) { index, item in
                        row(item)
                        if index < list.count - 1 { Rectangle().fill(Theme.borderSubtle).frame(height: 1).padding(.leading, 64) }
                    }
                }
                .background(Theme.card, in: RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.borderSubtle))
            }
        }
    }

    private func row(_ item: AppNotification) -> some View {
        let icon = item.icon
        return Button { Task { await markRead(item) } } label: {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: icon.name).font(.system(size: 16)).foregroundStyle(icon.color)
                    .frame(width: 38, height: 38).overlay(Circle().strokeBorder(Theme.borderControl))
                VStack(alignment: .leading, spacing: 3) {
                    Text(item.title).font(.inter(13, .semibold, relativeTo: .subheadline)).foregroundStyle(Theme.ink).multilineTextAlignment(.leading)
                    if !item.message.isEmpty {
                        Text(item.message).font(.inter(12, relativeTo: .footnote)).foregroundStyle(Theme.inkMuted).multilineTextAlignment(.leading)
                    }
                    if let date = item.date {
                        Text(date.formatted(.relative(presentation: .named, unitsStyle: .abbreviated).locale(Locale(identifier: "pt_BR"))))
                            .font(.inter(11, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                    }
                }
                Spacer(minLength: 8)
                if !item.isRead { Circle().fill(Theme.accent).frame(width: 9, height: 9).padding(.top, 6) }
            }
            .padding(14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(item.isRead ? "" : "Não lida. ")\(item.title). \(item.message)")
    }

    // MARK: Network

    private func load() async {
        do {
            items = try await APIClient.shared.get("/notifications/")
            loadError = nil
        } catch {
            if !Task.isCancelled { loadError = error.localizedDescription }
        }
        loading = false
    }

    private func markRead(_ item: AppNotification) async {
        guard !item.isRead, let index = items.firstIndex(where: { $0.id == item.id }) else { return }
        items[index].isRead = true
        do { try await APIClient.shared.sendNoContent("/notifications/\(item.id)/read", method: "POST") }
        catch { if let i = items.firstIndex(where: { $0.id == item.id }) { items[i].isRead = false } }
    }

    /// The API has no bulk endpoint (the Expo app also marks one by one).
    private func markAll() async {
        markingAll = true
        let ids = items.filter { !$0.isRead }.map(\.id)
        await withTaskGroup(of: Void.self) { group in
            for id in ids {
                group.addTask { try? await APIClient.shared.sendNoContent("/notifications/\(id)/read", method: "POST") }
            }
        }
        await load()
        markingAll = false
    }
}

// MARK: - Settings

/// What Otto (and the fixed reminders) may notify about. Opened from the gear on the notifications list.
struct NotificationSettingsView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.scenePhase) private var scenePhase

    @AppStorage(ReminderKeys.workoutOn) private var workoutOn = false
    @AppStorage(ReminderKeys.workoutTime) private var workoutMinutes = 18 * 60
    @AppStorage(ReminderKeys.waterOn) private var waterOn = false
    @State private var denied = false
    @State private var ottoPlan: OttoNotificationPlan?
    @State private var ottoDraft: OttoPreferences?
    @State private var ottoError: String?
    @State private var savingOtto = false

    private var planDays: [WorkoutDay] { (store.plan.value ?? nil)?.days ?? [] }
    private var workoutTime: Binding<Date> {
        Binding {
            Calendar.current.date(bySettingHour: workoutMinutes / 60, minute: workoutMinutes % 60, second: 0, of: .now) ?? .now
        } set: { date in
            let c = Calendar.current.dateComponents([.hour, .minute], from: date)
            workoutMinutes = (c.hour ?? 18) * 60 + (c.minute ?? 0)
        }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                if ottoDraft == nil && ottoError == nil {
                    LoadingView(cards: [220])
                } else {
                    ottoCard
                    if ottoPlan?.preferences.enabled != true { remindersCard }
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .screen()
        .navigationTitle("CONFIGURAÇÕES")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await loadOtto() }
        .task { await loadOtto() }
        .task { await refreshPermission() }
        .onChange(of: scenePhase) { _, phase in if phase == .active { Task { await refreshPermission() } } }
        .onChange(of: workoutMinutes) { _, _ in if workoutOn { Task { await ReminderScheduler.scheduleWorkout(days: planDays, minutes: workoutMinutes) } } }
        .onChange(of: planDays.map(\.id)) { _, _ in if workoutOn { Task { await ReminderScheduler.scheduleWorkout(days: planDays, minutes: workoutMinutes) } } }
    }

    // MARK: Reminders UI

    private var ottoCard: some View {
        Card(title: "Lembretes do Otto") {
            if let draft = Binding($ottoDraft) {
                VStack(alignment: .leading, spacing: 12) {
                    Toggle("Lembretes inteligentes", isOn: draft.enabled)
                    if draft.wrappedValue.enabled {
                        Toggle("Treino", isOn: draft.workout)
                        if draft.wrappedValue.workout {
                            let learned = ottoPlan?.learnedWorkoutMinutes ?? 18 * 60
                            Toggle("Usar meu horário habitual", isOn: Binding {
                                draft.wrappedValue.workoutMinutes == nil
                            } set: { adaptive in
                                draft.wrappedValue.workoutMinutes = adaptive ? nil : learned
                            })
                            if draft.wrappedValue.workoutMinutes != nil {
                                DatePicker("Horário de treino", selection: clock(Binding {
                                    draft.wrappedValue.workoutMinutes ?? learned
                                } set: { minutes in
                                    draft.wrappedValue.workoutMinutes = minutes
                                }), displayedComponents: .hourAndMinute)
                            }
                        }
                        Toggle("Água", isOn: draft.water)
                        Toggle("Refeições", isOn: draft.nutrition)
                        Toggle("Sequência e resumo semanal", isOn: draft.streak)
                        DatePicker("Silenciar a partir de", selection: clock(draft.quietStart), displayedComponents: .hourAndMinute)
                        DatePicker("Voltar a avisar às", selection: clock(draft.quietEnd), displayedComponents: .hourAndMinute)
                        Text("Horários de Brasília. No iPhone, o plano de hoje é atualizado ao abrir o app e ao registrar atividades.")
                            .font(.footnote).foregroundStyle(Theme.inkMuted)
                    }
                    Button("Salvar preferências") { Task { await saveOtto(draft.wrappedValue) } }
                        .buttonStyle(.fitgenPrimaryCompact)
                        .disabled(savingOtto || draft.wrappedValue == ottoPlan?.preferences)
                    if ottoPlan?.preferences.enabled == true {
                        Text("Próximos avisos de hoje").font(.headline)
                        if ottoPlan?.nudges.isEmpty == true {
                            Text("Nenhum aviso previsto para hoje.").foregroundStyle(Theme.inkMuted)
                        }
                        ForEach(ottoPlan?.nudges ?? []) { notice in
                            VStack(alignment: .leading, spacing: 4) {
                                if let date = NotificationDates.parse(notice.fireAt) {
                                    Text(date.formatted(date: .omitted, time: .shortened))
                                        .foregroundStyle(Theme.accent)
                                }
                                Text(notice.title).font(.subheadline.weight(.semibold))
                                Text(notice.reason).font(.footnote).foregroundStyle(Theme.inkMuted)
                            }
                        }
                    }
                }
                .tint(Theme.accent)
            }
            if let ottoError {
                Text(ottoError).font(.footnote).foregroundStyle(Theme.inkMuted)
                if ottoDraft == nil {
                    Button("Tentar novamente") { Task { await loadOtto() } }
                        .buttonStyle(.fitgenOutline)
                }
            }
        }
    }

    private func clock(_ minutes: Binding<Int>) -> Binding<Date> {
        Binding {
            Calendar.current.startOfDay(for: .now).addingTimeInterval(Double(minutes.wrappedValue * 60))
        } set: { date in
            let parts = Calendar.current.dateComponents([.hour, .minute], from: date)
            minutes.wrappedValue = (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
        }
    }

    private func loadOtto() async {
        do {
            let plan: OttoNotificationPlan = try await APIClient.shared.get("/notifications/agent?platform=\(PushRegistration.platform)")
            ottoPlan = plan
            ottoDraft = plan.preferences
            ottoError = nil
        } catch {
            if !Task.isCancelled { ottoError = "Não foi possível carregar os lembretes do Otto." }
        }
    }

    private func saveOtto(_ draft: OttoPreferences) async {
        guard !savingOtto else { return }
        savingOtto = true
        defer { savingOtto = false }
        if draft.enabled {
            guard await ReminderScheduler.requestIfNeeded() else {
                ottoError = "Autorize as notificações do FitGen nos Ajustes do iPhone."
                return
            }
        }
        do {
            let saved: OttoPreferences = try await APIClient.shared.send(
                "/notifications/agent/preferences", method: "PUT", json: draft)
            if saved.enabled {
                workoutOn = false
                waterOn = false
                await ReminderScheduler.clear("")
            }
            ottoDraft = saved
            OttoNotificationScheduler.refresh()
            await loadOtto()
        } catch {
            ottoError = "Não foi possível salvar suas preferências."
        }
    }

    private var remindersCard: some View {
        Card(title: "Lembretes") {
            VStack(alignment: .leading, spacing: 12) {
                Toggle(isOn: Binding(get: { workoutOn }, set: { setWorkout($0) })) {
                    Label { Text("Lembrete de treino").foregroundStyle(Theme.ink) } icon: { Image(systemName: "dumbbell").foregroundStyle(Theme.accent) }
                }
                .tint(Theme.accent)
                if workoutOn {
                    DatePicker("Horário", selection: workoutTime, displayedComponents: .hourAndMinute)
                        .foregroundStyle(Theme.ink)
                    Text(planDays.isEmpty ? "Você ainda não tem um plano ativo. Os lembretes começam quando ele existir."
                         : "Nos dias do seu plano, com a voz do Otto.")
                        .font(.inter(12, relativeTo: .footnote)).foregroundStyle(Theme.inkMuted)
                }
                Rectangle().fill(Theme.borderSubtle).frame(height: 1)
                Toggle(isOn: Binding(get: { waterOn }, set: { setWater($0) })) {
                    Label { Text("Lembrete de água").foregroundStyle(Theme.ink) } icon: { Image(systemName: "drop").foregroundStyle(Theme.accent) }
                }
                .tint(Theme.accent)
                if waterOn {
                    Text("A cada 2 horas, das 9h às 21h.").font(.inter(12, relativeTo: .footnote)).foregroundStyle(Theme.inkMuted)
                }
                if denied {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("As notificações estão desativadas para o FitGen. Ative nos Ajustes do iPhone para receber os lembretes do Otto.")
                            .font(.inter(12, relativeTo: .footnote)).foregroundStyle(Theme.danger)
                        Button("Abrir Ajustes") {
                            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                        }
                        .buttonStyle(.fitgenOutline)
                    }
                }
            }
        }
    }

    private func setWorkout(_ on: Bool) {
        Task {
            if on {
                guard await ReminderScheduler.requestIfNeeded() else { workoutOn = false; denied = true; return }
                workoutOn = true; denied = false
                await ReminderScheduler.scheduleWorkout(days: planDays, minutes: workoutMinutes)
            } else {
                workoutOn = false
                await ReminderScheduler.clear("workout")
            }
        }
    }

    private func setWater(_ on: Bool) {
        Task {
            if on {
                guard await ReminderScheduler.requestIfNeeded() else { waterOn = false; denied = true; return }
                waterOn = true; denied = false
                await ReminderScheduler.scheduleWater()
            } else {
                waterOn = false
                await ReminderScheduler.clear("water")
            }
        }
    }

    private func refreshPermission() async {
        let status = await ReminderScheduler.authorization()
        denied = status == .denied
        if denied {
            // Permission revoked in Settings: reflect it and drop stale schedules.
            if workoutOn { workoutOn = false; await ReminderScheduler.clear("workout") }
            if waterOn { waterOn = false; await ReminderScheduler.clear("water") }
        }
    }
}
