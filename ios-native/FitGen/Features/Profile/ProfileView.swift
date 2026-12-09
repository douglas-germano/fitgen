import PhotosUI
import SwiftUI
import UIKit

/// Opened from the avatar on Resumo, like the Apple Fitness account sheet.
struct ProfileView: View {
    @Environment(AppStore.self) private var store
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL

    @State private var editingName = false
    @State private var name = ""
    @State private var confirmSignOut = false

    @State private var photoOptions = false
    @State private var showLibrary = false
    @State private var showCamera = false
    @State private var pickedItem: PhotosPickerItem?
    @State private var uploading = false
    @State private var photoError: String?
    @State private var supportFallback = false

    @State private var showPassword = false

    private static let supportEmail = "suporte@fitgen.com"

    var body: some View {
        NavigationStack {
            List {
                if let profile = store.profile.value {
                    header(profile)
                    healthSection
                    accountSection(profile)
                    activitySection
                    otherSection
                    signOutSection
                } else if let error = store.profile.error {
                    Text(error).listRowBackground(Theme.card)
                } else {
                    ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear)
                }
            }
            .cinematicList()
            .screen()
            .sheetTitle("CONTA")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("OK") { dismiss() }.bold() } }
            .alert("Alterar nome", isPresented: $editingName) {
                TextField("Nome", text: $name)
                Button("Cancelar", role: .cancel) {}
                Button("Salvar") { Task { try? await store.updateName(name.trimmingCharacters(in: .whitespaces)) } }
            }
            .alert("Erro ao atualizar foto", isPresented: Binding(get: { photoError != nil }, set: { if !$0 { photoError = nil } })) {
                Button("OK", role: .cancel) {}
            } message: { Text(photoError ?? "") }
            .alert("Contato", isPresented: $supportFallback) {
                Button("OK", role: .cancel) {}
            } message: { Text("Envie sua mensagem para \(Self.supportEmail).") }
            .confirmationDialog("Foto de perfil", isPresented: $photoOptions, titleVisibility: .visible) {
                if CameraPicker.isAvailable { Button("Tirar foto") { showCamera = true } }
                Button("Escolher da galeria") { showLibrary = true }
            }
            .photosPicker(isPresented: $showLibrary, selection: $pickedItem, matching: .images)
            .fullScreenCover(isPresented: $showCamera) {
                CameraPicker { data in
                    showCamera = false
                    if let data { Task { await upload(data) } }
                }
                .ignoresSafeArea()
            }
            .onChange(of: pickedItem) { _, item in
                guard let item else { return }
                pickedItem = nil
                Task {
                    guard let raw = try? await item.loadTransferable(type: Data.self),
                          let image = UIImage(data: raw), let jpeg = CameraPicker.Coordinator.resized(image) else {
                        photoError = "Não foi possível ler a imagem escolhida."
                        return
                    }
                    await upload(jpeg)
                }
            }
            .sheet(isPresented: $showPassword) { PasswordView() }
            .confirmationDialog("Sair da conta?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                Button("Sair", role: .destructive) {
                    dismiss()
                    Task { await session.signOut() }
                }
            }
        }
    }

    // MARK: Sections

    @ViewBuilder private func header(_ profile: Profile) -> some View {
        Section {
            VStack(spacing: Theme.Space.three) {
                Button { photoOptions = true } label: {
                    Avatar(name: profile.name, url: profile.profilePicture, size: 92)
                        .overlay(Circle().strokeBorder(Theme.accent, lineWidth: 2).padding(-4))
                        .overlay {
                            if uploading {
                                Circle().fill(.black.opacity(0.55))
                                ProgressView().tint(.white)
                            }
                        }
                        .overlay(alignment: .bottomTrailing) {
                            Image(systemName: "camera.fill").font(.system(size: 11)).foregroundStyle(Theme.onAccent)
                                .frame(width: 28, height: 28).background(Theme.accent, in: Circle())
                                .overlay(Circle().stroke(Theme.bg, lineWidth: 3))
                        }
                }
                .buttonStyle(.plain)
                .disabled(uploading)
                .accessibilityLabel("Alterar foto")

                VStack(spacing: 4) {
                    Text(profile.name.uppercased()).font(.oswald(26, .bold, relativeTo: .title)).foregroundStyle(Theme.ink)
                        .multilineTextAlignment(.center)
                    Text(profile.email).font(.inter(13)).foregroundStyle(Theme.inkMuted)
                }
                HStack(spacing: 8) {
                    if let level = profile.level { CTag(text: "Nível \(level)", accent: true) }
                    CTag(text: profile.premium ? "Premium" : "Gratuito")
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, Theme.Space.two)
            .listRowBackground(Color.clear)
        }
        Section {
            Button { name = profile.name; editingName = true } label: { rowLabel("Alterar nome", "person") }
            NavigationLink { ProfileEditView() } label: { rowLabel("Objetivos e dados físicos", "target") }
        }
        .listRowBackground(Theme.card)
    }

    private var healthSection: some View {
        Section {
            Button {
                Task { await store.health.connect() }
            } label: {
                HStack {
                    rowLabel("App Saúde", "heart")
                    Spacer()
                    Text(store.health.connected ? "Conectado" : "Conectar")
                        .foregroundStyle(store.health.connected ? Theme.accent : Theme.secondary)
                }
            }
            .disabled(!store.health.available)
        }
        .listRowBackground(Theme.card)
    }

    private func accountSection(_ profile: Profile) -> some View {
        Section(header: sectionTitle("Conta e preferências")) {
            LabeledContent { Text(profile.email).foregroundStyle(Theme.inkMuted).lineLimit(1) } label: { rowLabel("Email", "envelope") }
            Button { showPassword = true } label: { HStack { rowLabel("Senha", "key"); Spacer(); chevron } }
            NavigationLink { NotificationsView() } label: { rowLabel("Notificações", "bell") }
            NavigationLink { SubscriptionView() } label: {
                HStack { rowLabel("Assinatura", "checkmark.seal"); Spacer(); Text(profile.premium ? "Premium" : "Gratuito").foregroundStyle(Theme.inkMuted) }
            }
            NavigationLink { ReferralsView() } label: { rowLabel("Indique e ganhe", "person.2") }
        }
        .listRowBackground(Theme.card)
    }

    private var activitySection: some View {
        Section(header: sectionTitle("Atividades")) {
            NavigationLink { AchievementsView() } label: { rowLabel("Minhas conquistas", "trophy") }
            NavigationLink { HistoryView() } label: { rowLabel("Minhas atividades", "figure.strengthtraining.traditional") }
            NavigationLink { OutdoorHistoryView() } label: { rowLabel("Atividades ao ar livre", "figure.run") }
        }
        .listRowBackground(Theme.card)
    }

    private var otherSection: some View {
        Section(header: sectionTitle("Outros")) {
            NavigationLink { OnboardingChatView() } label: { rowLabel("Configuração inicial", "bubble.left.and.bubble.right") }
            Link(destination: URL(string: "https://fitgen.pro/privacidade")!) {
                HStack { rowLabel("Política de privacidade", "hand.raised"); Spacer(); chevron }
            }
            Button { contactSupport() } label: { HStack { rowLabel("Ajuda", "questionmark.circle"); Spacer(); chevron } }
            NavigationLink { DeleteAccountView() } label: { rowLabel("Excluir minha conta", "trash") }
        }
        .listRowBackground(Theme.card)
    }

    private var signOutSection: some View {
        Section {
            Button("Sair da conta", role: .destructive) { confirmSignOut = true }
                .font(.inter(15, .semibold))
                .frame(maxWidth: .infinity)
        } footer: {
            let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—"
            let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String
            Text("FitGen \(version)\(build.map { " (\($0))" } ?? "")")
                .frame(maxWidth: .infinity)
        }
        .listRowBackground(Theme.card)
    }

    // MARK: Helpers

    private func sectionTitle(_ text: String) -> some View {
        Text(text.uppercased()).font(.inter(11, .semibold)).tracking(1.5).foregroundStyle(Theme.inkMuted)
    }

    private var chevron: some View {
        Image(systemName: "chevron.right").font(.inter(12, .semibold, relativeTo: .footnote)).foregroundStyle(Theme.inkMuted)
    }

    private func rowLabel(_ title: String, _ icon: String) -> some View {
        Label { Text(title).font(.inter(15, .medium)).foregroundStyle(Theme.ink) } icon: { Image(systemName: icon).foregroundStyle(Theme.accent) }
    }

    private func contactSupport() {
        guard let url = URL(string: "mailto:\(Self.supportEmail)") else { return }
        openURL(url) { accepted in if !accepted { supportFallback = true } }
    }

    /// POST /profile/image, multipart field "file" (same as the Expo app).
    private func upload(_ jpeg: Data) async {
        uploading = true
        defer { uploading = false }
        do {
            let _: Empty = try await APIClient.shared.upload("/profile/image", fields: [:],
                files: [(name: "file", filename: "profile.jpg", data: jpeg, mime: "image/jpeg")])
            await store.loadProfile()
        } catch {
            photoError = error.localizedDescription
        }
    }
}
