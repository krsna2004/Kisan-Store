/* Homepage top section: photos that fade from one to the next, or a silent
   looping video, behind the text (Pages CMS "Homepage Top Photos & Video").

   The first photo is in the page already. Everything else loads here, after the
   page has finished loading, one file at a time and only the version for this
   screen. With "reduce motion", data saver or a slow connection nothing else is
   loaded: the first photo stays. Written without newer syntax for old phones. */
(function () {
  "use strict";

  var box = document.getElementById("home-top");
  if (!box) return;

  var videoPhone = box.getAttribute("data-video-phone");
  var videoComputer = box.getAttribute("data-video-computer");
  var template = box.querySelector("template");
  var hasVideo = !!(videoPhone || videoComputer);
  if (!hasVideo && !(template && template.content)) return;

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var connection = navigator.connection || {};
  var slow = connection.saveData === true || /(^|-)[23]g$/.test(connection.effectiveType || "");
  if (reduceMotion.matches || slow) return;

  var visible = true;    // the section is on the screen
  var player = null;     // { start, stop }

  function running() { return visible && !document.hidden && !reduceMotion.matches; }
  function sync() {
    if (!player) return;
    if (running()) player.start(); else player.stop();
  }

  /* Photos ------------------------------------------------------------------ */
  function photoPlayer() {
    var seconds = Math.min(15, Math.max(4, parseFloat(box.getAttribute("data-seconds")) || 6));
    var slides = [box.querySelector(".kh-top-photo")];
    var waiting = [].slice.call(template.content.querySelectorAll(".kh-top-photo"));
    var active = 0;
    var timer = 0;
    var loading = false;

    function show(index) {
      slides.forEach(function (slide, i) {
        // The old photo stays underneath while the new one fades in over it.
        slide.className = "kh-top-photo" + (i === index ? " is-active" : i === active ? " is-leaving" : "");
      });
      active = index;
    }
    function schedule() {
      window.clearTimeout(timer);
      timer = running() ? window.setTimeout(next, seconds * 1000) : 0;
    }
    function next() {
      if (loading) return;
      if (!waiting.length || active < slides.length - 1) {
        if (slides.length < 2) return;
        show((active + 1) % slides.length);
        schedule();
        return;
      }
      loading = true;
      var slide = document.importNode(waiting.shift(), true);
      var image = slide.querySelector("img");
      var done = function (ok) {
        if (!loading) return;
        loading = false;
        if (ok) slides.push(slide); else box.removeChild(slide);
        // Let the browser place the new photo before it fades in.
        window.setTimeout(function () {
          if (running()) next();
        }, 50);
      };
      image.onload = function () { done(true); };
      image.onerror = function () { done(false); };
      box.appendChild(slide);
    }
    return {
      start: function () { if (!timer && !loading) schedule(); },
      stop: function () { window.clearTimeout(timer); timer = 0; }
    };
  }

  /* Video -------------------------------------------------------------------- */
  function videoPlayer() {
    var phone = window.matchMedia("(max-width: 860px)").matches;
    var video = document.createElement("video");
    video.className = "kh-top-video";
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("tabindex", "-1");
    video.disablePictureInPicture = true;
    video.addEventListener("playing", function () { video.className = "kh-top-video is-active"; });
    // A video this phone cannot play, or does not allow to start by itself
    // (battery saver): the photo stays.
    function giveUp() {
      player = null;
      if (video.parentNode) box.removeChild(video);
    }
    video.addEventListener("error", giveUp);
    video.src = (phone ? videoPhone : videoComputer) || videoPhone || videoComputer;
    box.appendChild(video);
    return {
      start: function () {
        var playing = video.play();
        if (playing && playing.catch) playing.catch(function (error) {
          if (error && error.name === "NotAllowedError") giveUp();
        });
      },
      stop: function () { video.pause(); }
    };
  }

  function begin() {
    player = hasVideo ? videoPlayer() : photoPlayer();
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        sync();
      }).observe(box);
    }
    document.addEventListener("visibilitychange", sync);
    if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", sync);
    sync();
  }

  if (document.readyState === "complete") window.setTimeout(begin, 400);
  else window.addEventListener("load", function () { window.setTimeout(begin, 400); });
})();
