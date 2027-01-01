//
//  AtlasTabBar.swift
//  Atlas - the native iOS bottom bar (iOS 26 liquid glass)
//
//  Pure SwiftUI: no Capacitor, no web view, no app state. It is compiled by the app
//  shell (AtlasTabBarShell.swift) and, unchanged, by the standalone sample project.
//
//  Geometry is the web bar's, so nothing behind it moves when it takes over:
//    12pt side inset (8pt at 360pt wide and under), 64pt tall (60pt compact)
//    4pt inner padding, pill radius, max width 516, centred
//    bottom edge = max(safeAreaBottom, 10) + 4
//    11pt bold labels (9pt compact), 22pt icons from the set-05 asset catalog
//

import SwiftUI

// MARK: - Item

struct AtlasTabBarItem: Identifiable, Equatable {
    let id: String          // "train" | "cardio" | "coach" | "tools" | "settings"
    let title: String
    let icon: String        // asset catalog name, template rendered
    var visible: Bool = true
    var active: Bool = false
    var unread: Bool = false
    var unreadCount: Int = 0
}

extension AtlasTabBarItem {
    /// The five tabs in the order the web bar draws them. "coach" is the Atlas tab,
    /// which opens the coach drawer rather than a tab of its own.
    static let standard: [AtlasTabBarItem] = [
        AtlasTabBarItem(id: "train", title: "Train", icon: "TabTrain"),
        AtlasTabBarItem(id: "cardio", title: "Cardio", icon: "TabCardio"),
        AtlasTabBarItem(id: "coach", title: "Atlas", icon: "TabAtlas"),
        AtlasTabBarItem(id: "tools", title: "Tools", icon: "TabTools"),
        AtlasTabBarItem(id: "settings", title: "Settings", icon: "TabSettings")
    ]
}

// MARK: - Model

final class AtlasTabBarModel: ObservableObject {
    @Published var items: [AtlasTabBarItem] = AtlasTabBarItem.standard
    /// True until the page says otherwise, and whenever the page is showing something of
    /// its own over the bottom of the screen (onboarding, a modal, the coach drawer).
    @Published var hidden: Bool = true
    @Published var accent: Color = AtlasTabBarModel.defaultAccent
    /// Home-indicator inset, pushed in from UIKit so the bar lands where the web bar did.
    @Published var safeBottom: CGFloat = 34

    static let defaultAccent = Color(.sRGB, red: 52.0 / 255.0, green: 211.0 / 255.0, blue: 153.0 / 255.0, opacity: 1)

    var visibleItems: [AtlasTabBarItem] { items.filter { $0.visible } }

    /// The page's "--accent-rgb" is "r,g,b" (52,211,153 by default; the themes change it).
    func applyAccent(_ raw: String) {
        let parts = raw.split(separator: ",")
        guard parts.count == 3,
              let r = Double(parts[0]), let g = Double(parts[1]), let b = Double(parts[2]) else { return }
        accent = Color(.sRGB, red: r / 255.0, green: g / 255.0, blue: b / 255.0, opacity: 1)
    }
}

// MARK: - View

