import SwiftUI

// FitGen Cinematic screen kit (fitgen-cinematic-design-system.json): centered uppercase screen headers,
// photo cards, a hero photo that fades into the background, 3-column metric rows, the week bar chart
// and plan rows with thumbnails.

// MARK: - Screen header

/// Centered uppercase Oswald title with an eyebrow tagline, and optional 44 pt controls on each side.
struct CScreenHeader<Leading: View, Trailing: View>: View {
    var title: String
    var eyebrow: String?
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing

    var body: some View {
        ZStack {
            VStack(spacing: 6) {
                Text(title.uppercased()).font(.oswald(36, .bold, relativeTo: .largeTitle)).foregroundStyle(Theme.ink)
                    .lineLimit(1).minimumScaleFactor(0.6)
                if let eyebrow { CEyebrow(text: eyebrow) }
            }
            .padding(.horizontal, 48)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            HStack {
                leading.frame(minWidth: 44, minHeight: 44)
                Spacer()
                trailing.frame(minWidth: 44, minHeight: 44)
            }
            .padding(.bottom, eyebrow == nil ? 0 : 18)
        }
        .padding(.top, Theme.Space.two)
    }
}

extension CScreenHeader where Leading == EmptyView {
    init(title: String, eyebrow: String? = nil, @ViewBuilder trailing: () -> Trailing) {
        self.init(title: title, eyebrow: eyebrow, leading: { EmptyView() }, trailing: trailing)
    }
}

extension CScreenHeader where Leading == EmptyView, Trailing == EmptyView {
    init(title: String, eyebrow: String? = nil) {
        self.init(title: title, eyebrow: eyebrow, leading: { EmptyView() }, trailing: { EmptyView() })
    }
}

/// Plain 44 pt header glyph button (bell, plus, history).
struct CHeaderButton: View {
    var systemImage: String
    var label: String
    var dot = false
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage).font(.system(size: 20, weight: .regular)).foregroundStyle(Theme.ink)
                .overlay(alignment: .topTrailing) {
                    if dot { Circle().fill(Theme.accent).frame(width: 8, height: 8).offset(x: 1, y: -1) }
                }
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressScale())
        .accessibilityLabel(label)
    }
}

// MARK: - Panel

/// Surface panel with a subtle border (charts, reports).
struct CPanel<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous)
        VStack(alignment: .leading, spacing: Theme.Space.three) { content }
            .padding(Theme.Space.four)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.surfaceCard, in: shape)
            .overlay(shape.strokeBorder(Theme.borderSubtle))
    }
}

// MARK: - Metric row

struct CMetric: Identifiable {
    var value: String
    var unit: String? = nil
    var label: String
    var action: (() -> Void)? = nil
    var id: String { label }
}

/// Three columns of Oswald numbers with a muted unit and label, split by hairlines, lines above and below.
struct CMetricRow: View {
    var items: [CMetric]

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                if index > 0 { Rectangle().fill(Theme.borderSubtle).frame(width: 1).padding(.vertical, 2) }
                Button { item.action?() } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .firstTextBaseline, spacing: 3) {
                            Text(item.value).font(.oswald(26, .semibold, relativeTo: .title2)).monospacedDigit()
                                .foregroundStyle(Theme.ink).contentTransition(.numericText())
                            if let unit = item.unit {
                                Text(unit).font(.oswald(13, .medium, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                            }
                        }
                        .lineLimit(1).minimumScaleFactor(0.6)
                        Text(item.label).font(.inter(11, .medium, relativeTo: .caption2)).foregroundStyle(Theme.inkMuted)
                            .lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.leading, index == 0 ? 0 : Theme.Space.three)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(item.action == nil)
                .accessibilityElement(children: .combine)
            }
        }
        .padding(.vertical, Theme.Space.four)
        .overlay(alignment: .top) { Rectangle().fill(Theme.borderSubtle).frame(height: 1) }
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.borderSubtle).frame(height: 1) }
    }
}

// MARK: - Week chart

/// Mon–Sun rounded columns in dim amber, the selected day in full amber.
struct CWeekChart: View {
    var values: [Double]
    var selected: Int?
    var labels = ["S", "T", "Q", "Q", "S", "S", "D"]
    var height: CGFloat = 110

