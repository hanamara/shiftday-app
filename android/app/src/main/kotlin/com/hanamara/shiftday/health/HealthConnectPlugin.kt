package com.hanamara.shiftday.health

import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.BasalMetabolicRateRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.LeanBodyMassRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * Official Android Health Connect Read-Only Plugin.
 * Reads body composition (weight, body fat %, lean body mass, BMR, height) synced from
 * Atflee Smart Scale -> Samsung Health -> Android Health Connect -> ShiftDay.
 * Zero unofficial API calls, zero reverse engineering, 100% user-consented OS standard.
 */
@CapacitorPlugin(name = "HealthConnect")
class HealthConnectPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val requiredPermissions: Set<String> = setOf(
        HealthPermission.getReadPermission(WeightRecord::class),
        HealthPermission.getReadPermission(BodyFatRecord::class),
        HealthPermission.getReadPermission(LeanBodyMassRecord::class),
        HealthPermission.getReadPermission(BasalMetabolicRateRecord::class),
        HealthPermission.getReadPermission(HeightRecord::class)
    )

    private val weightPermission: String =
        HealthPermission.getReadPermission(WeightRecord::class)

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val ctx = context
        val sdkStatus = try {
            HealthConnectClient.getSdkStatus(ctx)
        } catch (e: Exception) {
            HealthConnectClient.SDK_UNAVAILABLE
        }

        if (sdkStatus != HealthConnectClient.SDK_AVAILABLE) {
            val ret = JSObject()
            ret.put("available", false)
            ret.put("needsUpdate", sdkStatus == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)
            ret.put("sdkStatus", sdkStatus)
            ret.put("hasWeightPermission", false)
            ret.put("allGranted", false)
            ret.put("grantedCount", 0)
            ret.put("requiredCount", requiredPermissions.size)
            call.resolve(ret)
            return
        }

        scope.launch {
            try {
                val client = HealthConnectClient.getOrCreate(ctx)
                val granted = client.permissionController.getGrantedPermissions()
                val matchedCount = requiredPermissions.count { granted.contains(it) }
                val ret = JSObject()
                ret.put("available", true)
                ret.put("needsUpdate", false)
                ret.put("sdkStatus", sdkStatus)
                ret.put("hasWeightPermission", granted.contains(weightPermission))
                ret.put("allGranted", granted.containsAll(requiredPermissions))
                ret.put("grantedCount", matchedCount)
                ret.put("requiredCount", requiredPermissions.size)
                call.resolve(ret)
            } catch (e: Exception) {
                val ret = JSObject()
                ret.put("available", true)
                ret.put("needsUpdate", false)
                ret.put("sdkStatus", sdkStatus)
                ret.put("hasWeightPermission", false)
                ret.put("allGranted", false)
                ret.put("grantedCount", 0)
                ret.put("requiredCount", requiredPermissions.size)
                ret.put("error", e.message ?: "권한 상태 조회 실패")
                call.resolve(ret)
            }
        }
    }

    @PluginMethod
    override fun requestPermissions(call: PluginCall) {
        val ctx = context
        val sdkStatus = try {
            HealthConnectClient.getSdkStatus(ctx)
        } catch (e: Exception) {
            HealthConnectClient.SDK_UNAVAILABLE
        }

        if (sdkStatus != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("이 기기에서 헬스 커넥트를 사용할 수 없거나 업데이트가 필요합니다.")
            return
        }

        try {
            val contract = PermissionController.createRequestPermissionResultContract()
            val intent = contract.createIntent(ctx, requiredPermissions)
            startActivityForResult(call, intent, "onHealthPermissionResult")
        } catch (e: Exception) {
            call.reject("헬스 커넥트 권한 요청 화면을 열 수 없습니다: ${e.message}")
        }
    }

    @ActivityCallback
    private fun onHealthPermissionResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val ctx = context
        scope.launch {
            try {
                val contract = PermissionController.createRequestPermissionResultContract()
                val returnedSet = try {
                    contract.parseResult(result.resultCode, result.data)
                } catch (_: Exception) {
                    emptySet()
                }
                val client = HealthConnectClient.getOrCreate(ctx)
                val granted = try {
                    client.permissionController.getGrantedPermissions() + returnedSet
                } catch (_: Exception) {
                    returnedSet
                }

                val matchedCount = requiredPermissions.count { granted.contains(it) }
                val ret = JSObject()
                ret.put("hasWeightPermission", granted.contains(weightPermission))
                ret.put("allGranted", granted.containsAll(requiredPermissions))
                ret.put("grantedCount", matchedCount)
                ret.put("requiredCount", requiredPermissions.size)
                call.resolve(ret)
            } catch (e: Exception) {
                call.reject("권한 결과 처리 오류: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun readLatestBodyComposition(call: PluginCall) {
        val ctx = context
        val days = (call.getInt("days") ?: 90).coerceIn(7, 365)

        val sdkStatus = try {
            HealthConnectClient.getSdkStatus(ctx)
        } catch (e: Exception) {
            HealthConnectClient.SDK_UNAVAILABLE
        }
        if (sdkStatus != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("헬스 커넥트를 사용할 수 없습니다.")
            return
        }

        scope.launch {
            try {
                val client = HealthConnectClient.getOrCreate(ctx)
                val now = Instant.now()
                val start = now.minus(days.toLong(), ChronoUnit.DAYS)
                val filter = TimeRangeFilter.between(start, now)

                var weightKg: Double? = null
                var weightAtMs: Long = 0L
                var weightSource = ""
                val weightHistory = JSArray()

                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = WeightRecord::class,
                            timeRangeFilter = filter,
                            ascendingOrder = false
                        )
                    )
                    val records = res.records
                    if (records.isNotEmpty()) {
                        val latest = records.first()
                        weightKg = Math.round(latest.weight.inKilograms * 10.0) / 10.0
                        weightAtMs = latest.time.toEpochMilli()
                        weightSource = latest.metadata.dataOrigin.packageName
                        for (rec in records.take(30)) {
                            val item = JSObject()
                            item.put("weightKg", Math.round(rec.weight.inKilograms * 10.0) / 10.0)
                            item.put("measuredAtMs", rec.time.toEpochMilli())
                            item.put("sourceApp", rec.metadata.dataOrigin.packageName)
                            weightHistory.put(item)
                        }
                    }
                } catch (_: Exception) {}

                var bodyFatPercent: Double? = null
                var bodyFatAtMs: Long = 0L
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = BodyFatRecord::class,
                            timeRangeFilter = filter,
                            ascendingOrder = false
                        )
                    )
                    val latest = res.records.firstOrNull()
                    if (latest != null) {
                        bodyFatPercent = Math.round(latest.percentage.value * 10.0) / 10.0
                        bodyFatAtMs = latest.time.toEpochMilli()
                    }
                } catch (_: Exception) {}

                var leanBodyMassKg: Double? = null
                var leanAtMs: Long = 0L
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = LeanBodyMassRecord::class,
                            timeRangeFilter = filter,
                            ascendingOrder = false
                        )
                    )
                    val latest = res.records.firstOrNull()
                    if (latest != null) {
                        leanBodyMassKg = Math.round(latest.mass.inKilograms * 10.0) / 10.0
                        leanAtMs = latest.time.toEpochMilli()
                    }
                } catch (_: Exception) {}

                var bmrKcal: Int? = null
                var bmrAtMs: Long = 0L
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = BasalMetabolicRateRecord::class,
                            timeRangeFilter = filter,
                            ascendingOrder = false
                        )
                    )
                    val latest = res.records.firstOrNull()
                    if (latest != null) {
                        bmrKcal = Math.round(latest.basalMetabolicRate.inKilocaloriesPerDay).toInt()
                        bmrAtMs = latest.time.toEpochMilli()
                    }
                } catch (_: Exception) {}

                var heightCm: Double? = null
                try {
                    val heightFilter = TimeRangeFilter.between(
                        now.minus(3650L, ChronoUnit.DAYS),
                        now
                    )
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = HeightRecord::class,
                            timeRangeFilter = heightFilter,
                            ascendingOrder = false
                        )
                    )
                    val latest = res.records.firstOrNull()
                    if (latest != null) {
                        heightCm = Math.round(latest.height.inMeters * 1000.0) / 10.0
                    }
                } catch (_: Exception) {}

                val ret = JSObject()
                if (weightKg != null) ret.put("weightKg", weightKg)
                if (weightAtMs > 0L) ret.put("weightAtMs", weightAtMs)
                ret.put("sourceApp", weightSource)
                if (bodyFatPercent != null) ret.put("bodyFatPercent", bodyFatPercent)
                if (bodyFatAtMs > 0L) ret.put("bodyFatAtMs", bodyFatAtMs)
                if (leanBodyMassKg != null) ret.put("leanBodyMassKg", leanBodyMassKg)
                if (leanAtMs > 0L) ret.put("leanAtMs", leanAtMs)
                if (bmrKcal != null) ret.put("bmrKcal", bmrKcal)
                if (bmrAtMs > 0L) ret.put("bmrAtMs", bmrAtMs)
                if (heightCm != null) ret.put("heightCm", heightCm)
                ret.put("history", weightHistory)
                call.resolve(ret)
            } catch (e: Exception) {
                call.reject("헬스 커넥트 데이터 조회 오류: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun openHealthConnectSettings(call: PluginCall) {
        try {
            val action = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS
            } else {
                "androidx.health.ACTION_HEALTH_CONNECT_SETTINGS"
            }
            val intent = Intent(action)
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        } catch (_: Exception) {
            try {
                val playIntent = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("market://details?id=com.google.android.apps.healthdata")
                )
                playIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(playIntent)
            } catch (_: Exception) {}
        }
        call.resolve()
    }

    @PluginMethod
    fun openSamsungHealthApp(call: PluginCall) {
        try {
            val launch = context.packageManager.getLaunchIntentForPackage("com.sec.android.app.shealth")
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(launch)
            }
        } catch (_: Exception) {}
        call.resolve()
    }
}
