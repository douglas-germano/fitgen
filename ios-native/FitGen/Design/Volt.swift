import SwiftUI

// Volt Fit screen kit, ported from the Expo app (`mobile/src/components/grouped.tsx` and `ui.tsx`):
// rounded groups of rows with inset dividers, square shortcut tiles, header cards and a centered top bar
// between two round 44 pt buttons.

// MARK: - Top bar

/// Root-screen top bar: leading control, centered title, trailing control. Replaces the large nav title.
struct VTopBar<Leading: View, Trailing: View>: View {
    var title: String
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(spacing: Theme.Space.three) {
            leading.frame(width: 44, alignment: .leading)
            Text(title.uppercased()).font(.oswald(20, .bold, relativeTo: .headline)).foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity).lineLimit(1)
                .accessibilityAddTraits(.isHeader)
            trailing.frame(width: 44, alignment: .trailing)
        }
        .frame(minHeight: 44)
    }
}

/// Round 40/44 pt icon button. `chip` is the neutral default; `volt` is the brand action.
struct VIconButton: View {
    enum Variant { case chip, volt, soft, surface }
    var systemImage: String
    var label: String
    var variant: Variant = .chip
    var size: CGFloat = 40
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: size * 0.42, weight: .semibold))
                .foregroundStyle(foreground)
                .frame(width: size, height: size)
                .background(background, in: Circle())
                .overlay(Circle().strokeBorder(variant == .chip || variant == .surface ? Theme.borderControl : .clear))
        }
        .buttonStyle(PressScale())
        .accessibilityLabel(label)
    }

    private var foreground: Color {
        switch variant {
        case .volt: Theme.onVolt
        case .soft: Theme.voltInk
        case .chip, .surface: Theme.ink
        }
    }

    private var background: Color {
        switch variant {
        case .chip: Theme.surfaceCard
        case .volt: Theme.volt
        case .soft: Theme.voltSoft
        case .surface: Theme.surface
        }
    }
}

/// Slight shrink on press, for round buttons and tiles.
struct PressScale: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.95 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.spring(duration: 0.2), value: configuration.isPressed)
    }
}

// MARK: - Groups

/// Bold section title that sits outside a group or card, with an optional volt link on the right.
struct VGroupTitle: View {
    var title: String
    var action: String? = nil
    var onAction: (() -> Void)? = nil

    var body: some View {
        HStack(spacing: Theme.Space.two) {
            Text(title).font(.cSectionTitle).foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            if let action, let onAction {
                Button(action, action: onAction)
                    .font(.inter(12, .medium, relativeTo: .subheadline))
                    .foregroundStyle(Theme.accent)
            }
        }
        .padding(.horizontal, Theme.Space.two)
    }
}

/// Rounded group of rows with inset hairline dividers, like the system settings lists.
struct VGroup<Content: View>: View {
    var title: String? = nil
    var action: String? = nil
    var onAction: (() -> Void)? = nil
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Space.three) {
            if let title { VGroupTitle(title: title, action: action, onAction: onAction) }
            VStack(spacing: 0) {
                Group(subviews: content) { rows in
                    ForEach(rows.indices, id: \.self) { index in
                        if index > 0 {
                            Rectangle().fill(Theme.line).frame(height: 1 / UIScreen.main.scale)
                                .padding(.leading, 56).padding(.trailing, Theme.Space.four)
                        }
                        rows[index]
                    }
                }
            }
            .background(Theme.surfaceSunken)
            .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous).strokeBorder(Theme.borderSubtle))
        }
    }
}

/// Row in a group: 24 pt outline glyph, title and muted caption, muted value and a chevron.
struct VGroupRow<Leading: View>: View {
    var title: String
    var caption: String? = nil
    var value: String? = nil
    /// Small red attention dot after the title.
    var dot = false
    var chevron = true
    var action: (() -> Void)? = nil
    @ViewBuilder var leading: Leading

    var body: some View {
        if let action {
            Button(action: action) { row }.buttonStyle(RowPress())
        } else {
            row
        }
    }

