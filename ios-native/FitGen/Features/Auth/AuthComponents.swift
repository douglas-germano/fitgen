import SwiftUI
import UIKit

// MARK: - Haptics

@MainActor
enum Haptics {
    static func success() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func error() { UINotificationFeedbackGenerator().notificationOccurred(.error) }
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
}

// MARK: - Validation (mirrors mobile/src/lib/forms.ts and the backend's password rules)

enum AuthValidation {
    static func validEmail(_ value: String) -> Bool {
        value.trimmingCharacters(in: .whitespaces).range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) != nil
    }

    struct PasswordChecks {
        let length: Bool, lower: Bool, upper: Bool, digit: Bool
        init(_ p: String) {
            length = p.count >= 8
            lower = p.range(of: "[a-z]", options: .regularExpression) != nil
            upper = p.range(of: "[A-Z]", options: .regularExpression) != nil
            digit = p.range(of: "[0-9]", options: .regularExpression) != nil
        }
        var all: Bool { length && lower && upper && digit }
        var score: Int { [length, lower, upper, digit].filter { $0 }.count }
    }

    /// Brazilian phone mask: (11) 91234-5678 / (11) 1234-5678. Returns the formatted text.
    static func maskPhone(_ input: String) -> String {
        let d = String(input.filter(\.isNumber).prefix(11))
        var out = ""
        for (i, c) in d.enumerated() {
            if i == 0 { out += "(" }
            if i == 2 { out += ") " }
            if d.count > 10 ? i == 7 : i == 6 { out += "-" }
            out.append(c)
        }
        return out
    }
}

// MARK: - Background

/// Cinematic backdrop: a warm cover photo at the top that fades into the near-black background.
/// `intensity` sets how much of the photo shows (1 on the welcome screen, lower behind forms).
struct AuthBackground: View {
    var intensity: Double = 1

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .top) {
                Theme.bg
                Image("cover-fullbody")
                    .resizable().scaledToFill()
                    .frame(width: geo.size.width, height: geo.size.height * 0.62, alignment: .trailing)
                    .clipped()
                    .opacity(min(1, 0.35 + intensity * 0.65))
                    .overlay {
                        LinearGradient(stops: [.init(color: Theme.bg.opacity(0.35), location: 0),
                                               .init(color: Theme.bg.opacity(0.2), location: 0.45),
                                               .init(color: Theme.bg, location: 1)],
                                       startPoint: .top, endPoint: .bottom)
                    }
            }
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

// MARK: - Fields

struct AuthField<Trailing: View>: View {
    var icon: String
    var placeholder: String
    @Binding var text: String
    var isFocused: Bool = false
    var hasError: Bool = false
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.inter(15, .medium, relativeTo: .body))
                .foregroundStyle(isFocused ? Theme.accent : Theme.inkMuted)
                .frame(width: 22)
                .accessibilityHidden(true)
            TextField(placeholder, text: $text)
            trailing
        }
        .authFieldChrome(focused: isFocused, error: hasError)
    }
}

extension AuthField where Trailing == EmptyView {
    init(icon: String, placeholder: String, text: Binding<String>, isFocused: Bool = false, hasError: Bool = false) {
        self.init(icon: icon, placeholder: placeholder, text: text, isFocused: isFocused, hasError: hasError) { EmptyView() }
    }
}

/// Password field with a show/hide eye.
struct AuthPasswordField: View {
    var placeholder = "Senha"
    @Binding var text: String
    var isFocused: Bool = false
    var hasError: Bool = false
    var contentType: UITextContentType = .password
    @State private var visible = false

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "lock")
                .font(.inter(15, .medium, relativeTo: .body))
                .foregroundStyle(isFocused ? Theme.accent : Theme.inkMuted)
                .frame(width: 22)
                .accessibilityHidden(true)
            Group {
                if visible { TextField(placeholder, text: $text) } else { SecureField(placeholder, text: $text) }
            }
            .textContentType(contentType)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            Button { visible.toggle(); Haptics.tap() } label: {
                Image(systemName: visible ? "eye.slash" : "eye")
                    .foregroundStyle(Theme.inkMuted)
                    .frame(width: 32, height: 32)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel(visible ? "Ocultar senha" : "Mostrar senha")
        }
        .authFieldChrome(focused: isFocused, error: hasError)
    }
}

extension View {
    fileprivate func authFieldChrome(focused: Bool, error: Bool) -> some View {
        self.padding(.horizontal, 16)
            .frame(minHeight: 54)
            .font(.inter(15))
            .background(Theme.surfaceCard, in: RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous)
                    .strokeBorder(error ? Theme.danger : focused ? Theme.accent : Theme.borderControl, lineWidth: focused || error ? 1.5 : 1)
            )
            .animation(.easeOut(duration: 0.15), value: focused)
    }
}

struct AuthErrorLabel: View {
    var message: String
    var body: some View {
        Label(message, systemImage: "exclamationmark.circle.fill")
            .font(.inter(12, relativeTo: .footnote))
            .foregroundStyle(Theme.calories)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            .transition(.opacity.combined(with: .move(edge: .top)))
    }
}

/// Primary CTA with an in-button spinner.
struct AuthPrimaryButton: View {
    var title: String
    var loading: Bool
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Text(title).opacity(loading ? 0 : 1)
                if loading { ProgressView().tint(Theme.onAccent) }
            }
            .frame(minHeight: 52)
        }
        .buttonStyle(.fitgenPrimary)
        .disabled(loading)
        .accessibilityLabel(loading ? "\(title), carregando" : title)
    }
}

struct AuthHeader: View {
    var icon: String
    var title: String
    var subtitle: String

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 22, weight: .semibold))
                .foregroundStyle(Theme.accent)
                .frame(width: 52, height: 52)
                .overlay(RoundedRectangle(cornerRadius: Theme.Radius.lg, style: .continuous).strokeBorder(Theme.accent))
                .accessibilityHidden(true)
            Text(title.uppercased())
                .font(.cScreenTitle)
                .foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)
            Text(subtitle).font(.inter(15)).foregroundStyle(Theme.inkBody)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Maps API errors to short, friendly text.
func authMessage(_ error: Error) -> String { error.localizedDescription }
