import Foundation

struct AtlasWidgetSnapshot: Codable, Equatable {
    static let appGroupId = "group.com.ahmedkassab.pplrecomp"
    static let storageKey = "atlas.widget.snapshot"
    static let staleThresholdSeconds: TimeInterval = 86400

    // SideStore and AltStore rewrite App Group entitlements on free Apple IDs and record the
    // rewritten group identifier(s) under ALTAppGroups in the target's Info.plist. Probe those
    // candidates first, then fall back to the base group id via containerURL before defaulting.
    static let resolvedAppGroupId: String = {
        var candidates: [String] = []
        if let list = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] {
            for item in list {
                let trimmed = item.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty && !candidates.contains(trimmed) {
                    candidates.append(trimmed)
                }
            }
        } else if let single = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? String {
            let trimmed = single.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                candidates.append(trimmed)
            }
        }
        if !candidates.contains(appGroupId) {
            candidates.append(appGroupId)
        }
        for candidate in candidates {
            if FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: candidate) != nil {
                return candidate
            }
        }
        return appGroupId
    }()

    var v: Int
    var updatedAt: String
    var nextTitle: String
    var nextCycle: String
    var nextShift: Bool
    var weekDone: Int
    var weekGoal: Int
    var lastAt: String?
    var lastTitle: String?
    var lastTonnageKg: Int?
    var iconId: String
    var accentHex: String

    func hasSameContent(as other: AtlasWidgetSnapshot) -> Bool {
        return v == other.v
            && nextTitle == other.nextTitle
            && nextCycle == other.nextCycle
            && nextShift == other.nextShift
            && weekDone == other.weekDone
            && weekGoal == other.weekGoal
            && lastAt == other.lastAt
            && lastTitle == other.lastTitle
            && lastTonnageKg == other.lastTonnageKg
            && iconId == other.iconId
            && accentHex == other.accentHex
    }

    static func parseISODate(_ raw: String?) -> Date? {
        guard let raw = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
            return nil
        }
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = fractional.date(from: raw) {
            return d
        }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: raw)
    }

    func updatedDate() -> Date? {
        return AtlasWidgetSnapshot.parseISODate(updatedAt)
    }

    func isStale(at referenceDate: Date) -> Bool {
        guard let stamp = updatedDate() else { return false }
        return referenceDate.timeIntervalSince(stamp) > AtlasWidgetSnapshot.staleThresholdSeconds
    }

    static func loadFromSharedDefaults() -> AtlasWidgetSnapshot? {
        guard let defaults = UserDefaults(suiteName: resolvedAppGroupId),
              let data = defaults.data(forKey: storageKey) else {
            return nil
        }
        return try? JSONDecoder().decode(AtlasWidgetSnapshot.self, from: data)
    }
}
