import SwiftUI

/// Unlocked achievements first (newest on top), then the ones still to earn.
struct AchievementsView: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let unlocked = store.achievements.filter(\.unlocked).sorted { ($0.unlockedAt ?? "") > ($1.unlockedAt ?? "") }
        let locked = store.achievements.filter { !$0.unlocked }
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Space.six) {
                CPanel {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(unlocked.count)").font(.oswald(44, .bold)).foregroundStyle(Theme.ink)
                        Text("/ \(store.achievements.count)").font(.oswald(20, .medium)).foregroundStyle(Theme.inkMuted)
                        Spacer()
                        Image(systemName: "trophy").font(.system(size: 26)).foregroundStyle(Theme.accent)
                    }
                    Text("conquistas desbloqueadas").font(.inter(12)).foregroundStyle(Theme.inkMuted)
                    ProgressLine(progress: store.achievements.isEmpty ? 0 : Double(unlocked.count) / Double(store.achievements.count), color: Theme.accent)
                }
                if !unlocked.isEmpty { section("Conquistadas", unlocked) }
                if !locked.isEmpty { section("A conquistar", locked) }
                if store.achievements.isEmpty {
                    Text("Complete treinos e registre refeições para ganhar conquistas.")
                        .font(.inter(14)).foregroundStyle(Theme.inkMuted).padding(.top, 24)
                }
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, Theme.Space.two)
            .padding(.bottom, Theme.Space.eight)
        }
        .refreshable { await store.loadGamification() }
        .screen()
        .navigationTitle("CONQUISTAS")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func section(_ title: String, _ items: [Achievement]) -> some View {
        VStack(alignment: .leading, spacing: Theme.Space.three) {
            VGroupTitle(title: title)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                ForEach(items) { item in badge(item) }
            }
        }
    }

    private func badge(_ item: Achievement) -> some View {
        let shape = RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous)
        return VStack(alignment: .leading, spacing: Theme.Space.two) {
            Image(systemName: item.unlocked ? "medal.fill" : "lock")
                .font(.system(size: 20))
                .foregroundStyle(item.unlocked ? Theme.onAccent : Theme.inkMuted)
                .frame(width: 42, height: 42)
                .background(item.unlocked ? Theme.accent : Theme.bg, in: Circle())
                .overlay(Circle().strokeBorder(item.unlocked ? .clear : Theme.borderControl))
            Text(item.name).font(.oswald(16, .semibold)).foregroundStyle(item.unlocked ? Theme.ink : Theme.inkMuted)
                .lineLimit(2).fixedSize(horizontal: false, vertical: true)
            Text(item.description).font(.inter(11)).foregroundStyle(Theme.inkMuted).lineLimit(3)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if let date = item.unlockedAt.flatMap(ISODate.parse) {
                Text(Format.dayMonth(date).uppercased()).font(.inter(10, .semibold)).tracking(1.2).foregroundStyle(Theme.accent)
            }
        }
        .padding(Theme.Space.four)
        .frame(maxWidth: .infinity, minHeight: 170, alignment: .topLeading)
        .background(Theme.surfaceCard, in: shape)
        .overlay(shape.strokeBorder(item.unlocked ? Theme.accent.opacity(0.5) : Theme.borderSubtle))
        .accessibilityElement(children: .combine)
    }
}
