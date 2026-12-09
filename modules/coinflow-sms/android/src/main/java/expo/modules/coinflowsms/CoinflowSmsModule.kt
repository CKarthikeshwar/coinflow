package expo.modules.coinflowsms

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.provider.Telephony
import android.util.Log
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * FILE PURPOSE
 * ------------
 * The one native module CoinFlow's JS code can call directly. Mostly for
 * checking/requesting the `RECEIVE_SMS`/`READ_SMS` permissions and checking whether SMS capture
 * is supported at all — it deliberately does NOT do any parsing/DB/notification work itself, that
 * entire flow runs through `SmsReceiver` + `CoinflowSmsHeadlessTaskService` (this same folder)
 * instead, triggered by Android itself, not by a JS call into this module.
 *
 * The one exception is `getRecentInboxMessagesAsync` (SPEC-implementation.md §17.8, CR-10) — a
 * read-only query against Android's own shared SMS store, backing the reconciliation sweep that
 * catches a message whose `SMS_RECEIVED` broadcast got swallowed by another app (e.g. Truecaller)
 * before `SmsReceiver` ever ran. Still no parsing/DB/notification work here — it just hands rows
 * back to JS, same in-memory-only handling as the receiver (P-9).
 *
 * WHERE IT FITS
 * -------------
 * `modules/coinflow-sms/src/index.ts` is the JS wrapper that calls into this module's functions;
 * `src/services/sms.ts` is the one place in the app's own `src/` code allowed to import that JS
 * wrapper.
 */
class CoinflowSmsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CoinflowSms")

    Function("isSupported") {
      true
    }

    // Arms the SMS-store watcher job (SmsStoreJobService, CR-16). Idempotent: an already-pending job is
    // left alone. Returns whether a job is scheduled (false, e.g., before READ_SMS is granted).
    Function("armSmsStoreTrigger") {
      val ctx = appContext.reactContext ?: return@Function false
      SmsStoreTrigger.schedule(ctx)
    }

    AsyncFunction("getPermissionsAsync") { promise: Promise ->
      Permissions.getPermissionsWithPermissionsManager(
        appContext.permissions,
        promise,
        Manifest.permission.RECEIVE_SMS,
        Manifest.permission.READ_SMS
      )
    }

    AsyncFunction("requestPermissionsAsync") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(
        appContext.permissions,
        promise,
        Manifest.permission.RECEIVE_SMS,
        Manifest.permission.READ_SMS
      )
    }

    // --- Sending (SPEC-implementation.md §42.3, IMP-081/098) ---------------------------------------------------
    // SEND_SMS is optional and requested just-in-time (only when the user sends a split request), separately from
    // RECEIVE_SMS / READ_SMS above so that declining it never affects detection.
    AsyncFunction("getSendSmsPermissionAsync") { promise: Promise ->
      Permissions.getPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.SEND_SMS)
    }

    AsyncFunction("requestSendSmsPermissionAsync") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.SEND_SMS)
    }

    // Resolves "sent" | "failed" — never rejects, so a send problem is data for the UI, not an exception.
    AsyncFunction("sendSmsAsync") { phone: String, text: String, promise: Promise ->
      val ctx = appContext.reactContext
      if (ctx == null ||
        ctx.checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED
      ) {
        promise.resolve("failed")
      } else {
        SmsSender.send(ctx, phone, text) { result -> promise.resolve(result) }
      }
    }

    // --- Widgets (SPEC-implementation.md §44.3) ------------------------------------------------------------------
    // JS writes the snapshot; the providers only ever render it (IMP-091). Never throws.
    Function("publishWidgetSnapshot") { json: String ->
      val ctx = appContext.reactContext ?: return@Function false
      WidgetStore.publish(ctx, json)
    }

    // --- App updates (SPEC-implementation.md §47.5, CR-44) ---------------------------------------------------------
    // Whether Android's per-app "Install unknown apps" switch is on (always true below API 26, where there is none).
    Function("canInstallPackages") {
      val ctx = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) true else ctx.packageManager.canRequestPackageInstalls()
    }

    // Opens that switch's page for this app. Returns false if it could not be opened.
    Function("openInstallPermissionSettings") {
      val ctx = appContext.reactContext ?: return@Function false
      try {
        val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(intent)
        true
      } catch (e: Exception) {
        Log.w("CoinflowSms", "install settings not opened: ${e.javaClass.simpleName}")
        false
      }
    }

    // Streaming SHA-256 of the downloaded APK (null if unreadable). Runs off the main thread.
    AsyncFunction("sha256FileAsync") { path: String -> ApkInstaller.sha256(path) }

    // Hands the APK to Android's PackageInstaller; resolves "installed" | "cancelled" | "signature" | "storage" | "failed".
    AsyncFunction("installApkAsync") { path: String, promise: Promise ->
      val ctx = appContext.reactContext
      if (ctx == null) promise.resolve("failed") else ApkInstaller.install(ctx, path) { result -> promise.resolve(result) }
    }

    AsyncFunction("getRecentInboxMessagesAsync") { sinceEpochMs: Double, promise: Promise ->
      val results = mutableListOf<Map<String, Any>>()
      try {
        val resolver = appContext.reactContext?.contentResolver
        val projection = arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.DATE, Telephony.Sms.DATE_SENT, Telephony.Sms.BODY)
        val selection = "${Telephony.Sms.DATE} >= ?"
        val selectionArgs = arrayOf(sinceEpochMs.toLong().toString())
        val sortOrder = "${Telephony.Sms.DATE} ASC"

        resolver?.query(
          Telephony.Sms.Inbox.CONTENT_URI,
          projection,
          selection,
          selectionArgs,
          sortOrder
        )?.use { cursor ->
          val addressIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
          val dateIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.DATE)
          val sentIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.DATE_SENT)
          val bodyIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.BODY)
          while (cursor.moveToNext()) {
            val sender = cursor.getString(addressIdx) ?: continue
            // The live receiver stamps a message with the sender's timestamp (`SmsMessage.timestampMillis`, which Android
            // stores as DATE_SENT). Using DATE here (when the phone wrote it, sometimes minutes later) gave the same SMS a
            // different minute — and so a different dedupe key — on the two paths, and it was recorded twice.
            val sent = cursor.getLong(sentIdx)
            val stamp = if (sent > 0) sent else cursor.getLong(dateIdx)
            results.add(
              mapOf(
                "sender" to sender,
                "body" to (cursor.getString(bodyIdx) ?: ""),
                "timestampMs" to stamp.toDouble()
              )
            )
          }
        }
      } catch (e: Exception) {
        // No PII in the log — class name only (§17.2 / P-9).
        Log.w("CoinflowSms", "Inbox query dropped: ${e.javaClass.simpleName}")
      }
      promise.resolve(results)
    }
  }
}
