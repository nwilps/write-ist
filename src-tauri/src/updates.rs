//! **Updates, only when the writer asks** (Settings ▸ General ▸ About).
//!
//! Write-ist never goes online on its own: nothing here runs at launch, on a
//! timer, or in the background. The one state below starts `Unchecked` and is
//! changed only by the three commands the About group's two buttons call:
//! **Check for Updates** (`update_check`) and **Update Write-ist**
//! (`update_download`, then `update_install` once the writer's work is saved).
//! This is the only part of Write-ist that reaches the network, through the
//! official updater plugin; the webview is given none of the plugin's own
//! permissions (`capabilities/default.json`).
//!
//! What was found and what was downloaded are kept here, so a second click on
//! Update after a download that finished restarts without fetching again.
//!
//! How a copy is brought up to date is its `Route`. An AppImage, the Windows
//! installer's copy and a Mac app replace themselves through the plugin. A
//! `.deb` is the package manager's, so Write-ist hands the downloaded package
//! to `pkexec dpkg -i` itself, and the computer asks for its password: the
//! plugin is used only to fetch the package and check its signature, because
//! its own `.deb` install, when `pkexec` is cancelled or missing, falls back to
//! a password box of its own that hands the typed password to the app
//! (`sudo -S`). Here a cancelled or missing `pkexec` never asks again: the
//! update is left to the releases page for the rest of the run. A copy with no
//! `pkexec`, an `.rpm`, and a binary that was never bundled (`tauri dev`,
//! `cargo run`) are always updated by hand: Check still says what is new and
//! Update is never offered.

use serde::Serialize;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::utils::config::BundleType;
use tauri_plugin_updater::{Update, UpdaterExt};

/// Where the update stands, as the About group draws it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub enum Phase {
    /// Nobody has asked. Where every launch starts, and stays until a click.
    #[default]
    Unchecked,
    Checking,
    UpToDate,
    Available { version: String },
    Downloading { version: String, percent: Option<u8> },
    /// Downloaded and verified; installed the moment the writer's work is saved.
    Ready { version: String },
    Installing { version: String },
    /// The last step asked for did not work. `version` is the update still on
    /// offer, if one was found before it failed.
    Failed { step: Step, version: Option<String> },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Step {
    Check,
    Download,
    Install,
}

/// What a click finds when it arrives.
#[derive(Debug, PartialEq, Eq)]
pub enum Refused {
    /// Something is already running: one at a time.
    Busy,
    /// Update was clicked with no update found.
    NothingToInstall,
}

impl Refused {
    fn said(&self) -> String {
        match self {
            Refused::Busy => "Write-ist is already doing that.".to_string(),
            Refused::NothingToInstall => "There is no update to install.".to_string(),
        }
    }
}

/// What Update has to do before installing.
#[derive(Debug, PartialEq, Eq)]
pub enum Needs {
    Download,
    /// Downloaded already, by an earlier click.
    Nothing,
}

/// The state machine, on its own: no network and no plugin, so it is tested
/// as it is (below).
#[derive(Debug, Default)]
pub struct Machine {
    phase: Phase,
    /// The version found by the last check that found one.
    offered: Option<String>,
    /// Whether `offered` has been downloaded.
    downloaded: bool,
}

impl Machine {
    pub fn phase(&self) -> &Phase {
        &self.phase
    }

    fn busy(&self) -> bool {
        matches!(self.phase, Phase::Checking | Phase::Downloading { .. } | Phase::Installing { .. })
    }

    pub fn begin_check(&mut self) -> Result<(), Refused> {
        if self.busy() {
            return Err(Refused::Busy);
        }
        self.phase = Phase::Checking;
        Ok(())
    }

    /// The check answered: `Some` with the newer version, `None` when this is the newest.
    pub fn checked(&mut self, answer: Result<Option<String>, ()>) {
        self.phase = match answer {
            Ok(Some(version)) => {
                if self.offered.as_deref() != Some(&version) {
                    self.downloaded = false;
                }
                self.offered = Some(version.clone());
                if self.downloaded {
                    Phase::Ready { version }
                } else {
                    Phase::Available { version }
                }
            }
            Ok(None) => {
                self.offered = None;
                self.downloaded = false;
                Phase::UpToDate
            }
            Err(()) => Phase::Failed { step: Step::Check, version: self.offered.clone() },
        };
    }

