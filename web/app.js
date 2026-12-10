const DISTANCE_MIN_CM = 2;
const DISTANCE_MAX_CM = 30;
const ASCII_GLYPHS = "01/\\|.:*+-";

const elements = {
  microphoneButton: document.getElementById("microphoneButton"),
  serialButton: document.getElementById("serialButton"),
  appStatus: document.getElementById("appStatus"),
  microphoneGraphic: document.getElementById("microphoneGraphic"),
  soundCanvas: document.getElementById("soundCanvas")
};

function reportButtonError(button, message) {
  button.classList.add("has-error");
  button.title = message;
  elements.appStatus.textContent = message;
}

let microphoneStream = null;
let audioContext = null;
let audioAnalyser = null;
let audioSamples = null;
let microphoneActive = false;
let audioLevel = 0;
let soundAboveThreshold = false;
let lastSoundEvent = 0;
let soundActiveUntil = 0;
let serialPort = null;
let serialReader = null;
let currentLedHue = null;
let canvasContext = null;
let canvasWidth = 0;
let canvasHeight = 0;
let particles = [];

function setDistanceUnavailable(message) {
  currentLedHue = null;
  document.documentElement.style.removeProperty("--led-color");
  document.documentElement.style.removeProperty("--led-glow");
  document.documentElement.style.removeProperty("--led-line");
  elements.appStatus.textContent = message;
}

function distanceToHue(distanceCm) {
  const position = Math.min(
    1,
    Math.max(
      0,
      (distanceCm - DISTANCE_MIN_CM) / (DISTANCE_MAX_CM - DISTANCE_MIN_CM)
    )
  );
  return position / 3;
}

function updateDistance(distanceCm, serialHue = null) {
  const hue = serialHue === null ? distanceToHue(distanceCm) : serialHue;
  currentLedHue = hue;
  const hueDegrees = Math.round(hue * 360);
  const color = `hsl(${hueDegrees}, 100%, 50%)`;
  document.documentElement.style.setProperty("--led-color", color);
  document.documentElement.style.setProperty(
    "--led-glow",
    `hsla(${hueDegrees}, 100%, 50%, 0.3)`
  );
  document.documentElement.style.setProperty(
    "--led-line",
    `hsla(${hueDegrees}, 100%, 50%, 0.22)`
  );

}

function processSerialLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;

  if (/^no echo$/i.test(trimmed)) {
    setDistanceUnavailable("O sensor não recebeu um eco.");
    return;
  }

  const distanceMatch = trimmed.match(/Distance:\s*([\d.]+)\s*cm/i);
  if (!distanceMatch) return;

  const distanceCm = Number(distanceMatch[1]);
  if (!Number.isFinite(distanceCm)) return;

  const hueMatch = trimmed.match(/hue:\s*([\d.]+)/i);
  const serialHue = hueMatch ? Number(hueMatch[1]) : null;
  updateDistance(distanceCm, Number.isFinite(serialHue) ? serialHue : null);
}

function setSerialConnected(connected) {
  elements.serialButton.classList.toggle("is-connected", connected);
  elements.serialButton.classList.remove("has-error");
  elements.serialButton.setAttribute("aria-pressed", String(connected));
  elements.serialButton.querySelector(".button-label").textContent =
    connected ? "Disconnect Arduino" : "Connect Arduino";
  if (connected) elements.serialButton.title = "";
}

async function connectArduino() {
  if (!("serial" in navigator)) {
    reportButtonError(
      elements.serialButton,
      "Web Serial requires Chrome or Edge on localhost or HTTPS."
    );
    return;
  }

  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 9600 });
    const reader = port.readable.getReader();
    serialPort = port;
    serialReader = reader;
    setSerialConnected(true);
    elements.appStatus.textContent = "Arduino connected.";
    void readSerial(port, reader);
  } catch (error) {
    if (error.name !== "NotFoundError") {
      reportButtonError(elements.serialButton, `Could not connect to Arduino: ${error.message}`);
    }
  }
}

