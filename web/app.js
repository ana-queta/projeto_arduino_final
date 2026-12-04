const DISTANCE_MIN_CM = 2;
const DISTANCE_MAX_CM = 30;

const elements = {
  microphoneButton: document.getElementById("microphoneButton"),
  microphoneStatus: document.getElementById("microphoneStatus"),
  serialButton: document.getElementById("serialButton"),
  serialStatus: document.getElementById("serialStatus"),
  serialHeaderStatus: document.getElementById("serialHeaderStatus"),
  serialStatusLight: document.getElementById("serialStatusLight"),
  distanceValue: document.getElementById("distanceValue"),
  distanceCaption: document.getElementById("distanceCaption"),
  proximityFill: document.getElementById("proximityFill"),
  proximityReading: document.getElementById("proximityReading"),
  rgbSwatch: document.getElementById("rgbSwatch"),
  rgbColorName: document.getElementById("rgbColorName"),
  amplitudeFill: document.getElementById("amplitudeFill"),
  amplitudeReading: document.getElementById("amplitudeReading"),
  sensitivity: document.getElementById("sensitivity"),
  sensitivityValue: document.getElementById("sensitivityValue"),
  soundState: document.getElementById("soundState"),
  canvasAmplitude: document.getElementById("canvasAmplitude"),
  soundCanvas: document.getElementById("soundCanvas")
};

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
  elements.distanceValue.textContent = "Sem dados seriais";
  elements.distanceCaption.textContent = message;
  elements.proximityFill.style.width = "0%";
  elements.proximityReading.textContent = "—";
  elements.proximityFill.parentElement.setAttribute("aria-valuenow", "0");
  elements.rgbSwatch.style.backgroundColor = "#333a3d";
  elements.rgbColorName.textContent = "À espera do sensor";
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

function colorNameForHue(hue) {
  if (hue < 0.055) return "Vermelho";
  if (hue < 0.16) return "Laranja";
  if (hue < 0.27) return "Amarelo";
  return "Verde";
}

function updateDistance(distanceCm, serialHue = null) {
  const boundedDistance = Math.min(DISTANCE_MAX_CM, Math.max(DISTANCE_MIN_CM, distanceCm));
  const proximity = Math.round(
    ((DISTANCE_MAX_CM - boundedDistance) / (DISTANCE_MAX_CM - DISTANCE_MIN_CM)) * 100
  );
  const hue = serialHue === null ? distanceToHue(distanceCm) : serialHue;
  currentLedHue = hue;
  const hueDegrees = Math.round(hue * 360);
  const color = `hsl(${hueDegrees}, 72%, 56%)`;
  document.documentElement.style.setProperty("--led-color", color);
  document.documentElement.style.setProperty(
    "--led-glow",
    `hsla(${hueDegrees}, 72%, 56%, 0.55)`
  );
  document.documentElement.style.setProperty(
    "--led-line",
    `hsla(${hueDegrees}, 72%, 65%, 0.35)`
  );

  elements.distanceValue.textContent = `${distanceCm.toFixed(0)} cm`;
  elements.distanceCaption.textContent = "Leitura recebida do Grove Ultrasonic Ranger";
  elements.proximityFill.style.width = `${proximity}%`;
  elements.proximityFill.style.backgroundColor = color;
  elements.proximityReading.textContent = `${proximity}%`;
  elements.proximityFill.parentElement.setAttribute("aria-valuenow", String(proximity));
  elements.rgbSwatch.style.backgroundColor = color;
  elements.rgbColorName.textContent = colorNameForHue(hue);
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
  elements.serialHeaderStatus.textContent = connected ? "ARDUINO LIGADO" : "ARDUINO DESCONECTADO";
  elements.serialStatusLight.classList.toggle("connected", connected);
  elements.serialButton.textContent = connected ? "Desligar Arduino" : "Ligar Arduino";
}

async function connectArduino() {
  if (!("serial" in navigator)) {
    elements.serialStatus.textContent = "Web Serial não disponível. Abra esta página em Chrome ou Edge, via localhost ou HTTPS.";
    return;
  }

  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 9600 });
    const reader = port.readable.getReader();
    serialPort = port;
    serialReader = reader;
    setSerialConnected(true);
    elements.serialStatus.textContent = "Ligado a 9600 baud; à espera de medições.";
    void readSerial(port, reader);
  } catch (error) {
    elements.serialStatus.textContent =
      error.name === "NotFoundError"
        ? "Ligação cancelada."
        : `Não foi possível ligar ao Arduino: ${error.message}`;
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
      elements.serialStatus.textContent = `Erro ao ler a porta série: ${error.message}`;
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
        elements.serialStatus.textContent = `A porta não fechou corretamente: ${error.message}`;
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
  setDistanceUnavailable("Arduino desligado.");

  if (reader) {
    try {
      await reader.cancel();
      reader.releaseLock();
    } catch (error) {
      elements.serialStatus.textContent = `Erro ao parar a leitura série: ${error.message}`;
    }
  }

  if (port) {
    try {
      await port.close();
      elements.serialStatus.textContent = "Arduino desligado.";
    } catch (error) {
      elements.serialStatus.textContent = `Erro ao fechar a porta série: ${error.message}`;
    }
  }
}

