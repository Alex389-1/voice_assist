// RIVA — Real-Time Voice Assistant (Cloud / Vercel Direct Edition)
// Direct browser-to-Gemini Live WebSocket streaming engine with zero cold starts

let micStream = null;
let inputAudioCtx = null;
let outputAudioCtx = null;
let masterGainNode = null;
let micNode = null;
let ws = null;
let isConnected = false;
let isIntentionalDisconnect = false;
let isMuted = false;

// Assistant State: 'IDLE' | 'LISTENING' | 'THINKING' | 'PLAYING'
let currentState = 'IDLE';

// Audio scheduling & epoch tracking
let clientEpoch = 0;
let nextPlayTime = 0;
let activeSources = [];

// Live Audio Analysers
let micAnalyser = null;
let speakerAnalyser = null;
let micDataArray = null;
let speakerDataArray = null;
let currentVoiceEnergy = 0.0;

// User Preferences (Persisted in localStorage)
function getStoredApiKey() {
  return localStorage.getItem('riva_gemini_api_key') || '';
}

function getStoredModel() {
  return localStorage.getItem('riva_model') || 'gemini-3.1-flash-live-preview';
}

function getStoredVoice() {
  return localStorage.getItem('riva_voice') || 'Aoede';
}

function getStoredLanguage() {
  return localStorage.getItem('riva_language') || 'auto';
}

let userApiKey = getStoredApiKey();
let userModel = getStoredModel();
let userVoice = getStoredVoice();
let userLanguage = getStoredLanguage();

// DOM Elements
const statusDot = document.getElementById('statusDot');
const statusLabel = document.getElementById('statusLabel');
const btnToggle = document.getElementById('btnToggle');
const btnIcon = document.getElementById('btnIcon');
const btnText = document.getElementById('btnText');
const btnMute = document.getElementById('btnMute');
const muteIcon = document.getElementById('muteIcon');
const waveformBars = document.querySelectorAll('.waveform-bar');
const identityStack = document.getElementById('identityStack');
const settingsModal = document.getElementById('settingsModal');
const deviceToast = document.getElementById('deviceToast');
const inputApiKey = document.getElementById('inputApiKey');

// ─── THREE.JS RAYMARCHED 3D GYROID BALL SHADER ───

let scene, camera, renderer, shaderMaterial, planeMesh;
let mouse = new THREE.Vector2(0, 0);
let targetMouse = new THREE.Vector2(0, 0);

const rotateGLSL = `
mat2 rotate2D(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
`;

const fresnelGLSL = `
float fresnel(vec3 eye, vec3 normal) {
  return pow(1.0 + dot(eye, normal), 3.2);
}
`;

const vertexShader = `
varying vec2 v_uv;
void main() {
  v_uv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const fragmentShader = `
#define MAX_STEPS 60
uniform float u_time;
uniform float u_aspect;
uniform vec2 u_mouse;
uniform vec3 u_scale;
uniform float u_distortion;
uniform float u_energy;
uniform float u_thinking;
varying vec2 v_uv;

const float PI = 3.14159265358979;

${rotateGLSL}
${fresnelGLSL}

float smin( float a, float b, float k ) {
  float h = clamp( 0.5+0.5*(b-a)/k, 0.0, 1.0 );
  return mix( b, a, h ) - k*h*(1.0-h);
}

float sdSphere(vec3 p, float r) {
  return length(p) - r;
}

float gyroid(vec3 p, float scale, float thickness, float bias) {
  p *= scale;
  return abs(dot(sin(p), cos(p.zxy)) - bias) / scale - thickness;
}

float map(vec3 p) {
  vec3 p_sp = p;
  p_sp.xz *= rotate2D(u_time * 0.45 + u_mouse.x * 1.5);
  p_sp.xy *= rotate2D(u_time * 0.35 + u_mouse.y * 1.5);
  float d_sp = sdSphere(p_sp, 0.88);

  vec3 p_gy = p;
  p_gy.xz *= rotate2D(u_time * 0.5 + u_mouse.x * 1.5);
  p_gy.yz *= rotate2D(u_time * 0.4 + u_mouse.y * 1.5);
  
  float energyScale = u_scale.x + u_energy * 0.8;
  float d_gy = gyroid(p_gy, energyScale, 0.045, u_distortion);

  return smin(d_sp, d_gy, -0.06);
}

vec3 calcNormal(vec3 p) {
  const float h = 0.001;
  const vec2 k = vec2(1, -1);
  return normalize(
    k.xyy * map(p + k.xyy * h) +
    k.yyx * map(p + k.yyx * h) +
    k.yxy * map(p + k.yxy * h) +
    k.xxx * map(p + k.xxx * h)
  );
}

