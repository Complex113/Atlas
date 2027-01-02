//
//  tabbar.swift
//  Atlas - native iOS tab bar, two switchable variants for preview.
//
//  Variant A (default): SwiftUI TabView with Tab(_:systemImage:value:) (iOS 18+).
//  Built with the Xcode 26 SDK on iOS 26 the system renders its own Liquid Glass
//  tab bar; we supply only titles, SF Symbols, tint, badge and selection.
//  Variant B (launch argument -AtlasTabBarCustom): a custom bar whose plate is
//  SwiftUI's glassEffect(.regular, in: Capsule()) on iOS 26, falling back to
//  .ultraThinMaterial before that. No hand-drawn material on top of the glass.
//
//  Pure SwiftUI: no Capacitor, no web view, no app state. The shell
//  (tabbar-shell.swift) hosts this over the web view in a passthrough container
//  and the page drives the model over the bridge. Screens stay in the web view;
//  the TabView variant's per-tab content is Color.clear.
//

import SwiftUI

// MARK: - Item

struct AtlasTabBarItem: Identifiable, Equatable {
    let id: String          // "train" | "cardio" | "coach" | "tools" | "settings"
    let title: String
    let systemImage: String // SF Symbol name
    var visible: Bool = true
    var active: Bool = false
    var unread: Bool = false
    var unreadCount: Int = 0

    /// Badge for the system tab bar: the count when the page sends one, a dot
    /// for a bare unread flag, nothing otherwise.
    var badgeText: Text? {
        if unreadCount > 0 { return Text("\(unreadCount)") }
        if unread { return Text("•") }
        return nil
    }
}

extension AtlasTabBarItem {
    /// The five tabs in the order the web bar draws them. "coach" is the Atlas tab,
    /// which opens the coach drawer rather than a screen of its own.
    static let standard: [AtlasTabBarItem] = [
        AtlasTabBarItem(id: "train", title: "Train", systemImage: "dumbbell.fill"),
        AtlasTabBarItem(id: "cardio", title: "Cardio", systemImage: "figure.run"),
        AtlasTabBarItem(id: "coach", title: "Atlas", systemImage: "sparkles"),
        AtlasTabBarItem(id: "tools", title: "Tools", systemImage: "wrench.and.screwdriver.fill"),
        AtlasTabBarItem(id: "settings", title: "Settings", systemImage: "gearshape.fill")
    ]
}

// MARK: - Variant

enum AtlasTabBarVariant {
    /// SwiftUI TabView; the system owns the bar's material and geometry.
    case nativeTabView
    /// Custom bar; the plate is glassEffect on iOS 26, ultraThinMaterial before.
    case customGlass
}

// MARK: - Model

final class AtlasTabBarModel: ObservableObject {
    @Published var items: [AtlasTabBarItem] = AtlasTabBarItem.standard
    /// True until the page says otherwise, and whenever the page is showing something of
    /// its own over the bottom of the screen (onboarding, a modal, the coach drawer).
    @Published var hidden: Bool = true
    @Published var accent: Color = AtlasTabBarModel.defaultAccent
    /// Home-indicator inset, pushed in from UIKit so the custom bar sits in the
    /// same place the web bar did. The system TabView bar positions itself.
    @Published var safeBottom: CGFloat = 34

    /// Read once at install (see tabbar-shell.swift); switching needs a relaunch.
    let variant: AtlasTabBarVariant

    init(variant: AtlasTabBarVariant = .nativeTabView) {
        self.variant = variant
    }

    static let defaultAccent = Color(.sRGB, red: 52.0 / 255.0, green: 211.0 / 255.0, blue: 153.0 / 255.0, opacity: 1)

    var visibleItems: [AtlasTabBarItem] { items.filter { $0.visible } }

    /// The page's active tab, or nil when the page marks none active.
    var activeID: String? { visibleItems.first(where: { $0.active })?.id }

    /// The page's "--accent-rgb" is "r,g,b" (52,211,153 by default; the themes change it).
    func applyAccent(_ raw: String) {
        let parts = raw.split(separator: ",")
        guard parts.count == 3,
              let r = Double(parts[0]), let g = Double(parts[1]), let b = Double(parts[2]) else { return }
        let next = Color(.sRGB, red: r / 255.0, green: g / 255.0, blue: b / 255.0, opacity: 1)
        if next != accent { accent = next }
    }
}

// MARK: - Root

struct AtlasTabBarRootView: View {
    @ObservedObject var model: AtlasTabBarModel
    var onSelect: (String) -> Void

    var body: some View {
        switch model.variant {
        case .customGlass:
            AtlasTabBarView(model: model, onSelect: onSelect)
        case .nativeTabView:
            if #available(iOS 18.0, *) {
                AtlasNativeTabView(model: model, onSelect: onSelect)
            } else {
                // Tab(_:systemImage:value:) needs iOS 18; older systems get the
                // custom bar (ultraThinMaterial there, since glassEffect is iOS 26).
                AtlasTabBarView(model: model, onSelect: onSelect)
            }
        }
    }
}

// MARK: - Variant A: native TabView (iOS 18+; system Liquid Glass bar on iOS 26)

@available(iOS 18.0, *)
struct AtlasNativeTabView: View {
    @ObservedObject var model: AtlasTabBarModel
    var onSelect: (String) -> Void

