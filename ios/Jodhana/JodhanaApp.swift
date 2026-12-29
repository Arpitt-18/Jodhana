import SwiftUI
import WebKit

@main
struct JodhanaApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
        }
    }
}

/// जोधाणा बाज़ार - iOS app.
///
/// Two ways to play, kept apart on the first screen:
///   1. ऑनलाइन  - the game from the internet (Firebase)
///   2. ऑफ़लाइन  - over the local WiFi. One phone hosts (this app runs the
///                 server), the rest join by typing its address.
struct RootView: View {
    private enum Screen {
        case menu
        case offline
        case web(URL)
    }

    @State private var screen: Screen = .menu
    @State private var server: LanServer?

    private let online = URL(string: "https://jodhana.aankhen.in/")!

    var body: some View {
        switch screen {
        case .menu:
            MenuView(
                onOnline: { screen = .web(online) },
                onOffline: { screen = .offline }
            )
        case .offline:
            OfflineView(
                onHost: hostGame,
                onJoin: { screen = .web($0) },
                onBack: { screen = .menu }
            )
        case .web(let url):
            WebScreen(url: url, onBack: { screen = .menu })
        }
    }

    /// This phone becomes the server.
    private func hostGame() {
        if server == nil {
            guard let root = Bundle.main.url(forResource: "www", withExtension: nil) else { return }
            let next = LanServer(root: root)
            next.start()
            server = next
        }
        guard let server = server else { return }
        screen = .web(URL(string: "http://127.0.0.1:\(server.port)/")!)
    }
}

// ------------------------------------------------------------------- menu

private let deepBlue = Color(red: 14.0 / 255.0, green: 49.0 / 255.0, blue: 87.0 / 255.0)
private let gold = Color(red: 255.0 / 255.0, green: 221.0 / 255.0, blue: 132.0 / 255.0)
private let buttonBlue = Color(red: 35.0 / 255.0, green: 74.0 / 255.0, blue: 121.0 / 255.0)

struct MenuView: View {
    let onOnline: () -> Void
    let onOffline: () -> Void

    var body: some View {
        VStack(spacing: 16) {
            Text("जोधाणा बाज़ार")
                .font(.system(size: 34, weight: .bold))
            Text("सस्तो खरीदो, महँगो बेचो")
                .font(.system(size: 17))
                .padding(.bottom, 20)

            MenuButton(title: "ऑनलाइन खेल", action: onOnline)
            MenuButton(title: "ऑफ़लाइन खेल (यही WiFi)", action: onOffline)

            Text("ऑनलाइन: इंटरनेट चाहिए, कोड से कहीं से भी जुड़ें.\nऑफ़लाइन: इंटरनेट नहीं चाहिए, सब एक ही WiFi पर.")
                .font(.system(size: 14))
                .multilineTextAlignment(.center)
                .padding(.top, 22)
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(deepBlue.ignoresSafeArea())
        .foregroundStyle(gold)
    }
}

struct MenuButton: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 19, weight: .semibold))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(buttonBlue)
                .cornerRadius(10)
        }
        .buttonStyle(.plain)
        .foregroundStyle(gold)
    }
}

// ---------------------------------------------------------------- offline

struct OfflineView: View {
    let onHost: () -> Void
    let onJoin: (URL) -> Void
    let onBack: () -> Void

    @State private var address = ""
    @State private var error = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("ऑफ़लाइन - यही WiFi")
                    .font(.system(size: 26, weight: .bold))

                Text("एक फ़ोन मेज़बान बनता है, बाकी उसका पता डालकर जुड़ते हैं.")
                    .font(.system(size: 15))
                    .padding(.bottom, 8)

                MenuButton(title: "मेज़बान बनो (यह फ़ोन)", action: onHost)

                Text("या मेज़बान का पता डालो")
                    .font(.system(size: 15))
                    .padding(.top, 16)

                TextField("192.168.1.5:8080", text: $address)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                    .padding(10)
                    .background(buttonBlue)
                    .cornerRadius(8)
                    .foregroundStyle(gold)

                MenuButton(title: "जुड़ो", action: join)

                if !error.isEmpty {
                    Text(error)
                        .font(.system(size: 14))
                        .foregroundStyle(.red)
                }

                MenuButton(title: "वापस", action: onBack)
                    .padding(.top, 10)
            }
            .padding(28)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(deepBlue.ignoresSafeArea())
        .foregroundStyle(gold)
    }

    private func join() {
        if let url = normaliseAddress(address) {
            error = ""
            onJoin(url)
        } else {
            error = "पता ठीक नहीं - जैसे 192.168.1.5:8080"
        }
    }

    /// "192.168.1.5", "192.168.1.5:8080" or a full http:// URL -> a URL.
    private func normaliseAddress(_ raw: String) -> URL? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        if !text.lowercased().hasPrefix("http://") && !text.lowercased().hasPrefix("https://") {
            text = "http://" + text
        }
        guard var parts = URLComponents(string: text), let host = parts.host, !host.isEmpty else {
            return nil
        }
        if parts.port == nil { parts.port = 8080 }
        parts.path = "/"
        return parts.url
    }
}

// -------------------------------------------------------------------- web

struct WebScreen: View {
    let url: URL
    let onBack: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button(action: onBack) {
                    Text("← मुख्य पृष्ठ")
                        .font(.system(size: 15, weight: .semibold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(buttonBlue)
                        .cornerRadius(99)
                }
                .buttonStyle(.plain)
                .foregroundStyle(gold)
                Spacer()
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(deepBlue)

            WebView(url: url)
        }
        .background(deepBlue.ignoresSafeArea())
    }
}

struct WebView: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 14.0 / 255.0, green: 49.0 / 255.0, blue: 87.0 / 255.0, alpha: 1)
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: url))
        return web
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}
}