void main() {
  vec2 uv = (v_uv - 0.5) * 2.0;
  uv.x *= u_aspect;

  vec3 ro = vec3(0.0, 0.0, 2.2);
  vec3 rd = normalize(vec3(uv, -1.35));

  float t = 0.0;
  float d = 0.0;
  for(int i = 0; i < MAX_STEPS; i++) {
    vec3 p = ro + rd * t;
    d = map(p);
    t += d * 0.85;
    if(d < 0.001 || t > 5.0) break;
  }

  vec3 col = vec3(0.0);

  if(t < 5.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    float f = fresnel(rd, n);

    vec3 baseColor = vec3(0.05, 0.35, 0.12);
    vec3 glowGreen = vec3(0.30, 0.95, 0.25);
    vec3 intenseRim = vec3(0.65, 1.0, 0.55);

    vec3 idleColor = mix(baseColor, glowGreen, f * 1.3);
    idleColor += intenseRim * pow(f, 4.0) * (0.8 + u_energy * 1.8);

    vec3 thinkingColor = vec3(1.0, 0.72, 0.15) * f * 1.5 + vec3(1.0, 0.9, 0.6) * pow(f, 3.5);

    col = mix(idleColor, thinkingColor, u_thinking);

    float depthAlpha = clamp(1.0 - (t - 1.2) / 2.5, 0.0, 1.0);
    col *= depthAlpha;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

function initRaymarcher() {
  const container = document.getElementById('canvas-container');
  if (!container) return;

  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  shaderMaterial = new THREE.ShaderMaterial({
    uniforms: {
      u_time: { value: 0.0 },
      u_aspect: { value: window.innerWidth / window.innerHeight },
      u_mouse: { value: new THREE.Vector2(0, 0) },
      u_scale: { value: new THREE.Vector3(5.0, 5.0, 5.0) },
      u_distortion: { value: 0.8 },
      u_energy: { value: 0.0 },
      u_thinking: { value: 0.0 },
    },
    vertexShader: vertexShader,
    fragmentShader: fragmentShader,
    depthWrite: false,
    depthTest: false,
  });

  const planeGeo = new THREE.PlaneGeometry(2, 2);
  planeMesh = new THREE.Mesh(planeGeo, shaderMaterial);
  scene.add(planeMesh);

  window.addEventListener('mousemove', (e) => {
    targetMouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    targetMouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
  });

  window.addEventListener('resize', onWindowResize);
  animateRaymarcher();
}

function onWindowResize() {
  if (!renderer || !shaderMaterial) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  shaderMaterial.uniforms.u_aspect.value = width / height;
}

let simTime = 0.0;
let thinkingWeight = 0.0;

function animateRaymarcher() {
  requestAnimationFrame(animateRaymarcher);

  let targetEnergy = 0.0;
  let freqBuckets = [0, 0, 0, 0, 0, 0, 0, 0, 0];

  if (micAnalyser && micDataArray && !isMuted) {
    micAnalyser.getByteTimeDomainData(micDataArray);
    let sumSquares = 0;
    for (let i = 0; i < micDataArray.length; i++) {
      const sample = (micDataArray[i] - 128) / 128;
      sumSquares += sample * sample;
    }
    const rms = Math.sqrt(sumSquares / micDataArray.length);
    const micEnergy = Math.min(1.0, Math.max(0, rms * 14.0));

    if (currentState !== 'PLAYING') {
      targetEnergy = micEnergy;
      for (let i = 0; i < 9; i++) {
        const centerDistance = Math.abs(i - 4) / 4;
        const shape = 1.0 - centerDistance * 0.35;
        const variation = 0.82 + Math.sin(simTime * 10 + i * 1.7) * 0.18;
        freqBuckets[i] = targetEnergy * 255 * shape * variation;
      }
    }
  }

  if (currentState === 'PLAYING' && speakerAnalyser && speakerDataArray) {
    speakerAnalyser.getByteTimeDomainData(speakerDataArray);
    let sumSquares = 0;
    for (let i = 0; i < speakerDataArray.length; i++) {
      const sample = (speakerDataArray[i] - 128) / 128;
      sumSquares += sample * sample;
    }
    const rms = Math.sqrt(sumSquares / speakerDataArray.length);
    targetEnergy = Math.min(1.0, Math.max(0, rms * 12.0));

    for (let i = 0; i < 9; i++) {
      const centerDistance = Math.abs(i - 4) / 4;
      const shape = 1.0 - centerDistance * 0.35;
      const variation = 0.82 + Math.sin(simTime * 10 + i * 1.7) * 0.18;
      freqBuckets[i] = targetEnergy * 255 * shape * variation;
    }
  }

  targetEnergy = Math.min(1.0, targetEnergy);
  currentVoiceEnergy += (targetEnergy - currentVoiceEnergy) * 0.15;

  const targetThinking = currentState === 'THINKING' ? 1.0 : 0.0;
  thinkingWeight += (targetThinking - thinkingWeight) * 0.05;

  // Waveform Bar Animation
  if (waveformBars && waveformBars.length === 9) {
    for (let i = 0; i < 9; i++) {
      let height = 3;
      if (currentState === 'THINKING') {
        const wave = (Math.sin(simTime * 8.0 + i * 0.7) + 1.0) * 0.5;
        height = Math.round(3 + wave * 6);
        waveformBars[i].classList.toggle('active', height > 4);
      } else if (isConnected || micAnalyser) {
        const normalized = Math.min(1, (freqBuckets[i] || 0) / 180);
        const distFromCenter = Math.abs(4 - i);
        const centerMultiplier = 1.0 - distFromCenter * 0.10;
        height = Math.round(3 + normalized * 20 * centerMultiplier);
        waveformBars[i].classList.toggle('active', normalized > 0.08);
      } else {
        waveformBars[i].classList.remove('active');
      }
      waveformBars[i].style.height = `${height}px`;
    }
  }

  simTime += 0.005;
  mouse.lerp(targetMouse, 0.03);

  if (shaderMaterial) {
    const breathing = Math.sin(simTime * 1.2) * 0.035;
    const voicePulse = currentVoiceEnergy * 0.18;
    const baseScale = 5.0 + breathing + voicePulse;

    shaderMaterial.uniforms.u_time.value = simTime;
    shaderMaterial.uniforms.u_scale.value.set(baseScale, baseScale, baseScale);
    shaderMaterial.uniforms.u_distortion.value = (Math.sin(simTime * 0.4) + 1.0) * 0.45 + currentVoiceEnergy * 0.1;
    shaderMaterial.uniforms.u_energy.value = currentVoiceEnergy;
    shaderMaterial.uniforms.u_thinking.value = thinkingWeight;
    shaderMaterial.uniforms.u_mouse.value.copy(mouse);
  }

  if (renderer && scene && camera) {
    renderer.render(scene, camera);
  }
}

// ─── UI & PREFERENCES ───

function toggleSettingsModal() {
  settingsModal.classList.toggle('open');
  if (settingsModal.classList.contains('open')) {
    refreshSettingsUI();
  }
}

function refreshSettingsUI() {
  if (inputApiKey) inputApiKey.value = getStoredApiKey();

  document.querySelectorAll('#modelOptions .option-pill').forEach(pill => {
    pill.classList.toggle('active', pill.getAttribute('data-model') === getStoredModel());
  });

  document.querySelectorAll('#voiceOptions .option-pill').forEach(pill => {
    pill.classList.toggle('active', pill.getAttribute('data-voice') === getStoredVoice());
  });

  document.querySelectorAll('#languageOptions .option-pill').forEach(pill => {
    pill.classList.toggle('active', pill.getAttribute('data-lang') === getStoredLanguage());
  });
}

function saveApiKey(key) {
  const cleanKey = key.trim();
  localStorage.setItem('riva_gemini_api_key', cleanKey);
  userApiKey = cleanKey;
  showToast(cleanKey ? 'API Key saved!' : 'API Key cleared');
}

function selectModel(model) {
  localStorage.setItem('riva_model', model);
  userModel = model;
  refreshSettingsUI();
  showToast(`Model set to ${model.includes('3.1') ? 'Gemini 3 Flash' : 'Gemini 2.5 Flash'}`);
}

function selectVoice(voice) {
  localStorage.setItem('riva_voice', voice);
  userVoice = voice;
  refreshSettingsUI();
  showToast(`Voice set to ${voice}`);
}

function selectLanguage(lang) {
  localStorage.setItem('riva_language', lang);
  userLanguage = lang;
  refreshSettingsUI();
  showToast(`Language set to ${lang.toUpperCase()}`);
}

function showToast(msg) {
  deviceToast.innerText = msg;
  deviceToast.classList.add('show');
  setTimeout(() => deviceToast.classList.remove('show'), 3000);
}

function updateUIState(state) {
  currentState = state;
  statusDot.className = 'status-dot ' + state.toLowerCase();

  switch (state) {
    case 'IDLE':
      statusLabel.innerText = 'Ready to listen';
      btnToggle.className = 'btn-action btn-start';
      btnIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>`;
      btnText.innerText = 'Start Riva';
      btnMute.style.display = 'none';
      identityStack.classList.remove('faded');
      break;

    case 'LISTENING':
      statusLabel.innerText = isMuted ? 'Muted' : 'Listening...';
      btnToggle.className = 'btn-action btn-stop';
      btnIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`;
      btnText.innerText = 'Stop Riva';
      btnMute.style.display = 'flex';
      identityStack.classList.add('faded');
      break;

    case 'THINKING':
      statusLabel.innerText = 'Thinking...';
      break;

    case 'PLAYING':
      statusLabel.innerText = 'Riva is speaking';
      break;
  }
}

// ─── AUDIO ENGINE & DIRECT GEMINI LIVE WEBSOCKET ───

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

async function toggleSession() {
  if (isConnected || ws !== null || currentState !== 'IDLE') {
    disconnect();
  } else {
    await connect();
  }
}

function toggleMute() {
  isMuted = !isMuted;
  btnMute.classList.toggle('muted', isMuted);
  showToast(isMuted ? 'Microphone muted' : 'Microphone unmuted');
  if (currentState === 'LISTENING') {
    statusLabel.innerText = isMuted ? 'Muted' : 'Listening...';
  }
}

async function connect() {
  const apiKey = getStoredApiKey();
  if (!apiKey) {
    showToast('Please enter your Gemini API Key in Settings (top right)!');
    toggleSettingsModal();
    return;
  }

  btnToggle.disabled = true;
  statusLabel.innerText = 'Connecting...';

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone access requires HTTPS or localhost.');
    }

    // 1. Acquire Microphone Stream
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1
      }
    });

    // 2. Setup Audio Worklet for 16kHz PCM resampling
    inputAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    await inputAudioCtx.audioWorklet.addModule('./worklet.js');

    micNode = new AudioWorkletNode(inputAudioCtx, 'mic-processor');
    const sourceNode = inputAudioCtx.createMediaStreamSource(micStream);

    micAnalyser = inputAudioCtx.createAnalyser();
    micAnalyser.fftSize = 1024;
    micAnalyser.smoothingTimeConstant = 0.65;
    micDataArray = new Uint8Array(micAnalyser.fftSize);

    sourceNode.connect(micAnalyser);
    sourceNode.connect(micNode);

    const micSink = inputAudioCtx.createGain();
    micSink.gain.value = 0.0;
    micNode.connect(micSink);
    micSink.connect(inputAudioCtx.destination);

    // 3. Setup 24kHz Audio Output Graph
    outputAudioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    masterGainNode = outputAudioCtx.createGain();
    masterGainNode.gain.setValueAtTime(0.9, outputAudioCtx.currentTime);

    speakerAnalyser = outputAudioCtx.createAnalyser();
    speakerAnalyser.fftSize = 1024;
    speakerAnalyser.smoothingTimeConstant = 0.65;
    speakerDataArray = new Uint8Array(speakerAnalyser.fftSize);

    masterGainNode.connect(speakerAnalyser);
    speakerAnalyser.connect(outputAudioCtx.destination);

    await Promise.all([inputAudioCtx.resume(), outputAudioCtx.resume()]);

    nextPlayTime = outputAudioCtx.currentTime;
    clientEpoch = 0;
    isMuted = false;

    // 4. Connect DIRECTLY to Google Gemini Live WebSocket API
    const model = getStoredModel();
    const voice = getStoredVoice();
    const lang = getStoredLanguage();

    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
    ws = new WebSocket(wsUrl);

    // Dynamic System Instruction
    let baseInstruction = (
      "You are Riva, an intelligent real-time conversational voice assistant "
      "built by NextGen SuperComputing Club at KIET.\n\n"
      "CORE RULES:\n"
      "1. Understand the user's speech accurately and answer directly.\n"
      "2. Keep responses concise, clear, natural, and conversational.\n"
      "3. Never narrate actions like 'Thinking' or 'Processing'. Speak your answer directly.\n"
      "4. Maintain conversational context across turns."
    );

    if (lang === 'hindi') {
      baseInstruction += "\nLANGUAGE: Respond primarily in fluent, natural Hindi.";
    } else if (lang === 'english') {
      baseInstruction += "\nLANGUAGE: Respond in fluent, natural English.";
    } else if (lang === 'hinglish') {
      baseInstruction += "\nLANGUAGE: Respond in natural conversational Hinglish.";
    } else {
      baseInstruction += "\nLANGUAGE: Respond naturally in whatever language the user speaks.";
    }

    ws.onopen = () => {
      isConnected = true;
      isIntentionalDisconnect = false;
      btnToggle.disabled = false;
      updateUIState('LISTENING');
      showToast('Connected to Gemini Live!');

      // Send Gemini Live Handshake Setup Payload
      const setupMsg = {
        setup: {
          model: `models/${model}`,
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voice
                }
              }
            }
          },
          systemInstruction: {
            parts: [{ text: baseInstruction }]
          }
        }
      };
      ws.send(JSON.stringify(setupMsg));
    };

    // Forward local microphone PCM16 audio chunks
    micNode.port.onmessage = (event) => {
      if (ws && ws.readyState === WebSocket.OPEN && !isMuted) {
        const base64Pcm = arrayBufferToBase64(event.data);
        const audioMsg = {
          realtimeInput: {
            mediaChunks: [
              {
                mimeType: "audio/pcm;rate=16000",
                data: base64Pcm
              }
            ]
          }
        };
        ws.send(JSON.stringify(audioMsg));
      }
    };

    // Receive incoming model audio from Gemini Live
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        // 1. Interruption / Barge-In
        if (data.serverContent?.interrupted) {
          clientEpoch++;
          stopAllAudio();
          updateUIState('LISTENING');
          return;
        }

        // 2. Incoming Model Audio Chunks
        const parts = data.serverContent?.modelTurn?.parts;
        if (parts && parts.length > 0) {
          for (const part of parts) {
            if (part.inlineData && part.inlineData.data) {
              const pcmBuffer = base64ToArrayBuffer(part.inlineData.data);
              playAudioChunk(pcmBuffer, clientEpoch);
              updateUIState('PLAYING');
            }
          }
        }

        // 3. Turn Complete
        if (data.serverContent?.turnComplete) {
          updateUIState('LISTENING');
        }

      } catch (err) {
        console.error('Error parsing Gemini message:', err);
      }
    };

    ws.onclose = (e) => {
      console.warn('Gemini WebSocket closed:', e);
      if (!isIntentionalDisconnect) {
        showToast('Session ended. Please check API quota or connection.');
      }
      disconnect();
    };

    ws.onerror = (err) => {
      console.error('Gemini WebSocket error:', err);
      showToast('Connection error. Please check your API key.');
    };

  } catch (err) {
    console.error('Connection failed:', err);
    showToast(err.message);
    btnToggle.disabled = false;
    updateUIState('IDLE');
  }
}

