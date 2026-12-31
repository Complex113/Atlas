import Foundation
import ActivityKit

@available(iOS 16.1, *)
public struct RestAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var exercise: String
        public var setLabel: String
        public var endsAt: Date
        public var workout: String
        public var progress: String
        public var iconId: String
        public var accentHex: String
        // 1.15.0: when this rest started, so the activity can show elapsed time
        // alongside the countdown. Optional so an activity started by an older
        // build still decodes instead of being dropped on upgrade.
        public var startedAt: Date?
        // 1.15.9: when the workout itself started, so the activity's elapsed clock counts the
        // session rather than the rest. Optional so an activity started by an older build still
        // decodes instead of being dropped on upgrade.
        public var workoutStartedAt: Date?

        public init(
            exercise: String,
            setLabel: String,
            endsAt: Date,
            workout: String,
            progress: String,
            iconId: String = "default",
            accentHex: String = "#6ee7b7",
            startedAt: Date? = nil,
            workoutStartedAt: Date? = nil
        ) {
            self.exercise = exercise
            self.setLabel = setLabel
            self.endsAt = endsAt
            self.workout = workout
            self.progress = progress
            self.iconId = iconId
            self.accentHex = accentHex
            self.startedAt = startedAt
            self.workoutStartedAt = workoutStartedAt
        }
    }

    public var id: String

    public init(id: String) {
        self.id = id
    }
}

@available(iOS 16.1, *)
public struct CardioAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var activity: String
        public var tier: String
        public var startedAt: Date
        public var kcal: String
        public var distance: String
        public var heartRate: String
        public var detail: String
        public var iconId: String
        public var accentHex: String

        public init(
            activity: String,
            tier: String,
            startedAt: Date,
            kcal: String,
            distance: String,
            heartRate: String,
            detail: String,
            iconId: String = "default",
            accentHex: String = "#6ee7b7"
        ) {
            self.activity = activity
            self.tier = tier
            self.startedAt = startedAt
            self.kcal = kcal
            self.distance = distance
            self.heartRate = heartRate
            self.detail = detail
            self.iconId = iconId
            self.accentHex = accentHex
        }
    }

    public var id: String

    public init(id: String) {
        self.id = id
    }
}
