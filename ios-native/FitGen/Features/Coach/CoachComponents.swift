import SwiftUI

struct OttoAvatarView: View {
    var size: CGFloat = 32
    var body: some View {
        Image("OttoAvatar")
            .resizable().scaledToFill()
            .frame(width: size, height: size)
            .background(Theme.accent)
            .clipShape(Circle())
            .accessibilityHidden(true)
    }
}

/// Light markdown: headers, bullets, numbered lists, and inline emphasis.
struct MarkdownText: View {
    let text: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                switch block {
                case .header(let s):
                    Text(inline(s)).font(.oswald(17, .semibold))
                case .bullet(let marker, let s):
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(marker).foregroundStyle(Theme.accent)
                        Text(inline(s))
                    }
                case .paragraph(let s):
                    Text(inline(s))
                }
            }
        }
        .font(.inter(15, relativeTo: .body))
        .foregroundStyle(Theme.ink)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private enum Block { case header(String), bullet(String, String), paragraph(String) }

    private var blocks: [Block] {
        text.components(separatedBy: "\n").compactMap { raw in
            let line = raw.trimmingCharacters(in: .whitespaces)
            if line.isEmpty { return nil }
            if let r = line.range(of: #"^#{1,6}\s+"#, options: .regularExpression) {
                return .header(String(line[r.upperBound...]))
            }
            if let r = line.range(of: #"^[-*•]\s+"#, options: .regularExpression) {
                return .bullet("•", String(line[r.upperBound...]))
            }
            if let r = line.range(of: #"^\d+[.)]\s+"#, options: .regularExpression) {
                let marker = line[..<r.upperBound].trimmingCharacters(in: .whitespaces)
                return .bullet(marker, String(line[r.upperBound...]))
            }
            return .paragraph(line)
        }
    }

    private func inline(_ s: String) -> AttributedString {
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        return (try? AttributedString(markdown: s, options: options)) ?? AttributedString(s)
    }
}

struct TypingIndicator: View {
    var body: some View {
        TimelineView(.animation(minimumInterval: 0.15)) { context in
            let t = context.date.timeIntervalSinceReferenceDate
            HStack(spacing: 5) {
                ForEach(0..<3, id: \.self) { i in
                    let phase = (sin(t * 5 - Double(i) * 0.9) + 1) / 2
                    Circle().fill(Theme.accent).frame(width: 8, height: 8)
                        .opacity(0.35 + 0.65 * phase)
                        .offset(y: -3 * phase)
                }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 16)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Theme.borderSubtle))
        .accessibilityLabel("Otto está digitando")
    }
}

/// Otto paywall: who Otto is, a sample of the conversation, what he does, and one CTA.
struct PremiumCard: View {
    private let benefits: [(String, String, String)] = [
        ("bubble.left.and.text.bubble.right", "Tira dúvidas na hora", "Treino, dieta, suplementos, dor, descanso."),
        ("arrow.triangle.2.circlepath", "Ajusta seu plano", "Troca exercícios e refeições conversando."),
        ("chart.line.uptrend.xyaxis", "Lê seus dados", "Usa seus treinos, refeições e medidas nas respostas."),
        ("bell.badge", "Avisa na hora certa", "Lembretes que mudam conforme o seu dia."),
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.six) {
            VStack(spacing: Theme.Space.three) {
                OttoAvatarView(size: 96)
                    .overlay(Circle().strokeBorder(Theme.accent, lineWidth: 2).padding(-5))
                CEyebrow(text: "FitGen Premium")
                Text("SEU COACH COM IA,\n24 HORAS POR DIA").font(.oswald(30, .bold)).foregroundStyle(Theme.ink)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            .padding(.top, Theme.Space.four)

            VStack(alignment: .leading, spacing: 8) {
                bubble("Posso trocar o agachamento? Meu joelho incomodou.", mine: true)
                bubble("Pode! Hoje faça leg press com amplitude menor e cadeira extensora leve. Já atualizei seu treino de pernas.", mine: false)
            }

            VStack(alignment: .leading, spacing: Theme.Space.four) {
                ForEach(benefits, id: \.1) { icon, title, caption in
                    HStack(alignment: .top, spacing: Theme.Space.three) {
                        Image(systemName: icon).font(.system(size: 17)).foregroundStyle(Theme.accent)
                            .frame(width: 40, height: 40).overlay(Circle().strokeBorder(Theme.borderControl))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(title).font(.oswald(17, .semibold)).foregroundStyle(Theme.ink)
                            Text(caption).font(.inter(13)).foregroundStyle(Theme.inkMuted)
                        }
                    }
                }
            }

            VStack(spacing: 8) {
                NavigationLink { SubscriptionView() } label: { Text("Conhecer o Premium") }
                    .buttonStyle(.fitgenPrimary)
                Text("Registrar treinos, refeições e água continua grátis.")
                    .font(.inter(12)).foregroundStyle(Theme.inkMuted).frame(maxWidth: .infinity)
            }
        }
        .padding(Theme.gutter)
    }

    private func bubble(_ text: String, mine: Bool) -> some View {
        HStack(alignment: .bottom, spacing: 8) {
            if mine { Spacer(minLength: 48) } else { OttoAvatarView(size: 26) }
            Text(text).font(.inter(14)).foregroundStyle(mine ? Theme.onAccent : Theme.ink)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(mine ? Theme.accent : Theme.surfaceCard,
                            in: UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: mine ? 18 : 6,
                                                       bottomTrailingRadius: mine ? 6 : 18, topTrailingRadius: 18))
                .overlay {
                    if !mine {
                        UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: 6, bottomTrailingRadius: 18,
                                               topTrailingRadius: 18).strokeBorder(Theme.borderSubtle)
                    }
                }
            if !mine { Spacer(minLength: 24) }
        }
        .accessibilityHidden(true)
    }
}
