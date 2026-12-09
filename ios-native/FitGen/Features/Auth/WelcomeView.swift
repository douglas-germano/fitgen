import SwiftUI

enum AuthRoute: Hashable { case login, register, forgot }

/// First screen when signed out: logo, one line of pitch, Apple/Google and an e-mail path.
struct WelcomeView: View {
    @State private var path: [AuthRoute] = []
    @State private var appeared = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    static let privacyURL = URL(string: "https://fitgen.pro/privacidade")!
    static let termsURL = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!

    var body: some View {
        NavigationStack(path: $path) {
            GeometryReader { geo in
                ScrollView {
                    VStack(spacing: 0) {
                        Spacer(minLength: geo.size.height * 0.34)

                        VStack(alignment: .leading, spacing: 10) {
                            Text("FITGEN").font(.cWordmark).tracking(2.6).foregroundStyle(Theme.accent)
                                .accessibilityLabel("FitGen")
                            Text("TREINO E DIETA,\nGUIADOS PELO OTTO")
                                .font(.oswald(40, .bold, relativeTo: .largeTitle))
                                .foregroundStyle(Theme.ink)
                                .fixedSize(horizontal: false, vertical: true)
                                .accessibilityAddTraits(.isHeader)
                            Text("Seu coach de treino e nutrição.")
                                .font(.inter(15, relativeTo: .body)).foregroundStyle(Theme.inkBody)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)

                        Spacer(minLength: 40)

                        VStack(spacing: 12) {
                            SocialSignInButtons()
                            Button("Continuar com e-mail") { path.append(.login) }
                                .buttonStyle(.fitgenOutline)
                        }

                        Text("Ao continuar, você concorda com os [Termos](\(Self.termsURL.absoluteString)) e a [Privacidade](\(Self.privacyURL.absoluteString)).")
                            .font(.inter(10, relativeTo: .caption2)).foregroundStyle(Theme.inkMuted)
                            .multilineTextAlignment(.center)
                            .tint(Theme.accent)
                            .padding(.top, 12)
                    }
                    .padding(.horizontal, 24)
                    .padding(.bottom, 16)
                    .frame(minHeight: geo.size.height)
                    .opacity(appeared ? 1 : 0)
                    .offset(y: appeared || reduceMotion ? 0 : 16)
                }
                .scrollBounceBehavior(.basedOnSize)
            }
            .background { AuthBackground(intensity: 1) }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: AuthRoute.self) { route in
                switch route {
                case .login: LoginView()
                case .register: RegisterView()
                case .forgot: ForgotPasswordView()
                }
            }
        }
        .tint(Theme.accent)
        .onAppear { withAnimation(.spring(duration: 0.7)) { appeared = true } }
    }
}
