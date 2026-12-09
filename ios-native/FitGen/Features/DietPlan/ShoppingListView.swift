import SwiftUI

/// Checklist of the plan's groceries. Every toggle is saved to the plan.
struct ShoppingListView: View {
    @Environment(AppStore.self) private var store
    @State private var items: [ShoppingItem] = []
    @State private var loading = true
    @State private var loadError: String?
    @State private var saveError: String?
    @State private var saveTask: Task<Void, Never>?

    private var checked: Int { items.filter(\.checked).count }
    private var total: Double { items.reduce(0) { $0 + ($1.precoAprox ?? 0) } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.five) {
                if loading && items.isEmpty {
                    LoadingView()
                } else if let loadError, items.isEmpty {
                    CSection(title: "Não foi possível carregar") {
                        Text(loadError).font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted)
                    }
                } else if items.isEmpty {
                    CPanel {
                        Text("Seu plano ainda não tem uma lista de compras.").font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted)
                    }
                } else {
                    summary
                    list
                    if let saveError {
                        Text(saveError).font(.inter(12, relativeTo: .footnote)).foregroundStyle(Theme.calories)
                    }
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .refreshable { await load() }
        .screen()
        .navigationTitle("LISTA DE COMPRAS")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private var summary: some View {
        CPanel {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text("\(checked)").font(.oswald(40, .bold)).foregroundStyle(Theme.ink)
                Text("/ \(items.count) itens").font(.oswald(18, .medium)).foregroundStyle(Theme.inkMuted)
                Spacer()
                if total > 0 {
                    VStack(alignment: .trailing, spacing: 0) {
                        Text("≈ \(brl(total))").font(.oswald(20, .semibold)).foregroundStyle(Theme.accent)
                        Text("total aproximado").font(.inter(10)).foregroundStyle(Theme.inkMuted)
                    }
                }
            }
            ProgressLine(progress: Double(checked) / Double(max(items.count, 1)), color: Theme.accent)
            Text("Marque o que você já comprou.").font(.inter(11)).foregroundStyle(Theme.inkMuted)
        }
    }

    private var list: some View {
        VStack(spacing: 0) {
            ForEach(items) { item in
                Button { toggle(item.id) } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "checkmark").font(.system(size: 12, weight: .heavy))
                            .foregroundStyle(item.checked ? Theme.onAccent : .clear)
                            .frame(width: 24, height: 24)
                            .background(item.checked ? Theme.accent : .clear, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(item.checked ? .clear : Theme.borderControl, lineWidth: 1.5))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.item).font(.inter(15, relativeTo: .body)).foregroundStyle(item.checked ? Theme.inkMuted : Theme.ink)
                                .strikethrough(item.checked)
                            if !item.quantidade.isEmpty {
                                Text(item.quantidade).font(.inter(11, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                            }
                        }
                        Spacer()
                        if let price = item.precoAprox, price > 0 {
                            Text(brl(price)).font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted)
                        }
                    }
                    .padding(.vertical, 12)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(item.item), \(item.quantidade)\(item.checked ? ", comprado" : "")")
                if item.id != items.last?.id { Rectangle().fill(Theme.borderSubtle).frame(height: 1) }
            }
        }
        .padding(.horizontal, 16)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.borderSubtle))
    }

    private func brl(_ value: Double) -> String {
        value.formatted(.currency(code: "BRL").locale(Locale(identifier: "pt_BR")))
    }

    private func load() async {
        loading = true
        do {
            items = try await store.fetchFullDietPlan()?.shoppingList ?? []
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
        loading = false
    }

    private func toggle(_ id: UUID) {
        guard let index = items.firstIndex(where: { $0.id == id }) else { return }
        items[index].checked.toggle()
        saveError = nil
        saveTask?.cancel()
        let snapshot = items
        saveTask = Task {
            try? await Task.sleep(for: .milliseconds(400))
            guard !Task.isCancelled else { return }
            do { try await store.saveShoppingList(snapshot) }
            catch { saveError = "Não foi possível salvar a lista: \(error.localizedDescription)" }
        }
    }
}
