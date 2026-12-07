/*
 * **Too old a webview says so, instead of showing nothing** (2026-12-06).
 *
 * The application is one module, and a webview that cannot read some of its
 * syntax runs none of it: the window opened empty, or not at all, and the
 * writer was left with no idea why. Found on macOS 12 as it shipped, whose
 * WebKit is Safari 15.6's; the module needs Safari 16.4's (the lookbehind in
 * `PIECES`, `src/screenplay/paginate.ts`), and the stylesheets need 16.2's
 * `color-mix()` and 16.0's container queries.
 *
 * A plain script, not a module, in old syntax, so that the oldest webview
 * still runs it. It runs before the module and changes nothing when every
 * check passes. Every Mac from macOS 11 on can have Safari 16.4 or later from
 * Software Update, and Write-ist asks for its WebKit (`src-tauri/build.rs`);
 * Windows' WebView2 updates itself.
 *
 * Its colours, sizes and typeface are written out, the one place the "tokens
 * only" rule (ADR-0030) is bent, and on purpose: it runs before any stylesheet
 * loads, on a webview that may not handle what `tokens.css` is written in.
 */
(function (root) {
  /** What this webview lacks, of what Write-ist needs. */
  function missing(can) {
    var gaps = [];
    if (!can.regex("(?<=a)b")) gaps.push("lookbehind in regular expressions");
    if (!can.css("color", "color-mix(in srgb, red, blue)")) gaps.push("color-mix()");
    if (!can.css("container-type", "inline-size")) gaps.push("container queries");
    return gaps;
  }

  /** What to do about it, on this system. */
  function advice(platform) {
    if (/Mac/.test(platform)) {
      return (
        "Write-ist draws its window with Safari's engine, and needs the one in Safari 16.4 or later. " +
        "On macOS 11 or 12, install the latest Safari from System Preferences ▸ Software Update, then open Write-ist again. " +
        "On macOS 13, update to macOS 13.3 or later. Before macOS 11, Write-ist can't run."
      );
    }
    if (/Win/.test(platform)) {
      return "Write-ist needs a newer Microsoft Edge WebView2 than this computer has. Update Windows, or install WebView2 from Microsoft.";
    }
    return "Write-ist needs a newer WebKitGTK than this system has. Update your system's packages, then open Write-ist again.";
  }

  root.writeIstMissing = missing;

  var gaps = missing({
    regex: function (source) {
      try {
        new RegExp(source);
        return true;
      } catch (error) {
        return false;
      }
    },
    css: function (property, value) {
      return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports(property, value);
    },
  });
  if (gaps.length === 0) return;

  var place = document.getElementById("app") || document.body;
  var note = document.createElement("div");
  note.setAttribute("role", "alert");
  note.style.cssText =
    "max-width:34em;margin:18vh auto 0;padding:0 2em;font:15px/1.5 -apple-system,system-ui,sans-serif;color:#ddd";
  var heading = document.createElement("h1");
  heading.style.cssText = "font-size:20px;font-weight:600;color:#fff";
  heading.textContent = "Write-ist can’t start on this system yet";
  var body = document.createElement("p");
  body.textContent = advice(navigator.platform || "");
  var safe = document.createElement("p");
  safe.textContent = "Your work is safe: nothing was opened or changed.";
  var detail = document.createElement("p");
  detail.style.cssText = "font-size:12px;color:#888";
  detail.textContent = "Missing: " + gaps.join(", ") + ".";
  note.appendChild(heading);
  note.appendChild(body);
  note.appendChild(safe);
  note.appendChild(detail);
  document.documentElement.style.background = "#1b1b1f";
  place.appendChild(note);
})(window);
