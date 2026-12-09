import SwiftUI

/// Past outdoor activities. Push it inside an existing NavigationStack.
struct OutdoorHistoryView: View {
    @Environment(AppStore.self) private var store
    @State private var records: [OutdoorRecord]?
    @State private var error: String?
    @State private var deleting: OutdoorRecord?
    @State private var deleteError: String?

    init() {}

    var body: some View {
        ScrollView {
            if let records {
                if records.isEmpty {
                    ContentUnavailableView("Nenhuma atividade ainda", systemImage: "figure.run",
                                           description: Text("Suas corridas, caminhadas e pedais dos últimos 90 dias aparecem aqui."))
                        .padding(.top, 60)
                } else {
                    LazyVStack(spacing: Theme.Space.two) {
                        ForEach(records) { record in
                            NavigationLink { OutdoorDetailView(id: record.id) } label: { row(record) }
                                .buttonStyle(.plain)
                                .contextMenu {
                                    Button(role: .destructive) { deleting = record } label: { Label("Excluir atividade", systemImage: "trash") }
                                }
                        }
                    }
                    .padding(.horizontal, Theme.gutter)
                    .padding(.top, Theme.Space.two)
                }
            } else if let error {
                ContentUnavailableView {
                    Label("Não foi possível carregar", systemImage: "wifi.slash")
                } description: { Text(error) } actions: {
                    Button("Tentar novamente") { Task { await load() } }
                }.padding(.top, 60)
            } else {
                LoadingView(cards: [96, 96, 96, 96])
            }
        }
        .screen()
        .navigationTitle("AO AR LIVRE")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .confirmationDialog("Excluir esta atividade?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible) {
            Button("Excluir", role: .destructive) { if let record = deleting { Task { await delete(record) } } }
            Button("Cancelar", role: .cancel) { deleting = nil }
        } message: { Text("O percurso e as métricas serão apagados. Isso não remove o treino do app Saúde.") }
        .alert("Não foi possível excluir", isPresented: Binding(get: { deleteError != nil }, set: { if !$0 { deleteError = nil } })) {
            Button("OK") { deleteError = nil }
        } message: { Text(deleteError ?? "") }
    }

    private func delete(_ record: OutdoorRecord) async {
        deleting = nil
        do {
            try await store.deleteOutdoor(id: record.id)
            withAnimation { records?.removeAll { $0.id == record.id } }
        } catch { deleteError = error.localizedDescription }
    }

    private func row(_ r: OutdoorRecord) -> some View {
        let kind = r.kind
        let shape = RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous)
        return HStack(spacing: Theme.Space.three) {
            CPhoto(cover: "cover-cardio")
                .frame(width: 68, height: 68)
                .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.md, style: .continuous))
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: kind.icon).font(.system(size: 11, weight: .bold)).foregroundStyle(Theme.onAccent)
                        .frame(width: 22, height: 22).background(Theme.accent, in: Circle()).offset(x: 4, y: 4)
                }
            VStack(alignment: .leading, spacing: 3) {
                Text(kind.title.uppercased()).font(.oswald(17, .semibold)).foregroundStyle(Theme.ink)
                Text(r.date.map { "\(Format.relativeDay($0)), \(Format.dayMonth($0))" } ?? "").font(.inter(12)).foregroundStyle(Theme.inkMuted)
                if r.distanceMeters < 50 {
                    Text("Toque e segure para excluir").font(.inter(10)).foregroundStyle(Theme.inkMuted)
                }
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 3) {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    Text(r.distanceText).font(.oswald(24, .semibold)).foregroundStyle(Theme.ink)
                    Text("km").font(.oswald(12, .medium)).foregroundStyle(Theme.inkMuted)
                }
                Text("\(r.durationText) · " + (kind.usesSpeed ? "\(r.speedText) km/h" : "\(r.paceText) /km"))
                    .font(.inter(11)).foregroundStyle(Theme.inkMuted)
            }
        }
        .padding(Theme.Space.three)
        .background(Theme.surfaceCard, in: shape)
        .overlay(shape.strokeBorder(Theme.borderSubtle))
    }

    private func load() async {
        error = nil
        do { records = try await store.loadOutdoorHistory() } catch {
            if records == nil { self.error = error.localizedDescription }
        }
    }
}
