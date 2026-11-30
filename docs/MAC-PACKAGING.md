# Ryan HQ on Mac: packaging assessment

Researched 30 November 2026 (Singapore). Research only: no desktop package, signing certificate, installer, login item or system permission was created or changed.

## Recommendation

For Ryan's laptop today, use Safari's **File → Add to Dock** on `https://www.ryancagents.app/`. On macOS Sonoma 14 or later this creates an app in the user's Applications folder, available from the Dock and Spotlight, without building an installer. It uses a separate website-data store, so browser-local pins and dock preferences may need configuring there separately. The existing HQ unlock screen still applies. [Apple's web-app instructions](https://support.apple.com/en-us/104996)

For a future public download, first prototype a small desktop shell, then distribute a signed and notarized **Pangea.app in a .dmg**. Reserve **.pkg** for a release that needs a managed installation of the companion bridge or other components. A PKG is an installation format, not an app runtime. Tauri documents the usual DMG flow: open the disk image and drag the app into Applications. [Tauri DMG distribution](https://v2.tauri.app/distribute/dmg/)

Read-only check of this laptop: macOS 14.8.7 on Apple Silicon; Xcode Command Line Tools, Node, `pkgbuild` and `productbuild` are present. Rust/Cargo were not found on the current shell PATH. Apple Developer membership and signing identities were not inspected. The operating system meets Apple's Add to Dock minimum.

## What the current repository actually needs

HQ currently consists of a Next.js web client, authenticated Vercel API routes/private storage, and a local Mac bridge. The bridge uses the installed Codex CLI, configured existing chats and local session files. Its existing LaunchAgent starts at login; live execution needs the Mac awake, online and signed into Codex. Proposal Studio also has a separately installed local server and a narrowly scoped launcher.

A desktop window can reuse the hosted HQ, but it does not remove Vercel usage, create offline agent execution, install Codex, or migrate the Studio. The current installer is developer-oriented: it copies runtime files and uses the current Node executable and local configuration. A public installer needs a portable runtime and explicit setup instead of Ryan-specific paths or credentials.

Two implementation options need a small compatibility test before choosing:

| Option | Fit | Work to verify |
| --- | --- | --- |
| Tauri shell | Candidate for a lightweight Mac companion | WebKit rendering, BotID/unlock, external and `codex://` links, loopback Studio access, dictation, helper lifecycle |
| Electron shell | Candidate if Chromium behavior is important | Same tests, plus runtime updates, memory footprint and strict separation between hosted content and native privileges |

The current app cannot simply be statically exported into Tauri unchanged: its `/api/*` routes run on a server. Tauri's Next.js recipe uses a static frontend; we would either keep the existing hosted service or deliberately separate frontend and backend. That recipe describes an older Next.js version, so it is architectural guidance, not a drop-in configuration for this repository. [Tauri Next.js guide](https://v2.tauri.app/start/frontend/nextjs/)

## Required before a downloadable release

1. **Build identity and targets.** App name, bundle ID, icons, version, minimum macOS, Apple Silicon build, and a decision on Intel support. Tauri's build toolchain needs Rust and Xcode or Xcode Command Line Tools for desktop development. [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
2. **Signing and distribution.** For normal outside-App-Store distribution, obtain Developer ID signing, enable the required hardened-runtime settings, notarize with Apple and staple the ticket. Sign any bundled helper too; a signed installer requires the appropriate installer certificate. Test the downloaded artifact on a clean Mac. Apple Developer Program membership is currently US$99 per year, with regional pricing. [Apple distribution guidance](https://developer.apple.com/developer-id/), [membership pricing](https://developer.apple.com/help/account/membership/program-enrollment)
3. **Bridge onboarding.** Discover/install a supported runtime, let the user choose existing Codex chats, verify Codex availability, configure startup explicitly, and provide stop/uninstall behavior. Keep credentials out of downloadable assets and source; preserve the current two-key sign-in rather than claiming OTP or 2FA. No arbitrary shell execution from remote content.
4. **Permissions and external links.** Ask for microphone access only after a user action. A native microphone implementation needs its usage-description key; Apple Speech also needs its own usage explanation and authorization. Test dictation in the actual packaged webview—browser API detection is not proof it works there. Open ordinary external links safely in the default browser and allow only intended native actions. [Apple microphone requirements](https://developer.apple.com/documentation/BundleResources/Information-Property-List/NSMicrophoneUsageDescription), [Apple Speech authorization](https://developer.apple.com/documentation/speech/asking-permission-to-use-speech-recognition)
5. **Updates and recovery.** A signed update channel (or a clear manual update flow), preserved settings/history, one bridge instance, crash logs without secrets, and tests covering relaunch, reboot, sleep/wake, offline operation, logout and uninstall. Hosted content must not inherit Node or unrestricted native access. [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security/)

The first desktop proof should use the existing HQ sign-in and a read-only bridge health check. Only after unlock, voice, links, restart behavior and runtime boundaries pass should we build a downloadable artifact. No package is being produced as part of this assessment.
