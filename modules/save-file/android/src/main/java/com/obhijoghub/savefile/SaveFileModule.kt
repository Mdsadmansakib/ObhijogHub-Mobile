package com.obhijoghub.savefile

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException
import java.io.Serializable

/** Opens Android's own "Save to" screen and copies one of the app's files to the chosen place. */
class SaveFileModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SaveFile")

    lateinit var launcher: AppContextActivityResultLauncher<NewFile, String>

    RegisterActivityContracts {
      launcher = registerForActivityResult(SaveContract())
    }

    // Resolves to false when the person backs out of the screen.
    AsyncFunction("save") Coroutine { source: Uri, name: String, mimeType: String ->
      val chosen = launcher.launch(NewFile(name, mimeType))
      if (chosen.isEmpty()) return@Coroutine false
      withContext(Dispatchers.IO) { copy(source, Uri.parse(chosen)) }
      true
    }
  }

  private fun copy(source: Uri, target: Uri) {
    val resolver = context.contentResolver
    try {
      val input = resolver.openInputStream(source) ?: throw IOException("Cannot read the file")
      input.use { from ->
        val output = resolver.openOutputStream(target) ?: throw IOException("Cannot write the file")
        output.use { to -> from.copyTo(to) }
      }
    } catch (cause: Exception) {
      // Android has already made an empty file with this name: do not leave it looking complete.
      runCatching { DocumentsContract.deleteDocument(resolver, target) }
      throw cause
    }
  }
}

internal data class NewFile(val name: String, val mimeType: String) : Serializable

/** Gives back the chosen address, or an empty text when nothing was chosen. */
internal class SaveContract : AppContextActivityResultContract<NewFile, String> {
  override fun createIntent(context: Context, input: NewFile): Intent =
    Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = input.mimeType
      putExtra(Intent.EXTRA_TITLE, input.name)
    }

  override fun parseResult(input: NewFile, resultCode: Int, intent: Intent?): String =
    if (resultCode == Activity.RESULT_OK) intent?.data?.toString().orEmpty() else ""
}
