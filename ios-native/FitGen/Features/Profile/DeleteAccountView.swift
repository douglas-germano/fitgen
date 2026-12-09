import SwiftUI

/// Account deletion is a support request by email, like mobile/src/app/delete-account.tsx.
struct DeleteAccountView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.openURL) private var openURL
    @State private var fallback = false

    var body: some View {
        List {
            Section {
                VStack(spacing: 12) {
                    Image(systemName: "trash").font(.system(size: 26)).foregroundStyle(Theme.danger)
                        .frame(width: 64, height: 64).overlay(Circle().strokeBorder(Theme.danger))
                    Text("SOLICITAÇÃO DE EXCLUSÃO").font(.oswald(24, .bold)).foregroundStyle(Theme.ink)
                    Text("Envie a solicitação pelo email cadastrado na sua conta. O botão abre uma mensagem para você revisar e enviar no seu aplicativo de email.")
                        .font(.inter(13, relativeTo: .subheadline)).foregroundStyle(Theme.inkMuted).multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity).padding(.vertical, 8)
            }
            .listRowBackground(Color.clear)

            Section("Seus dados de treino e alimentação") {
                Text("A solicitação inclui a conta, seu histórico de treinos, refeições e preferências. Confirme com o suporte os dados que serão removidos antes da exclusão.")
                    .font(.inter(13, relativeTo: .subheadline))
            }
            .listRowBackground(Theme.card)

            Section {
                Button {
                    request()
                } label: {
                    Label("Abrir email de solicitação", systemImage: "envelope").frame(maxWidth: .infinity)
                        .font(.inter(15, .semibold))
                }
                .foregroundStyle(Theme.danger)
            } footer: {
                Text("Sua conta continua ativa até o atendimento da solicitação pelo suporte.")
            }
            .listRowBackground(Theme.card)
        }
        .cinematicList()
        .screen()
        .navigationTitle("EXCLUIR MINHA CONTA")
        .navigationBarTitleDisplayMode(.inline)
        .alert("Solicitar exclusão", isPresented: $fallback) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Envie um email para suporte@fitgen.com com o assunto “Exclusão de Conta”, usando o email cadastrado.")
        }
    }

    private func request() {
        var components = URLComponents()
        components.scheme = "mailto"
        components.path = "suporte@fitgen.com"
        components.queryItems = [
            URLQueryItem(name: "subject", value: "Exclusão de Conta"),
            URLQueryItem(name: "body", value: "Solicito a exclusão da minha conta FitGen e dos dados associados.\n\nEmail da conta: \(store.profile.value?.email ?? "")"),
        ]
        guard let url = components.url else { fallback = true; return }
        openURL(url) { accepted in if !accepted { fallback = true } }
    }
}
