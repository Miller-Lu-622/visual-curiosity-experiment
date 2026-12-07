import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';

// === Heatmap helpers ===
function toDegNorm(rad) {
  const deg = THREE.MathUtils.radToDeg(rad);
  return (deg % 360 + 360) % 360; // 0..360
}
function wrap180(deg) { // 350 -> -10, 181 -> -179, etc.
  return ((deg + 180) % 360 + 360) % 360 - 180;
}
// World-frame yaw/pitch (Euler order YXZ)
function getWorldYPRDeg(obj) {
  const q = new THREE.Quaternion();
  obj.getWorldQuaternion(q);
  const e = new THREE.Euler(0, 0, 0, 'YXZ'); // yaw=Y, pitch=X, roll=Z
  e.setFromQuaternion(q, 'YXZ');
  return { yaw: toDegNorm(e.y), pitch: toDegNorm(e.x), roll: toDegNorm(e.z) };
}

// One id to group this run
const sessionId = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;


// 🔄 Auto-discover all GLB models under /public/models
const modules = import.meta.glob('/public/models/*.glb', { as: 'url', eager: true });
const discoveredModels = Object.entries(modules).map(([path, url]) => {
  const name = path.split('/').pop(); 
  return { name, url };                    
});
const nameToUrl = new Map(discoveredModels.map(m => [m.name, m.url]));
const modelList = discoveredModels.map(m => m.name);

const MODELS_PER_ROUND = 10;   // objects shown before the memory test
const SECONDS_PER_MODEL = 10;  // viewing time for each object

let model = null;
let countdown = SECONDS_PER_MODEL;
let countdownInterval = null;
let autoSwitchTimeout = null;
let currentModelName = '';
const loader = new GLTFLoader();
let shownModels = [];   // models actually shown in this round, in order
let loadToken = 0;      // ignores model loads that finish after the round moved on


const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfcfcf); 
//scene.fog = new THREE.Fog(0x72645b, 2, 15);
let modelSequence = [];
let currentIndex = 0;

function resetModelSequence() {
  // 创建一个新的随机序列
  modelSequence = [...modelList];
  for (let i = modelSequence.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [modelSequence[i], modelSequence[j]] = [modelSequence[j], modelSequence[i]];
  }
  currentIndex = 0;
}

// Show the next model in this round's shuffled order, or end the round.
function loadNextModel() {
  if (currentIndex >= MODELS_PER_ROUND || currentIndex >= modelSequence.length) {
    endRound();
    return;
  }
  const nextName = modelSequence[currentIndex];
  currentIndex++;
  shownModels.push(nextName);
  loadModel(nextName);
}
window.loadNextModel = loadNextModel;

function stopTimers() {
  clearInterval(countdownInterval);
  clearTimeout(autoSwitchTimeout);
}

function removeModels() {
  scene.children
    .filter(obj => obj.userData?.isModel)
    .forEach(obj => scene.remove(obj));
  model = null;
}

// Stop everything in the 3D view, then show the memory test.
function endRound() {
  console.log(`🎯 已完成 ${shownModels.length} 个模型，进入记忆测试`);
  stopTimers();
  loadToken++;       // drop any model still loading
  removeModels();    // arrow keys do nothing without a model
  if (window.showModelList) window.showModelList();
  if (window.switchModule) window.switchModule('end');
}


// 添加 STL 风格地面
const plane = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshPhongMaterial({ color: 0xcbcbcb, specular: 0x474747 })
);
plane.rotation.x = -Math.PI / 2;
plane.position.y = -20;
plane.receiveShadow = true;
scene.add(plane);
scene.add(new THREE.HemisphereLight(0xffffff, 0xe0e0e0, 0.8));  // 柔和的天空光
// 天光 + 柔和地面反光

// 主阳光：来自摄像头左后上方
addShadowedLight(-10, 2, 3, 0xffffff, 2.8); // 阳光：白光，强度适中

// 补光：来自右后方
addShadowedLight(2, 1, 2, 0xffffff, 1.5); // 冷白弱补光



function addShadowedLight(x, y, z, color, intensity) {
  const directionalLight = new THREE.DirectionalLight(color, intensity);
  directionalLight.position.set(x, y, z);

  // ✅ enable shadow casting
  directionalLight.castShadow = true;

  // ✅ bigger shadow map = sharper, cleaner shadows
  directionalLight.shadow.mapSize.set(2048, 2048); // try 1024 on weaker GPUs

  // ✅ widen the shadow camera so shadows don’t get cut off
  const d = 10;  // much larger than before
  directionalLight.shadow.camera.left   = -d;
  directionalLight.shadow.camera.right  =  d;
  directionalLight.shadow.camera.top    =  d;
  directionalLight.shadow.camera.bottom = -d;
  directionalLight.shadow.camera.near   = 0.1;
  directionalLight.shadow.camera.far    = 50;

  // ✅ reduce shadow acne
  directionalLight.shadow.bias = -0.0005;

  scene.add(directionalLight);
  return directionalLight;
}

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 0, 1);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });//antialias: true (smooth jaggies)
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);
renderer.outputColorSpace = THREE.SRGBColorSpace;   // correct gamma curve for displays
renderer.toneMapping = THREE.ACESFilmicToneMapping; // cinematic filmic curve
renderer.toneMappingExposure = 1.0; 
renderer.shadowMap.enabled = true;// Shadow settings (soft, nicer looking)
renderer.shadowMap.type = THREE.PCFSoftShadowMap; // softer edges                // adjust brightness (try 0.9–1.5)

renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
});

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

new EXRLoader()
  .setDataType(THREE.FloatType)
  .setPath('/hdrs/')
  .load('table_mountain_1_puresky_4k.exr', (exrTex) => {
    const envMap = pmrem.fromEquirectangular(exrTex).texture;
    scene.environment = envMap;
    scene.background = envMap;
    exrTex.dispose();
  }, undefined, (err) => {
    console.error('❌ exr 加载失败:', err);
  });


function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0; // 保证正整数
  }
  return hash;
}

window.showModelList = () => {
  const listEl = document.getElementById('shown-models-list');
  const imageEl = document.getElementById('shown-models-images');
  if (!listEl || !imageEl) return;

  // Seen models plus the same number of unseen ones as distractors
  const unseen = modelList.filter(name => !shownModels.includes(name));
  for (let i = unseen.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [unseen[i], unseen[j]] = [unseen[j], unseen[i]];
  }
  const all10 = [...shownModels, ...unseen.slice(0, shownModels.length)];

  for (let i = all10.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all10[i], all10[j]] = [all10[j], all10[i]];
  }

  imageEl.innerHTML = `
    <form id="guess-form">
      <div style="display: flex; flex-wrap: wrap; gap: 20px; justify-content: center;">
        ${all10.map((name, index) => {
          const imgName = name.replace('.glb', '.png');
          return `
            <div class="guess-block" data-model="${name}" style="flex: 0 1 calc(20% - 10px); text-align: center;">
              <img src="./images/${imgName}" style="width: 100%; max-width: 200px;" />
              <div style="margin-top: 5px;">
                <label>
                  <input type="checkbox" name="guess-${index}" />
                  I have seen this
                </label>
              </div>
              <div class="result-text" style="margin-top: 4px; height: 18px;"></div>
            </div>
          `;
        }).join('')}
      </div>
      <div style="text-align:center; margin-top: 10px;">
        <button type="submit">Submit</button>
      </div>
    </form>
  `;
};

function loadModel(name) {
  // Remove old model(s); keys are ignored until the new one is ready
  removeModels();
  const token = ++loadToken;

  currentModelName = name;                      // <-- this is what backend will log
  const url = nameToUrl.get(name);              // resolve the actual fetchable URL
  if (!url) {
    console.error('❌ URL not found for model:', name);
    return;
  }

  loader.load(url, (gltf) => {
    if (token !== loadToken) return;            // round ended or another model was requested
    model = gltf.scene;
    model.scale.set(0.5, 0.5, 0.5);
    model.position.set(0, 0, -2.5);

    // (keep your deterministic starting rotation code if you like)
    const hashX = hashString(name);
    const rotationsX = hashX % (360/5);
    const angleRadX = THREE.MathUtils.degToRad(rotationsX * 5);

    const hashY = hashString('/' + name);
    const rotationsY = hashY % (360/5);
    const angleRadY = THREE.MathUtils.degToRad(rotationsY * 5);

    model.rotation.set(angleRadX, angleRadY, 0);

    // Cache initial Y/P and send a one-time init row (actionId = -1)
    const init = getWorldYPRDeg(model);
    model.userData.initialAngles = { yaw: init.yaw, pitch: init.pitch }; // (roll optional)

    //send a single "init" row for this model
    try {
      fetch('http://127.0.0.1:5000/record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          modelName: currentModelName,
          actionId: -1, // marks baseline row
          initialAngles: { yaw: init.yaw, pitch: init.pitch },

          // no screenshots on the init row; the server skips empty images
          s_t_img: '',
          s_t1_img: '',
          imgData1: '',
          imgData2: ''
        })
      }).then(res => {
        if (!res.ok) console.warn('Init row was not saved:', res.status);
      }).catch(e => {
        console.warn('Init row POST failed (non-fatal):', e);
      });
    } catch (e) {
      console.warn('Init row POST failed (non-fatal):', e);
    }

    model.userData.isModel = true;
    scene.add(model);
    startModelTimer();
  }, undefined, (err) => {
    console.error('❌ 模型加载失败:', err);
  });
}


window.resetMainModule = () => {
  resetModelSequence();        // 重置模型顺序和 index
  shownModels = [];            // 清空本轮已展示的模型
  stopTimers();
  loadToken++;
  removeModels();
};

