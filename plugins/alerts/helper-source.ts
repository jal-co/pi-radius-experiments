// The Mac app that shows the alerts: macOS shows a notification, and tells of a click on it, only for an app. Each line
// it reads is `{ show }` or `{ clear }`, each it writes `{ clicked }` or `{ allowed }`. It has no window and no icon in
// the Dock, and ends with what started it.

/** Its name in System Settings, Notifications. */
export const APP = "Pi Alerts";
export const EXECUTABLE = "pi-alerts";
export const BUNDLE = "dev.jalco.pi-alerts";

export const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${BUNDLE}</string>
<key>CFBundleName</key><string>${APP}</string>
<key>CFBundleExecutable</key><string>${EXECUTABLE}</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSUIElement</key><true/>
</dict></plist>
`;

export const SWIFT = `import Cocoa
import UserNotifications

let roam = "com.earendil.pi-roam"
/// Away from the keyboard this long, a chat left open isn't being looked at.
let away = 120.0

struct Alert: Decodable {
	let id: String
	let session: String
	let title: String
	let subtitle: String
	let body: String
	let looking: Bool
	let url: String?
}
struct Clear: Decodable {
	let id: String?
	let session: String?
}
struct Line: Decodable {
	let show: Alert?
	let clear: Clear?
}

func say(_ words: [String: Any]) {
	guard let data = try? JSONSerialization.data(withJSONObject: words) else { return }
	FileHandle.standardOutput.write(data + Data([10]))
}

final class App: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
	let center = UNUserNotificationCenter.current()

	func applicationDidFinishLaunching(_ note: Notification) {
		center.delegate = self
		center.requestAuthorization(options: [.alert, .sound]) { allowed, _ in say(["allowed": allowed]) }
		Thread.detachNewThread {
			while let line = readLine() {
				guard let read = try? JSONDecoder().decode(Line.self, from: Data(line.utf8)) else { continue }
				DispatchQueue.main.async { self.take(read) }
			}
			// The server ended. Started by macOS for a click on an old alert, there was none: time to take that click.
			DispatchQueue.main.asyncAfter(deadline: .now() + 3) { NSApp.terminate(nil) }
		}
	}

	func take(_ line: Line) {
		if let alert = line.show { show(alert) }
		if let clear = line.clear { remove(clear) }
	}

	func show(_ alert: Alert) {
		let input = CGEventType(rawValue: ~0)!
		let idle = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: input)
		if alert.looking && idle < away { return }
		let content = UNMutableNotificationContent()
		content.title = alert.title
		content.subtitle = alert.subtitle
		content.body = alert.body
		content.sound = .default
		content.threadIdentifier = alert.session
		content.userInfo = ["session": alert.session, "url": alert.url ?? ""]
		center.add(UNNotificationRequest(identifier: alert.id, content: content, trigger: nil))
	}

	func remove(_ clear: Clear) {
		if let id = clear.id { center.removeDeliveredNotifications(withIdentifiers: [id]) }
		guard let session = clear.session else { return }
		center.getDeliveredNotifications { shown in
			let old = shown.filter { $0.request.content.threadIdentifier == session }.map { $0.request.identifier }
			self.center.removeDeliveredNotifications(withIdentifiers: old)
		}
	}

	func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent note: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
		done([.banner, .list, .sound])
	}

	func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
		let info = response.notification.request.content.userInfo
		if let session = info["session"] as? String { say(["clicked": session]) }
		if let page = info["url"] as? String, let url = URL(string: page), url.scheme == "https" {
			NSWorkspace.shared.open(url)
		} else if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: roam) {
			NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
		}
		done()
	}
}

signal(SIGPIPE, SIG_IGN)
let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
`;
