(function () {
  var currentScript = document.currentScript;
  if (!currentScript) return;
  var theatre = currentScript.getAttribute("data-skene-theatre") || "kansallispaja";
  var locale = currentScript.getAttribute("data-skene-locale") || "fi";
  var origin = new URL(currentScript.src).origin;
  var iframe = document.createElement("iframe");
  iframe.src = origin + "/" + locale + "/embed/" + encodeURIComponent(theatre);
  iframe.title = "Skene Ticket Widget — " + theatre;
  iframe.style.width = "100%";
  iframe.style.minHeight = "560px";
  iframe.style.border = "1px solid #DDD8CE";
  iframe.loading = "lazy";
  currentScript.parentNode.insertBefore(iframe, currentScript.nextSibling);
})();