    /// Update was clicked: whether there is anything to fetch first.
    pub fn begin_download(&mut self) -> Result<Needs, Refused> {
        if self.busy() {
            return Err(Refused::Busy);
        }
        let Some(version) = self.offered.clone() else {
            return Err(Refused::NothingToInstall);
        };
        if self.downloaded {
            return Ok(Needs::Nothing);
        }
        self.phase = Phase::Downloading { version, percent: None };
        Ok(Needs::Download)
    }

    pub fn progress(&mut self, received: u64, total: Option<u64>) {
        if let Phase::Downloading { percent, .. } = &mut self.phase {
            *percent = total
                .filter(|&total| total > 0)
                .map(|total| (received.min(total) * 100 / total) as u8);
        }
    }

    pub fn download_finished(&mut self, worked: bool) {
        let version = self.offered.clone();
        if worked {
            self.downloaded = true;
            self.phase = Phase::Ready { version: version.unwrap_or_default() };
        } else {
            self.phase = Phase::Failed { step: Step::Download, version };
        }
    }

    pub fn begin_install(&mut self) -> Result<(), Refused> {
        if self.busy() {
            return Err(Refused::Busy);
        }
        match (&self.offered, self.downloaded) {
            (Some(version), true) => {
                self.phase = Phase::Installing { version: version.clone() };
                Ok(())
            }
            _ => Err(Refused::NothingToInstall),
        }
    }

    pub fn install_failed(&mut self) {
        self.phase = Phase::Failed { step: Step::Install, version: self.offered.clone() };
    }
}

/// The one updater state, managed by the app. Empty until a click.
#[derive(Default)]
pub struct Updates(Mutex<Held>);

#[derive(Default)]
struct Held {
    machine: Machine,
    found: Option<Update>,
    bytes: Option<Vec<u8>>,
    /// The computer's password was asked for and not given, or could not be
    /// asked for: the rest of this run, the update is the releases page's.
    by_hand: bool,
}

impl Updates {
    fn held(&self) -> std::sync::MutexGuard<'_, Held> {
        self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// What the webview is told (`app/src/updates.ts`).
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// This copy's version, from `tauri.conf.json`.
    pub current: String,
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub percent: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub failed: Option<Step>,
    /// Whether this copy can replace itself.
    pub installable: bool,
    /// Whether installing asks for the computer's password (a `.deb`). Left
    /// out when it does not.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub asks_for_password: bool,
}

pub fn status_of(phase: &Phase, current: String, route: Route) -> Status {
    let (state, version, percent, failed) = match phase {
        Phase::Unchecked => ("unchecked", None, None, None),
        Phase::Checking => ("checking", None, None, None),
        Phase::UpToDate => ("up-to-date", None, None, None),
        Phase::Available { version } => ("available", Some(version.clone()), None, None),
        Phase::Downloading { version, percent } => ("downloading", Some(version.clone()), *percent, None),
        Phase::Ready { version } => ("ready", Some(version.clone()), None, None),
        Phase::Installing { version } => ("installing", Some(version.clone()), None, None),
        Phase::Failed { step, version } => ("failed", version.clone(), None, Some(*step)),
    };
    Status {
        current,
        state,
        version,
        percent,
        failed,
        installable: route != Route::ByHand,
        asks_for_password: route == Route::WithPassword,
    }
}

/// How Update Write-ist brings this copy up to date.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Route {
    /// The updater replaces it: an AppImage, the Windows installer's copy, or a Mac app.
    Itself,
    /// A `.deb`: `pkexec dpkg -i`, which asks for the computer's password.
    WithPassword,
    /// The new version is downloaded from the releases page.
    ByHand,
}

/// The route for a copy bundled as `bundle`. `pkexec` is whether the computer
/// has `pkexec` and `dpkg` to install a `.deb` with; without them a `.deb` is
/// updated by hand, as is an `.rpm` and a binary that was never bundled.
pub fn route_for(bundle: Option<BundleType>, pkexec: bool) -> Route {
    match bundle {
        Some(BundleType::AppImage | BundleType::Nsis | BundleType::Msi | BundleType::App | BundleType::Dmg) => Route::Itself,
        Some(BundleType::Deb) if pkexec => Route::WithPassword,
        _ => Route::ByHand,
    }
}

