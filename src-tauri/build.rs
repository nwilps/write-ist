fn main() {
    // **On macOS 11 and 12, the WebKit that Safari's updates bring** (2026-12-06).
    //
    // Write-ist needs Safari 16.4's WebKit or later (`app/public/too-old.js`).
    // On an older macOS, a Safari update stages its newer WebKit in
    // `StagedFrameworks/Safari` and gives it only to the apps that ask, as
    // Safari and Mail do, with this one dyld setting in their binary; every
    // other app keeps the WebKit the system shipped with. Checked in a macOS
    // 12.7.6 virtual machine with Safari 17.6 installed: without this, the
    // window had Safari 15.6's WebKit and could not run Write-ist; with it,
    // 17.6's. Where nothing is staged (macOS 13.3 and later, up to date) it
    // changes nothing.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!(
            "cargo:rustc-link-arg-bins=-Wl,-dyld_env,DYLD_VERSIONED_FRAMEWORK_PATH=/Library/Apple/System/Library/StagedFrameworks/Safari"
        );
    }
    tauri_build::build()
}
