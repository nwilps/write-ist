//! Write-ist's shell.
//!
//! It opens a window onto the system webview and registers the two plugins the
//! application reaches the outside world through. The engine is TypeScript and
//! runs in the webview (ADR-0024), so the only traffic across this boundary is
//! reading and writing files and asking the writer to choose one. A third,
//! window-state, keeps the window's size and place, and whether it was full
//! screen, from one run to the next (for Write-ist on a TV); on Windows only.
//! Needs more thought: whether Write-ist should remember the window's size and
//! place at all is not settled (Noah). Some writers may want it, on Linux too
//! later, so it stays Windows-only until that is decided.
//!
//! `commit_write` is here because the plugin cannot do what ADR-0008 rule 5
//! asks for, `move_folder` because the plugin's rename replaces an empty folder
//! without a word, `remove_empty_folder` so that the application is never
//! given the plugin's recursive remove, and `exile_project`, the one erase,
//! which takes only a single checked project out of the Graveyard (`folders.rs`). The five `spell_*` commands are here
//! because spellcheck is ours, in Rust, off the thread that draws (ADR-0032):
//! see `spelling.rs`. `key_log_*` write the key timing log, a diagnostic that is
//! off unless `WRITE_IST_KEY_LOG` asks for it (`key_log.rs`). The four
//! `update_*` commands are Settings ▸ General ▸ About's: the updater plugin is
//! registered, but **nothing reaches the network until the writer clicks Check
//! for Updates or Update Write-ist** (`updates.rs`). Nothing in `setup` touches it.

pub mod folders;
pub mod key_log;
pub mod spelling;
#[cfg(desktop)]
pub mod updates;

use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// The newest write that has landed on each path, by the number the webview
/// gave it.
///
/// The webview gives up on a write that takes too long (#64), so that a disk
/// that never answers cannot hold the writer in the application. Giving up does
/// not stop the write: it may still land, seconds later, after a newer save has
/// already put the writer's later words on disk. This is what refuses it.
#[derive(Default)]
struct Landed(Mutex<HashMap<PathBuf, u64>>);

/// Finish an atomic write: **flush, then rename** (ADR-0008 rule 5).
///
/// The rule is *temp, flush, rename*, and the middle word is the one that needs
/// this command. `@tauri-apps/plugin-fs` writes the temporary file and renames
/// it, and exposes no way to flush between the two — so without this, a rename
/// can land against bytes the disk has not written yet, and a power cut leaves
/// the manuscript's name pointing at an empty or partial file. That is the
/// failure the rule exists to prevent, and it is not the one the rename alone
/// prevents.
///
/// The parent directory is flushed as well, because the rename *is* a directory
/// entry: the file's own bytes being durable does not make the name that now
/// refers to them durable. Unix only — Windows has no directory handle to sync
/// and its rename is already ordered — and slice 1 ships Linux (ADR-0001).
///
/// **`sequence` orders the writes to one path**, and a write numbered below one
/// that has already landed is thrown away rather than renamed over it. That is
/// not a failure — the newer words are on disk — so it answers `Ok`.
///
/// **Run off the main thread** (`async`). A command without it runs on the
/// thread that draws the window, so a flush the disk takes its time over would
/// freeze the window with it.
#[tauri::command(async)]
fn commit_write(
    temporary: String,
    path: String,
    sequence: u64,
    landed: tauri::State<'_, Landed>,
) -> Result<(), String> {
    commit(&landed, Path::new(&temporary), Path::new(&path), sequence)
        .map_err(|error| error.to_string())
}

fn commit(landed: &Landed, temporary: &Path, path: &Path, sequence: u64) -> std::io::Result<()> {
    // Held across the flush and the rename, so two writes to one path finish
    // one at a time and the check below cannot go stale while one is running.
    // A panic elsewhere while holding it leaves the map as it was, which is
    // still true, so a poisoned lock is taken rather than refused.
    let mut landed = landed.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner());

    if landed.get(path).is_some_and(|&newest| newest >= sequence) {
        return fs::remove_file(temporary);
    }

    OpenOptions::new().write(true).open(temporary)?.sync_all()?;
    fs::rename(temporary, path)?;

    #[cfg(unix)]
    if let Some(folder) = path.parent() {
        fs::File::open(folder)?.sync_all()?;
    }

    landed.insert(path.to_path_buf(), sequence);
    Ok(())
}

