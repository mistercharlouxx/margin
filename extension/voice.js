(() => {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  const synth = globalThis.speechSynthesis;

  const recognitionErrors = {
    "not-allowed": "Microphone blocked. Allow it in ChatGPT’s site settings or type your question.",
    "service-not-allowed": "Voice recognition is blocked in this browser. You can still type.",
    "audio-capture": "Microphone unavailable. Check your input device or type your question.",
    "network": "Voice recognition couldn’t connect. Try again or type your question.",
    "no-speech": "No speech detected. Hold the microphone while speaking.",
    "language-not-supported": "Voice recognition doesn’t support this browser language. You can still type.",
  };

  function setButton(button, label, active) {
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(active));
  }

  // Keep each utterance short enough for Chrome's speech engines. Split on
  // sentences or words, with a grapheme-safe fallback for unbroken strings.
  function speechChunks(text) {
    const chunks = [];
    let segments;
    for (let start = 0; start < text.length;) {
      if (/\s/u.test(text[start])) { start++; continue; }
      const sample = text.slice(start, start + 161);
      const limit = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(sample) ? 48 : 160;
      if (sample.length <= limit) {
        chunks.push(sample.trimEnd());
        break;
      }
      let end = 0;
      for (const match of sample.matchAll(/[.!?](?=\s)|[。！？\n]/gu)) {
        if (match.index < limit) end = match.index + 1;
      }
      if (end < limit / 4) {
        for (let i = limit; i > 0; i--) {
          if (/\s/u.test(sample[i])) { end = i; break; }
        }
      }
      if (!end) {
        segments ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
        const boundary = segments.segment(text.slice(start, start + limit + 64)).containing(limit);
        end = boundary.index || boundary.segment.length;
      }
      chunks.push(text.slice(start, start + end).trimEnd());
      start += end;
    }
    return chunks;
  }

  globalThis.createStudyVoice = ({ mic, read, question, getReply, status, changed, playback = () => {} }) => {
    let capture = null;
    let reading = null;
    const available = Boolean(synth && globalThis.SpeechSynthesisUtterance);

    function refresh() {
      const holding = Boolean(capture && !capture.stopping);
      setButton(mic, holding ? "Release to finish" : "Hold to talk", holding);
      mic.setAttribute("aria-busy", String(Boolean(capture)));

      const label = available ? "Read aloud" : "Read-aloud is unavailable in this browser";
      setButton(read, reading ? "Stop reading" : label, Boolean(reading));
      read.disabled = !available || Boolean(capture) || (!reading && !getReply().trim());
    }

    function report() {
      refresh();
      playback(reading ? {
        source: reading.source, paused: reading.paused,
        index: reading.index + 1, total: reading.chunks.length
      } : null);
    }

    function stopReading() {
      if (!reading) return;
      const paused = reading.paused;
      // cancel() can synchronously fire events or deliver them much later.
      // Invalidate this session before either can start another utterance.
      reading = null;
      synth.cancel();
      if (paused && synth.paused) synth.resume();
      report();
    }

    function speakNext(session) {
      if (reading !== session || session.paused) return;
      const part = new SpeechSynthesisUtterance(session.chunks[session.index]);
      session.part = part;
      part.onend = () => {
        if (reading !== session || session.part !== part) return;
        session.part = null;
        if (++session.index < session.chunks.length) {
          if (session.paused) report();
          else speakNext(session);
        } else {
          reading = null;
          if (session.paused && synth.paused) synth.resume();
          report();
        }
      };
      part.onerror = () => {
        if (reading !== session || session.part !== part) return;
        reading = null;
        if (session.paused && synth.paused) synth.resume();
        report();
        status("Couldn’t read this text. Check the speech voices available in Chrome.");
      };
      report();
      if (reading !== session) return;
      try {
        synth.speak(part);
      } catch {
        part.onerror();
      }
    }

    function play(text, source) {
      if (capture) return status("Finish dictation before starting read-aloud.");
      if (!available) return status("Read-aloud is unavailable in this browser.");
      if (!text?.trim()) return status("No text available to read.");
      stopReading();
      status("");
      reading = { source, chunks: speechChunks(text), index: 0, paused: false, part: null };
      speakNext(reading);
    }

    function togglePause() {
      if (!reading) return;
      const session = reading;
      session.paused = !session.paused;
      if (session.paused) {
        synth.pause();
      } else {
        synth.resume();
        // A speech engine can finish a chunk while pause is taking effect.
        if (!session.part) return speakNext(session);
      }
      report();
    }

    read.addEventListener("click", () => {
      if (reading) return stopReading();
      play(getReply(), "Latest reply");
    });

    // Invalidate callbacks before aborting. A previous lesson may still have queued events.
    function finish(session, message, cancel = false) {
      if (capture !== session) return;
      capture = null;
      clearTimeout(session.timer);
      if (cancel) session.recognition.abort();
      const text = session.transcript.trim();
      if (!cancel && text) {
        const at = question.selectionEnd;
        const before = question.value.slice(0, at);
        const after = question.value.slice(at);
        const prefix = /\S$/.test(before) ? " " : "";
        const suffix = /^\S/.test(after) ? " " : "";
        question.setRangeText(prefix + text + suffix, at, at, "end");
        question.focus({ preventScroll: true });
      }
      status(message ?? (text ? "" : recognitionErrors["no-speech"]));
      refresh();
      changed();
    }

    function release(input) {
      const session = capture;
      if (!session || session.input !== input || session.stopping) return;
      if (!session.started) {
        // Releasing to click Allow must leave Chrome’s first-use permission prompt open.
        // Discard this session and stop it as soon as the browser grants access.
        session.recognition.onstart = () => session.recognition.abort();
        finish(session, "Once microphone access is allowed, hold again until listening starts.");
        return;
      }
      session.stopping = true;
      status("Finishing dictation…");
      refresh();
      session.timer = setTimeout(() => {
        finish(session);
        session.recognition.abort();
      }, 5000);
      session.recognition.stop();
    }

    function start(input) {
      if (capture || mic.disabled || question.disabled || question.readOnly) return;
      if (!Recognition) {
        status("Voice recognition is unavailable in this browser. You can still type.");
        return;
      }
      stopReading();
      const recognition = new Recognition();
      const session = { recognition, input, transcript: "", started: false, stopping: false };
      capture = session;
      recognition.lang = navigator.language;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onstart = () => {
        if (capture !== session) return;
        session.started = true;
        status("Listening… Release to finish.");
      };
      recognition.onresult = (event) => {
        session.transcript = Array.from(event.results, result => result[0].transcript.trim()).join(" ");
      };
      recognition.onend = () => finish(session);
      recognition.onerror = (event) => {
        const message = recognitionErrors[event.error] || "Dictation stopped. Try again or type your question.";
        finish(session, message);
      };
      refresh();
      changed();
      status("Starting microphone… Allow access if prompted.");
      try {
        recognition.start();
      } catch {
        finish(session, "Couldn’t start dictation. Try again or type your question.");
      }
    }

    mic.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      mic.setPointerCapture(event.pointerId);
      start(event.pointerId);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      mic.addEventListener(type, event => release(event.pointerId));
    }
    mic.addEventListener("keydown", event => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) start(event.key);
    });
    mic.addEventListener("keyup", event => release(event.key));
    mic.addEventListener("blur", () => {
      if (typeof capture?.input === "string") release(capture.input);
    });
    window.addEventListener("blur", () => release(capture?.input));

    function reset() {
      stopReading();
      if (capture) finish(capture, "", true);
      status("");
      refresh();
    }

    refresh();
    return {
      reset, refresh, play, togglePause, stopReading, isReading: () => Boolean(reading),
      startShortcut: () => start("shortcut"),
      endShortcut: () => release("shortcut")
    };
  };
})();
