const DISTANCE_MIN_CM = 2;
const DISTANCE_MAX_CM = 30;
const VOCABULARY_KEY = "campo-de-escuta-vocabulary";
const DEFAULT_VOCABULARY = ["olá", "adeus", "boa"];

const elements = {
  microphoneButton: document.getElementById("microphoneButton"),
  microphoneStatus: document.getElementById("microphoneStatus"),
  languageSelect: document.getElementById("languageSelect"),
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
  vocabularyList: document.getElementById("vocabularyList"),
  addWordForm: document.getElementById("addWordForm"),
  newWord: document.getElementById("newWord"),
  vocabularyMessage: document.getElementById("vocabularyMessage"),
  transcript: document.getElementById("transcript"),
  recognizedList: document.getElementById("recognizedList"),
  clearRecognized: document.getElementById("clearRecognized"),
  soundState: document.getElementById("soundState"),
  canvasAmplitude: document.getElementById("canvasAmplitude"),
  soundCanvas: document.getElementById("soundCanvas")
};

let vocabulary = loadVocabulary();
let recognizedWords = [];
let transcriptParts = [];
let interimTranscript = "";
let microphoneStream = null;
let audioContext = null;
let audioAnalyser = null;
let audioSamples = null;
let speechRecognition = null;
let microphoneActive = false;
let audioLevel = 0;
let soundAboveThreshold = false;
let lastSoundEvent = 0;
let soundActiveUntil = 0;
let serialPort = null;
let serialReader = null;
let currentDistance = null;
let canvasContext = null;
let canvasWidth = 0;
let canvasHeight = 0;
let particles = [];

function loadVocabulary() {
  try {
    const saved = localStorage.getItem(VOCABULARY_KEY);
    if (saved === null) return [...DEFAULT_VOCABULARY];

    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || !parsed.every((word) => typeof word === "string")) {
      throw new TypeError("O vocabulário guardado não tem um formato válido.");
    }

    return parsed.map((word) => word.trim()).filter(Boolean);
  } catch (error) {
    elements.vocabularyMessage.textContent = `Não foi possível carregar o vocabulário: ${error.message}`;
    return [...DEFAULT_VOCABULARY];
  }
}

function saveVocabulary() {
  try {
    localStorage.setItem(VOCABULARY_KEY, JSON.stringify(vocabulary));
    elements.vocabularyMessage.textContent = "";
  } catch (error) {
    elements.vocabularyMessage.textContent = `Não foi possível guardar as alterações: ${error.message}`;
  }
}

function normalizeWord(value) {
  return value
    .toLocaleLowerCase(elements.languageSelect.value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function renderVocabulary() {
  elements.vocabularyList.replaceChildren();

  if (vocabulary.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-list-item";
    empty.textContent = "Adicione palavras para as reconhecer.";
    elements.vocabularyList.append(empty);
    return;
  }

  vocabulary.forEach((word, index) => {
    const item = document.createElement("li");
    item.className = "vocabulary-chip";

    const label = document.createElement("span");
    label.textContent = word;

    const removeButton = document.createElement("button");
    removeButton.className = "remove-word";
    removeButton.type = "button";
    removeButton.textContent = "×";
    removeButton.setAttribute("aria-label", `Remover ${word}`);
    removeButton.addEventListener("click", () => {
      vocabulary.splice(index, 1);
      saveVocabulary();
      renderVocabulary();
    });

    item.append(label, removeButton);
    elements.vocabularyList.append(item);
  });
}

function renderRecognizedWords() {
  elements.recognizedList.replaceChildren();

  if (recognizedWords.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-list-item";
    empty.textContent = "Ainda não foi reconhecida nenhuma palavra.";
    elements.recognizedList.append(empty);
    return;
  }

  recognizedWords.forEach(({ word, time }) => {
    const item = document.createElement("li");
    item.className = "recognized-chip";
    item.append(document.createTextNode(word));

    const timestamp = document.createElement("span");
    timestamp.className = "recognized-time";
    timestamp.textContent = time;
    item.append(timestamp);
    elements.recognizedList.append(item);
  });
}

function setDistanceUnavailable(message) {
  currentDistance = null;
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
  currentDistance = distanceCm;
  const boundedDistance = Math.min(DISTANCE_MAX_CM, Math.max(DISTANCE_MIN_CM, distanceCm));
  const proximity = Math.round(
    ((DISTANCE_MAX_CM - boundedDistance) / (DISTANCE_MAX_CM - DISTANCE_MIN_CM)) * 100
  );
  const hue = serialHue === null ? distanceToHue(distanceCm) : serialHue;
  const color = `hsl(${Math.round(hue * 360)}, 72%, 56%)`;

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

function createSpeechRecognition() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    elements.microphoneStatus.textContent =
      "Microfone ativo; este navegador não suporta transcrição de fala.";
    return null;
  }

  const recognition = new Recognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = elements.languageSelect.value;

  recognition.onresult = (event) => {
    interimTranscript = "";
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const result = event.results[index];
      const text = result[0].transcript.trim();
      if (result.isFinal && text) {
        transcriptParts.push(text);
        transcriptParts = transcriptParts.slice(-8);
        recordVocabularyMatches(text);
      } else if (text) {
        interimTranscript += `${text} `;
      }
    }
    renderTranscript();
  };

  recognition.onerror = (event) => {
    if (event.error === "no-speech") return;
    const messages = {
      "not-allowed": "Permita o acesso ao microfone para usar a transcrição.",
      "audio-capture": "Não foi encontrado um microfone disponível.",
      network: "A transcrição de fala requer ligação à internet."
    };
    elements.microphoneStatus.textContent =
      messages[event.error] || `Erro na transcrição: ${event.error}.`;
  };

  recognition.onend = () => {
    if (!microphoneActive) return;
    window.setTimeout(() => {
      if (!microphoneActive) return;
      try {
        recognition.start();
      } catch (error) {
        if (error.name !== "InvalidStateError") {
          elements.microphoneStatus.textContent = `Não foi possível retomar a transcrição: ${error.message}`;
        }
      }
    }, 250);
  };

  return recognition;
}