async function startMicrophone() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    elements.microphoneStatus.textContent = "O acesso ao microfone requer uma página segura (localhost ou HTTPS).";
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
    elements.microphoneButton.textContent = "Parar microfone";
    elements.microphoneButton.classList.add("is-active");
    elements.microphoneStatus.textContent =
      "Microfone ativo. A amplitude do som está a ser visualizada.";
  } catch (error) {
    microphoneStream?.getTracks().forEach((track) => track.stop());
    microphoneStream = null;
    microphoneActive = false;
    elements.microphoneStatus.textContent =
      error.name === "NotAllowedError"
        ? "Acesso ao microfone recusado. Permita o acesso nas definições do navegador."
        : `Não foi possível iniciar o microfone: ${error.message}`;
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
      elements.microphoneStatus.textContent = `Erro ao fechar o áudio: ${error.message}`;
    }
    audioContext = null;
  }

  elements.microphoneButton.textContent = "Iniciar microfone";
  elements.microphoneButton.classList.remove("is-active");
  elements.microphoneStatus.textContent = "Microfone desligado.";
}

function updateSensitivityLabel() {
  const percentage = Number(elements.sensitivity.value) / 10;
  elements.sensitivityValue.textContent = `${percentage.toFixed(1).replace(".", ",")}%`;
}

function measureMicrophone() {
  if (audioAnalyser && audioSamples) {
    audioAnalyser.getFloatTimeDomainData(audioSamples);
    let sumSquares = 0;
    for (const sample of audioSamples) sumSquares += sample * sample;
    audioLevel = Math.sqrt(sumSquares / audioSamples.length);

    const threshold = Number(elements.sensitivity.value) / 1000;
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

  const meterPercent = Math.min(100, Math.round(audioLevel * 1800));
  elements.amplitudeFill.style.width = `${meterPercent}%`;
  elements.amplitudeReading.textContent = `${meterPercent}%`;
  elements.amplitudeFill.parentElement.setAttribute("aria-valuenow", String(meterPercent));
  elements.canvasAmplitude.textContent = `${meterPercent}%`;

  const active = performance.now() < soundActiveUntil;
  elements.soundState.classList.toggle("active", active);
  elements.soundState.lastChild.textContent = active ? " SOM DETETADO" : " EM SILÊNCIO";
}

function createParticles() {
  particles = Array.from({ length: 580 }, () => {
    const vertical = Math.random() * 2 - 1;
    const angle = Math.random() * Math.PI * 2;
    return {
      vertical,
      angle,
      phase: Math.random() * Math.PI * 2,
      size: 0.45 + Math.random() * 1.15,
      opacity: 0.17 + Math.random() * 0.45
    };
  });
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

  context.clearRect(0, 0, canvasWidth, canvasHeight);
  const centerX = canvasWidth * 0.5;
  const centerY = canvasHeight * 0.51;
  const radius = Math.min(canvasWidth, canvasHeight) * (0.36 + Math.min(audioLevel * 1.8, 0.035));
  const rotation = time * 0.00009;

  for (const particle of particles) {
    const ring = Math.sqrt(1 - particle.vertical * particle.vertical);
    const angle = particle.angle + rotation + Math.sin(time * 0.0005 + particle.phase) * 0.025;
    const depth = Math.sin(angle);
    const perspective = 0.82 + depth * 0.14;
    const x = centerX + Math.cos(angle) * ring * radius * perspective;
    const y = centerY + particle.vertical * radius * 1.2;
    const pulse = 1 + Math.max(0, audioLevel) * 4 * Math.sin(time * 0.004 + particle.phase);
    const size = Math.max(0.35, particle.size * pulse * (0.75 + (depth + 1) * 0.25));
    const opacity = Math.min(0.92, particle.opacity + Math.max(0, depth) * 0.22 + audioLevel * 5);

    context.beginPath();
    const hue = currentLedHue === null ? 190 : Math.round(currentLedHue * 360);
    const saturation = currentLedHue === null ? 24 : 72;
    context.fillStyle = `hsla(${hue}, ${saturation}%, 68%, ${opacity})`;
    context.arc(x, y, size, 0, Math.PI * 2);
    context.fill();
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

elements.sensitivity.addEventListener("input", updateSensitivityLabel);

canvasContext = elements.soundCanvas.getContext("2d");
createParticles();
resizeCanvas();
updateSensitivityLabel();
window.addEventListener("resize", resizeCanvas);
window.requestAnimationFrame(drawVisualizer);
window.setInterval(measureMicrophone, 50);
