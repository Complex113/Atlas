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
                    // 1.15.9: count the workout, not the rest. Falls back to the rest's start
                    // for an activity started by an older build.
                    if let started = context.state.workoutStartedAt ?? context.state.startedAt {
                        HStack(spacing: 4) {
                            Text("elapsed")
                                .font(.system(size: 9.5, weight: .semibold))
                                .foregroundStyle(.white.opacity(0.45))
                            Text(started, style: .timer)
                                .font(.system(size: 10.5, weight: .semibold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(.white.opacity(0.72))
                        }
                    }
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
                    HStack(spacing: 8) {
                        Text("Atlas")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(accent)
                        if let started = context.state.workoutStartedAt ?? context.state.startedAt {
                            Text(started, style: .timer)
                                .font(.caption2)
                                .monospacedDigit()
                                .foregroundStyle(.secondary)
                        }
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

// The cardio line under the clock: only the numbers that matter while he is moving,
// and only the ones the app actually has. Nothing is invented to fill the space.
private func cardioMetricLine(_ state: CardioAttributes.ContentState) -> String {
    var parts: [String] = []
    if !state.kcal.isEmpty { parts.append(state.kcal) }
    if !state.distance.isEmpty { parts.append(state.distance) }
    if !state.heartRate.isEmpty { parts.append(state.heartRate) }
    if parts.isEmpty { return state.detail }
    return parts.joined(separator: " \u{00b7} ")
}

@available(iOS 16.2, *)
struct CardioLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CardioAttributes.self) { context in
            let accent = atlasAccentColor(hex: context.state.accentHex)
            HStack(spacing: 12) {
                atlasLogo(size: 44, iconId: context.state.iconId, accent: accent)
                VStack(alignment: .leading, spacing: 3) {
                    Text(context.state.activity)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    HStack(spacing: 6) {
                        Text("Cardio")
                            .font(.caption2)
                            .foregroundStyle(accent.opacity(0.92))
                        if !context.state.tier.isEmpty {
                            Text("\u{00b7}")
                                .font(.caption2)
                                .foregroundStyle(.white.opacity(0.35))
                            Text(context.state.tier)
                                .font(.caption2)
                                .foregroundStyle(.white.opacity(0.65))
                        }
                    }
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(context.state.startedAt, style: .timer)
                        .font(.system(size: 30, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(accent)
                    Text(cardioMetricLine(context.state))
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.62))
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
                            Text(context.state.activity)
                                .font(.caption.weight(.semibold))
                                .lineLimit(1)
                            Text(context.state.tier.isEmpty ? "Cardio" : context.state.tier)
                                .font(.caption2)
                                .foregroundStyle(accent.opacity(0.90))
                                .lineLimit(1)
                        }
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 1) {
                        Text(context.state.startedAt, style: .timer)
                            .font(.system(size: 24, weight: .bold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(accent)
                        Text("elapsed")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 8) {
                        Text("Atlas")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(accent)
                        Spacer()
                        Text(cardioMetricLine(context.state))
                            .font(.caption2)
                            .monospacedDigit()
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
            } compactLeading: {
                atlasLogo(size: 22, iconId: context.state.iconId, accent: accent)
            } compactTrailing: {
                Text(context.state.startedAt, style: .timer)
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

private let atlasWidgetNearBlack = Color(red: 5.0 / 255.0, green: 9.0 / 255.0, blue: 18.0 / 255.0)

private func formatWidgetDay(_ date: Date) -> String {
    let df = DateFormatter()
    df.locale = Locale(identifier: "en_US_POSIX")
    df.calendar = Calendar(identifier: .gregorian)
    df.timeZone = .current
    df.dateFormat = "EEE d MMM"
    return df.string(from: date)
}

private func formatWidgetTonnageKg(_ kg: Int) -> String {
    let nf = NumberFormatter()
    nf.locale = Locale(identifier: "en_US_POSIX")
    nf.numberStyle = .decimal
    nf.groupingSeparator = ","
    nf.usesGroupingSeparator = true
    nf.maximumFractionDigits = 0
    let numStr = nf.string(from: NSNumber(value: max(0, kg))) ?? "\(max(0, kg))"
    return "\(numStr) kg"
}

private extension View {
    @ViewBuilder
    func atlasHomeWidgetBackground() -> some View {
        if #available(iOS 17.0, *) {
            self.containerBackground(for: .widget) {
                ZStack {
                    atlasWidgetNearBlack
                    LinearGradient(
                        colors: [Color.white.opacity(0.045), Color.clear],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                }
            }
        } else {
            self
                .padding(15)
                .background(atlasWidgetNearBlack)
        }
    }
}

struct AtlasNextEntry: TimelineEntry {
    let date: Date
    let snapshot: AtlasWidgetSnapshot?
}

struct AtlasNextProvider: TimelineProvider {
    func placeholder(in context: Context) -> AtlasNextEntry {
        AtlasNextEntry(date: Date(), snapshot: AtlasWidgetSnapshot.loadFromSharedDefaults())
    }

    func getSnapshot(in context: Context, completion: @escaping (AtlasNextEntry) -> Void) {
        completion(AtlasNextEntry(date: Date(), snapshot: AtlasWidgetSnapshot.loadFromSharedDefaults()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<AtlasNextEntry>) -> Void) {
        let now = Date()
        let snapshot = AtlasWidgetSnapshot.loadFromSharedDefaults()
        let entry = AtlasNextEntry(date: now, snapshot: snapshot)
        let cal = Calendar.current
        let nextMidnight = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: now))
            ?? now.addingTimeInterval(3600)
        completion(Timeline(entries: [entry], policy: .after(nextMidnight)))
    }
}

struct AtlasNextWidgetView: View {
    let entry: AtlasNextEntry

    var body: some View {
        Group {
            if let snap = entry.snapshot {
                let accent = atlasAccentColor(hex: snap.accentHex)
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .center, spacing: 8) {
                        atlasLogo(size: 24, iconId: snap.iconId, accent: accent)
                        Text("NEXT UP")
                            .font(.system(size: 11, weight: .heavy))
                            .tracking(0.7)
                            .foregroundStyle(accent)
                        Spacer(minLength: 6)
                        HStack(spacing: 6) {
                            Text("Cycle \(snap.nextCycle)")
                                .font(.system(size: 12, weight: .bold))
                                .foregroundStyle(accent)
                            if snap.nextShift {
                                Text("12H SHIFT")
                                    .font(.system(size: 9.5, weight: .heavy))
                                    .tracking(0.3)
                                    .foregroundStyle(accent)
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 2)
                                    .background(accent.opacity(0.16), in: Capsule())
                                    .overlay(
                                        Capsule()
                                            .stroke(accent.opacity(0.42), lineWidth: 0.6)
                                    )
                            }
                        }
                    }

                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        Text(snap.nextTitle)
                            .font(.system(size: 22, weight: .bold, design: .rounded))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                        Spacer(minLength: 8)
                        VStack(alignment: .trailing, spacing: 2) {
                            Text("\(snap.weekDone) of \(snap.weekGoal) this week")
                                .font(.system(size: 12.5, weight: .semibold))
                                .monospacedDigit()
                                .foregroundStyle(.white.opacity(0.88))
                                .lineLimit(1)
                            if snap.isStale(at: entry.date), let updatedDate = snap.updatedDate() {
                                Text("As of \(formatWidgetDay(updatedDate))")
                                    .font(.system(size: 10.5, weight: .medium))
                                    .foregroundStyle(.white.opacity(0.52))
                                    .lineLimit(1)
                            }
                        }
                    }
                    .padding(.top, 7)

                    Spacer(minLength: 6)

                    Rectangle()
                        .fill(Color.white.opacity(0.10))
                        .frame(height: 0.75)

                    Group {
                        if let lastTitle = snap.lastTitle, !lastTitle.isEmpty, let lastTonnage = snap.lastTonnageKg {
                            if let lastDate = AtlasWidgetSnapshot.parseISODate(snap.lastAt) {
                                Text("\(lastTitle) · \(formatWidgetTonnageKg(lastTonnage)) · \(formatWidgetDay(lastDate))")
                            } else {
                                Text("\(lastTitle) · \(formatWidgetTonnageKg(lastTonnage))")
                            }
                        } else {
                            Text("No sessions yet")
                        }
                    }
                    .font(.system(size: 13, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(.white.opacity(0.76))
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                    .padding(.top, 8)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            } else {
                let defaultAccent = atlasAccentColor(hex: "#6ee7b7")
                VStack(alignment: .leading, spacing: 0) {
                    atlasLogo(size: 24, iconId: "default", accent: defaultAccent)
                    Spacer(minLength: 8)
                    Text("Open Atlas")
                        .font(.system(size: 18, weight: .bold, design: .rounded))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    Text("Your next workout shows here.")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(.white.opacity(0.66))
                        .lineLimit(2)
                        .padding(.top, 3)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
        .atlasHomeWidgetBackground()
    }
}

@available(iOS 16.1, *)
struct AtlasNextWidget: Widget {
    let kind: String = "AtlasNext"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: AtlasNextProvider()) { entry in
            AtlasNextWidgetView(entry: entry)
        }
        .configurationDisplayName("Atlas Next")
        .description("Your next workout and last session.")
        .supportedFamilies([.systemMedium])
    }
}

@available(iOS 16.1, *)
@main
struct AtlasWidgetBundle: WidgetBundle {
    var body: some Widget {
        RestTimerLiveActivity()
        CardioLiveActivity()
        AtlasNextWidget()
    }
}