/// Let a file the writer chose in a save dialog be written the way every file
/// is: **through a temporary file of its own beside it** (`commit_write`).
///
/// The dialog lets the webview write the one file the writer chose, and only
/// that one. Inside the home folder the temporary file is allowed anyway; on
/// another disk (`/Volumes/…` on a Mac, `/media/…` on Linux) it is not, and an
/// export there failed before a byte was written. This allows the temporary
/// file, and only when it is that file's own (`is_temporary_for`) and the
/// file itself is already allowed — so it lets nothing new be written.
#[tauri::command]
fn allow_write_beside(app: tauri::AppHandle, temporary: String, path: String) -> Result<(), String> {
    use tauri_plugin_fs::FsExt;
    let (temporary, path) = (Path::new(&temporary), Path::new(&path));
    if !is_temporary_for(temporary, path) {
        return Err("That is not the file's own temporary file.".to_string());
    }
    let scope = app.fs_scope();
    if !scope.is_allowed(path) {
        return Err("Write-ist was not given that file.".to_string());
    }
    scope.allow_file(temporary).map_err(|error| error.to_string())
}

/// Whether `temporary` is `path`'s own temporary file: in the same folder,
/// named `<its name>.writing-<number>`, as `app/src/tauri-filesystem.ts` names it.
fn is_temporary_for(temporary: &Path, path: &Path) -> bool {
    let (Some(name), Some(own)) = (path.file_name(), temporary.file_name()) else {
        return false;
    };
    let (Some(name), Some(own)) = (name.to_str(), own.to_str()) else {
        return false;
    };
    temporary.parent() == path.parent()
        && own
            .strip_prefix(name)
            .and_then(|rest| rest.strip_prefix(".writing-"))
            .is_some_and(|number| !number.is_empty() && number.bytes().all(|b| b.is_ascii_digit()))
}

/// Whether nothing is there at all — as opposed to something Write-ist may not
/// look at.
///
/// The plugin's `exists` answers "no" for both. On a Mac that matters: a writer
/// who answers *Don't Allow* when macOS asks whether Write-ist may use the
/// Documents folder got an empty Home, as on a first run, and no reason. This
/// answers `true` only when the path is truly absent, and fails, saying why,
/// when the system refused to say. Only inside the home folder, which is all
/// the webview may read (`capabilities/default.json`).
#[tauri::command(async)]
fn is_absent(app: tauri::AppHandle, path: String) -> Result<bool, String> {
    use tauri::Manager;
    let home = app.path().home_dir().map_err(|error| error.to_string())?;
    absent_within(&home, Path::new(&path))
}

/// `is_absent`, given the home folder.
///
/// A path outside home is refused even when it is simply missing, where
/// `readDirectory` once read any missing folder as empty. That is on purpose:
/// the plugin's `exists` already refuses every path outside its scope, so the
/// only folders this turns from empty into an error are missing ones in app
/// data kept outside home, and Write-ist lists none of those. Answering for
/// them would let the webview ask about any path on the disk.
fn absent_within(home: &Path, path: &Path) -> Result<bool, String> {
    if !path.starts_with(home) {
        return Err("Write-ist only looks inside your home folder.".to_string());
    }
    absent(path).map_err(|error| refused(&error))
}

fn absent(path: &Path) -> std::io::Result<bool> {
    path.try_exists().map(|there| !there)
}

/// What to tell the writer when the system would not let Write-ist in.
fn refused(error: &std::io::Error) -> String {
    if error.kind() != std::io::ErrorKind::PermissionDenied {
        return error.to_string();
    }
    if cfg!(target_os = "macos") {
        "macOS has not allowed Write-ist to use this folder. You can allow it in System Settings ▸ Privacy & Security ▸ Files & Folders, then reopen Write-ist.".to_string()
    } else {
        format!("The system did not allow Write-ist to use this folder. {error}")
    }
}

/// The folder inside `Documents` that holds every project (ADR-0016), as
/// `PROJECTS_FOLDER` in `app/src/tauri-filesystem.ts` names it.
const PROJECTS_FOLDER: &str = "write-ist";