async function readSerial(port, reader) {
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (serialPort === port) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      lines.forEach(processSerialLine);
    }
  } catch (error) {
    if (serialPort === port) {
      reportButtonError(elements.serialButton, `Serial read failed: ${error.message}`);
    }
  } finally {
    if (serialReader === reader) {
      serialReader = null;
      reader.releaseLock();
    }
    if (serialPort === port) {
      serialPort = null;
      setSerialConnected(false);
      setDistanceUnavailable("A ligação série foi terminada.");
      try {
        await port.close();
      } catch (error) {
        reportButtonError(elements.serialButton, `Could not close the serial port: ${error.message}`);
      }
    }
  }
}

async function disconnectArduino() {
  const port = serialPort;
  const reader = serialReader;
  serialPort = null;
  serialReader = null;
  setSerialConnected(false);
  setDistanceUnavailable("Arduino disconnected.");

  if (reader) {
    try {
      await reader.cancel();
      reader.releaseLock();
    } catch (error) {
      reportButtonError(elements.serialButton, `Could not stop serial reading: ${error.message}`);
    }
  }

  if (port) {
    try {
      await port.close();
      elements.appStatus.textContent = "Arduino disconnected.";
    } catch (error) {
      reportButtonError(elements.serialButton, `Could not close the serial port: ${error.message}`);
    }
  }
}

async function startMicrophone() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    reportButtonError(
      elements.microphoneButton,
      "Microphone access requires a secure page (localhost or HTTPS)."
    );
    return;
  }

  try {
    microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      throw new Error("Este navegador não suporta análise de áudio.");
    }

    audioContext = new AudioContextConstructor();
    audioAnalyser = audioContext.createAnalyser();
    audioAnalyser.fftSize = 2048;
    audioSamples = new Float32Array(audioAnalyser.fftSize);
    const source = audioContext.createMediaStreamSource(microphoneStream);
    source.connect(audioAnalyser);
    if (audioContext.state === "suspended") await audioContext.resume();

    microphoneActive = true;
    elements.microphoneButton.querySelector(".button-label").textContent = "Stop microphone";
    elements.microphoneButton.classList.add("is-active");
    elements.microphoneButton.classList.remove("has-error");
    elements.microphoneButton.setAttribute("aria-pressed", "true");
    elements.microphoneButton.title = "";
    elements.appStatus.textContent = "Microphone active.";
  } catch (error) {
    microphoneStream?.getTracks().forEach((track) => track.stop());
    microphoneStream = null;
    microphoneActive = false;
    if (audioContext) {
      try {
        await audioContext.close();
      } catch (closeError) {
        reportButtonError(
          elements.microphoneButton,
          `Could not clean up audio after startup failed: ${closeError.message}`
        );
      }
      audioContext = null;
    }
    reportButtonError(
      elements.microphoneButton,
      error.name === "NotAllowedError"
        ? "Microphone access was denied. Allow it in your browser settings."
        : `Could not start microphone: ${error.message}`
    );
  }
}

async function stopMicrophone() {
  microphoneActive = false;
  microphoneStream?.getTracks().forEach((track) => track.stop());
  microphoneStream = null;
  audioAnalyser = null;
  audioSamples = null;

  if (audioContext) {
    try {
      await audioContext.close();
    } catch (error) {
      reportButtonError(elements.microphoneButton, `Could not close audio: ${error.message}`);
    }
    audioContext = null;
  }

  elements.microphoneButton.querySelector(".button-label").textContent = "Start microphone";
  elements.microphoneButton.classList.remove("is-active");
  elements.microphoneButton.setAttribute("aria-pressed", "false");
  elements.appStatus.textContent = "Microphone stopped.";
}

