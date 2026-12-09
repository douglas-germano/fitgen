import BackgroundTasks
import SwiftUI
import UserNotifications

/// Where a tapped Otto notification should take the user.
@MainActor @Observable
final class OttoActions {
    static let shared = OttoActions()
    enum Destination { case workout, diet }
    var pending: Destination?
}

/// Notification actions ("+250 ml", "Começar treino", "Adiar 1h") and the background refresh that keeps
/// Otto's plan current when the app isn't opened.
final class OttoAppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    static let refreshTaskId = "com.douglas.fitgen.otto.refresh"

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.setNotificationCategories(Self.categories)
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.refreshTaskId, using: nil) { task in
            guard let task = task as? BGAppRefreshTask else { return }
            Self.scheduleBackgroundRefresh()
            let work = Task { @MainActor in
                await OttoNotificationScheduler.refreshNow()
                task.setTaskCompleted(success: true)
            }
            task.expirationHandler = { work.cancel() }
        }
        Self.scheduleBackgroundRefresh()
        return true
    }

    /// Asks iOS to wake the app in about 3 hours to recompute the day's notifications.
    static func scheduleBackgroundRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: refreshTaskId)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 3 * 3600)
        try? BGTaskScheduler.shared.submit(request)
    }

    static let categories: Set<UNNotificationCategory> = [
        UNNotificationCategory(identifier: "WATER", actions: [
            UNNotificationAction(identifier: "WATER_250", title: "+250 ml", options: []),
            UNNotificationAction(identifier: "WATER_500", title: "+500 ml", options: []),
        ], intentIdentifiers: []),
        UNNotificationCategory(identifier: "WORKOUT", actions: [
            UNNotificationAction(identifier: "WORKOUT_START", title: "Começar treino", options: [.foreground]),
            UNNotificationAction(identifier: "SNOOZE_1H", title: "Adiar 1h", options: []),
        ], intentIdentifiers: []),
        UNNotificationCategory(identifier: "MEAL", actions: [
            UNNotificationAction(identifier: "MEAL_LOG", title: "Registrar refeição", options: [.foreground]),
            UNNotificationAction(identifier: "SNOOZE_1H", title: "Adiar 1h", options: []),
        ], intentIdentifiers: []),
    ]

    // MARK: Remote push (APNs)

    /// iOS hands over the APNs token; the server pushes Otto's reminders to it once APNs is configured there.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        Task { await PushRegistration.register(token: token) }
    }

    /// Fails on builds without the Push Notifications capability (free Apple ID signing). Otto then keeps
    /// scheduling its reminders as local notifications, so nothing else changes.
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        #if DEBUG
        print("APNs registration failed:", error.localizedDescription)
        #endif
    }

    // Show Otto's notifications even with the app open.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification)
        async -> UNNotificationPresentationOptions { [.banner, .sound, .list] }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let content = response.notification.request.content
        let action = response.actionIdentifier
        let title = content.title, body = content.body, category = content.categoryIdentifier
        let key = content.userInfo["otto_key"] as? String ?? ""
        switch action {
        case "WATER_250", "WATER_500":
            struct Body: Encodable { let amountMl: Int }
            let ml = action == "WATER_250" ? 250 : 500
            let _: Empty? = try? await APIClient.shared.send("/hydration/log", method: "POST", json: Body(amountMl: ml))
            await OttoNotificationScheduler.refreshNow()
        case "SNOOZE_1H":
            let copy = UNMutableNotificationContent()
            copy.title = title
            copy.body = body
            copy.sound = .default
            copy.categoryIdentifier = category
            copy.userInfo = ["otto_key": key]
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 3600, repeats: false)
            try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "otto-snooze." + UUID().uuidString,
                                                       content: copy, trigger: trigger))
        case "WORKOUT_START":
            await MainActor.run { OttoActions.shared.pending = .workout }
        case "MEAL_LOG":
            await MainActor.run { OttoActions.shared.pending = .diet }
        case UNNotificationDefaultActionIdentifier:
            await MainActor.run {
                OttoActions.shared.pending = category == "WORKOUT" ? .workout : category == "MEAL" || category == "WATER" ? .diet : nil
            }
        default:
            break
        }
    }
}

/// This iPhone's APNs token on the backend (device_tokens, platform "ios_apns").
@MainActor
enum PushRegistration {
    static let platform = "ios_apns"
    private static let tokenKey = "push.apns.token"
    private static var registeredThisLaunch: String?

    /// Asks iOS for the APNs token (idempotent). Call once notifications are allowed and the user is signed in.
    static func requestToken() {
        UIApplication.shared.registerForRemoteNotifications()
    }

    static func register(token: String) async {
        guard registeredThisLaunch != token else { return }
        struct Body: Encodable { let token: String; let platform: String; let deviceName: String }
        do {
            let _: Empty = try await APIClient.shared.send("/notifications/register-device", method: "POST",
                json: Body(token: token, platform: platform, deviceName: UIDevice.current.model))
            registeredThisLaunch = token
            UserDefaults.standard.set(token, forKey: tokenKey)
            // Delivery may have switched to push: drop the local copies.
            OttoNotificationScheduler.refresh()
        } catch {
            #if DEBUG
            print("Push token registration failed:", error.localizedDescription)
            #endif
        }
    }

    /// Stops pushes to this iPhone for the account signing out. Call while the session is still valid.
    static func unregister() async {
        guard let token = UserDefaults.standard.string(forKey: tokenKey) else { return }
        struct Body: Encodable { let token: String }
        let _: Empty? = try? await APIClient.shared.send("/notifications/unregister-device", method: "POST",
                                                          json: Body(token: token))
        UserDefaults.standard.removeObject(forKey: tokenKey)
        registeredThisLaunch = nil
    }
}
