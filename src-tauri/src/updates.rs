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
//! Some copies cannot replace themselves: a `.deb` installed by the package
//! manager, or a binary that was never bundled (`tauri dev`, `cargo run`). For
//! those, Check still says what is new and Update is never offered
//! (`installable`); the new version is downloaded from the releases page.

use serde::Serialize;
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
}

pub fn status_of(phase: &Phase, current: String, installable: bool) -> Status {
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
    Status { current, state, version, percent, failed, installable }
}

/// Whether the updater can replace this copy: an AppImage, the Windows
/// installer's copy, or a Mac app. Not a `.deb` (the package manager's, and the
/// plugin would ask for the system password) or an `.rpm`, and not a binary
/// that was never bundled.
pub fn installable_as(bundle: Option<BundleType>) -> bool {
    matches!(
        bundle,
        Some(BundleType::AppImage | BundleType::Nsis | BundleType::Msi | BundleType::App | BundleType::Dmg)
    )
}

fn installable() -> bool {
    installable_as(tauri::utils::platform::bundle_type())
}

fn status(app: &tauri::AppHandle, updates: &Updates) -> Status {
    status_of(updates.held().machine.phase(), app.package_info().version.to_string(), installable())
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
    if !installable() {
        return Err("This copy of Write-ist cannot update itself.".to_string());
    }
    let update = {
        let mut held = updates.held();
        match held.machine.begin_download().map_err(|refused| refused.said())? {
            Needs::Nothing => return Ok(status_of(held.machine.phase(), app.package_info().version.to_string(), true)),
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
/// new one itself.
#[tauri::command(async)]
pub async fn update_install(app: tauri::AppHandle, updates: tauri::State<'_, Updates>) -> Result<(), String> {
    if !installable() {
        return Err("This copy of Write-ist cannot update itself.".to_string());
    }
    let (update, bytes) = {
        let mut held = updates.held();
        held.machine.begin_install().map_err(|refused| refused.said())?;
        (held.found.clone(), held.bytes.take())
    };
    let installed = match (update, bytes.as_deref()) {
        (Some(update), Some(bytes)) => update.install(bytes).map_err(|error| error.to_string()),
        _ => Err("The download was not there.".to_string()),
    };
    if let Err(error) = installed {
        eprintln!("Write-ist could not install the update: {error}");
        let mut held = updates.held();
        held.bytes = bytes;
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
        let status = status_of(held.machine.phase(), "0.1.0".to_string(), true);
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
    fn only_a_copy_the_updater_can_replace_is_installable() {
        assert!(installable_as(Some(BundleType::AppImage)));
        assert!(installable_as(Some(BundleType::Nsis)));
        assert!(installable_as(Some(BundleType::App)));
        assert!(!installable_as(Some(BundleType::Deb)));
        assert!(!installable_as(Some(BundleType::Rpm)));
        assert!(!installable_as(None));
    }

    #[test]
    fn the_webview_is_told_in_its_own_words() {
        let status = status_of(
            &Phase::Downloading { version: "0.1.1".to_string(), percent: Some(40) },
            "0.1.0".to_string(),
            true,
        );
        assert_eq!(
            serde_json::to_value(&status).unwrap(),
            serde_json::json!({ "current": "0.1.0", "state": "downloading", "version": "0.1.1", "percent": 40, "installable": true })
        );
        let failed = status_of(&Phase::Failed { step: Step::Check, version: None }, "0.1.0".to_string(), false);
        assert_eq!(
            serde_json::to_value(&failed).unwrap(),
            serde_json::json!({ "current": "0.1.0", "state": "failed", "failed": "check", "installable": false })
        );
    }
}
