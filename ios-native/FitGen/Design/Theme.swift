import SwiftUI

/// "Volt Fit" design system, the same tokens as the Android/Expo app (`mobile/src/constants/theme.ts`):
/// light surfaces, one brand color (volt) used sparingly, Plus Jakarta Sans, flat cards with no shadows.
enum Theme {
    // FitGen Cinematic (fitgen-cinematic-design-system.json): near-black screens, one amber accent,
    // condensed uppercase display type (Oswald) over Inter, warm side-lit photos, no shadows.
    // Dark only: the app forces the dark color scheme at the root.
    private static func hex(_ value: UInt32) -> Color { Color(UIColor(hex: value)) }

    // MARK: Cinematic tokens

    static let bg = hex(0x0A0908)
    static let surfaceCard = hex(0x141210)
    static let borderSubtle = hex(0x24201C)
    static let borderControl = hex(0x3A342E)
    static let borderDay = hex(0x2E2924)
    static let inkBody = hex(0xD6CEC3)
    static let accent = hex(0xF2B23A)
    static let accentHover = hex(0xFFC95E)
    static let accentDim = hex(0x3A2D1A)
    static let onAccent = hex(0x1A1208)
    static let statusLive = hex(0x4ADE80)
    static let badgeBg = Color(UIColor(hex: 0x0A0908).withAlphaComponent(0.82))
    static let photoWarmHi = hex(0xB9782A)
    static let photoWarmMid = hex(0x5A3412)
    static let photoWarmLow = hex(0x1A0F07)

    /// Warm side-lit placeholder used where there is no real photo yet.
    static let photoPlaceholder = RadialGradient(
        stops: [.init(color: photoWarmHi, location: 0), .init(color: photoWarmMid, location: 0.30),
                .init(color: photoWarmLow, location: 0.62), .init(color: bg, location: 1)],
        center: UnitPoint(x: 0.78, y: 0.28), startRadius: 0, endRadius: 260)

    // MARK: Kit names (kept so every screen picks up the new look)

    /// The single accent (amber). Fills: chips, selected day, CTA, active tab.
    static let volt = accent
    static let voltStrong = hex(0xD99A26)
    /// Dim amber track / soft highlight.
    static let voltSoft = accentDim
    /// Accent as text and small icons.
    static let voltInk = accent
    /// Text and icons on top of the accent. Never white on amber.
    static let onVolt = onAccent

    static let ink = hex(0xF5F0E8)
    static let inkMuted = hex(0xA8A096)
    static let danger = hex(0xFF8A6B)
    static let dangerSoft = hex(0x3A1A12)

    /// Screen background.
    static let surface = bg
    /// Cards and grouped lists.
    static let surfaceSunken = surfaceCard
    /// Inactive chips, inputs, soft buttons, row press.
    static let surfaceChip = hex(0x1E1B18)
    static let surfaceInverse = ink
    static let onInverse = bg

    static let line = borderSubtle
    static let lineStrong = borderControl

    /// Glyph colors for tiles and metrics: warm, low-saturation tones around the one accent.
    enum Tile {
        static let orange = hex(0xF2B23A)
        static let purple = hex(0xC9A27A)
        static let blue = hex(0x9DB0B8)
        static let green = hex(0xD9C29A)
        static let red = hex(0xE0794F)
    }

    enum Space {
        static let one: CGFloat = 4, two: CGFloat = 8, three: CGFloat = 12, four: CGFloat = 16
        static let five: CGFloat = 20, six: CGFloat = 28, eight: CGFloat = 32
    }

    enum Radius {
        static let sm: CGFloat = 8, md: CGFloat = 12, lg: CGFloat = 14
        /// Cards and panels.
        static let group: CGFloat = 16
    }

    // MARK: Legacy names (older screens)

    static let background = surface
    static let card = surfaceSunken
    static let cardRaised = surfaceChip
    static let secondary = inkMuted
    static let separator = line
    static let primaryText = ink
    static let radius: CGFloat = Radius.group
    static let gutter: CGFloat = Space.five

    static let voltText = voltInk
    static let calories = Tile.orange
    static let water = Tile.blue
    static let protein = Tile.purple
    static let steps = Tile.green
    static let distance = Tile.blue
    static let weight = Tile.purple
    static let streak = Tile.red

