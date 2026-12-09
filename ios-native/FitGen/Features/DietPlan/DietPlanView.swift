import SwiftUI

/// Weekly menu made by Otto.
struct DietPlanView: View {
    @Environment(AppStore.self) private var store
    @State private var plan: FullDietPlan?
    @State private var loading = true
    @State private var loadError: String?
    @State private var day = PlanDay.today
    @State private var expanded: Set<MealSlot> = []
    @State private var regenerating = false
    @State private var actionError: String?
    @State private var premiumNeeded = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.five) {
                if loading && plan == nil {
                    LoadingView()
                } else if let loadError, plan == nil {
                    Card(title: "Não foi possível carregar") {
                        Text(loadError).font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted)
                        Button("Tentar novamente") { Task { await load() } }
                            .buttonStyle(.fitgenPrimaryCompact)
                    }
                } else if let plan, plan.hasMenu {
                    content(plan)
                } else {
                    emptyState
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .refreshable { await load() }
        .screen()
        .navigationTitle("PLANO ALIMENTAR")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .alert("Recurso Premium", isPresented: $premiumNeeded) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Gerar um novo cardápio com o Otto faz parte do FitGen Premium.")
        }
        .alert("Erro ao gerar cardápio", isPresented: Binding(get: { actionError != nil }, set: { if !$0 { actionError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(actionError ?? "")
        }
    }

    private func load() async {
        loading = true
        do {
            plan = try await store.fetchFullDietPlan()
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
        loading = false
    }

    private var emptyState: some View {
        VStack(alignment: .leading, spacing: Theme.Space.four) {
            CPhotoCard(title: "Seu cardápio", category: "Coach IA",
                       caption: "Defina suas preferências para o Otto montar o cardápio da semana.",
                       meta: "Leva 1 minuto", badge: "Novo", live: false, symbol: "fork.knife", trailingSymbol: nil)
            NavigationLink { DietPreferencesView() } label: { Text("Criar plano alimentar") }
                .buttonStyle(.fitgenPrimary)
        }
        .padding(.top, Theme.Space.two)
    }

    @ViewBuilder
    private func content(_ plan: FullDietPlan) -> some View {
        dayPicker
        goalCard(plan)

        let meals = plan.meals(on: day)
        VGroupTitle(title: "Cardápio de \(day.long)")

        if meals.isEmpty {
            CPanel {
                Text("Nenhuma refeição planejada para este dia.").font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted)
                Button { Task { await regenerate() } } label: {
                    Label(regenerating ? "Gerando…" : "Gerar cardápio do dia", systemImage: "arrow.triangle.2.circlepath")
                }
                .buttonStyle(.fitgenOutline)
                .disabled(regenerating)
            }
        } else {
            ForEach(meals, id: \.slot) { entry in
                MealCard(slot: entry.slot, meal: entry.meal, isOpen: expanded.contains(entry.slot)) {
                    withAnimation(.snappy) {
                        if expanded.contains(entry.slot) { expanded.remove(entry.slot) } else { expanded.insert(entry.slot) }
                    }
                }
            }
        }

        optionsCard(plan)
    }

    private var dayPicker: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(PlanDay.allCases) { d in
                        CChip(title: d.short, selected: d == day) {
                            day = d
                            expanded = []
                        }
                        .id(d)
                        .accessibilityLabel(d.long.capitalized)
                        .accessibilityAddTraits(d == day ? .isSelected : [])
                    }
                }
            }
            .onAppear { proxy.scrollTo(day, anchor: .center) }
        }
    }

    private func goalCard(_ plan: FullDietPlan) -> some View {
        CPanel {
            CEyebrow(text: "Meta diária")
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(Format.int(plan.calories)).font(.oswald(40, .bold)).foregroundStyle(Theme.ink)
                Text("kcal").font(.oswald(18, .medium)).foregroundStyle(Theme.inkMuted)
            }
            if let t = plan.macroTargets {
                CMetricRow(items: [
                    CMetric(value: Format.int(t.protein), unit: "g", label: "Proteína"),
                    CMetric(value: Format.int(t.carbs), unit: "g", label: "Carboidratos"),
                    CMetric(value: Format.int(t.fats), unit: "g", label: "Gorduras"),
                ])
            }
        }
    }

    private func optionsCard(_ plan: FullDietPlan) -> some View {
        VGroup(title: "Opções") {
            NavigationLink { ShoppingListView() } label: {
                optionRow("cart", "Lista de compras", plan.shoppingList.isEmpty ? nil : "\(plan.shoppingList.count) itens", chevron: true)
            }
            .buttonStyle(RowPress())
            Button { Task { await regenerate() } } label: {
                optionRow("arrow.triangle.2.circlepath", "Gerar novo cardápio para este dia",
                          regenerating ? "Gerando…" : "O Otto troca as refeições do dia", chevron: false)
            }
            .buttonStyle(RowPress())
            .disabled(regenerating)
            NavigationLink { DietPreferencesView() } label: {
                optionRow("sparkles", "Criar outro plano alimentar", nil, chevron: true)
            }
            .buttonStyle(RowPress())
        }
    }

    private func optionRow(_ icon: String, _ title: String, _ caption: String?, chevron: Bool) -> some View {
        HStack(spacing: Theme.Space.four) {
            Image(systemName: icon).font(.system(size: 19)).foregroundStyle(Theme.accent).frame(width: 24)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.inter(15, .medium)).foregroundStyle(Theme.ink).multilineTextAlignment(.leading)
                if let caption { Text(caption).font(.inter(12)).foregroundStyle(Theme.inkMuted) }
            }
            Spacer()
            if regenerating && !chevron { ProgressView().tint(Theme.accent) }
            else if chevron { Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.inkMuted) }
        }
        .padding(.horizontal, Theme.Space.four).padding(.vertical, Theme.Space.three)
        .frame(minHeight: 56)
        .contentShape(Rectangle())
    }

    private func regenerate() async {
        guard !regenerating else { return }
        regenerating = true
        defer { regenerating = false }
        do {
            try await store.regenerateDietDay(day)
            plan = try await store.fetchFullDietPlan()
        } catch let error as APIError where error.isPremiumRequired {
            premiumNeeded = true
        } catch {
            actionError = error.localizedDescription
        }
    }
}

