//! **The key timing log**: a diagnostic, off unless asked for (2026-12-02).
//!
//! `WRITE_IST_KEY_LOG=1` in the environment Write-ist starts in, and the
//! webview writes one line of JSON for each key event to
//! `write-ist-key-log.jsonl` in the system's temporary folder (`/tmp` on
//! Linux, the `$TMPDIR` under `/var/folders` on a Mac): when it was sent,
//! when it arrived, what handling it cost, and whether a held key's repeat
//! was dropped. Never a character typed, never a
//! word of the script — the webview leaves those out before a line is made
//! (`app/src/key-log.ts`). The file is begun again at each start, and where it
//! is is printed when Write-ist starts.

use std::fs::File;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

/// Where the log goes, when it was asked for.
#[derive(Default)]
pub struct KeyLog(Option<Mutex<File>>, Option<PathBuf>);

impl KeyLog {
    /// From the environment: on for any value but empty or `0`.
    pub fn from_env() -> Self {
        let asked = std::env::var("WRITE_IST_KEY_LOG").is_ok_and(|value| !value.is_empty() && value != "0");
        if !asked {
            return Self::default();
        }
        let path = std::env::temp_dir().join("write-ist-key-log.jsonl");
        match File::create(&path) {
            Ok(file) => {
                eprintln!("Write-ist: key timing log at {}", path.display());
                Self(Some(Mutex::new(file)), Some(path))
            }
            Err(error) => {
                eprintln!("Write-ist could not begin the key timing log at {}: {error}", path.display());
                Self::default()
            }
        }
    }
}

/// Where the key timing log is being written, or nothing when it is off.
#[tauri::command]
pub fn key_log_path(log: tauri::State<'_, KeyLog>) -> Option<String> {
    log.1.as_ref().map(|path| path.display().to_string())
}

/// Add lines to the key timing log; nothing when it is off.
#[tauri::command(async)]
pub fn key_log_append(lines: String, log: tauri::State<'_, KeyLog>) -> Result<(), String> {
    let Some(file) = &log.0 else { return Ok(()) };
    let mut file = file.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    file.write_all(lines.as_bytes()).map_err(|error| error.to_string())
}
