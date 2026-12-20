import WidgetKit
import SwiftUI
import ActivityKit

private let validWidgetIcons: Set<String> = [
    "AtlasCrystal", "AtlasEmerald", "AtlasCobalt", "AtlasAmethyst", "AtlasTitanium", "AtlasCrimson"
]

private func atlasAccentColor(hex: String) -> Color {
    var cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines)
    if cleaned.hasPrefix("#") { cleaned.removeFirst() }
    guard cleaned.count == 6, let rgb = UInt64(cleaned, radix: 16) else {
        return Color(red: 110.0 / 255.0, green: 231.0 / 255.0, blue: 183.0 / 255.0)
    }
    let r = Double((rgb >> 16) & 0xFF) / 255.0
    let g = Double((rgb >> 8) & 0xFF) / 255.0
    let b = Double(rgb & 0xFF) / 255.0
    return Color(red: r, green: g, blue: b)
}

private func resolveWidgetAssetName(iconId: String) -> String {
    let trimmed = iconId.trimmingCharacters(in: .whitespacesAndNewlines)
    return validWidgetIcons.contains(trimmed) ? trimmed : "atlas-icon"
}

private func atlasLogo(size: CGFloat, iconId: String, accent: Color) -> some View {
    let assetName = resolveWidgetAssetName(iconId: iconId)
    return Group {
        if let ui = UIImage(named: assetName) ?? UIImage(named: "atlas-icon") {
            Image(uiImage: ui)
                .resizable()
                .scaledToFill()
        } else {
            Image(systemName: "figure.strengthtraining.traditional")
                .resizable()
                .scaledToFit()
                .foregroundStyle(accent)
        }
    }
    .frame(width: size, height: size)
    .clipShape(RoundedRectangle(cornerRadius: size * 0.24, style: .continuous))
    .overlay(
        RoundedRectangle(cornerRadius: size * 0.24, style: .continuous)
            .stroke(accent.opacity(0.45), lineWidth: 0.65)
    )
}

@available(iOS 16.1, *)
struct RestTimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestAttributes.self) { context in
            let accent = atlasAccentColor(hex: context.state.accentHex)
            HStack(spacing: 12) {
                atlasLogo(size: 44, iconId: context.state.iconId, accent: accent)
                VStack(alignment: .leading, spacing: 3) {
                    Text(context.state.exercise)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    HStack(spacing: 6) {
                        Text(context.state.workout)
                            .font(.caption2)
                            .foregroundStyle(accent.opacity(0.92))
                        Text("•")
                            .font(.caption2)
                            .foregroundStyle(.white.opacity(0.35))
                        Text(context.state.progress)
                            .font(.caption2)
                            .foregroundStyle(.white.opacity(0.65))
                    }
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(timerInterval: Date()...context.state.endsAt, countsDown: true)
                        .font(.system(size: 30, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(accent)
                    Text(context.state.setLabel)
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.55))
                        .lineLimit(1)
                }
            }
            .padding(14)
            .activityBackgroundTint(.black)
            .activitySystemActionForegroundColor(accent)
        } dynamicIsland: { context in
            let accent = atlasAccentColor(hex: context.state.accentHex)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 8) {
                        atlasLogo(size: 30, iconId: context.state.iconId, accent: accent)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(context.state.exercise)
                                .font(.caption.weight(.semibold))
                                .lineLimit(1)
                            Text(context.state.workout)
                                .font(.caption2)
                                .foregroundStyle(accent.opacity(0.90))
                                .lineLimit(1)
                        }
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 1) {
                        Text(timerInterval: Date()...context.state.endsAt, countsDown: true)
                            .font(.system(size: 24, weight: .bold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(accent)
                        Text(context.state.setLabel)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text("Atlas")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(accent)
                        Spacer()
                        Text(context.state.progress)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
            } compactLeading: {
                atlasLogo(size: 22, iconId: context.state.iconId, accent: accent)
            } compactTrailing: {
                Text(timerInterval: Date()...context.state.endsAt, countsDown: true)
                    .monospacedDigit()
                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                    .foregroundStyle(accent)
                    .frame(width: 48)
            } minimal: {
                atlasLogo(size: 20, iconId: context.state.iconId, accent: accent)
            }
            .keylineTint(accent)
        }
    }
}

@available(iOS 16.1, *)
@main
struct AtlasWidgetBundle: WidgetBundle {
    var body: some Widget {
        RestTimerLiveActivity()
    }
}
