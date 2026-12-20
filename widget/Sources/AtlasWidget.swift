import WidgetKit
import SwiftUI
import ActivityKit

private func atlasLogo(size: CGFloat) -> some View {
    Group {
        if let ui = UIImage(named: "atlas-icon") {
            Image(uiImage: ui)
                .resizable()
                .scaledToFill()
        } else {
            Image(systemName: "figure.strengthtraining.traditional")
                .resizable()
                .scaledToFit()
                .foregroundStyle(.white)
        }
    }
    .frame(width: size, height: size)
    .clipShape(RoundedRectangle(cornerRadius: size * 0.24, style: .continuous))
    .overlay(
        RoundedRectangle(cornerRadius: size * 0.24, style: .continuous)
            .stroke(Color.white.opacity(0.18), lineWidth: 0.5)
    )
}

@available(iOS 16.1, *)
struct RestTimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestAttributes.self) { context in
            HStack(spacing: 12) {
                atlasLogo(size: 44)
                VStack(alignment: .leading, spacing: 3) {
                    Text(context.state.exercise)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    HStack(spacing: 6) {
                        Text(context.state.workout)
                            .font(.caption2)
                            .foregroundStyle(.white.opacity(0.65))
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
                        .foregroundStyle(.white)
                    Text(context.state.setLabel)
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.55))
                        .lineLimit(1)
                }
            }
            .padding(14)
            .activityBackgroundTint(.black)
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 8) {
                        atlasLogo(size: 30)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(context.state.exercise)
                                .font(.caption.weight(.semibold))
                                .lineLimit(1)
                            Text(context.state.workout)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                        }
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 1) {
                        Text(timerInterval: Date()...context.state.endsAt, countsDown: true)
                            .font(.system(size: 24, weight: .bold, design: .rounded))
                            .monospacedDigit()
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
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text(context.state.progress)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
            } compactLeading: {
                atlasLogo(size: 22)
            } compactTrailing: {
                Text(timerInterval: Date()...context.state.endsAt, countsDown: true)
                    .monospacedDigit()
                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                    .frame(width: 48)
            } minimal: {
                atlasLogo(size: 20)
            }
            .keylineTint(.white)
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
