# Text to File Saver (Chrome extension)

Paste text, type a file name, pick an extension, click **Save**. The file is written straight into your chosen folder.

## Install

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Pin the extension. Clicking its icon opens it in Chrome's side panel.

## Use

1. Paste text into the **Text** box.
2. Enter a **File name** (for example `meeting-notes`).
3. Pick an **Extension**. The last one you used is remembered. Choose **Custom…** for any other extension.
4. Click **Save** (or press ⌘S / Ctrl+S).

### Open and edit an existing file

- **Search box**: type part of a file name to find files in your chosen folder and its subfolders, up to 4 levels deep. Hidden files and folders such as `node_modules` and `.git` are skipped. Click a result, or press Enter to open the first one.
- **Open file…**: pick any file on your computer.

The file's text, name and extension fill the form, and a blue bar shows which file you're editing. Then:

- **Save changes to <file>** (or ⌘S / Ctrl+S) writes your edits back to that same file. If something else changed the file after you opened it, you're asked before it's overwritten.
- **Save as new file** saves a copy using the name, extension and destination in the form.
- **Close** stops editing. You're asked first if you have unsaved changes.

The open file is remembered if you close the panel.

### Destination

- **Choose folder…** opens a folder dialog that starts on your Desktop. Pick or create a folder there (for example `Desktop/TextSaver`). Chrome remembers it, and later saves go there with no dialog.
  Chrome may ask once per browser session to confirm write access. Choose **Allow on every visit** if it's offered.
- **Use default** forgets the chosen folder. Files then go to `Downloads/<subfolder>`. The subfolder is `TextSaver` unless you change it.

Why the folder dialog? Chrome doesn't let extensions write to a typed path such as `~/Desktop/...`. An extension can write only to a folder you've picked in a dialog, or under your Downloads folder.

### Options

- **Overwrite if a file with that name exists**: when off, a new file is saved as `name (1).ext`, `name (2).ext`, and so on.
- **Clear text after saving**: empties the form after a save.
- Your pasted text and file name are kept as a draft if you close the panel.