function startRecognition() {
  if (!speechRecognition) speechRecognition = createSpeechRecognition();
  if (!speechRecognition) return;

  speechRecognition.lang = elements.languageSelect.value;
  try {
    speechRecognition.start();
    elements.microphoneStatus.textContent =
      "Microfone ativo. Diga uma palavra do vocabulário e faça uma pausa.";
  } catch (error) {
    if (error.name !== "InvalidStateError") {
      elements.microphoneStatus.textContent = `Não foi possível iniciar a transcrição: ${error.message}`;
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
    startRecognition();
    if (!speechRecognition) {
      elements.microphoneStatus.textContent =
        "Microfone ativo para visualização; transcrição indisponível neste navegador.";
    }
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
  if (speechRecognition) {
    speechRecognition.onend = null;
    try {
      speechRecognition.stop();
    } catch (error) {
      if (error.name !== "InvalidStateError") {
        elements.microphoneStatus.textContent = `Erro ao parar a transcrição: ${error.message}`;
      }
    }
    speechRecognition = null;
  }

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

function recordVocabularyMatches(text) {
  const activeWords = new Map(vocabulary.map((word) => [normalizeWord(word), word]));
  const words = text.match(/[\p{L}\p{N}]+/gu) || [];
  const now = new Date();
  const time = now.toLocaleTimeString(elements.languageSelect.value, {
    hour: "2-digit",
    minute: "2-digit"
  });

  words.forEach((word) => {
    const match = activeWords.get(normalizeWord(word));
    if (match) {
      recognizedWords.unshift({ word: match, time });
    }
  });
  recognizedWords = recognizedWords.slice(0, 12);
  renderRecognizedWords();
}

function renderTranscript() {
  const content = [...transcriptParts, interimTranscript.trim()].filter(Boolean).join("\n");
  elements.transcript.textContent = content || "A transcrição aparecerá aqui quando falar.";
  elements.transcript.classList.toggle("transcript-placeholder", !content);
  elements.transcript.scrollTop = elements.transcript.scrollHeight;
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
    context.fillStyle = `rgba(164, 198, 202, ${opacity})`;
    context.arc(x, y, size, 0, Math.PI * 2);
    context.fill();
  }

  window.requestAnimationFrame(drawVisualizer);
}

elements.microphoneButton.addEventListener("click", () => {
  if (microphoneActive) void stopMicrophone();
  else void startMicrophone();
});

elements.languageSelect.addEventListener("change", () => {
  if (speechRecognition && microphoneActive) {
    speechRecognition.lang = elements.languageSelect.value;
    try {
      speechRecognition.stop();
    } catch (error) {
      if (error.name !== "InvalidStateError") {
        elements.microphoneStatus.textContent = `Não foi possível alterar o idioma: ${error.message}`;
      }
    }
  }
});

elements.serialButton.addEventListener("click", () => {
  if (serialPort) void disconnectArduino();
  else void connectArduino();
});

elements.addWordForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const word = elements.newWord.value.trim();
  if (!word) {
    elements.vocabularyMessage.textContent = "Escreva uma palavra antes de adicionar.";
    return;
  }

  if (vocabulary.some((savedWord) => normalizeWord(savedWord) === normalizeWord(word))) {
    elements.vocabularyMessage.textContent = "Essa palavra já está no vocabulário.";
    return;
  }

  vocabulary.push(word);
  elements.newWord.value = "";
  saveVocabulary();
  renderVocabulary();
});

elements.clearRecognized.addEventListener("click", () => {
  recognizedWords = [];
  renderRecognizedWords();
});

elements.sensitivity.addEventListener("input", updateSensitivityLabel);

canvasContext = elements.soundCanvas.getContext("2d");
createParticles();
resizeCanvas();
renderVocabulary();
renderRecognizedWords();
renderTranscript();
updateSensitivityLabel();
window.addEventListener("resize", resizeCanvas);
window.requestAnimationFrame(drawVisualizer);
window.setInterval(measureMicrophone, 50);
