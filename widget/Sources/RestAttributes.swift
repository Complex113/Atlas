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

        public init(
            exercise: String,
            setLabel: String,
            endsAt: Date,
            workout: String,
            progress: String,
            iconId: String = "default",
            accentHex: String = "#6ee7b7"
        ) {
            self.exercise = exercise
            self.setLabel = setLabel
            self.endsAt = endsAt
            self.workout = workout
            self.progress = progress
            self.iconId = iconId
            self.accentHex = accentHex
        }
    }

    public var id: String

    public init(id: String) {
        self.id = id
    }
}
