package com.hanamara.shiftday.health

import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.BasalMetabolicRateRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.HydrationRecord
import androidx.health.connect.client.records.LeanBodyMassRecord
import androidx.health.connect.client.records.MealType
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Mass
import androidx.health.connect.client.units.Volume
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
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit

/**
 * Full Phase 1-3 Official Android Health Connect Plugin for Atflee + Samsung Health + Galaxy Fit.
 * - Body composition (Weight, Body Fat, Lean Body Mass, BMR, Height)
 * - Phase 1 Activity (Deduplicated Steps, Active Calories, Exercises, 14-day daily step history)
 * - Phase 2 Sleep & Recovery (Galaxy Fit Sleep Sessions + Stages, Resting Heart Rate baseline)
 * - Phase 3 Bidirectional Hydration & Nutrition (Water read/write, Meal write-back, Samsung Health logged meal reuse)
 */
@CapacitorPlugin(name = "HealthConnect")
class HealthConnectPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val permReadWeight = HealthPermission.getReadPermission(WeightRecord::class)
    private val permReadBodyFat = HealthPermission.getReadPermission(BodyFatRecord::class)
    private val permReadLeanMass = HealthPermission.getReadPermission(LeanBodyMassRecord::class)
    private val permReadBmr = HealthPermission.getReadPermission(BasalMetabolicRateRecord::class)
    private val permReadHeight = HealthPermission.getReadPermission(HeightRecord::class)

    private val permReadSteps = HealthPermission.getReadPermission(StepsRecord::class)
    private val permReadActiveCal = HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)
    private val permReadExercise = HealthPermission.getReadPermission(ExerciseSessionRecord::class)

    private val permReadSleep = HealthPermission.getReadPermission(SleepSessionRecord::class)
    private val permReadRhr = HealthPermission.getReadPermission(RestingHeartRateRecord::class)
    private val permReadHr = HealthPermission.getReadPermission(HeartRateRecord::class)

    private val permReadHydration = HealthPermission.getReadPermission(HydrationRecord::class)
    private val permWriteHydration = HealthPermission.getWritePermission(HydrationRecord::class)
    private val permReadNutrition = HealthPermission.getReadPermission(NutritionRecord::class)
    private val permWriteNutrition = HealthPermission.getWritePermission(NutritionRecord::class)

    private val allPermissions: Set<String> = setOf(
        permReadWeight,
        permReadBodyFat,
        permReadLeanMass,
        permReadBmr,
        permReadHeight,
        permReadSteps,
        permReadActiveCal,
        permReadExercise,
        permReadSleep,
        permReadRhr,
        permReadHr,
        permReadHydration,
        permWriteHydration,
        permReadNutrition,
        permWriteNutrition
    )

    private fun buildPermissionPayload(
        available: Boolean,
        needsUpdate: Boolean,
        sdkStatus: Int,
        granted: Set<String>
    ): JSObject {
        val matchedCount = allPermissions.count { granted.contains(it) }
        val ret = JSObject()
        ret.put("available", available)
        ret.put("needsUpdate", needsUpdate)
        ret.put("sdkStatus", sdkStatus)
        ret.put("hasWeightPermission", granted.contains(permReadWeight))
        ret.put("hasActivityPermission", granted.contains(permReadSteps) || granted.contains(permReadActiveCal))
        ret.put("hasSleepPermission", granted.contains(permReadSleep))
        ret.put("hasHeartRatePermission", granted.contains(permReadRhr) || granted.contains(permReadHr))
        ret.put("hasHydrationPermission", granted.contains(permReadHydration))
        ret.put("hasHydrationWritePermission", granted.contains(permWriteHydration))
        ret.put("hasNutritionReadPermission", granted.contains(permReadNutrition))
        ret.put("hasNutritionWritePermission", granted.contains(permWriteNutrition))
        ret.put("allGranted", granted.containsAll(allPermissions))
        ret.put("grantedCount", matchedCount)
        ret.put("requiredCount", allPermissions.size)
        return ret
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val ctx = context
        val sdkStatus = try {
            HealthConnectClient.getSdkStatus(ctx)
        } catch (_: Exception) {
            HealthConnectClient.SDK_UNAVAILABLE
        }

        if (sdkStatus != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(
                buildPermissionPayload(
                    available = false,
                    needsUpdate = sdkStatus == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED,
                    sdkStatus = sdkStatus,
                    granted = emptySet()
                )
            )
            return
        }

        scope.launch {
            try {
                val client = HealthConnectClient.getOrCreate(ctx)
                val granted = client.permissionController.getGrantedPermissions()
                call.resolve(buildPermissionPayload(true, false, sdkStatus, granted))
            } catch (e: Exception) {
                val ret = buildPermissionPayload(true, false, sdkStatus, emptySet())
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
        } catch (_: Exception) {
            HealthConnectClient.SDK_UNAVAILABLE
        }

        if (sdkStatus != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("이 기기에서 헬스 커넥트를 사용할 수 없거나 업데이트가 필요합니다.")
            return
        }

        try {
            val contract = PermissionController.createRequestPermissionResultContract()
            val intent = contract.createIntent(ctx, allPermissions)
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
                call.resolve(
                    buildPermissionPayload(
                        available = true,
                        needsUpdate = false,
                        sdkStatus = HealthConnectClient.SDK_AVAILABLE,
                        granted = granted
                    )
                )
            } catch (e: Exception) {
                call.reject("권한 결과 처리 오류: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun readFullHealthSnapshot(call: PluginCall) {
        val ctx = context
        val days = (call.getInt("days") ?: 90).coerceIn(7, 365)
        val activeWakeMs = call.getLong("activeCycleWakeMs") ?: 0L

        val sdkStatus = try {
            HealthConnectClient.getSdkStatus(ctx)
        } catch (_: Exception) {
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
                val zone = ZoneId.systemDefault()
                val bodyStart = now.minus(days.toLong(), ChronoUnit.DAYS)
                val bodyFilter = TimeRangeFilter.between(bodyStart, now)

                // Dynamic day window: from activeCycleWakeMs (clamped within 24h) or local midnight
                val todayMidnight = LocalDate.now(zone).atStartOfDay(zone).toInstant()
                val dayWindowStart = if (activeWakeMs > 0L) {
                    val wakeInst = Instant.ofEpochMilli(activeWakeMs)
                    if (wakeInst.isBefore(now) && wakeInst.isAfter(now.minus(30, ChronoUnit.HOURS))) {
                        wakeInst
                    } else {
                        todayMidnight
                    }
                } else {
                    todayMidnight
                }
                val dayFilter = TimeRangeFilter.between(dayWindowStart, now)

                val ret = JSObject()

                // --- 1. BODY COMPOSITION (Atflee -> Samsung Health) ---
                var weightKg: Double? = null
                var weightAtMs = 0L
                var weightSource = ""
                val weightHistory = JSArray()
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = WeightRecord::class,
                            timeRangeFilter = bodyFilter,
                            ascendingOrder = false
                        )
                    )
                    if (res.records.isNotEmpty()) {
                        val latest = res.records.first()
                        weightKg = Math.round(latest.weight.inKilograms * 10.0) / 10.0
                        weightAtMs = latest.time.toEpochMilli()
                        weightSource = latest.metadata.dataOrigin.packageName
                        for (rec in res.records.take(30)) {
                            val item = JSObject()
                            item.put("weightKg", Math.round(rec.weight.inKilograms * 10.0) / 10.0)
                            item.put("measuredAtMs", rec.time.toEpochMilli())
                            item.put("sourceApp", rec.metadata.dataOrigin.packageName)
                            weightHistory.put(item)
                        }
                    }
                } catch (_: Exception) {}

                var bodyFatPercent: Double? = null
                val bodyFatHistory = JSArray()
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = BodyFatRecord::class,
                            timeRangeFilter = bodyFilter,
                            ascendingOrder = false
                        )
                    )
                    if (res.records.isNotEmpty()) {
                        bodyFatPercent = Math.round(res.records.first().percentage.value * 10.0) / 10.0
                        for (rec in res.records.take(30)) {
                            val item = JSObject()
                            item.put("bodyFatPercent", Math.round(rec.percentage.value * 10.0) / 10.0)
                            item.put("measuredAtMs", rec.time.toEpochMilli())
                            bodyFatHistory.put(item)
                        }
                    }
                } catch (_: Exception) {}

                var leanBodyMassKg: Double? = null
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = LeanBodyMassRecord::class,
                            timeRangeFilter = bodyFilter,
                            ascendingOrder = false
                        )
                    )
                    res.records.firstOrNull()?.let {
                        leanBodyMassKg = Math.round(it.mass.inKilograms * 10.0) / 10.0
                    }
                } catch (_: Exception) {}

                var bmrKcal: Int? = null
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = BasalMetabolicRateRecord::class,
                            timeRangeFilter = bodyFilter,
                            ascendingOrder = false
                        )
                    )
                    res.records.firstOrNull()?.let {
                        bmrKcal = Math.round(it.basalMetabolicRate.inKilocaloriesPerDay).toInt()
                    }
                } catch (_: Exception) {}

                var heightCm: Double? = null
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = HeightRecord::class,
                            timeRangeFilter = TimeRangeFilter.between(now.minus(3650L, ChronoUnit.DAYS), now),
                            ascendingOrder = false
                        )
                    )
                    res.records.firstOrNull()?.let {
                        heightCm = Math.round(it.height.inMeters * 1000.0) / 10.0
                    }
                } catch (_: Exception) {}

                if (weightKg != null) ret.put("weightKg", weightKg)
                if (weightAtMs > 0L) ret.put("weightAtMs", weightAtMs)
                ret.put("sourceApp", weightSource)
                if (bodyFatPercent != null) ret.put("bodyFatPercent", bodyFatPercent)
                if (leanBodyMassKg != null) ret.put("leanBodyMassKg", leanBodyMassKg)
                if (bmrKcal != null) ret.put("bmrKcal", bmrKcal)
                if (heightCm != null) ret.put("heightCm", heightCm)
                ret.put("history", weightHistory)
                ret.put("bodyFatHistory", bodyFatHistory)

                // --- 2. PHASE 1: ACTIVITY (Deduplicated Steps + Active Calories + Exercises) ---
                var stepsToday = 0L
                try {
                    val agg = client.aggregate(
                        AggregateRequest(
                            metrics = setOf(StepsRecord.COUNT_TOTAL),
                            timeRangeFilter = dayFilter
                        )
                    )
                    stepsToday = agg[StepsRecord.COUNT_TOTAL] ?: 0L
                } catch (_: Exception) {}

                var activeKcalToday = 0
                try {
                    val agg = client.aggregate(
                        AggregateRequest(
                            metrics = setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL),
                            timeRangeFilter = dayFilter
                        )
                    )
                    val energy = agg[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]
                    if (energy != null) {
                        activeKcalToday = Math.round(energy.inKilocalories).toInt()
                    }
                } catch (_: Exception) {}

                val exercisesArr = JSArray()
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = ExerciseSessionRecord::class,
                            timeRangeFilter = dayFilter,
                            ascendingOrder = false
                        )
                    )
                    for (ex in res.records.take(10)) {
                        val durMin = ChronoUnit.MINUTES.between(ex.startTime, ex.endTime).coerceAtLeast(1)
                        val obj = JSObject()
                        obj.put("title", ex.title?.takeIf { it.isNotBlank() } ?: "운동")
                        obj.put("durationMin", durMin)
                        obj.put("startMs", ex.startTime.toEpochMilli())
                        exercisesArr.put(obj)
                    }
                } catch (_: Exception) {}

                // Daily steps history (last 7 days) for shift-day vs off-day comparison
                val dailyStepsArr = JSArray()
                try {
                    val todayLocal = LocalDate.now(zone)
                    for (offset in 0..6) {
                        val d = todayLocal.minusDays(offset.toLong())
                        val dStart = d.atStartOfDay(zone).toInstant()
                        val dEnd = if (offset == 0) now else d.plusDays(1).atStartOfDay(zone).toInstant()
                        val agg = client.aggregate(
                            AggregateRequest(
                                metrics = setOf(StepsRecord.COUNT_TOTAL),
                                timeRangeFilter = TimeRangeFilter.between(dStart, dEnd)
                            )
                        )
                        val cnt = agg[StepsRecord.COUNT_TOTAL] ?: 0L
                        val item = JSObject()
                        item.put("dateKey", d.toString())
                        item.put("steps", cnt)
                        dailyStepsArr.put(item)
                    }
                } catch (_: Exception) {}

                ret.put("stepsToday", stepsToday)
                ret.put("activeKcalToday", activeKcalToday)
                ret.put("exercisesToday", exercisesArr)
                ret.put("dailyStepsHistory", dailyStepsArr)

                // --- 3. PHASE 2: GALAXY FIT SLEEP SESSIONS & RESTING HEART RATE ---
                val sleepArr = JSArray()
                try {
                    val sleepFilter = TimeRangeFilter.between(now.minus(10, ChronoUnit.DAYS), now)
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = SleepSessionRecord::class,
                            timeRangeFilter = sleepFilter,
                            ascendingOrder = false
                        )
                    )
                    for (session in res.records.take(14)) {
                        val totalMin = ChronoUnit.MINUTES.between(session.startTime, session.endTime).coerceAtLeast(0)
                        if (totalMin < 20) continue
                        var deepMin = 0L
                        var remMin = 0L
                        var lightMin = 0L
                        var awakeMin = 0L
                        for (st in session.stages) {
                            val m = ChronoUnit.MINUTES.between(st.startTime, st.endTime).coerceAtLeast(0)
                            when (st.stage) {
                                SleepSessionRecord.STAGE_TYPE_DEEP -> deepMin += m
                                SleepSessionRecord.STAGE_TYPE_REM -> remMin += m
                                SleepSessionRecord.STAGE_TYPE_LIGHT, SleepSessionRecord.STAGE_TYPE_SLEEPING -> lightMin += m
                                SleepSessionRecord.STAGE_TYPE_AWAKE, SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED -> awakeMin += m
                            }
                        }
                        val obj = JSObject()
                        obj.put("id", session.metadata.id)
                        obj.put("startMs", session.startTime.toEpochMilli())
                        obj.put("endMs", session.endTime.toEpochMilli())
                        obj.put("durationMin", totalMin)
                        obj.put("deepMin", deepMin)
                        obj.put("remMin", remMin)
                        obj.put("lightMin", lightMin)
                        obj.put("awakeMin", awakeMin)
                        obj.put("sourceApp", session.metadata.dataOrigin.packageName)
                        sleepArr.put(obj)
                    }
                } catch (_: Exception) {}
                ret.put("sleepSessions", sleepArr)

                var latestRhr: Long? = null
                var baselineRhr: Double? = null
                var rhrAtMs = 0L
                try {
                    val hrFilter = TimeRangeFilter.between(now.minus(14, ChronoUnit.DAYS), now)
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = RestingHeartRateRecord::class,
                            timeRangeFilter = hrFilter,
                            ascendingOrder = false
                        )
                    )
                    if (res.records.isNotEmpty()) {
                        latestRhr = res.records.first().beatsPerMinute
                        rhrAtMs = res.records.first().time.toEpochMilli()
                        baselineRhr = Math.round(res.records.map { it.beatsPerMinute }.average() * 10.0) / 10.0
                    } else {
                        // Fallback: estimate resting BPM from Galaxy Fit recent HeartRateRecord lower quartile
                        val hrRes = client.readRecords(
                            ReadRecordsRequest(
                                recordType = HeartRateRecord::class,
                                timeRangeFilter = TimeRangeFilter.between(now.minus(7, ChronoUnit.DAYS), now),
                                ascendingOrder = false
                            )
                        )
                        val recentSamples = hrRes.records.flatMap { it.samples }.map { it.beatsPerMinute }.filter { it in 38..140 }
                        if (recentSamples.isNotEmpty()) {
                            val sorted = recentSamples.sorted()
                            val p10 = sorted[(sorted.size * 0.1).toInt().coerceIn(0, sorted.lastIndex)]
                            latestRhr = p10
                            baselineRhr = p10.toDouble()
                            rhrAtMs = hrRes.records.first().endTime.toEpochMilli()
                        }
                    }
                } catch (_: Exception) {}
                if (latestRhr != null) ret.put("latestRhrBpm", latestRhr)
                if (baselineRhr != null) ret.put("baselineRhrBpm", baselineRhr)
                if (rhrAtMs > 0L) ret.put("rhrAtMs", rhrAtMs)

                // --- 4. PHASE 3: HYDRATION & SAMSUNG HEALTH LOGGED MEALS ---
                var waterMlToday = 0
                try {
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = HydrationRecord::class,
                            timeRangeFilter = dayFilter,
                            ascendingOrder = false
                        )
                    )
                    var sumMl = 0.0
                    for (rec in res.records) {
                        sumMl += rec.volume.inMilliliters
                    }
                    waterMlToday = Math.round(sumMl).toInt()
                } catch (_: Exception) {}
                ret.put("waterMlToday", waterMlToday)

                // Legally read user's own NutritionRecords from Samsung Health to reuse offline (0 API cost!)
                val samsungFoodsArr = JSArray()
                try {
                    val nutFilter = TimeRangeFilter.between(now.minus(60, ChronoUnit.DAYS), now)
                    val res = client.readRecords(
                        ReadRecordsRequest(
                            recordType = NutritionRecord::class,
                            timeRangeFilter = nutFilter,
                            ascendingOrder = false
                        )
                    )
                    val seenNames = HashSet<String>()
                    for (rec in res.records) {
                        val name = rec.name?.trim() ?: ""
                        val kcal = rec.energy?.inKilocalories ?: 0.0
                        if (name.isEmpty() || kcal <= 0.0) continue
                        val key = "${name.lowercase()}-${Math.round(kcal)}"
                        if (!seenNames.add(key)) continue
                        val obj = JSObject()
                        obj.put("id", "sh-${rec.metadata.id}")
                        obj.put("name", name)
                        obj.put("calories", Math.round(kcal).toInt())
                        obj.put("carbs", Math.round((rec.totalCarbohydrate?.inGrams ?: 0.0) * 10.0) / 10.0)
                        obj.put("protein", Math.round((rec.protein?.inGrams ?: 0.0) * 10.0) / 10.0)
                        obj.put("fat", Math.round((rec.totalFat?.inGrams ?: 0.0) * 10.0) / 10.0)
                        obj.put("sugar", Math.round((rec.sugar?.inGrams ?: 0.0) * 10.0) / 10.0)
                        obj.put("sodium", Math.round((rec.sodium?.inGrams ?: 0.0) * 1000.0).toInt())
                        obj.put("sourceApp", rec.metadata.dataOrigin.packageName)
                        samsungFoodsArr.put(obj)
                        if (samsungFoodsArr.length() >= 80) break
                    }
                } catch (_: Exception) {}
                ret.put("samsungLoggedFoods", samsungFoodsArr)

                call.resolve(ret)
            } catch (e: Exception) {
                call.reject("헬스 커넥트 통합 조회 오류: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun writeWaterIntake(call: PluginCall) {
        val amountMl = (call.getInt("amountMl") ?: 250).coerceIn(50, 2000)
        val ctx = context
        scope.launch {
            try {
                val client = HealthConnectClient.getOrCreate(ctx)
                val now = Instant.now()
                val offset = ZoneOffset.systemDefault().rules.getOffset(now)
                val record = HydrationRecord(
                    volume = Volume.milliliters(amountMl.toDouble()),
                    startTime = now.minusSeconds(10),
                    startZoneOffset = offset,
                    endTime = now,
                    endZoneOffset = offset,
                    metadata = Metadata.manualEntry()
                )
                client.insertRecords(listOf(record))
                val ret = JSObject()
                ret.put("written", true)
                ret.put("amountMl", amountMl)
                call.resolve(ret)
            } catch (e: Exception) {
                val ret = JSObject()
                ret.put("written", false)
                ret.put("error", e.message ?: "수분 기록 권한 필요")
                call.resolve(ret)
            }
        }
    }

    @PluginMethod
    fun writeMealNutrition(call: PluginCall) {
        val name = call.getString("name", "")?.trim() ?: ""
        val slot = call.getString("slot", "snack") ?: "snack"
        val eatenAtMs = call.getLong("eatenAtMs") ?: System.currentTimeMillis()
        val calories = (call.getDouble("calories") ?: 0.0).coerceAtLeast(0.0)
        val carbs = (call.getDouble("carbs") ?: 0.0).coerceAtLeast(0.0)
        val protein = (call.getDouble("protein") ?: 0.0).coerceAtLeast(0.0)
        val fat = (call.getDouble("fat") ?: 0.0).coerceAtLeast(0.0)
        val sugar = (call.getDouble("sugar") ?: 0.0).coerceAtLeast(0.0)
        val sodiumMg = (call.getDouble("sodium") ?: 0.0).coerceAtLeast(0.0)

        if (name.isEmpty() || calories <= 0.0) {
            val ret = JSObject()
            ret.put("written", false)
            call.resolve(ret)
            return
        }

        val mealType = when (slot) {
            "breakfast" -> MealType.MEAL_TYPE_BREAKFAST
            "lunch" -> MealType.MEAL_TYPE_LUNCH
            "dinner" -> MealType.MEAL_TYPE_DINNER
            "snack" -> MealType.MEAL_TYPE_SNACK
            else -> MealType.MEAL_TYPE_UNKNOWN
        }

        val ctx = context
        scope.launch {
            try {
                val client = HealthConnectClient.getOrCreate(ctx)
                val endInst = Instant.ofEpochMilli(eatenAtMs)
                val startInst = endInst.minusSeconds(60)
                val offset = ZoneOffset.systemDefault().rules.getOffset(endInst)
                val record = NutritionRecord(
                    name = name,
                    mealType = mealType,
                    energy = Energy.kilocalories(calories),
                    totalCarbohydrate = Mass.grams(carbs),
                    protein = Mass.grams(protein),
                    totalFat = Mass.grams(fat),
                    sugar = if (sugar > 0.0) Mass.grams(sugar) else null,
                    sodium = if (sodiumMg > 0.0) Mass.grams(sodiumMg / 1000.0) else null,
                    startTime = startInst,
                    startZoneOffset = offset,
                    endTime = endInst,
                    endZoneOffset = offset,
                    metadata = Metadata.manualEntry()
                )
                client.insertRecords(listOf(record))
                val ret = JSObject()
                ret.put("written", true)
                call.resolve(ret)
            } catch (e: Exception) {
                val ret = JSObject()
                ret.put("written", false)
                ret.put("error", e.message ?: "식단 쓰기 권한 필요")
                call.resolve(ret)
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