/// Move a project's folder — renaming it, or putting it in the `Graveyard` —
/// **without ever replacing, copying or deleting anything**.
///
/// The plugin's `rename` is `rename(2)`, which puts a folder over an empty
/// folder at the destination without a word. This refuses that, refuses to
/// move anything outside the projects folder, and refuses a move across disks
/// rather than copy and delete.
#[tauri::command(async)]
fn move_folder(app: tauri::AppHandle, from: String, to: String) -> Result<(), String> {
    let root = projects_folder(&app)?;
    folders::move_within(&root, Path::new(&from), Path::new(&to)).map_err(|error| {
        if folders::crosses_disks(&error) {
            "It would have to be copied to another disk, and Write-ist does not do that.".to_string()
        } else {
            error.to_string()
        }
    })
}

/// Remove a folder in the projects folder, **only if it is empty**.
#[tauri::command(async)]
fn remove_empty_folder(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let root = projects_folder(&app)?;
    folders::remove_empty_within(&root, Path::new(&path)).map_err(|error| error.to_string())
}

/// Exile: erase one project in the Graveyard, for good (ADR-0044). Only a real
/// folder directly inside `~/Documents/write-ist/Graveyard/` whose `project.md`
/// holds `project_id` now; everything else is refused and left as it was
/// (`folders::exile_within`). The ledger is in app data, outside every bundle,
/// and is never touched (ADR-0017).
#[tauri::command(async)]
fn exile_project(app: tauri::AppHandle, path: String, project_id: String) -> Result<(), String> {
    let root = projects_folder(&app)?;
    folders::exile_within(&root, Path::new(&path), &project_id).map_err(|error| error.to_string())
}

/// Move a file inside the projects folder, never over another
/// (`folders::move_file_within`): renaming a note.
#[tauri::command(async)]
fn move_file(app: tauri::AppHandle, from: String, to: String) -> Result<(), String> {
    let root = projects_folder(&app)?;
    folders::move_file_within(&root, Path::new(&from), Path::new(&to)).map_err(|error| error.to_string())
}

/// Delete one file, for good, directly inside the folder `folder` of a
/// project — a folder a workspace declared in its manifest (ADR-0045) — and
/// nothing else (`folders::remove_file_within`).
#[tauri::command(async)]
fn remove_workspace_file(app: tauri::AppHandle, path: String, folder: String) -> Result<(), String> {
    let root = projects_folder(&app)?;
    folders::remove_file_within(&root, Path::new(&path), &folder).map_err(|error| error.to_string())
}

fn projects_folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    Ok(app
        .path()
        .document_dir()
        .map_err(|error| error.to_string())?
        .join(PROJECTS_FOLDER))
}

/// Which of these words the dictionary does not know.
///
/// `async`, so Tauri runs it on its thread pool and never on the thread that
/// draws the window; the webview does not wait on it while the writer types.
#[tauri::command(async)]
fn spell_misspelled(words: Vec<String>, engine: tauri::State<'_, spelling::Engine>) -> Result<Vec<String>, String> {
    Ok(engine.get()?.misspelled(&words))
}

/// What a word might have been, best first.
#[tauri::command(async)]
fn spell_suggest(word: String, engine: tauri::State<'_, spelling::Engine>) -> Result<Vec<String>, String> {
    Ok(engine.get()?.suggest(&word))
}

/// Add a word to the writer's own dictionary, for good. Answers whether it was new.
#[tauri::command(async)]
fn spell_add_word(word: String, engine: tauri::State<'_, spelling::Engine>) -> Result<bool, String> {
    engine.get()?.add_word(&word)
}

/// Take a word back out of the writer's own dictionary (an undone Add to
/// Dictionary). Answers whether it was there; the shipped words never move.
#[tauri::command(async)]
fn spell_remove_word(word: String, engine: tauri::State<'_, spelling::Engine>) -> Result<bool, String> {
    engine.get()?.remove_word(&word)
}

/// The writer's own words, sorted: Settings ▸ Dictionary's list. Reads only.
#[tauri::command(async)]
fn spell_words(engine: tauri::State<'_, spelling::Engine>) -> Result<Vec<String>, String> {
    engine.get()?.words()
}

/// Linux draws no title bar (ADR-0036). `tauri.linux.conf.json` says so, but a
/// stale build or a toolkit that draws its own client-side bar on Wayland can
/// leave one anyway, so the window is told again once it exists. Other
/// platforms keep the operating system's bar.
#[cfg(target_os = "linux")]
fn drop_title_bar(app: &mut tauri::App) {
    use tauri::Manager;
    if let Some(window) = app.get_webview_window("main") {
        if let Err(error) = window.set_decorations(false) {
            eprintln!("Write-ist could not remove the title bar: {error}");
        }
    }
}