    static let voltLime = volt
    static let voltDeep = voltStrong
    static let voltGradient = LinearGradient(colors: [volt, volt], startPoint: .top, endPoint: .bottom)
    static let voltGlow = LinearGradient(colors: [voltSoft, voltSoft], startPoint: .top, endPoint: .bottom)
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

extension Font {
    /// Inter (text family) at a weight. Kept under the old name so every call site switches to Inter.
    static func jakarta(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        inter(size, weight, relativeTo: style)
    }

    static func inter(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        let name = switch weight {
        case .bold, .heavy, .black: "Inter-Bold"
        case .semibold: "Inter-SemiBold"
        case .medium: "Inter-Medium"
        default: "Inter-Regular"
        }
        return .custom(name, size: size, relativeTo: style)
    }

    /// Oswald (display family): titles, workout names, metrics.
    static func oswald(_ size: CGFloat, _ weight: Font.Weight = .semibold, relativeTo style: Font.TextStyle = .title) -> Font {
        let name = switch weight {
        case .bold, .heavy, .black: "Oswald-Bold"
        case .semibold: "Oswald-SemiBold"
        default: "Oswald-Medium"
        }
        return .custom(name, size: size, relativeTo: style)
    }

    // Cinematic type scale.
    static let cWordmark = oswald(44, .bold, relativeTo: .largeTitle)
    static let cScreenTitle = oswald(42, .bold, relativeTo: .largeTitle)
    static let cCardTitle = oswald(20, .semibold, relativeTo: .title3)
    static let cSectionTitle = oswald(18, .semibold, relativeTo: .headline)
    static let cCategory = oswald(15, .medium, relativeTo: .subheadline)
    static let cEyebrow = inter(10, relativeTo: .caption2)

    static let vDisplay = oswald(30, .bold, relativeTo: .largeTitle)
    static let vTitleLg = oswald(22, .semibold, relativeTo: .title3)
    static let vTitleMd = oswald(18, .semibold, relativeTo: .headline)
    static let vTitleSm = inter(14, .semibold, relativeTo: .subheadline)
    static let vBody = inter(13, relativeTo: .body)
    static let vLabel = inter(13, .medium, relativeTo: .footnote)
    static let vCaption = inter(11, .medium, relativeTo: .caption)

    /// Big numerals in Oswald.
    static func metric(_ size: CGFloat = 34) -> Font { oswald(size, size >= 30 ? .bold : .semibold, relativeTo: .title).monospacedDigit() }
    static let cardTitle = oswald(19, .semibold, relativeTo: .headline)
}

// MARK: - Card

struct Card<Content: View>: View {
    var title: String?
    var color: Color = .primary
    var showsChevron = false
    /// Fixed height so cards side by side in a grid always match.
    var height: CGFloat? = nil
    /// Volt glow background + gradient stroke instead of the plain card fill.
    var highlight = false
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title {
                HStack {
                    // Cinematic panel label: small uppercase Inter with wide tracking.
                    Text(title.uppercased()).font(.inter(11, .semibold, relativeTo: .caption)).tracking(1.5)
                        .foregroundStyle(Theme.inkMuted)
                        .accessibilityAddTraits(.isHeader)
                    Spacer()
                    if showsChevron {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(Theme.accent)
                            .frame(width: 28, height: 28)
                            .overlay(Circle().strokeBorder(Theme.borderControl))
                    }
                }
            }
            content
            if height != nil { Spacer(minLength: 0) }
        }
        .padding(Theme.Space.four)
        .frame(maxWidth: .infinity, minHeight: height, maxHeight: height, alignment: .topLeading)
        .background {
            if highlight { HighlightBackground() }
            else {
                RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).fill(Theme.surfaceCard)
                    .overlay(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous).strokeBorder(Theme.borderSubtle))
            }
        }
    }
}

/// Highlight card: flat soft-volt fill.
struct HighlightBackground: View {
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Theme.radius, style: .continuous)
        shape.fill(Theme.surfaceCard).overlay(shape.strokeBorder(Theme.accent.opacity(0.55)))
    }
}

extension View {
    /// Highlight card background (volt glow) for views that draw their own padding/content.
    func highlightCard() -> some View { background(HighlightBackground()) }
}

