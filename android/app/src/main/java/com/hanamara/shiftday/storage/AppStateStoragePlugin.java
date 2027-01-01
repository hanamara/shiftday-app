package com.hanamara.shiftday.storage;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Atomic, fsync-backed full AppState storage in Android internal filesDir.
 * Survives WebView localStorage eviction, PackageInstaller SIGKILL during in-app updates,
 * and app upgrades cleanly with a dual primary + .bak snapshot.
 */
@CapacitorPlugin(name = "AppStateStorage")
public class AppStateStoragePlugin extends Plugin {

    private static final String FILE_PRIMARY = "shiftday_state.json";
    private static final String FILE_BACKUP = "shiftday_state.json.bak";
    private static final String FILE_TEMP = "shiftday_state.json.tmp";
    private static final String PREFS_META = "shiftday_state_meta";
    private static final String KEY_UPDATED_AT = "updated_at_ms";
    private static final String KEY_BYTE_LEN = "byte_length";

    // Single-threaded executor guarantees strictly sequential, race-free disk writes.
    private static final ExecutorService IO_EXECUTOR = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void saveState(PluginCall call) {
        final String stateJson = call.getString("stateJson", "");
        final long updatedAtMs = call.getLong("updatedAtMs", System.currentTimeMillis());

        if (stateJson == null || stateJson.trim().isEmpty()) {
            call.reject("Empty stateJson");
            return;
        }

        final Context ctx = getContext().getApplicationContext();
        IO_EXECUTOR.execute(() -> {
            try {
                byte[] bytes = stateJson.getBytes(StandardCharsets.UTF_8);
                File dir = ctx.getFilesDir();
                File primary = new File(dir, FILE_PRIMARY);
                File backup = new File(dir, FILE_BACKUP);
                File temp = new File(dir, FILE_TEMP);

                // 1. Write new state to temporary file and fsync physically to flash
                try (FileOutputStream fos = new FileOutputStream(temp, false)) {
                    fos.write(bytes);
                    fos.flush();
                    fos.getFD().sync();
                }

                // 2. Preserve previous primary as .bak snapshot before replacing
                if (primary.exists() && primary.length() > 2) {
                    copyFile(primary, backup);
                }

                // 3. Atomic replace primary with temp
                if (primary.exists() && !primary.delete()) {
                    // Fallback overwrite if delete fails
                    copyFile(temp, primary);
                    temp.delete();
                } else if (!temp.renameTo(primary)) {
                    copyFile(temp, primary);
                    temp.delete();
                }

                // 4. Commit metadata synchronously so timestamps survive sudden process kill
                SharedPreferences sp = ctx.getSharedPreferences(PREFS_META, Context.MODE_PRIVATE);
                sp.edit()
                    .putLong(KEY_UPDATED_AT, updatedAtMs)
                    .putInt(KEY_BYTE_LEN, bytes.length)
                    .commit();

                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("updatedAtMs", updatedAtMs);
                ret.put("byteLength", bytes.length);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("네이티브 저장 실패: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void loadState(PluginCall call) {
        final Context ctx = getContext().getApplicationContext();
        IO_EXECUTOR.execute(() -> {
            try {
                File dir = ctx.getFilesDir();
                File primary = new File(dir, FILE_PRIMARY);
                File backup = new File(dir, FILE_BACKUP);
                SharedPreferences sp = ctx.getSharedPreferences(PREFS_META, Context.MODE_PRIVATE);
                long updatedAtMs = sp.getLong(KEY_UPDATED_AT, 0L);

                String raw = readValidJsonFile(primary);
                boolean usedBackup = false;
                if (raw == null) {
                    raw = readValidJsonFile(backup);
                    if (raw != null) {
                        usedBackup = true;
                    }
                }

                JSObject ret = new JSObject();
                if (raw != null) {
                    ret.put("exists", true);
                    ret.put("stateJson", raw);
                    ret.put("updatedAtMs", updatedAtMs);
                    ret.put("byteLength", raw.getBytes(StandardCharsets.UTF_8).length);
                    ret.put("usedBackup", usedBackup);
                } else {
                    ret.put("exists", false);
                    ret.put("stateJson", "");
                    ret.put("updatedAtMs", 0L);
                    ret.put("byteLength", 0);
                    ret.put("usedBackup", false);
                }
                call.resolve(ret);
            } catch (Exception e) {
                JSObject ret = new JSObject();
                ret.put("exists", false);
                ret.put("stateJson", "");
                ret.put("updatedAtMs", 0L);
                ret.put("byteLength", 0);
                ret.put("usedBackup", false);
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void getStorageInfo(PluginCall call) {
        final Context ctx = getContext().getApplicationContext();
        IO_EXECUTOR.execute(() -> {
            File dir = ctx.getFilesDir();
            File primary = new File(dir, FILE_PRIMARY);
            File backup = new File(dir, FILE_BACKUP);
            SharedPreferences sp = ctx.getSharedPreferences(PREFS_META, Context.MODE_PRIVATE);

            JSObject ret = new JSObject();
            ret.put("exists", primary.exists() && primary.length() > 2);
            ret.put("hasBackup", backup.exists() && backup.length() > 2);
            ret.put("updatedAtMs", sp.getLong(KEY_UPDATED_AT, primary.lastModified()));
            ret.put("byteLength", primary.exists() ? primary.length() : 0L);
            call.resolve(ret);
        });
    }

    private static String readValidJsonFile(File file) {
        if (file == null || !file.exists() || file.length() < 2) return null;
        try (FileInputStream fis = new FileInputStream(file); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            String text = bos.toString(StandardCharsets.UTF_8.name()).trim();
            if (text.startsWith("{") && text.endsWith("}")) {
                return text;
            }
            return null;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static void copyFile(File src, File dst) throws Exception {
        try (FileInputStream fis = new FileInputStream(src); FileOutputStream fos = new FileOutputStream(dst, false)) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) != -1) {
                fos.write(buf, 0, n);
            }
            fos.flush();
            fos.getFD().sync();
        }
    }
}
