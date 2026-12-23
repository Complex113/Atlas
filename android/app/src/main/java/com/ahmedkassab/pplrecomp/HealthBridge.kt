package com.ahmedkassab.pplrecomp

import android.content.Context
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

class HealthBridge(
    private val context: Context,
    private val scope: CoroutineScope,
    private val webView: WebView,
    private val launchPermissionContract: (Set<String>) -> Unit
) {

    private val pendingPermissionCallId = ConcurrentHashMap<String, Set<String>>()

    private val metricToPermission: Map<String, String> by lazy {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            emptyMap()
        } else {
            mapOf(
                "heart_rate" to HealthPermission.getReadPermission(HeartRateRecord::class),
                "resting_heart_rate" to HealthPermission.getReadPermission(RestingHeartRateRecord::class),
                "active_calories" to HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
                "total_calories" to HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
                "distance" to HealthPermission.getReadPermission(DistanceRecord::class),
                "exercise_sessions" to HealthPermission.getReadPermission(ExerciseSessionRecord::class)
            )
        }
    }

    @JavascriptInterface
    fun capabilities(callId: String) {
        scope.launch(Dispatchers.IO) {
            runGuarded(callId) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                    return@runGuarded JSONObject()
                        .put("ok", true)
                        .put("platform", "android")
                        .put("transport", "android")
                        .put("sdkStatus", "unavailable")
                        .put("permission", "not_applicable")
                        .put("metrics", JSONArray())
                }
                val status = HealthConnectClient.getSdkStatus(context, PROVIDER_PACKAGE)
                val statusLabel = when (status) {
                    HealthConnectClient.SDK_AVAILABLE -> "available"
                    HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update_required"
                    else -> "unavailable"
                }
                if (status != HealthConnectClient.SDK_AVAILABLE) {
                    return@runGuarded JSONObject()
                        .put("ok", true)
                        .put("platform", "android")
                        .put("transport", "android")
                        .put("sdkStatus", statusLabel)
                        .put("permission", "none")
                        .put("metrics", JSONArray())
                }
                val client = HealthConnectClient.getOrCreate(context)
                val granted = client.permissionController.getGrantedPermissions()
                val grantedMetrics = JSONArray()
                for ((metric, perm) in metricToPermission) {
                    if (granted.contains(perm)) grantedMetrics.put(metric)
                }
                val permState = when {
                    grantedMetrics.length() == metricToPermission.size -> "granted"
                    grantedMetrics.length() > 0 -> "partial"
                    else -> "none"
                }
                JSONObject()
                    .put("ok", true)
                    .put("platform", "android")
                    .put("transport", "android")
                    .put("sdkStatus", "available")
                    .put("permission", permState)
                    .put("metrics", grantedMetrics)
            }
        }
    }

    @JavascriptInterface
    fun requestPermissions(callId: String, payloadJson: String) {
        scope.launch(Dispatchers.IO) {
            try {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                    rejectJs(callId, "sdk_unavailable", "Health Connect requires Android 8.0 or newer.")
                    return@launch
                }
                val status = HealthConnectClient.getSdkStatus(context, PROVIDER_PACKAGE)
                if (status != HealthConnectClient.SDK_AVAILABLE) {
                    val code = if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) "update_required" else "sdk_unavailable"
                    rejectJs(callId, code, "Health Connect is not available on this device.")
                    return@launch
                }
                val obj = JSONObject(payloadJson.ifBlank { "{}" })
                val arr = obj.optJSONArray("metrics")
                val requestedPerms = mutableSetOf<String>()
                if (arr != null && arr.length() > 0) {
                    for (i in 0 until arr.length()) {
                        val m = arr.optString(i)
                        metricToPermission[m]?.let { requestedPerms.add(it) }
                    }
                }
                if (requestedPerms.isEmpty()) {
                    requestedPerms.addAll(metricToPermission.values)
                }
                val client = HealthConnectClient.getOrCreate(context)
                val alreadyGranted = client.permissionController.getGrantedPermissions()
                if (alreadyGranted.containsAll(requestedPerms)) {
                    resolveJs(callId, buildGrantedJson(alreadyGranted))
                    return@launch
                }
                pendingPermissionCallId["active"] = requestedPerms
                pendingPermissionIds.add(callId)
                webView.post {
                    try {
                        launchPermissionContract(requestedPerms)
                    } catch (e: Exception) {
                        pendingPermissionIds.remove(callId)
                        rejectJs(callId, "permission_launch_failed", e.message ?: "Could not open Health Connect permissions.")
                    }
                }
            } catch (e: Exception) {
                rejectJs(callId, "bad_request", e.message ?: "Invalid permission request.")
            }
        }
    }

    fun onPermissionsResult(granted: Set<String>) {
        val json = buildGrantedJson(granted)
        val ids = pendingPermissionIds.toList()
        pendingPermissionIds.clear()
        pendingPermissionCallId.clear()
        for (cid in ids) {
            resolveJs(cid, json)
        }
    }

    @JavascriptInterface
    fun read(callId: String, payloadJson: String) {
        scope.launch(Dispatchers.IO) {
            runGuarded(callId) {
                val client = requireAvailableClient()
                val obj = JSONObject(payloadJson.ifBlank { "{}" })
                val metric = obj.optString("metric", "").trim()
                val (start, end) = parseCappedRange(obj)
                val granted = client.permissionController.getGrantedPermissions()
                val neededPerm = metricToPermission[metric]
                    ?: throw BridgeException("unsupported_metric", "Unsupported metric: $metric")
                if (!granted.contains(neededPerm)) {
                    throw BridgeException("permission_denied", "Permission not granted for $metric.")
                }

                val filter = TimeRangeFilter.between(start, end)
                when (metric) {
                    "heart_rate" -> {
                        val agg = client.aggregate(
                            AggregateRequest(
                                metrics = setOf(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MAX, HeartRateRecord.BPM_MIN),
                                timeRangeFilter = filter
                            )
                        )
                        JSONObject()
                            .put("ok", true)
                            .put("metric", metric)
                            .put("avgBpm", agg[HeartRateRecord.BPM_AVG] ?: JSONObject.NULL)
                            .put("maxBpm", agg[HeartRateRecord.BPM_MAX] ?: JSONObject.NULL)
                            .put("minBpm", agg[HeartRateRecord.BPM_MIN] ?: JSONObject.NULL)
                    }
                    "resting_heart_rate" -> {
                        val resp = client.readRecords(
                            ReadRecordsRequest(RestingHeartRateRecord::class, timeRangeFilter = filter)
                        )
                        val latest = resp.records.maxByOrNull { it.time }
                        JSONObject()
                            .put("ok", true)
                            .put("metric", metric)
                            .put("bpm", latest?.beatsPerMinute ?: JSONObject.NULL)
                    }
                    "active_calories" -> {
                        val agg = client.aggregate(
                            AggregateRequest(
                                metrics = setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL),
                                timeRangeFilter = filter
                            )
                        )
                        val kcal = agg[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories
                        JSONObject()
                            .put("ok", true)
                            .put("metric", metric)
                            .put("kcal", if (kcal != null) Math.round(kcal) else JSONObject.NULL)
                    }
                    "total_calories" -> {
                        val agg = client.aggregate(
                            AggregateRequest(
                                metrics = setOf(TotalCaloriesBurnedRecord.ENERGY_TOTAL),
                                timeRangeFilter = filter
                            )
                        )
                        val kcal = agg[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories
                        JSONObject()
                            .put("ok", true)
                            .put("metric", metric)
                            .put("kcal", if (kcal != null) Math.round(kcal) else JSONObject.NULL)
                    }
                    "distance" -> {
                        val agg = client.aggregate(
                            AggregateRequest(
                                metrics = setOf(DistanceRecord.DISTANCE_TOTAL),
                                timeRangeFilter = filter
                            )
                        )
                        val km = agg[DistanceRecord.DISTANCE_TOTAL]?.inKilometers
                        JSONObject()
                            .put("ok", true)
                            .put("metric", metric)
                            .put("distanceKm", km ?: JSONObject.NULL)
                    }
                    else -> throw BridgeException("unsupported_metric", "Use sessions() for exercise_sessions.")
                }
            }
        }
    }

    @JavascriptInterface
    fun sessions(callId: String, payloadJson: String) {
        scope.launch(Dispatchers.IO) {
            runGuarded(callId) {
                val client = requireAvailableClient()
                val obj = JSONObject(payloadJson.ifBlank { "{}" })
                val (start, end) = parseCappedRange(obj)
                val granted = client.permissionController.getGrantedPermissions()
                val sessionPerm = metricToPermission["exercise_sessions"]!!
                if (!granted.contains(sessionPerm)) {
                    throw BridgeException("permission_denied", "Exercise session permission not granted.")
                }
                val resp = client.readRecords(
                    ReadRecordsRequest(
                        ExerciseSessionRecord::class,
                        timeRangeFilter = TimeRangeFilter.between(start, end)
                    )
                )
                val hasHr = granted.contains(metricToPermission["heart_rate"])
                val hasActiveKcal = granted.contains(metricToPermission["active_calories"])
                val hasDist = granted.contains(metricToPermission["distance"])

                val arr = JSONArray()
                for (rec in resp.records) {
                    val durMin = Duration.between(rec.startTime, rec.endTime).toSeconds().toDouble() / 60.0
                    if (durMin < 1.0) continue
                    val aggMetrics = mutableSetOf<androidx.health.connect.client.aggregate.AggregateMetric<*>>()
                    if (hasHr) {
                        aggMetrics.add(HeartRateRecord.BPM_AVG)
                        aggMetrics.add(HeartRateRecord.BPM_MAX)
                    }
                    if (hasActiveKcal) aggMetrics.add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
                    if (hasDist) aggMetrics.add(DistanceRecord.DISTANCE_TOTAL)

                    var avgHr: Long? = null
                    var maxHr: Long? = null
                    var activeKcal: Long? = null
                    var distKm: Double? = null
                    if (aggMetrics.isNotEmpty()) {
                        val agg = client.aggregate(
                            AggregateRequest(
                                metrics = aggMetrics,
                                timeRangeFilter = TimeRangeFilter.between(rec.startTime, rec.endTime)
                            )
                        )
                        if (hasHr) {
                            avgHr = agg[HeartRateRecord.BPM_AVG]
                            maxHr = agg[HeartRateRecord.BPM_MAX]
                        }
                        if (hasActiveKcal) {
                            activeKcal = agg[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories?.let { Math.round(it) }
                        }
                        if (hasDist) {
                            distKm = agg[DistanceRecord.DISTANCE_TOTAL]?.inKilometers
                        }
                    }

                    val item = JSONObject()
                        .put("externalId", rec.metadata.id)
                        .put("title", rec.title ?: mapExerciseTypeTitle(rec.exerciseType))
                        .put("exerciseType", rec.exerciseType)
                        .put("startTime", rec.startTime.toString())
                        .put("endTime", rec.endTime.toString())
                        .put("minutes", Math.round(durMin * 100.0) / 100.0)
                        .put("avgHr", avgHr ?: JSONObject.NULL)
                        .put("maxHr", maxHr ?: JSONObject.NULL)
                        .put("activeKcal", activeKcal ?: JSONObject.NULL)
                        .put("distanceKm", distKm ?: JSONObject.NULL)
                    arr.put(item)
                }
                JSONObject()
                    .put("ok", true)
                    .put("sessions", arr)
            }
        }
    }

    private fun requireAvailableClient(): HealthConnectClient {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            throw BridgeException("sdk_unavailable", "Health Connect requires Android 8.0 or newer.")
        }
        val status = HealthConnectClient.getSdkStatus(context, PROVIDER_PACKAGE)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            val code = if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) "update_required" else "sdk_unavailable"
            throw BridgeException(code, "Health Connect is not available.")
        }
        return HealthConnectClient.getOrCreate(context)
    }

    private fun parseCappedRange(obj: JSONObject): Pair<Instant, Instant> {
        val toRaw = obj.optString("to", "").trim()
        val fromRaw = obj.optString("from", "").trim()
        val end = if (toRaw.isNotEmpty()) Instant.parse(toRaw) else Instant.now()
        var start = if (fromRaw.isNotEmpty()) Instant.parse(fromRaw) else end.minus(Duration.ofDays(1))
        if (start.isAfter(end)) {
            throw BridgeException("invalid_range", "'from' must not be after 'to'.")
        }
        val maxWindow = Duration.ofDays(MAX_RANGE_DAYS)
        if (Duration.between(start, end) > maxWindow) {
            start = end.minus(maxWindow)
        }
        return Pair(start, end)
    }

    private fun buildGrantedJson(granted: Set<String>): JSONObject {
        val arr = JSONArray()
        for ((metric, perm) in metricToPermission) {
            if (granted.contains(perm)) arr.put(metric)
        }
        val permState = when {
            arr.length() == metricToPermission.size && metricToPermission.isNotEmpty() -> "granted"
            arr.length() > 0 -> "partial"
            else -> "none"
        }
        return JSONObject()
            .put("ok", true)
            .put("permission", permState)
            .put("metrics", arr)
    }

    private fun mapExerciseTypeTitle(type: Int): String = when (type) {
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "Outdoor Walk"
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "Outdoor Run"
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "Treadmill Run"
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "Hiking"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING -> "Outdoor Cycling"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "Stationary Bike"
        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "Elliptical"
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING,
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING_MACHINE -> "Stair Climber"
        ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "Rowing Machine"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL,
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "Swimming, Laps"
        else -> "Cardio Session"
    }

    private suspend fun runGuarded(callId: String, block: suspend () -> JSONObject) {
        try {
            val result = withTimeout(TIMEOUT_MS) { block() }
            resolveJs(callId, result)
        } catch (e: TimeoutCancellationException) {
            rejectJs(callId, "timeout", "Health Connect query timed out after 10 seconds.")
        } catch (e: BridgeException) {
            rejectJs(callId, e.code, e.message ?: "Health Connect error.")
        } catch (e: SecurityException) {
            rejectJs(callId, "permission_denied", e.message ?: "Health Connect permission denied.")
        } catch (e: Exception) {
            rejectJs(callId, "bridge_error", e.message ?: "Unexpected Health Connect error.")
        }
    }

    private fun resolveJs(callId: String, payload: JSONObject) {
        val idQuoted = JSONObject.quote(callId)
        val jsonQuoted = JSONObject.quote(payload.toString())
        webView.post {
            webView.evaluateJavascript(
                "window.AtlasHealthBridge&&window.AtlasHealthBridge.resolve($idQuoted,$jsonQuoted);",
                null
            )
        }
    }

    private fun rejectJs(callId: String, code: String, message: String) {
        val err = JSONObject().put("code", code).put("message", message)
        val idQuoted = JSONObject.quote(callId)
        val jsonQuoted = JSONObject.quote(err.toString())
        webView.post {
            webView.evaluateJavascript(
                "window.AtlasHealthBridge&&window.AtlasHealthBridge.reject($idQuoted,$jsonQuoted);",
                null
            )
        }
    }

    private class BridgeException(val code: String, override val message: String) : Exception(message)

    companion object {
        private const val PROVIDER_PACKAGE = "com.google.android.apps.healthdata"
        private const val MAX_RANGE_DAYS = 31L
        private const val TIMEOUT_MS = 10_000L
        private val pendingPermissionIds = ConcurrentHashMap.newKeySet<String>()
    }
}