function generateFilename(groupId, suffix) {
  return `${groupId}_${suffix}.png`;
}

// Counts down SECONDS_PER_MODEL, updates the UI each second,
// and moves to the next model when time runs out
function startModelTimer() {
  stopTimers();

  countdown = SECONDS_PER_MODEL;
  updateCountdownUI();

  countdownInterval = setInterval(() => {
    countdown--;
    updateCountdownUI();
    if (countdown <= 0) clearInterval(countdownInterval);
  }, 1000);

  autoSwitchTimeout = setTimeout(() => {
    console.log(`⏱️ ${SECONDS_PER_MODEL} 秒到，切换到下一个模型`);
    loadNextModel();
  }, SECONDS_PER_MODEL * 1000);
}

function updateCountdownUI() {
  const el = document.getElementById('countdown-timer');
  if (el) el.textContent = `${countdown}s`;
}


function getCameraRelativeAxes() {
  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  const worldUp = new THREE.Vector3(0, 1, 0);
  const cameraRight = new THREE.Vector3().crossVectors(direction, worldUp).normalize();
  const cameraUp = new THREE.Vector3().crossVectors(cameraRight, direction).normalize();
  return { cameraRight, cameraUp };
}

let isProcessing = false;

async function recordStepAndAct(actionId) {
  if (!model || isProcessing) return;
  isProcessing = true;
  // --- Before rotation ---
  const before = getWorldYPRDeg(model);

  // take BEFORE screenshot
  const modelName = currentModelName;
  const timestamp = Date.now();
  const rand = Math.floor(Math.random() * 1e6);
  const groupId = `${timestamp}-${rand}`;
  const s_t_img = `${groupId}_before.png`;
  const imgData1 = renderer.domElement.toDataURL('image/png');
  
  // rotate by a small step
  const { cameraRight, cameraUp } = getCameraRelativeAxes();
  const step = THREE.MathUtils.degToRad(5);
  switch (actionId) {
    case 0: model.rotateOnWorldAxis(cameraRight, -step); break; // Up
    case 1: model.rotateOnWorldAxis(cameraRight, step); break;  // Down
    case 2: model.rotateOnWorldAxis(cameraUp, -step); break;    // Left
    case 3: model.rotateOnWorldAxis(cameraUp, step); break;     // Right
  }

  await new Promise(resolve => setTimeout(resolve, 50));

  // --- After rotation ---
  const after = getWorldYPRDeg(model);
  const delta = {
    yaw:   wrap180(after.yaw   - before.yaw),
    pitch: wrap180(after.pitch - before.pitch),
  };

  // take AFTER screenshot
  const s_t1_img = generateFilename(groupId, 'after');
  const imgData2 = renderer.domElement.toDataURL('image/png');

  try {
    const res = await fetch('http://127.0.0.1:5000/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        // existing fields (unchanged)
        modelName: currentModelName,
        actionId,
        s_t_img, s_t1_img, imgData1, imgData2,

        // new heatmap fields
        sessionId,
        afterAngles: { yaw: after.yaw, pitch: after.pitch },
        deltaAngles: { yaw: delta.yaw, pitch: delta.pitch }
      })
    });

    if (!res.ok) throw new Error('Upload failed');

    console.log(`✅ Recorded: ${modelName}, ${s_t_img}, ${actionId}, ${s_t1_img}`);
  } catch (e) {
    console.error('❌ Recording failed:', e);
  } finally {
    isProcessing = false;  // 解锁
  }
}

document.addEventListener('keydown', (event) => {
  switch (event.key) {
    case 'ArrowUp': recordStepAndAct(0); break;
    case 'ArrowDown': recordStepAndAct(1); break;
    case 'ArrowLeft': recordStepAndAct(2); break;
    case 'ArrowRight': recordStepAndAct(3); break;
  }
});

window.addEventListener('DOMContentLoaded', () => {
  // "Next model" skips ahead within the round's order.
  // The start and restart buttons are handled in index.html.
  const button = document.getElementById('load-random-model');
  if (button) {
    button.addEventListener('click', loadNextModel);
  }
  resetModelSequence();
});

document.body.addEventListener('submit', (e) => {
  if (e.target.id === 'guess-form') {
    e.preventDefault();

    const blocks = document.querySelectorAll('.guess-block');
    blocks.forEach(block => {
      const modelName = block.dataset.model;
      const checkbox = block.querySelector('input[type=checkbox]');
      const resultEl = block.querySelector('.result-text');

      const guessed = checkbox.checked;
      const actuallySeen = shownModels.includes(modelName);

      if (guessed === actuallySeen) {
        resultEl.textContent = '✅ Correct';
        resultEl.style.color = 'green';
      } else {
        resultEl.textContent = '❌ Incorrect';
        resultEl.style.color = 'red';
      }
    });
  }
});