#[cfg(not(target_os = "linux"))]
fn drop_title_bar(_app: &mut tauri::App) {}

/// What the webview is told when one of the menu bar's items that are the
/// application's own is chosen (`mac_menu_bar`): `main.ts` listens for it.
#[cfg(target_os = "macos")]
const MAC_MENU_EVENT: &str = "mac-menu";

/// The ids of the menu bar's own items, which are also what `MAC_MENU_EVENT` says.
#[cfg(target_os = "macos")]
const SETTINGS_ON_MACOS: &str = "settings";
#[cfg(target_os = "macos")]
const CLOSE_ON_MACOS: &str = "close";
#[cfg(target_os = "macos")]
const QUIT_ON_MACOS: &str = "quit";

/// **The macOS menu bar** (2026-12-06): Tauri's default, with three items of
/// the application's own in place of the system's.
///
/// - **Quit Write-ist (⌘Q)** closes the window, as its close button does, so
///   the project closes and saves first (ADR-0028). The system's Quit sends
///   `terminate:`, which ends the application at once: no close request
///   reaches the window, so `main.ts` never closed the project, whatever was
///   typed in autosave's last pause was lost, and the ledger's session was
///   left open. The Dock's Quit and logging out still send `terminate:` (tao
///   answers no `applicationShouldTerminate`), and cost at most that pause.
/// - **Settings… (⌘,)**, where every Mac app keeps it: the webview opens
///   Settings over the screen it is on.
/// - **File ▸ Close (⌘W)** asks the webview, which closes the project back to
///   Home, as Escape does, or on Home closes the window (and so quits). The
///   system's Close Window closed the window from anywhere, which quit.
///
/// Built whole rather than taken from `Menu::default` and changed, so no item
/// is found by its English name. The Window and Help menus keep Tauri's ids,
/// which tell macOS they are the Window and Help menus.
#[cfg(target_os = "macos")]
fn mac_menu_bar(app: &mut tauri::App) {
    use tauri::menu::{
        AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu, HELP_SUBMENU_ID, WINDOW_SUBMENU_ID,
    };
    use tauri::{Emitter, Manager};
    let made = (|| -> tauri::Result<Menu<tauri::Wry>> {
        let handle = app.handle();
        let name = app.package_info().name.clone();
        let config = app.config();
        let about = AboutMetadata {
            name: Some(name.clone()),
            version: Some(app.package_info().version.to_string()),
            copyright: config.bundle.copyright.clone(),
            authors: config.bundle.publisher.clone().map(|publisher| vec![publisher]),
            ..Default::default()
        };
        let application = Submenu::with_items(
            handle,
            name.clone(),
            true,
            &[
                &PredefinedMenuItem::about(handle, None, Some(about))?,
                &PredefinedMenuItem::separator(handle)?,
                &MenuItem::with_id(handle, SETTINGS_ON_MACOS, "Settings…", true, Some("CmdOrCtrl+,"))?,
                &PredefinedMenuItem::separator(handle)?,
                &PredefinedMenuItem::services(handle, None)?,
                &PredefinedMenuItem::separator(handle)?,
                &PredefinedMenuItem::hide(handle, None)?,
                &PredefinedMenuItem::hide_others(handle, None)?,
                &PredefinedMenuItem::show_all(handle, None)?,
                &PredefinedMenuItem::separator(handle)?,
                &MenuItem::with_id(handle, QUIT_ON_MACOS, format!("Quit {name}"), true, Some("CmdOrCtrl+Q"))?,
            ],
        )?;
        let file = Submenu::with_items(
            handle,
            "File",
            true,
            &[&MenuItem::with_id(handle, CLOSE_ON_MACOS, "Close", true, Some("CmdOrCtrl+W"))?],
        )?;
        let edit = Submenu::with_items(
            handle,
            "Edit",
            true,
            &[
                &PredefinedMenuItem::undo(handle, None)?,
                &PredefinedMenuItem::redo(handle, None)?,
                &PredefinedMenuItem::separator(handle)?,
                &PredefinedMenuItem::cut(handle, None)?,
                &PredefinedMenuItem::copy(handle, None)?,
                &PredefinedMenuItem::paste(handle, None)?,
                &PredefinedMenuItem::select_all(handle, None)?,
            ],
        )?;
        let view = Submenu::with_items(handle, "View", true, &[&PredefinedMenuItem::fullscreen(handle, None)?])?;
        let window = Submenu::with_id_and_items(
            handle,
            WINDOW_SUBMENU_ID,
            "Window",
            true,
            &[
                &PredefinedMenuItem::minimize(handle, None)?,
                &PredefinedMenuItem::maximize(handle, None)?,
                &PredefinedMenuItem::separator(handle)?,
                &PredefinedMenuItem::bring_all_to_front(handle, None)?,
            ],
        )?;
        let help = Submenu::with_id_and_items(handle, HELP_SUBMENU_ID, "Help", true, &[])?;
        Menu::with_items(handle, &[&application, &file, &edit, &view, &window, &help])
    })();
    let menu = match made {
        Ok(menu) => menu,
        Err(error) => {
            // Tauri's own menu is left, so the window still has one; ⌘Q then quits without saving.
            eprintln!("Write-ist could not make its menu bar: {error}");
            return;
        }
    };
    if let Err(error) = app.set_menu(menu) {
        eprintln!("Write-ist could not use its menu bar: {error}");
        return;
    }
    app.on_menu_event(|app, event| {
        let id = event.id().as_ref();
        if id == QUIT_ON_MACOS {
            match app.get_webview_window("main") {
                Some(window) => {
                    if let Err(error) = window.close() {
                        eprintln!("Write-ist could not ask its window to close: {error}");
                    }
                }
                None => app.exit(0),
            }
        } else if id == SETTINGS_ON_MACOS || id == CLOSE_ON_MACOS {
            if let Err(error) = app.emit(MAC_MENU_EVENT, id) {
                eprintln!("Write-ist could not pass on {id} from the menu bar: {error}");
            }
        }
    });
}