/// Number + unit in the metric's color, like "1.263" or "0,92 KM".
struct MetricValue: View {
    var value: String
    var unit: String? = nil
    var goal: String? = nil
    var color: Color
    var size: CGFloat = 34

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
            Text(value).font(.metric(size)).foregroundStyle(color).contentTransition(.numericText())
            if let goal {
                Text("/\(goal)").font(.metric(size * 0.55)).foregroundStyle(color.opacity(0.75))
            }
            if let unit {
                Text(unit.uppercased()).font(.metric(size * 0.55)).foregroundStyle(color)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
    }
}

// MARK: - Rings

/// A single progress ring, like a Fitness activity ring.
struct Ring: View {
    var progress: Double
    var color: Color
    var lineWidth: CGFloat = 16
    /// Volt rings only: stroke with the volt gradient (angular, like Apple's rings).
    var gradient = false

    private var strokeStyle: AnyShapeStyle {
        gradient ? AnyShapeStyle(AngularGradient(
            colors: [Theme.voltDeep, Theme.volt, Theme.voltLime], center: .center,
            startAngle: .degrees(0), endAngle: .degrees(360))) : AnyShapeStyle(color)
    }

    var body: some View {
        ZStack {
            Circle().stroke(color.opacity(0.2), lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: min(max(progress, 0), 1))
                .stroke(strokeStyle, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
            if progress > 1 {
                // Past the goal: a second lap, like the Fitness rings.
                Circle()
                    .trim(from: 0, to: min(progress - 1, 1))
                    .stroke(strokeStyle, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .shadow(color: .black.opacity(0.5), radius: 2)
            }
        }
        // A stroke is centered on the path: inset by half its width so the ring stays inside its frame.
        .padding(lineWidth / 2)
        .animation(.spring(duration: 0.8), value: progress)
    }
}

/// Concentric rings: outermost first.
struct RingStack: View {
    var rings: [(progress: Double, color: Color)]
    var size: CGFloat = 150
    var lineWidth: CGFloat = 18

    var body: some View {
        ZStack {
            ForEach(Array(rings.enumerated()), id: \.offset) { index, ring in
                Ring(progress: ring.progress, color: ring.color, lineWidth: lineWidth)
                    .padding(CGFloat(index) * (lineWidth + 3))
            }
        }
        .frame(width: size, height: size)
    }
}

/// Thin horizontal bar used for macros.
struct ProgressLine: View {
    var progress: Double
    var color: Color

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(color.opacity(0.2))
                Capsule().fill(color).frame(width: geo.size.width * min(max(progress, 0), 1))
            }
        }
        .frame(height: 6)
        .animation(.spring(duration: 0.6), value: progress)
    }
}

// MARK: - Primary button

/// Capsule CTA filled with volt, dark bold text.
struct PrimaryGradientButtonStyle: ButtonStyle {
    var fullWidth = true
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.inter(16, .semibold, relativeTo: .headline))
            .foregroundStyle(Theme.onVolt)
            .tint(Theme.onVolt)
            .padding(.horizontal, fullWidth ? 0 : 20)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: fullWidth ? 56 : 38)
            .background(configuration.isPressed ? Theme.accentHover : Theme.accent,
                        in: RoundedRectangle(cornerRadius: fullWidth ? Theme.Radius.lg : Theme.Radius.md, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .opacity(isEnabled ? 1 : 0.4)
            .animation(.spring(duration: 0.25), value: configuration.isPressed)
            .contentShape(Rectangle())
    }
}

/// Outlined amber button (secondary CTA).
struct OutlineButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous)
        configuration.label
            .font(.inter(16, .semibold, relativeTo: .headline))
            .foregroundStyle(configuration.isPressed ? Theme.accentHover : Theme.accent)
            .frame(maxWidth: .infinity, minHeight: 52)
            .overlay(shape.strokeBorder(configuration.isPressed ? Theme.accentHover : Theme.accent))
            .opacity(isEnabled ? 1 : 0.4)
            .contentShape(shape)
    }
}

extension ButtonStyle where Self == OutlineButtonStyle {
    static var fitgenOutline: OutlineButtonStyle { OutlineButtonStyle() }
}

extension ButtonStyle where Self == PrimaryGradientButtonStyle {
    /// Full-width gradient CTA.
    static var fitgenPrimary: PrimaryGradientButtonStyle { PrimaryGradientButtonStyle() }
    /// Compact, content-sized gradient button for inline use.
    static var fitgenPrimaryCompact: PrimaryGradientButtonStyle { PrimaryGradientButtonStyle(fullWidth: false) }
}