    var body: some View {
        let top = max(values.max() ?? 0, 1)
        HStack(alignment: .bottom, spacing: Theme.Space.three) {
            ForEach(Array(values.enumerated()), id: \.offset) { index, value in
                let on = index == selected
                VStack(spacing: Theme.Space.two) {
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(on ? Theme.accent : Theme.accentDim)
                        .frame(height: max(8, height * value / top))
                        .frame(height: height, alignment: .bottom)
                    Text(index < labels.count ? labels[index] : "")
                        .font(.inter(10, on ? .semibold : .regular, relativeTo: .caption2))
                        .foregroundStyle(on ? Theme.ink : Theme.inkMuted)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .animation(.spring(duration: 0.6), value: values)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Gráfico da semana")
    }
}

/// Pill with an amber border: "↗ 12%".
struct CTrendBadge: View {
    var text: String
    var up = true

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: up ? "arrow.up.right" : "arrow.down.right").font(.system(size: 10, weight: .bold))
            Text(text).font(.inter(12, .semibold, relativeTo: .caption))
        }
        .foregroundStyle(Theme.accent)
        .padding(.horizontal, 10).frame(height: 26)
        .overlay(Capsule().strokeBorder(Theme.accent))
    }
}

// MARK: - Photo card

/// Horizontal card: warm photo on the left with a status badge, Oswald title, amber category, caption and meta.
struct CPhotoCard: View {
    var title: String
    var category: String
    var caption: String
    var meta: String
    var badge: String? = nil
    var live = true
    var symbol: String = "figure.strengthtraining.traditional"
    var cover: String? = nil
    var trailingSymbol: String? = "bookmark"

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous)
        HStack(spacing: 0) {
            CPhoto(systemImage: symbol, cover: cover)
                .frame(width: 150)
                .overlay(alignment: .bottomLeading) {
                    if let badge { CStatusBadge(label: badge, live: live).padding(10) }
                }
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.cCardTitle).foregroundStyle(Theme.ink).lineLimit(2).minimumScaleFactor(0.8)
                    .multilineTextAlignment(.leading)
                Text(category).font(.cCategory).foregroundStyle(Theme.accent).lineLimit(1)
                Text(caption).font(.inter(12, relativeTo: .caption)).foregroundStyle(Theme.inkMuted).lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .padding(.top, 4)
                Spacer(minLength: 0)
                HStack {
                    Text(meta).font(.inter(11, .medium, relativeTo: .caption2)).foregroundStyle(Theme.inkMuted).lineLimit(1)
                    Spacer(minLength: 0)
                    if let trailingSymbol {
                        Image(systemName: trailingSymbol).font(.system(size: 15)).foregroundStyle(Theme.ink)
                    }
                }
            }
            .padding(Theme.Space.three)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(height: 150)
        .background(Theme.surfaceCard)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Theme.borderSubtle))
        .contentShape(shape)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Hero

/// Full-bleed warm photo that fades into the background over its last 120 pt, with a tilted status badge.
struct CHero: View {
    var symbol: String
    var cover: String? = nil
    var badge: String?
    var live = true
    var height: CGFloat = 270

    var body: some View {
        CPhoto(cover: cover)
            .overlay {
                if cover == nil {
                    Image(systemName: symbol).font(.system(size: 110, weight: .regular))
                        .foregroundStyle(Theme.bg.opacity(0.5))
                        .offset(x: 30, y: -10)
                }
            }
            .overlay(alignment: .bottom) {
                LinearGradient(colors: [Theme.bg.opacity(0), Theme.bg], startPoint: .top, endPoint: .bottom)
                    .frame(height: 120)
            }
            .overlay(alignment: .bottomTrailing) {
                if let badge {
                    CStatusBadge(label: badge, live: live)
                        .rotationEffect(.degrees(-5))
                        .padding(.trailing, Theme.gutter).padding(.bottom, 36)
                }
            }
            .frame(height: height)
            .clipped()
    }
}

// MARK: - Plan row

/// Thumbnail, Oswald title, muted subtitle and a chevron (Session Plan rows).
struct CPlanRow<Thumb: View>: View {
    var title: String
    var subtitle: String
    var chevron = true
    @ViewBuilder var thumb: Thumb

    var body: some View {
        HStack(spacing: Theme.Space.three) {
            thumb
                .frame(width: 68, height: 48)
                .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.sm, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.oswald(16, .medium, relativeTo: .headline)).foregroundStyle(Theme.ink).lineLimit(1)
                Text(subtitle).font(.inter(11, relativeTo: .caption)).foregroundStyle(Theme.inkMuted).lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if chevron {
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.inkMuted)
            }
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}