    private var row: some View {
        HStack(spacing: Theme.Space.four) {
            leading.frame(width: 24)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: Theme.Space.two) {
                    Text(title).font(.inter(15, .medium, relativeTo: .body)).foregroundStyle(Theme.ink).lineLimit(1)
                    if dot { Circle().fill(Theme.danger).frame(width: 7, height: 7) }
                }
                if let caption {
                    Text(caption).font(.inter(12, relativeTo: .footnote)).foregroundStyle(Theme.inkMuted).lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let value {
                Text(value).font(.jakarta(14, relativeTo: .subheadline)).monospacedDigit()
                    .foregroundStyle(Theme.inkMuted).lineLimit(1)
            }
            if action != nil && chevron {
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.inkMuted)
            }
        }
        .padding(.horizontal, Theme.Space.four)
        .padding(.vertical, Theme.Space.three)
        .frame(minHeight: 56)
        .contentShape(Rectangle())
    }
}

extension VGroupRow where Leading == VRowIcon {
    init(_ systemImage: String, title: String, caption: String? = nil, value: String? = nil,
         dot: Bool = false, chevron: Bool = true, action: (() -> Void)? = nil) {
        self.init(title: title, caption: caption, value: value, dot: dot, chevron: chevron, action: action) {
            VRowIcon(systemImage: systemImage)
        }
    }
}

/// Outline 24 pt glyph used at the start of a row.
struct VRowIcon: View {
    var systemImage: String
    var body: some View {
        Image(systemName: systemImage).font(.system(size: 19, weight: .regular)).foregroundStyle(Theme.accent)
    }
}

/// Row press: chip-colored background instead of dimming.
struct RowPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.background(configuration.isPressed ? Theme.surfaceChip : .clear)
    }
}

// MARK: - Tiles

/// Square shortcut tile: colored glyph, optional big value, title and caption.
struct VTile: View {
    var systemImage: String
    var color: Color
    var title: String
    var value: String? = nil
    var caption: String? = nil
    var selected = false
    var action: (() -> Void)? = nil

    var body: some View {
        Button { action?() } label: {
            VStack(spacing: Theme.Space.one) {
                Image(systemName: systemImage)
                    .font(.system(size: 26, weight: .semibold))
                    .foregroundStyle(color)
                    .frame(height: 34)
                if let value {
                    Text(value).font(.oswald(22, .semibold, relativeTo: .headline)).monospacedDigit()
                        .foregroundStyle(Theme.ink).lineLimit(1).minimumScaleFactor(0.7)
                }
                Text(title).font(.jakarta(14, .semibold, relativeTo: .subheadline)).foregroundStyle(Theme.ink)
                    .multilineTextAlignment(.center).lineLimit(2)
                if let caption {
                    Text(caption).font(.jakarta(12, relativeTo: .caption)).foregroundStyle(Theme.inkMuted)
                        .multilineTextAlignment(.center).lineLimit(3)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .padding(.vertical, Theme.Space.four)
            .padding(.horizontal, Theme.Space.two)
            .background(Theme.surfaceSunken, in: RoundedRectangle(cornerRadius: Theme.Radius.md, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: Theme.Radius.md, style: .continuous)
                    .strokeBorder(selected ? Theme.accent : Theme.borderSubtle, lineWidth: selected ? 1.5 : 1)
            }
        }
        .buttonStyle(PressScale())
        .disabled(action == nil)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Header card

/// Card with a "Title   value >" header row (like "Minhas medalhas  13 >") and optional content below.
struct VHeaderCard<Content: View>: View {
    var title: String
    var value: String? = nil
    var action: (() -> Void)? = nil
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { action?() } label: {
                HStack(spacing: Theme.Space.two) {
                    Text(title).font(.cSectionTitle).foregroundStyle(Theme.ink).lineLimit(1)
                    Spacer(minLength: 0)
                    if let value {
                        Text(value).font(.jakarta(15, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted).lineLimit(1)
                    }
                    if action != nil {
                        Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.inkMuted)
                    }
                }
                .padding(.horizontal, Theme.Space.four)
                .padding(.top, Theme.Space.four)
                .padding(.bottom, Theme.Space.three)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(action == nil)
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.surfaceSunken, in: RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.group, style: .continuous).strokeBorder(Theme.borderSubtle))
    }
}

extension VHeaderCard where Content == EmptyView {
    init(title: String, value: String? = nil, action: (() -> Void)? = nil) {
        self.init(title: title, value: value, action: action) { EmptyView() }
    }
}

// MARK: - Chips and bars

/// Volt progress bar on a soft-volt track.
struct VProgressBar: View {
    var progress: Double
    var color: Color = Theme.volt
    var track: Color = Theme.voltSoft
    var height: CGFloat = 8

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(track)
                Capsule().fill(color).frame(width: max(height, geo.size.width * min(max(progress, 0), 1)))
                    .opacity(progress > 0 ? 1 : 0)
            }
        }
        .frame(height: height)
        .animation(.spring(duration: 0.6), value: progress)
    }
}