#[cfg(not(target_os = "macos"))]
fn mac_menu_bar(_app: &mut tauri::App) {}

/// The writer's own words live in the application's data folder, outside every
/// bundle. The dictionary is read on a thread of its own at start-up so the
/// first pass does not wait for it — and nothing waits for it before the window.
fn start_spelling(app: &mut tauri::App) {
    use tauri::Manager;
    let custom = app
        .path()
        .app_local_data_dir()
        .ok()
        .map(|folder| folder.join("dictionary").join("custom-words.txt"));
    app.manage(spelling::Engine::new(custom));
    let handle = app.handle().clone();
    std::thread::spawn(move || {
        if let Err(error) = handle.state::<spelling::Engine>().get().map(|_| ()) {
            eprintln!("Write-ist could not load its dictionary: {error}");
        }
    });
}

pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init());
    // Windows only (see `Cargo.toml`): on Linux a window the plugin had
    // restored went blank at its next resize, so there it opens as before.
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_window_state::Builder::default().build());
    // Registered so its configuration (the endpoint and the public key in
    // `tauri.conf.json`) is read, and inert: only the `update_*` commands use it.
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Updates::default());
    builder
        .manage(Landed::default())
        .manage(key_log::KeyLog::from_env())
        .setup(|app| {
            drop_title_bar(app);
            mac_menu_bar(app);
            start_spelling(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commit_write,
            allow_write_beside,
            is_absent,
            move_folder,
            remove_empty_folder,
            exile_project,
            move_file,
            remove_workspace_file,
            spell_misspelled,
            spell_suggest,
            spell_add_word,
            spell_remove_word,
            spell_words,
            key_log::key_log_path,
            key_log::key_log_append,
            #[cfg(desktop)]
            updates::update_status,
            #[cfg(desktop)]
            updates::update_check,
            #[cfg(desktop)]
            updates::update_download,
            #[cfg(desktop)]
            updates::update_install
        ])
        .run(tauri::generate_context!())
        .expect("Write-ist could not open a window");
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder of its own under the system's temporary directory, removed
    /// when the test is done with it.
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let path = std::env::temp_dir()
                .join(format!("write-ist-commit-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Folder(path)
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn written(folder: &Folder, name: &str, text: &str) -> PathBuf {
        let path = folder.0.join(name);
        fs::write(&path, text).unwrap();
        path
    }

    #[cfg(unix)]
    #[test]
    fn a_folder_the_system_will_not_open_is_not_called_absent() {
        use std::os::unix::fs::PermissionsExt;
        let folder = Folder::new("refused");
        let locked = folder.0.join("locked");
        fs::create_dir(&locked).unwrap();
        let inside = locked.join("write-ist");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();
        // Root, or a container's root, is never refused, so there would be
        // nothing to test. Opening the folder is how to tell: it needs no
        // crate for the user id, and asks the same question `absent` does.
        let privileged = fs::read_dir(&locked).is_ok();
        let answer = absent(&inside);
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        if privileged {
            eprintln!("skipped: this process may open a folder with no permissions (root?), so nothing is refused");
            return;
        }
        let error = answer.expect_err("a refusal is not an absence");
        assert_eq!(error.kind(), std::io::ErrorKind::PermissionDenied);
        assert!(refused(&error).contains("allow"));
        assert!(absent(&inside).unwrap(), "with the folder open again, it is simply not there");
        assert!(!absent(&locked).unwrap());
    }

    #[test]
    fn outside_the_home_folder_even_a_missing_folder_is_refused_not_absent() {
        let folder = Folder::new("home");
        let home = folder.0.join("writer");
        fs::create_dir(&home).unwrap();
        assert_eq!(absent_within(&home, &home.join("Documents/write-ist")), Ok(true));
        let elsewhere = folder.0.join("elsewhere/write-ist");
        let refusal = absent_within(&home, &elsewhere).expect_err("outside home is not answered");
        assert!(refusal.contains("home folder"));
        // `starts_with` is by whole components: a neighbour sharing the prefix is outside.
        assert!(absent_within(&home, &folder.0.join("writer-two")).is_err());
    }

    #[test]
    fn a_files_own_temporary_file_is_its_name_and_a_write_number_beside_it() {
        let path = Path::new("/Volumes/Stick/Night Ferry.pdf");
        assert!(is_temporary_for(Path::new("/Volumes/Stick/Night Ferry.pdf.writing-1765040000123"), path));
        // Not another file, not another folder, and not a number with more after it.
        assert!(!is_temporary_for(Path::new("/Volumes/Stick/Other.pdf.writing-1"), path));
        assert!(!is_temporary_for(Path::new("/Volumes/Elsewhere/Night Ferry.pdf.writing-1"), path));
        assert!(!is_temporary_for(Path::new("/Volumes/Stick/Night Ferry.pdf.writing-"), path));
        assert!(!is_temporary_for(Path::new("/Volumes/Stick/Night Ferry.pdf.writing-1/x"), path));
        assert!(!is_temporary_for(Path::new("/Volumes/Stick/Night Ferry.pdf.writing-1.app"), path));
        assert!(!is_temporary_for(Path::new("/Volumes/Stick/Night Ferry.pdf"), path));
    }

    #[test]
    fn renames_the_temporary_file_over_the_manuscript() {
        let folder = Folder::new("renames");
        let manuscript = written(&folder, "manuscript.fountain", "OLD");
        let temporary = written(&folder, "manuscript.fountain.writing-1", "NEW");

        commit(&Landed::default(), &temporary, &manuscript, 1).unwrap();

        assert_eq!(fs::read_to_string(&manuscript).unwrap(), "NEW");
        assert!(!temporary.exists());
    }

    #[test]
    fn a_write_that_lands_after_a_newer_one_is_thrown_away() {
        let folder = Folder::new("late");
        let landed = Landed::default();
        let manuscript = written(&folder, "manuscript.fountain", "OLD");
        let earlier = written(&folder, "manuscript.fountain.writing-1", "EARLIER");
        let later = written(&folder, "manuscript.fountain.writing-2", "LATER");

        // The webview gave up on write 1 and made write 2, which landed. Then
        // write 1 arrived after all.
        commit(&landed, &later, &manuscript, 2).unwrap();
        commit(&landed, &earlier, &manuscript, 1).unwrap();

        assert_eq!(fs::read_to_string(&manuscript).unwrap(), "LATER");
        // Nothing is left lying in the bundle beside the manuscript.
        assert!(!earlier.exists());
        assert!(!later.exists());
    }

    #[test]
    fn orders_each_path_on_its_own() {
        let folder = Folder::new("paths");
        let landed = Landed::default();
        let one = written(&folder, "one.fountain", "OLD");
        let two = written(&folder, "two.fountain", "OLD");

        commit(&landed, &written(&folder, "one.writing", "ONE"), &one, 5).unwrap();
        commit(&landed, &written(&folder, "two.writing", "TWO"), &two, 3).unwrap();

        assert_eq!(fs::read_to_string(&two).unwrap(), "TWO");
    }
}