extension CPlanRow where Thumb == CPhoto {
    init(title: String, subtitle: String, symbol: String, chevron: Bool = true) {
        self.init(title: title, subtitle: subtitle, chevron: chevron) { CPhoto(systemImage: symbol) }
    }
}

// MARK: - Tab scroll reset

extension EnvironmentValues {
    /// The tab currently selected in `MainTabView`, so a tab's screen can react when the user enters it.
    @Entry var selectedTab: AppTab = .summary
}

/// Scrolls a tab's root list back to the top every time the user switches into that tab.
private struct ScrollToTopOnTabSelect: ViewModifier {
    let tab: AppTab
    @Environment(\.selectedTab) private var selected
    @State private var position = ScrollPosition(edge: .top)

    func body(content: Content) -> some View {
        content
            .scrollPosition($position)
            .onChange(of: selected) { _, new in
                if new == tab { position.scrollTo(edge: .top) }
            }
    }
}

extension View {
    func scrollsToTop(onSelecting tab: AppTab) -> some View { modifier(ScrollToTopOnTabSelect(tab: tab)) }
}

// MARK: - Tab title

/// Tab root screens show no title in the bar: the title is kept only for the back button and VoiceOver.
/// The bar has no fill and no edge blur, so only the bar buttons sit on their own glass.
private struct TabTitle: ViewModifier {
    let title: String
    var statusBarFade = true

    func body(content: Content) -> some View {
        content
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.hidden, for: .navigationBar)
            .toolbar {
                if #available(iOS 26, *) {
                    ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1) }
                        .sharedBackgroundVisibility(.hidden)
                } else {
                    ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1) }
                }
            }
            .hideTopScrollEdge()
            .overlay { if statusBarFade { StatusBarFade() } }
    }
}

/// Dark fade under the status bar only, so text scrolling up doesn't collide with the clock and battery.
/// The bar buttons below it keep showing content around them.
private struct StatusBarFade: View {
    var body: some View {
        let top = (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.keyWindow?.safeAreaInsets.top ?? 59
        VStack(spacing: 0) {
            LinearGradient(stops: [.init(color: Theme.bg, location: 0), .init(color: Theme.bg, location: 0.6),
                                   .init(color: Theme.bg.opacity(0), location: 1)],
                           startPoint: .top, endPoint: .bottom)
                .frame(height: top + 10)
            Spacer(minLength: 0)
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
    }
}

private extension View {
    @ViewBuilder func hideTopScrollEdge() -> some View {
        if #available(iOS 26, *) { scrollEdgeEffectHidden(true, for: .top) } else { self }
    }
}

extension View {
    func tabTitle(_ title: String) -> some View { modifier(TabTitle(title: title)) }

    /// Same bare top bar for a sheet's root screen (no status bar under a sheet, so no fade).
    func sheetTitle(_ title: String) -> some View { modifier(TabTitle(title: title, statusBarFade: false)) }
}

// MARK: - Chips and tags

/// Scrolling filter chip: amber fill when selected, outlined surface otherwise.
struct CChip: View {
    var title: String
    var selected: Bool
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.inter(13, selected ? .semibold : .medium, relativeTo: .footnote))
                .foregroundStyle(selected ? Theme.onAccent : Theme.ink)
                .padding(.horizontal, 16).frame(minHeight: 36)
                .background(selected ? Theme.accent : Theme.surfaceCard, in: Capsule())
                .overlay(Capsule().strokeBorder(selected ? .clear : Theme.borderControl))
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }
}

/// Small outlined label (muscle, equipment, level). Amber for the lead one.
struct CTag: View {
    var text: String
    var accent = false

    var body: some View {
        Text(text)
            .font(.inter(12, .medium, relativeTo: .caption))
            .foregroundStyle(accent ? Theme.accent : Theme.inkBody)
            .padding(.horizontal, 12).frame(height: 28)
            .overlay(Capsule().strokeBorder(accent ? Theme.accent : Theme.borderControl))
    }
}

/// Section title over a bordered panel.
struct CSection<Content: View>: View {
    var title: String
    var action: String? = nil
    var onAction: (() -> Void)? = nil
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.three) {
            VGroupTitle(title: title, action: action, onAction: onAction)
            CPanel { content }
        }
    }
}

/// Amber numbered dot for steps.
struct CStepNumber: View {
    var number: Int
    var body: some View {
        Text("\(number)").font(.oswald(13, .bold)).foregroundStyle(Theme.onAccent)
            .frame(width: 24, height: 24).background(Theme.accent, in: Circle())
    }
}