    /// Selection is the page's state, not ours. The getter reports the page's
    /// active tab; the setter forwards a genuine user tap to the page (which
    /// clicks its own button) and ignores echoes of page-driven changes, so
    /// the two sides cannot chase each other. "coach" opens a drawer: the page
    /// marks it active and hides the bar while the drawer is open, then marks
    /// the underlying screen active again on close, so selection resyncs from
    /// page state instead of sticking on coach.
    private var selection: Binding<String?> {
        Binding(
            get: { model.activeID },
            set: { newValue in
                guard let newValue, newValue != model.activeID else { return }
                onSelect(newValue)
            }
        )
    }

    var body: some View {
        TabView(selection: selection) {
            ForEach(model.visibleItems) { item in
                // Label form of Tab(_:systemImage:value:), so the title can be
                // the page-supplied String rather than a localized key literal.
                Tab(value: item.id) {
                    // Screens live in the single web view under this overlay.
                    Color.clear.ignoresSafeArea()
                } label: {
                    Label(item.title, systemImage: item.systemImage)
                }
                .badge(item.badgeText)
            }
        }
        .tint(model.accent)
        .toolbar(model.hidden ? .hidden : .visible, for: .tabBar)
        .atlasTabBarMinimizeNever()
        .allowsHitTesting(!model.hidden)
        .accessibilityHidden(model.hidden)
    }
}

private extension View {
    /// iOS 26 can shrink the tab bar on scroll; the page owns scrolling inside
    /// the web view, so keep the bar at full size. No-op before iOS 26.
    @ViewBuilder
    func atlasTabBarMinimizeNever() -> some View {
        if #available(iOS 26.0, *) {
            self.tabBarMinimizeBehavior(.never)
        } else {
            self
        }
    }
}

// MARK: - Variant B: custom bar, system glass plate only

struct AtlasTabBarView: View {
    @ObservedObject var model: AtlasTabBarModel
    var onSelect: (String) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var chipNamespace

    private var motion: Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .spring(response: 0.34, dampingFraction: 0.82)
    }

    var body: some View {
        GeometryReader { proxy in
            let compact = proxy.size.width <= 360
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                bar(compact: compact)
                    .frame(maxWidth: 516)
                    .padding(.horizontal, compact ? 16 : 20)
                    .padding(.bottom, max(model.safeBottom, 10) + 4)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .ignoresSafeArea()
        .opacity(model.hidden ? 0 : 1)
        .offset(y: model.hidden ? 12 : 0)
        .allowsHitTesting(!model.hidden)
        .accessibilityHidden(model.hidden)
        .animation(motion, value: model.hidden)
    }

    private func bar(compact: Bool) -> some View {
        // No GlassEffectContainer here: it treats everything inside it as glass
        // material, which blurred the icons and labels along with the plate.
        // The plate alone carries glass; content draws normally on top.
        HStack(spacing: 0) {
            ForEach(model.visibleItems) { item in
                Button {
                    onSelect(item.id)
                } label: {
                    label(item, compact: compact)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .contentShape(Rectangle())
                }
                .buttonStyle(AtlasTabBarPressStyle())
                .accessibilityLabel(item.unread ? "\(item.title), something new" : item.title)
                .accessibilityAddTraits(item.active ? [.isSelected] : [])
            }
        }
        .frame(height: compact ? 60 : 64)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 4)
        .background { plate }
        .animation(motion, value: model.activeID)
    }

    /// The plate is the system's glass and nothing else: no fill under it, no
    /// gradient, no rim stroke, no shadow stacking.
    @ViewBuilder
    private var plate: some View {
        if #available(iOS 26.0, *) {
            Color.clear.glassEffect(.regular, in: Capsule())
        } else {
            Capsule().fill(.ultraThinMaterial)
        }
    }

    private func label(_ item: AtlasTabBarItem, compact: Bool) -> some View {
        VStack(spacing: 4) {
            ZStack(alignment: .topTrailing) {
                Image(systemName: item.systemImage)
                    .font(.system(size: compact ? 18 : 20, weight: .semibold))
                    .frame(height: 24)
                if item.unread {
                    Group {
                        if item.unreadCount > 0 {
                            Text("\(item.unreadCount)")
                                .font(.system(size: 10, weight: .bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 5)
                                .frame(minWidth: 17, minHeight: 17)
                                .background(Capsule().fill(model.accent))
                        } else {
                            Circle()
                                .fill(model.accent)
                                .frame(width: 8, height: 8)
                        }
                    }
                    .offset(x: 8, y: -4)
                }
            }
            Text(item.title)
                .font(.system(size: compact ? 9 : 10, weight: .semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .foregroundStyle(item.active ? model.accent : Color.white.opacity(0.85))
        .padding(.vertical, 6)
        .padding(.horizontal, 10)
        .background {
            // Selected state is a plain translucent accent capsule, not glass:
            // one glass surface (the plate) is enough.
            if item.active {
                Capsule()
                    .fill(model.accent.opacity(0.22))
                    .matchedGeometryEffect(id: "atlasTabChip", in: chipNamespace)
            }
        }
    }
}

// MARK: - Press

struct AtlasTabBarPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.92 : 1)
            .animation(.easeOut(duration: 0.14), value: configuration.isPressed)
    }
}
