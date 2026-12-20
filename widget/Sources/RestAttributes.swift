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

        public init(exercise: String, setLabel: String, endsAt: Date, workout: String, progress: String) {
            self.exercise = exercise
            self.setLabel = setLabel
            self.endsAt = endsAt
            self.workout = workout
            self.progress = progress
        }
    }

    public var id: String

    public init(id: String) {
        self.id = id
    }
}