/// This copy's route, as things stand: by hand once a password was not given.
fn route(held: &Held) -> Route {
    if held.by_hand {
        return Route::ByHand;
    }
    let bundle = tauri::utils::platform::bundle_type();
    let pkexec = bundle == Some(BundleType::Deb) && installers().is_some();
    route_for(bundle, pkexec)
}

/// `pkexec` and `dpkg`, from `PATH`, when the computer has both.
fn installers() -> Option<(PathBuf, PathBuf)> {
    let path = std::env::var_os("PATH");
    Some((found_on(path.as_deref(), "pkexec")?, found_on(path.as_deref(), "dpkg")?))
}

/// The program `name` in the first of `path`'s folders that has it, as an
/// executable file. Only absolute folders count: a relative one is wherever
/// Write-ist was started from.
pub fn found_on(path: Option<&OsStr>, name: &str) -> Option<PathBuf> {
    std::env::split_paths(path?)
        .filter(|folder| folder.is_absolute())
        .map(|folder| folder.join(name))
        .find(|candidate| executable(candidate))
}

#[cfg(unix)]
fn executable(file: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    file.metadata().is_ok_and(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn executable(file: &Path) -> bool {
    file.is_file()
}

/// What asking the computer to install a `.deb` came to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Asked {
    Installed,
    /// The password box was cancelled (`pkexec` exits 126).
    Cancelled,
    /// There was no `pkexec`, no `dpkg`, or no password box to ask with, or
    /// the password was refused (`pkexec` exits 127).
    CouldNotAsk,
    /// The password was given and `dpkg` did not install the package.
    Failed,
}

impl Asked {
    /// From `pkexec`'s exit code: `None` when it was ended by a signal.
    pub fn from_exit(code: Option<i32>) -> Asked {
        match code {
            Some(0) => Asked::Installed,
            Some(126) => Asked::Cancelled,
            Some(127) => Asked::CouldNotAsk,
            _ => Asked::Failed,
        }
    }

    /// Why nothing was installed, in the writer's words.
    fn said(&self) -> String {
        match self {
            Asked::Installed => String::new(),
            Asked::Cancelled => {
                "The password was not entered. You can download the new version from the releases page.".to_string()
            }
            Asked::CouldNotAsk => {
                "Your computer could not ask for your password. You can download the new version from the releases page."
                    .to_string()
            }
            Asked::Failed => "You can download the new version from the releases page.".to_string(),
        }
    }
}

/// Whether `bytes` are a Debian package: an `ar` archive whose first member is `debian-binary`.
pub fn is_deb(bytes: &[u8]) -> bool {
    bytes.starts_with(b"!<arch>\ndebian-binary")
}

/// Install the downloaded `.deb` with `pkexec dpkg -i`, and nothing else: no
/// password box of Write-ist's own, no `sudo`. The package's signature was
/// checked by the download. Blocks until the password box is answered.
fn install_deb(bytes: &[u8]) -> Asked {
    if !is_deb(bytes) {
        return Asked::Failed;
    }
    let Some((pkexec, dpkg)) = installers() else {
        return Asked::CouldNotAsk;
    };
    // A folder only this user can reach, removed when it goes out of scope.
    let Ok(folder) = tempfile::Builder::new().prefix("write-ist-update").tempdir() else {
        return Asked::Failed;
    };
    let package = folder.path().join("write-ist.deb");
    if std::fs::write(&package, bytes).is_err() {
        return Asked::Failed;
    }
    match std::process::Command::new(pkexec).arg(dpkg).arg("-i").arg(&package).status() {
        Ok(status) => Asked::from_exit(status.code()),
        Err(_) => Asked::CouldNotAsk,
    }
}

fn status(app: &tauri::AppHandle, updates: &Updates) -> Status {
    let held = updates.held();
    status_of(held.machine.phase(), app.package_info().version.to_string(), route(&held))
}

/// Where things stand. Reads only; never goes online.
#[tauri::command]
pub fn update_status(app: tauri::AppHandle, updates: tauri::State<'_, Updates>) -> Status {
    status(&app, &updates)
}

/// **Check for Updates**: ask the releases page now.
#[tauri::command(async)]
pub async fn update_check(app: tauri::AppHandle, updates: tauri::State<'_, Updates>) -> Result<Status, String> {
    updates.held().machine.begin_check().map_err(|refused| refused.said())?;
    let answer = match app.updater() {
        Ok(updater) => updater.check().await.map_err(|error| error.to_string()),
        Err(error) => Err(error.to_string()),
    };
    {
        let mut held = updates.held();
        match answer {
            Ok(found) => {
                let version = found.as_ref().map(|update| update.version.clone());
                if version.is_none() || held.found.as_ref().map(|update| &update.version) != version.as_ref() {
                    held.bytes = None;
                }
                held.found = found;
                held.machine.checked(Ok(version));
            }
            Err(error) => {
                eprintln!("Write-ist could not check for updates: {error}");
                held.machine.checked(Err(()));
            }
        }
    }
    Ok(status(&app, &updates))
}

/// The first half of **Update Write-ist**: fetch the update, unless an earlier
/// click already has. `update_status` says how far it has got.
#[tauri::command(async)]
pub async fn update_download(app: tauri::AppHandle, updates: tauri::State<'_, Updates>) -> Result<Status, String> {
    let update = {
        let mut held = updates.held();
        let route = route(&held);
        if route == Route::ByHand {
            return Err("This copy of Write-ist cannot update itself.".to_string());
        }
        match held.machine.begin_download().map_err(|refused| refused.said())? {
            Needs::Nothing => return Ok(status_of(held.machine.phase(), app.package_info().version.to_string(), route)),
            Needs::Download => held.found.clone(),
        }
    };
    let Some(update) = update else {
        updates.held().machine.download_finished(false);
        return Ok(status(&app, &updates));
    };
    let mut received: u64 = 0;
    let fetched = update
        .download(
            |chunk, total| {
                received += chunk as u64;
                updates.held().machine.progress(received, total);
            },
            || {},
        )
        .await;
    {
        let mut held = updates.held();
        match fetched {
            Ok(bytes) => {
                held.bytes = Some(bytes);
                held.machine.download_finished(true);
            }
            Err(error) => {
                eprintln!("Write-ist could not download the update: {error}");
                held.machine.download_finished(false);
            }
        }
    }
    Ok(status(&app, &updates))
}

/// The second half of **Update Write-ist**, called only once the webview has
/// saved and closed the project: install what was downloaded and start again
/// in the new version. On Windows the installer closes Write-ist and opens the
/// new one itself. A `.deb` is installed by `pkexec`, which asks for the
/// computer's password; if it is not given, the update is left to the releases
/// page (`Held::by_hand`).
#[tauri::command(async)]
pub async fn update_install(app: tauri::AppHandle, updates: tauri::State<'_, Updates>) -> Result<(), String> {
    let (route, update, bytes) = {
        let mut held = updates.held();
        let route = route(&held);
        if route == Route::ByHand {
            return Err("This copy of Write-ist cannot update itself.".to_string());
        }
        held.machine.begin_install().map_err(|refused| refused.said())?;
        (route, held.found.clone(), held.bytes.take())
    };
    let mut by_hand = false;
    let installed = match (update, bytes) {
        (Some(_), Some(bytes)) if route == Route::WithPassword => {
            let (asked, bytes) = tauri::async_runtime::spawn_blocking(move || (install_deb(&bytes), bytes))
                .await
                .map_err(|error| error.to_string())?;
            by_hand = asked != Asked::Installed;
            if by_hand { Err((asked.said(), Some(bytes))) } else { Ok(()) }
        }
        (Some(update), Some(bytes)) => update.install(&bytes).map_err(|error| (error.to_string(), Some(bytes))),
        (_, bytes) => Err(("The download was not there.".to_string(), bytes)),
    };
    if let Err((error, bytes)) = installed {
        eprintln!("Write-ist could not install the update: {error}");
        let mut held = updates.held();
        held.bytes = bytes;
        held.by_hand |= by_hand;
        held.machine.install_failed();
        return Err(error);
    }
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(version: &str) -> Result<Option<String>, ()> {
        Ok(Some(version.to_string()))
    }

    #[test]
    fn starts_unchecked_and_nothing_but_a_click_moves_it() {
        // What `run` manages at launch: nobody has asked, so nothing is known.
        let updates = Updates::default();
        let held = updates.held();
        assert_eq!(held.machine.phase(), &Phase::Unchecked);
        assert!(held.found.is_none() && held.bytes.is_none());
        assert!(!held.by_hand);
        let status = status_of(held.machine.phase(), "0.1.0".to_string(), Route::Itself);
        assert_eq!(status.state, "unchecked");
        assert_eq!(status.version, None);
    }

    #[test]
    fn a_check_says_up_to_date_or_what_is_new() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        assert_eq!(machine.phase(), &Phase::Checking);
        machine.checked(Ok(None));
        assert_eq!(machine.phase(), &Phase::UpToDate);
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        assert_eq!(machine.phase(), &Phase::Available { version: "0.1.1".to_string() });
    }

    #[test]
    fn a_failed_check_keeps_what_an_earlier_one_found() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        machine.checked(Err(()));
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Check, version: None });
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        machine.begin_check().unwrap();
        machine.checked(Err(()));
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Check, version: Some("0.1.1".to_string()) });
        // Update can still fetch it.
        assert_eq!(machine.begin_download(), Ok(Needs::Download));
    }

    #[test]
    fn update_with_nothing_found_is_refused() {
        let mut machine = Machine::default();
        assert_eq!(machine.begin_download(), Err(Refused::NothingToInstall));
        assert_eq!(machine.begin_install(), Err(Refused::NothingToInstall));
        machine.begin_check().unwrap();
        machine.checked(Ok(None));
        assert_eq!(machine.begin_download(), Err(Refused::NothingToInstall));
    }

    #[test]
    fn downloads_with_progress_then_is_ready() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        assert_eq!(machine.begin_download(), Ok(Needs::Download));
        machine.progress(0, None);
        assert_eq!(machine.phase(), &Phase::Downloading { version: "0.1.1".to_string(), percent: None });
        machine.progress(250, Some(1000));
        assert_eq!(machine.phase(), &Phase::Downloading { version: "0.1.1".to_string(), percent: Some(25) });
        machine.progress(2000, Some(1000));
        assert_eq!(machine.phase(), &Phase::Downloading { version: "0.1.1".to_string(), percent: Some(100) });
        machine.download_finished(true);
        assert_eq!(machine.phase(), &Phase::Ready { version: "0.1.1".to_string() });
        machine.begin_install().unwrap();
        assert_eq!(machine.phase(), &Phase::Installing { version: "0.1.1".to_string() });
    }

    #[test]
    fn a_second_update_click_after_a_download_does_not_fetch_again() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        machine.begin_download().unwrap();
        machine.download_finished(true);
        assert_eq!(machine.begin_download(), Ok(Needs::Nothing));
        // Checking again and finding the same version keeps the download.
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        assert_eq!(machine.phase(), &Phase::Ready { version: "0.1.1".to_string() });
        assert_eq!(machine.begin_download(), Ok(Needs::Nothing));
        // A newer one needs fetching.
        machine.begin_check().unwrap();
        machine.checked(found("0.1.2"));
        assert_eq!(machine.begin_download(), Ok(Needs::Download));
    }

    #[test]
    fn one_thing_at_a_time() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        assert_eq!(machine.begin_check(), Err(Refused::Busy));
        machine.checked(found("0.1.1"));
        machine.begin_download().unwrap();
        assert_eq!(machine.begin_check(), Err(Refused::Busy));
        assert_eq!(machine.begin_install(), Err(Refused::Busy));
    }

    #[test]
    fn a_failed_download_or_install_can_be_tried_again() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        machine.begin_download().unwrap();
        machine.download_finished(false);
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Download, version: Some("0.1.1".to_string()) });
        assert_eq!(machine.begin_download(), Ok(Needs::Download));
        machine.download_finished(true);
        machine.begin_install().unwrap();
        machine.install_failed();
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Install, version: Some("0.1.1".to_string()) });
        assert_eq!(machine.begin_download(), Ok(Needs::Nothing));
        assert!(machine.begin_install().is_ok());
    }

    #[test]
    fn each_bundle_has_its_route() {
        for pkexec in [true, false] {
            assert_eq!(route_for(Some(BundleType::AppImage), pkexec), Route::Itself);
            assert_eq!(route_for(Some(BundleType::Nsis), pkexec), Route::Itself);
            assert_eq!(route_for(Some(BundleType::Msi), pkexec), Route::Itself);
            assert_eq!(route_for(Some(BundleType::App), pkexec), Route::Itself);
            assert_eq!(route_for(Some(BundleType::Dmg), pkexec), Route::Itself);
            assert_eq!(route_for(Some(BundleType::Rpm), pkexec), Route::ByHand);
            assert_eq!(route_for(None, pkexec), Route::ByHand);
        }
        // A `.deb` asks for the password through `pkexec`, and only through it.
        assert_eq!(route_for(Some(BundleType::Deb), true), Route::WithPassword);
        assert_eq!(route_for(Some(BundleType::Deb), false), Route::ByHand);
    }

    #[test]
    fn the_route_says_whether_update_is_offered_and_asks_for_a_password() {
        let available = Phase::Available { version: "0.1.1".to_string() };
        let itself = status_of(&available, "0.1.0".to_string(), Route::Itself);
        assert!(itself.installable && !itself.asks_for_password);
        let deb = status_of(&available, "0.1.0".to_string(), Route::WithPassword);
        assert!(deb.installable && deb.asks_for_password);
        let by_hand = status_of(&available, "0.1.0".to_string(), Route::ByHand);
        assert!(!by_hand.installable && !by_hand.asks_for_password);
        assert_eq!(
            serde_json::to_value(&deb).unwrap(),
            serde_json::json!({ "current": "0.1.0", "state": "available", "version": "0.1.1", "installable": true, "asksForPassword": true })
        );
    }

    #[test]
    fn a_cancelled_or_missing_password_box_is_not_installed() {
        assert_eq!(Asked::from_exit(Some(0)), Asked::Installed);
        assert_eq!(Asked::from_exit(Some(126)), Asked::Cancelled);
        assert_eq!(Asked::from_exit(Some(127)), Asked::CouldNotAsk);
        assert_eq!(Asked::from_exit(Some(1)), Asked::Failed);
        assert_eq!(Asked::from_exit(None), Asked::Failed);
        for asked in [Asked::Cancelled, Asked::CouldNotAsk, Asked::Failed] {
            assert!(asked.said().contains("download the new version from the releases page"), "{asked:?}");
        }
    }

    #[test]
    fn only_a_debian_package_is_handed_to_dpkg() {
        assert!(is_deb(b"!<arch>\ndebian-binary   1700000000  0     0     100644  4         `\n2.0\n"));
        assert!(!is_deb(b"!<arch>\ncontrol.tar.gz"));
        assert!(!is_deb(b"\x7fELF"));
        assert!(!is_deb(b""));
    }

    #[cfg(unix)]
    #[test]
    fn pkexec_is_found_only_as_an_executable_on_an_absolute_path() {
        use std::os::unix::fs::PermissionsExt;
        let folder = tempfile::tempdir().unwrap();
        let bin = folder.path().join("bin");
        std::fs::create_dir(&bin).unwrap();
        let pkexec = bin.join("pkexec");
        std::fs::write(&pkexec, "#!/bin/sh\n").unwrap();
        let path = std::env::join_paths([folder.path().join("empty"), bin.clone()]).unwrap();

        // Not executable: as good as missing, so a `.deb` is updated by hand.
        std::fs::set_permissions(&pkexec, std::fs::Permissions::from_mode(0o644)).unwrap();
        assert_eq!(found_on(Some(&path), "pkexec"), None);
        std::fs::set_permissions(&pkexec, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(found_on(Some(&path), "pkexec"), Some(pkexec.clone()));

        // Missing, no PATH at all, or only on a relative path.
        assert_eq!(found_on(Some(&path), "dpkg"), None);
        assert_eq!(found_on(None, "pkexec"), None);
        assert_eq!(found_on(Some(OsStr::new("bin")), "pkexec"), None);
        // A folder of that name is not the program.
        std::fs::create_dir(bin.join("dpkg")).unwrap();
        assert_eq!(found_on(Some(&path), "dpkg"), None);
    }

    #[test]
    fn the_webview_is_told_in_its_own_words() {
        let status = status_of(
            &Phase::Downloading { version: "0.1.1".to_string(), percent: Some(40) },
            "0.1.0".to_string(),
            Route::Itself,
        );
        assert_eq!(
            serde_json::to_value(&status).unwrap(),
            serde_json::json!({ "current": "0.1.0", "state": "downloading", "version": "0.1.1", "percent": 40, "installable": true })
        );
        let failed = status_of(&Phase::Failed { step: Step::Check, version: None }, "0.1.0".to_string(), Route::ByHand);
        assert_eq!(
            serde_json::to_value(&failed).unwrap(),
            serde_json::json!({ "current": "0.1.0", "state": "failed", "failed": "check", "installable": false })
        );
    }
}