struct AtlasTabBarView: View {
    @ObservedObject var model: AtlasTabBarModel
    var onSelect: (String) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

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
                    .padding(.horizontal, compact ? 8 : 12)
                    .padding(.bottom, max(model.safeBottom, 10) + 4)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .ignoresSafeArea()
        .opacity(model.hidden ? 0 : 1)
        .offset(y: model.hidden ? 12 : 0)
        .allowsHitTesting(!model.hidden)
        .animation(motion, value: model.hidden)
    }

    // MARK: Bar

    @ViewBuilder
    private func bar(compact: Bool) -> some View {
        // One glass container for the plate and the chip. On iOS 26 the two shapes then share a
        // single material, so the chip reads as glass sliding inside glass rather than two blur
        // layers stacked on each other; below 26 the container does not exist and the same content
        // draws with its material fallbacks.
        if #available(iOS 26.0, *) {
            GlassEffectContainer(spacing: 8) {
                barContent(compact: compact)
            }
        } else {
            barContent(compact: compact)
        }
    }

    private func barContent(compact: Bool) -> some View {
        let items = model.visibleItems
        let count = max(items.count, 1)
        let height: CGFloat = compact ? 60 : 64
        let activeIndex = items.firstIndex(where: { $0.active })

        return ZStack(alignment: .topLeading) {
            plate(height: height)

            if let activeIndex {
                GeometryReader { geo in
                    let slot = (geo.size.width - 8) / CGFloat(count)
                    chip()
                        .frame(width: slot, height: height - 8)
                        .offset(x: 4 + CGFloat(activeIndex) * slot, y: 4)
                        .animation(motion, value: activeIndex)
                        .animation(motion, value: count)
                }
                .allowsHitTesting(false)
            }

            HStack(spacing: 0) {
                ForEach(items) { item in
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
        }
        .frame(height: height)
        .frame(maxWidth: .infinity)
    }

    // MARK: Surfaces

    @ViewBuilder
    private func plate(height: CGFloat) -> some View {
        // WhatsApp's bar is glass you can see through: a light veil, not a slab, so the page behind
        // stays visible and blurred, with a sheen across the top where the material catches light.
        ZStack {
            Capsule(style: .continuous)
                .fill(Color(red: 0.10, green: 0.12, blue: 0.16).opacity(0.28))
            if #available(iOS 26.0, *) {
                Capsule(style: .continuous)
                    .fill(Color.white.opacity(0.02))
                    .glassEffect(.regular, in: .capsule)
            } else {
                Capsule(style: .continuous).fill(.ultraThinMaterial)
            }
            Capsule(style: .continuous)
                .fill(
                    LinearGradient(
                        stops: [
                            .init(color: Color.white.opacity(0.22), location: 0.0),
                            .init(color: Color.white.opacity(0.05), location: 0.42),
                            .init(color: Color.white.opacity(0.0), location: 1.0)
                        ],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )
                .allowsHitTesting(false)
        }
        .frame(height: height)
        .overlay(
            Capsule(style: .continuous)
                .strokeBorder(
                    LinearGradient(
                        stops: [
                            .init(color: Color.white.opacity(0.78), location: 0.0),
                            .init(color: Color.white.opacity(0.18), location: 0.5),
                            .init(color: Color.white.opacity(0.34), location: 1.0)
                        ],
                        startPoint: .top,
                        endPoint: .bottom
                    ),
                    lineWidth: 1
                )
        )
        .shadow(color: Color.black.opacity(0.35), radius: 16, x: 0, y: 8)
    }

    @ViewBuilder
    private func chip() -> some View {
        // The selected item is a filled soft panel, clearly lighter than the bar, with a subtle
        // edge and its own material, so it reads as a second piece of glass rather than a ring.
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        ZStack {
            shape.fill(Color.white.opacity(0.17))
            if #available(iOS 26.0, *) {
                shape
                    .fill(Color.white.opacity(0.04))
                    .glassEffect(.regular.interactive(), in: shape)
            } else {
                shape.fill(.ultraThinMaterial)
            }
            shape
                .fill(
                    LinearGradient(colors: [Color.white.opacity(0.10), Color.white.opacity(0.0)],
                                   startPoint: .top, endPoint: .bottom)
                )
                .allowsHitTesting(false)
        }
        .overlay(shape.strokeBorder(Color.white.opacity(0.30), lineWidth: 1))
        .shadow(color: Color.black.opacity(0.28), radius: 7, x: 0, y: 2)
    }

    // MARK: Item

    private func label(_ item: AtlasTabBarItem, compact: Bool) -> some View {
        VStack(spacing: 3) {
            ZStack(alignment: .topTrailing) {
                Image(item.icon)
                    .renderingMode(.template)
                    .resizable()
                    .interpolation(.high)
                    .scaledToFit()
                    .frame(width: 22, height: 22)
                if item.unread {
                    // WhatsApp's badge: a filled accent disc with the count. The page reports only
                    // an unread flag today, so it falls back to a plain disc until it sends a count.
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
                    .offset(x: 6, y: -4)
                }
            }
            Text(item.title)
                .font(.system(size: compact ? 9 : 11, weight: .bold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .foregroundStyle(item.active ? model.accent : Color.white.opacity(0.90))
        .padding(.vertical, 4)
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