function measureMicrophone() {
  if (audioAnalyser && audioSamples) {
    audioAnalyser.getFloatTimeDomainData(audioSamples);
    let sumSquares = 0;
    for (const sample of audioSamples) sumSquares += sample * sample;
    audioLevel = Math.sqrt(sumSquares / audioSamples.length);

    const threshold = 0.022;
    const now = performance.now();
    if (audioLevel >= threshold && !soundAboveThreshold && now - lastSoundEvent > 700) {
      lastSoundEvent = now;
      soundActiveUntil = now + 650;
    }
    if (audioLevel < threshold * 0.55) soundAboveThreshold = false;
    else if (audioLevel >= threshold) soundAboveThreshold = true;
  } else {
    audioLevel *= 0.9;
  }

  const active = performance.now() < soundActiveUntil;
  elements.microphoneGraphic.classList.toggle("sound-active", active);
  const scale = 1 + Math.min(audioLevel * 3, 0.18);
  document.documentElement.style.setProperty("--mic-scale", scale.toFixed(3));
}

function createParticles() {
  const mask = document.createElement("canvas");
  const maskSize = 512;
  mask.width = maskSize;
  mask.height = maskSize;
  const maskContext = mask.getContext("2d", { willReadFrequently: true });

  maskContext.fillStyle = "#fff";
  maskContext.beginPath();
  maskContext.moveTo(257, 184);
  maskContext.bezierCurveTo(225, 141, 168, 133, 130, 164);
  maskContext.bezierCurveTo(89, 198, 95, 262, 118, 312);
  maskContext.bezierCurveTo(145, 370, 203, 426, 252, 477);
  maskContext.bezierCurveTo(263, 488, 275, 477, 285, 463);
  maskContext.bezierCurveTo(322, 411, 371, 367, 397, 309);
  maskContext.bezierCurveTo(424, 250, 408, 186, 360, 159);
  maskContext.bezierCurveTo(322, 138, 286, 150, 257, 184);
  maskContext.fill();

  maskContext.beginPath();
  maskContext.moveTo(221, 193);
  maskContext.bezierCurveTo(199, 157, 184, 119, 190, 79);
  maskContext.bezierCurveTo(194, 50, 222, 42, 239, 60);
  maskContext.bezierCurveTo(257, 79, 239, 105, 240, 129);
  maskContext.bezierCurveTo(241, 153, 258, 169, 276, 184);
  maskContext.lineTo(250, 214);
  maskContext.closePath();
  maskContext.fill();

  maskContext.beginPath();
  maskContext.moveTo(258, 184);
  maskContext.bezierCurveTo(252, 146, 269, 111, 296, 91);
  maskContext.bezierCurveTo(322, 71, 351, 84, 349, 111);
  maskContext.bezierCurveTo(347, 134, 328, 146, 311, 156);
  maskContext.bezierCurveTo(294, 167, 294, 184, 309, 198);
  maskContext.lineTo(282, 225);
  maskContext.closePath();
  maskContext.fill();

  maskContext.beginPath();
  maskContext.moveTo(291, 95);
  maskContext.bezierCurveTo(284, 67, 292, 40, 307, 24);
  maskContext.bezierCurveTo(318, 12, 335, 20, 334, 36);
  maskContext.bezierCurveTo(333, 54, 319, 69, 321, 86);
  maskContext.closePath();
  maskContext.fill();

  const maskData = maskContext.getImageData(0, 0, maskSize, maskSize).data;
  const alphaAt = (x, y) => maskData[(y * maskSize + x) * 4 + 3];
  const boundaryPoints = [];

  for (let y = 1; y < maskSize - 1; y++) {
    for (let x = 1; x < maskSize - 1; x++) {
      if (
        alphaAt(x, y) > 0
        && (
          alphaAt(x - 1, y) === 0
          || alphaAt(x + 1, y) === 0
          || alphaAt(x, y - 1) === 0
          || alphaAt(x, y + 1) === 0
        )
      ) {
        boundaryPoints.push({ x, y });
      }
    }
  }

  particles = [];
  for (let i = 0; i < 260; i++) {
    const point = boundaryPoints[Math.floor(Math.random() * boundaryPoints.length)];
    particles.push({
      x: point.x / maskSize,
      y: point.y / maskSize,
      phase: Math.random() * Math.PI * 2,
      size: 0.8 + Math.random() * 1.1,
      opacity: 0.42 + Math.random() * 0.3
    });
  }

  let attempts = 0;

  while (particles.length < 420 && attempts < 50000) {
    attempts++;
    const x = Math.floor(Math.random() * maskSize);
    const y = Math.floor(Math.random() * maskSize);
    if (maskData[(y * maskSize + x) * 4 + 3] === 0) continue;

    particles.push({
      x: x / maskSize,
      y: y / maskSize,
      phase: Math.random() * Math.PI * 2,
      size: 0.4 + Math.random() * 0.7,
      opacity: 0.14 + Math.random() * 0.26
    });
  }
}

