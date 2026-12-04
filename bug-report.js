// Bug report form (options page) — sends straight to the owner's Google
// Form. No sign-in for the reporter. Screenshots upload first to catbox.moe
// (anonymous, no key needed) and the returned URL goes in the report.
(function () {
  var FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSejZTiMUdWPyK1TqozpqbBBlspjNnpP2Dwma9bczznFSTq--w/formResponse";
  var CATBOX_URL = "https://catbox.moe/user/api.php";
  var ENTRIES = {
    ext: "entry.1744322361",
    what: "entry.91521048",
    steps: "entry.1711070911",
    browser: "entry.270325653",
    version: "entry.1174414898",
    email: "entry.1764492146",
    screenshot: "entry.1098718764"
  };

  function $(id) { return document.getElementById(id); }

  function shortBrowser() {
    var ua = navigator.userAgent || "";
    var m = ua.match(/Firefox\/(\d+)/);
    if (m) return "Firefox " + m[1];
    m = ua.match(/Edg\/(\d+)/);
    if (m) return "Edge " + m[1];
    m = ua.match(/OPR\/(\d+)/);
    if (m) return "Opera " + m[1];
    m = ua.match(/Chrome\/(\d+)/);
    if (m) return "Chrome " + m[1];
    return "Browser";
  }

  function setStatus(text, ok) {
    var s = $("bugStatus");
    if (!s) return;
    s.textContent = text;
    s.style.color = ok ? "#7ddba8" : "#ff9a9a";
  }

  function initBugReport() {
    var what = $("bugWhat"), steps = $("bugSteps"), email = $("bugEmail"),
      file = $("bugFile"), attachBtn = $("bugAttachBtn"),
      fileName = $("bugFileName"), sendBtn = $("bugSend"), meta = $("bugMeta");
    if (!what || !sendBtn) return; // no bug-report section on this page

    var manifest = chrome.runtime.getManifest();
    var extName = manifest.name;
    var extVersion = manifest.version;
    if (meta) {
      meta.textContent = extName + " v" + extVersion + "  ·  " + shortBrowser() + "  ·  filled in automatically";
    }

    attachBtn.addEventListener("click", function () { file.click(); });
    file.addEventListener("change", function () {
      var f = file.files[0];
      if (!f) { fileName.textContent = "No file chosen"; return; }
      if (!/^image\/(png|jpe?g)$/i.test(f.type)) {
        fileName.textContent = "Please pick a PNG or JPG image.";
        file.value = "";
        return;
      }
      if (f.size > 10 * 1024 * 1024) {
        fileName.textContent = "That file is over 10 MB — please pick a smaller one.";
        file.value = "";
        return;
      }
      fileName.textContent = f.name;
    });

    sendBtn.addEventListener("click", async function () {
      var whatText = what.value.trim();
      if (!whatText) {
        setStatus("Please describe what happened first.", false);
        what.focus();
        return;
      }
      sendBtn.disabled = true;
      setStatus("Sending…", true);
      try {
        var screenshotUrl = "";
        var f = file.files[0];
        if (f) {
          var fd = new FormData();
          fd.append("reqtype", "fileupload");
          fd.append("fileToUpload", f);
          var up = await fetch(CATBOX_URL, { method: "POST", body: fd });
          var url = (await up.text()).trim();
          if (!up.ok || url.indexOf("http") !== 0) {
            throw new Error("Screenshot upload failed" + (url ? ": " + url : ""));
          }
          screenshotUrl = url;
        }
        var params = new URLSearchParams();
        params.append(ENTRIES.ext, extName);
        params.append(ENTRIES.what, whatText);
        params.append(ENTRIES.steps, steps.value.trim());
        params.append(ENTRIES.browser, shortBrowser());
        params.append(ENTRIES.version, extVersion);
        params.append(ENTRIES.email, email.value.trim());
        params.append(ENTRIES.screenshot, screenshotUrl);
        // Google returns an opaque response with mode no-cors — a
        // resolved fetch means it was accepted.
        await fetch(FORM_URL, { method: "POST", mode: "no-cors", body: params });
        setStatus("Report sent — thank you!", true);
        what.value = ""; steps.value = ""; email.value = "";
        file.value = ""; fileName.textContent = "No file chosen";
      } catch (err) {
        setStatus("Could not send: " + (err && err.message ? err.message : String(err)), false);
      } finally {
        sendBtn.disabled = false;
      }
    });

    if (window.location.hash === "#bug-report") {
      var section = document.getElementById("bug-report");
      if (section) section.scrollIntoView();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initBugReport);
  } else {
    initBugReport();
  }
})();