// MARK: - Misc

extension View {
    /// Screen background + horizontal gutter used by every tab.
    func screen() -> some View {
        // Always fill the whole screen, even when the content is small (e.g. while loading).
        self.frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Theme.background.ignoresSafeArea())
    }
}

/// Avatar from a URL or the user's initials.
struct Avatar: View {
    var name: String
    var url: String?
    var size: CGFloat = 36

    var body: some View {
        AsyncImage(url: url.flatMap(URL.init(string:))) { image in
            image.resizable().scaledToFill()
        } placeholder: {
            Text(initials).font(.oswald(size * 0.42, .semibold)).foregroundStyle(Theme.onVolt)
                .frame(maxWidth: .infinity, maxHeight: .infinity).background(Theme.volt)
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityLabel("Perfil")
    }

    private var initials: String {
        name.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined().uppercased()
    }
}

enum Format {
    static func int(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(0)).locale(Locale(identifier: "pt_BR")))
    }
    static func decimal(_ value: Double, digits: Int = 1) -> String {
        value.formatted(.number.precision(.fractionLength(0...digits)).locale(Locale(identifier: "pt_BR")))
    }
    static func liters(_ ml: Double) -> String { decimal(ml / 1000, digits: 1) }
    static func minutes(_ seconds: Int) -> String { "\(max(1, Int((Double(seconds) / 60).rounded()))) min" }
    static func clock(_ seconds: Int) -> String {
        let s = max(0, seconds)
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, (s % 3600) / 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
    static func dayMonth(_ date: Date) -> String {
        date.formatted(.dateTime.day().month(.abbreviated).locale(Locale(identifier: "pt_BR")))
    }
    static func relativeDay(_ date: Date) -> String {
        if Calendar.current.isDateInToday(date) { return "Hoje" }
        if Calendar.current.isDateInYesterday(date) { return "Ontem" }
        if Calendar.current.isDateInTomorrow(date) { return "Amanhã" }
        return Weekday(date: date).long
    }
}

extension View {
    /// Makes a whole card tappable (with a press highlight) while inner buttons keep their own taps.
    func tappable(_ action: @escaping () -> Void) -> some View {
        self.contentShape(RoundedRectangle(cornerRadius: Theme.radius, style: .continuous))
            .onTapGesture(perform: action)
            .accessibilityAddTraits(.isButton)
    }
}


/// Placeholder while a screen loads: a few pulsing card shapes instead of a lone spinner.
struct LoadingView: View {
    var cards: [CGFloat] = [140, 88, 88, 180]
    @State private var pulse = false

    var body: some View {
        VStack(spacing: 12) {
            ForEach(Array(cards.enumerated()), id: \.offset) { _, height in
                RoundedRectangle(cornerRadius: Theme.radius, style: .continuous)
                    .fill(Theme.card)
                    .overlay(alignment: .topLeading) {
                        VStack(alignment: .leading, spacing: 10) {
                            Capsule().fill(Theme.cardRaised).frame(width: 120, height: 14)
                            Capsule().fill(Theme.cardRaised).frame(width: 190, height: 10)
                        }
                        .padding(16)
                    }
                    .frame(height: height)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, Theme.gutter)
        .padding(.top, 8)
        .opacity(pulse ? 0.45 : 1)
        .animation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true), value: pulse)
        .onAppear { pulse = true }
        .accessibilityLabel("Carregando")
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

extension View {
    /// Text input chrome: near-black fill, control border, 12 pt radius.
    func cinematicField() -> some View {
        self.font(.inter(15))
            .foregroundStyle(Theme.ink)
            .padding(12)
            .background(Theme.bg, in: RoundedRectangle(cornerRadius: Theme.Radius.md, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.Radius.md, style: .continuous).strokeBorder(Theme.borderControl))
    }
}

extension View {
    /// Grouped List/Form on the cinematic background: no system fill, hairline separators, amber tint.
    func cinematicList() -> some View {
        self.scrollContentBackground(.hidden)
            .listRowSeparatorTint(Theme.borderSubtle)
            .listSectionSeparatorTint(Theme.borderSubtle)
            .tint(Theme.accent)
            .font(.inter(15))
    }
}