private struct MealCard: View {
    let slot: MealSlot
    let meal: PlannedMeal
    let isOpen: Bool
    let toggle: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button(action: toggle) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(slot.label.uppercased()).font(.oswald(17, .semibold)).foregroundStyle(Theme.ink)
                        if !meal.nome.isEmpty {
                            Text(meal.nome).font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted).multilineTextAlignment(.leading)
                        }
                    }
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 2) {
                        HStack(alignment: .firstTextBaseline, spacing: 3) {
                            Text(Format.int(meal.calorias)).font(.oswald(20, .semibold)).foregroundStyle(Theme.accent)
                            Text("kcal").font(.oswald(12, .medium)).foregroundStyle(Theme.inkMuted)
                        }
                        Image(systemName: "chevron.down").font(.inter(12, .bold, relativeTo: .footnote)).foregroundStyle(Theme.inkMuted)
                            .rotationEffect(.degrees(isOpen ? 180 : 0))
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(isOpen ? "Recolher detalhes" : "Mostrar ingredientes e preparo")

            if isOpen {
                if !meal.ingredientes.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Ingredientes").font(.inter(13, .semibold, relativeTo: .subheadline)).foregroundStyle(Theme.accent)
                        ForEach(Array(meal.ingredientes.enumerated()), id: \.offset) { _, ing in
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Circle().fill(Theme.accent).frame(width: 4, height: 4).offset(y: -3)
                                Text(ing).font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.ink)
                            }
                        }
                    }
                }
                if let preparo = meal.preparo {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Modo de preparo").font(.inter(13, .semibold, relativeTo: .subheadline)).foregroundStyle(Theme.accent)
                        Text(preparo).font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted)
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.borderSubtle))
    }
}
