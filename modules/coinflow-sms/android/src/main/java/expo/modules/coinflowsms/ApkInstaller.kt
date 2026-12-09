package expo.modules.coinflowsms

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

/**
 * FILE PURPOSE
 * ------------
 * The native half of "App updates" (SPEC-implementation.md §47.5, CR-44): a streaming SHA-256 of the downloaded APK and
 * the hand-off to Android's `PackageInstaller`. Like the rest of this module it does no parsing, no database and no
 * notification work; it hands one outcome string back to JS (`installed` / `cancelled` / `signature` / `storage` /
 * `failed`). The confirm screen that appears in between is Android's own — an app cannot install silently.
 *
 * The result arrives on [InstallResultReceiver], a manifest-declared receiver reached through an *explicit* intent, because
 * Android 14 rejects mutable PendingIntents with implicit intents (the installer has to add extras to ours).
 */
object ApkInstaller {
  private const val TAG = "CoinflowSms"
  const val ACTION = "expo.modules.coinflowsms.INSTALL_RESULT"

  @Volatile
  private var pending: ((String) -> Unit)? = null

  /** Lower-case hex SHA-256 of a file, read in 64 KB chunks (the APK is ~43 MB); null when it cannot be read. */
  fun sha256(path: String): String? =
    try {
      val digest = MessageDigest.getInstance("SHA-256")
      FileInputStream(File(path)).use { input ->
        val buffer = ByteArray(64 * 1024)
        while (true) {
          val read = input.read(buffer)
          if (read < 0) break
          digest.update(buffer, 0, read)
        }
      }
      digest.digest().joinToString("") { "%02x".format(it) }
    } catch (e: Exception) {
      // No path / PII in the log — class name only (§17.2 / P-9).
      Log.w(TAG, "sha256 failed: ${e.javaClass.simpleName}")
      null
    }

  /** Streams the APK into a `PackageInstaller` session and commits it; [done] is called once with the outcome. */
  fun install(ctx: Context, path: String, done: (String) -> Unit) {
    val file = File(path)
    if (!file.isFile) {
      done("failed")
      return
    }
    val app = ctx.applicationContext
    pending = done
    Thread {
      try {
        val installer = app.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setSize(file.length())
        val sessionId = installer.createSession(params)
        installer.openSession(sessionId).use { session ->
          FileInputStream(file).use { input ->
            session.openWrite("coinflow.apk", 0, file.length()).use { out ->
              input.copyTo(out)
              session.fsync(out)
            }
          }
          val intent = Intent(app, InstallResultReceiver::class.java).setAction(ACTION)
          var flags = PendingIntent.FLAG_UPDATE_CURRENT
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags = flags or PendingIntent.FLAG_MUTABLE
          val pendingIntent = PendingIntent.getBroadcast(app, sessionId, intent, flags)
          session.commit(pendingIntent.intentSender)
        }
      } catch (e: Exception) {
        Log.w(TAG, "install failed: ${e.javaClass.simpleName}")
        finish(if (e is java.io.IOException && (e.message ?: "").contains("ENOSPC")) "storage" else "failed")
      }
    }.start()
  }

  /** Called by [InstallResultReceiver] for every status Android reports. */
  @Suppress("DEPRECATION")
  fun onStatus(ctx: Context, intent: Intent) {
    when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        // Android's confirm screen. If the user dismisses it, a STATUS_FAILURE_ABORTED follows.
        val confirm: Intent? =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
          } else {
            intent.getParcelableExtra(Intent.EXTRA_INTENT)
          }
        if (confirm == null) {
          finish("failed")
        } else {
          confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          try {
            ctx.applicationContext.startActivity(confirm)
          } catch (e: Exception) {
            Log.w(TAG, "confirm screen failed: ${e.javaClass.simpleName}")
            finish("failed")
          }
        }
      }
      PackageInstaller.STATUS_SUCCESS -> finish("installed")
      PackageInstaller.STATUS_FAILURE_ABORTED -> finish("cancelled")
      PackageInstaller.STATUS_FAILURE_STORAGE -> finish("storage")
      // Signed with a different key, or conflicts with the installed copy.
      PackageInstaller.STATUS_FAILURE_INCOMPATIBLE, PackageInstaller.STATUS_FAILURE_CONFLICT -> finish("signature")
      else -> {
        Log.w(TAG, "install status $status")
        finish("failed")
      }
    }
  }

  private fun finish(result: String) {
    val callback = pending
    pending = null
    callback?.invoke(result)
  }
}

/** Receives the `PackageInstaller` status broadcasts (declared in the manifest by the config plugin; not exported). */
class InstallResultReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ApkInstaller.ACTION) ApkInstaller.onStatus(context, intent)
  }
}