function playAudioChunk(arrayBuffer, epoch) {
  if (!outputAudioCtx || epoch < clientEpoch) return;

  const int16Array = new Int16Array(arrayBuffer);
  const float32Array = new Float32Array(int16Array.length);
  for (let i = 0; i < int16Array.length; i++) {
    float32Array[i] = int16Array[i] / 32768.0;
  }

  const audioBuffer = outputAudioCtx.createBuffer(1, float32Array.length, 24000);
  audioBuffer.copyToChannel(float32Array, 0);

  const source = outputAudioCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(masterGainNode);

  const now = outputAudioCtx.currentTime;
  const startTime = Math.max(now, nextPlayTime);
  source.start(startTime);
  nextPlayTime = startTime + audioBuffer.duration;

  activeSources.push(source);
  source.onended = () => {
    const idx = activeSources.indexOf(source);
    if (idx !== -1) activeSources.splice(idx, 1);
  };
}

function stopAllAudio() {
  for (const src of activeSources) {
    try {
      src.stop();
      src.disconnect();
    } catch (e) {}
  }
  activeSources = [];
  if (outputAudioCtx) {
    nextPlayTime = outputAudioCtx.currentTime;
  }
}

function disconnect() {
  isIntentionalDisconnect = true;
  isConnected = false;
  isMuted = false;
  stopAllAudio();

  if (ws) {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try { ws.close(); } catch (e) {}
    ws = null;
  }

  if (micStream) {
    try { micStream.getTracks().forEach(t => t.stop()); } catch (e) {}
    micStream = null;
  }

  if (inputAudioCtx) {
    try { inputAudioCtx.close(); } catch (e) {}
    inputAudioCtx = null;
  }

  if (outputAudioCtx) {
    try { outputAudioCtx.close(); } catch (e) {}
    outputAudioCtx = null;
  }

  btnToggle.disabled = false;
  updateUIState('IDLE');
}

// Global Keyboard Shortcut: Space to Toggle
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
    e.preventDefault();
    toggleSession();
  }
});

// Initialize on DOM load
window.addEventListener('DOMContentLoaded', () => {
  initRaymarcher();
  refreshSettingsUI();
});