function resizeCanvas() {
  const bounds = elements.soundCanvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvasWidth = bounds.width;
  canvasHeight = bounds.height;
  elements.soundCanvas.width = Math.round(bounds.width * ratio);
  elements.soundCanvas.height = Math.round(bounds.height * ratio);
  canvasContext.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function drawVisualizer(time) {
  const context = canvasContext;
  if (!context || !canvasWidth || !canvasHeight) {
    window.requestAnimationFrame(drawVisualizer);
    return;
  }

  context.globalCompositeOperation = "destination-out";
  context.fillStyle = "rgba(0, 0, 0, 0.065)";
  context.fillRect(0, 0, canvasWidth, canvasHeight);
  context.globalCompositeOperation = "source-over";
  const centerX = canvasWidth * 0.5;
  const centerY = canvasHeight * 0.52;
  const heartSize = Math.min(canvasWidth, canvasHeight) * (1 + Math.min(audioLevel * 0.4, 0.02));
  const heartWidth = heartSize * 1.05;
  const heartHeight = heartSize * 0.94;
  const hue = currentLedHue === null ? 190 : Math.round(currentLedHue * 360);
  const saturation = currentLedHue === null ? 24 : 100;
  const lightness = currentLedHue === null ? 68 : 50;

  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const particle of particles) {
    const flow = time * 0.00055 + particle.phase;
    const driftX = (
      Math.sin(flow + particle.y * 8)
      + Math.cos(flow * 0.62 + particle.x * 5)
    ) * 0.055;
    const driftY = (
      Math.cos(flow * 0.84 + particle.x * 7)
      + Math.sin(flow * 0.48 + particle.y * 5)
    ) * 0.035;
    const x = centerX + (particle.x - 0.5 + driftX) * heartWidth;
    const y = centerY + (particle.y - 0.5 + driftY) * heartHeight;
    const pulse = 1 + Math.max(0, audioLevel) * 3 * Math.sin(time * 0.003 + particle.phase);
    const size = Math.max(8, particle.size * 5.2) * pulse;
    const opacity = Math.min(0.68, particle.opacity * 0.75 + audioLevel * 2.5);
    const glyphIndex = Math.floor((particle.phase / (Math.PI * 2)) * ASCII_GLYPHS.length);
    context.font = `${size.toFixed(1)}px monospace`;
    context.fillStyle = `hsla(${hue}, ${saturation}%, ${lightness}%, ${opacity})`;
    context.fillText(ASCII_GLYPHS[glyphIndex], x, y);
  }

  window.requestAnimationFrame(drawVisualizer);
}

elements.microphoneButton.addEventListener("click", () => {
  if (microphoneActive) void stopMicrophone();
  else void startMicrophone();
});

elements.serialButton.addEventListener("click", () => {
  if (serialPort) void disconnectArduino();
  else void connectArduino();
});

canvasContext = elements.soundCanvas.getContext("2d");
createParticles();
resizeCanvas();
window.addEventListener("resize", resizeCanvas);
window.requestAnimationFrame(drawVisualizer);
window.setInterval(measureMicrophone, 50);