/// Small pill label.
struct VBadge: View {
    enum Tone { case volt, chip, soft, inverse }
    var label: String
    var tone: Tone = .volt

    var body: some View {
        Text(label).font(.jakarta(12, .semibold, relativeTo: .caption))
            .foregroundStyle(foreground)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(background, in: Capsule())
    }

    private var foreground: Color {
        switch tone { case .volt: Theme.onVolt; case .chip: Theme.ink; case .soft: Theme.voltInk; case .inverse: Theme.onInverse }
    }
    private var background: Color {
        switch tone { case .volt: Theme.volt; case .chip: Theme.surfaceChip; case .soft: Theme.voltSoft; case .inverse: Theme.surfaceInverse }
    }
}

/// Row of pill chips for a single choice (periods, filters): selected in volt, others on chip gray.
struct VChips<Option: Hashable>: View {
    var options: [Option]
    @Binding var selection: Option
    var label: (Option) -> String

    var body: some View {
        HStack(spacing: Theme.Space.two) {
            ForEach(options, id: \.self) { option in
                let on = option == selection
                Button { withAnimation(.snappy) { selection = option } } label: {
                    Text(label(option))
                        .font(.inter(13, on ? .semibold : .medium, relativeTo: .footnote))
                        .foregroundStyle(on ? Theme.onAccent : Theme.ink)
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .background(on ? Theme.accent : Theme.surfaceCard, in: Capsule())
                        .overlay(Capsule().strokeBorder(on ? .clear : Theme.borderControl))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? [.isSelected] : [])
            }
        }
        .sensoryFeedback(.selection, trigger: selection)
    }
}

extension ToolbarContent {
    /// Draws the item as is, without the iOS 26 glass capsule behind toolbar items (our buttons have their own fill).
    @ToolbarContentBuilder func plainToolbarBackground() -> some ToolbarContent {
        if #available(iOS 26.0, *) { self.sharedBackgroundVisibility(.hidden) } else { self }
    }
}

// MARK: - Cinematic components

/// Status badge over a photo: dark glass, amber border, a dot (green = live) and a label.
struct CStatusBadge: View {
    var label: String
    var live = true

    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(live ? Theme.statusLive : Theme.accent).frame(width: 8, height: 8)
            Text(label).font(.inter(11, .semibold, relativeTo: .caption)).foregroundStyle(Theme.ink).lineLimit(1)
        }
        .padding(.horizontal, 9).frame(height: 26)
        .background(Theme.badgeBg, in: RoundedRectangle(cornerRadius: Theme.Radius.sm, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.sm, style: .continuous).strokeBorder(Theme.accent))
    }
}

/// Warm side-lit photo placeholder with an optional SF Symbol silhouette.
struct CPhoto: View {
    var systemImage: String? = nil
    /// Asset name of a cover photo. Covers keep the athlete on the right third, so they are cropped from the right.
    var cover: String? = nil

    var body: some View {
        Rectangle().fill(Theme.photoPlaceholder)
            .overlay(alignment: .trailing) {
                if let cover {
                    Image(cover).resizable().scaledToFill()
                }
            }
            .clipped()
            .overlay {
                if cover == nil, let systemImage {
                    Image(systemName: systemImage).resizable().scaledToFit()
                        .frame(maxWidth: 56, maxHeight: 56)
                        .padding(10)
                        .foregroundStyle(Theme.bg.opacity(0.55))
                }
            }
    }
}

/// Uppercase eyebrow tagline with wide tracking.
struct CEyebrow: View {
    var text: String
    var body: some View {
        Text(text.uppercased()).font(.cEyebrow).tracking(4.2).foregroundStyle(Theme.inkMuted).lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}
