
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// ==========================================
// DHARON AI - HUMAN INTERACTION ENGINE V6
// ==========================================

const container = document.getElementById("robot-container");
const stateText = document.getElementById("robot-state");

if (!container) throw new Error("Robot container not found");

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
    35,
    container.clientWidth / container.clientHeight,
    0.1,
    1000
);

const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

container.innerHTML = "";
container.appendChild(renderer.domElement);

// ==========================================
// LIGHTING
// ==========================================

scene.add(new THREE.HemisphereLight(0xffffff, 0x26334a, 2));

const mainLight = new THREE.DirectionalLight(0xffffff, 3);
mainLight.position.set(5, 8, 10);
scene.add(mainLight);

const blueLight = new THREE.DirectionalLight(0x55caff, 1.5);
blueLight.position.set(-5, 3, 5);
scene.add(blueLight);

// ==========================================
// MODEL REFERENCES
// ==========================================

let robot = null;
let mixer = null;
let robotSize = 1;

const parts = {};
const baseTransforms = new Map();
const facialMorphs = [];

let leftEye = null;
let rightEye = null;
let mouth = null;
let helmet = null;
let neck = null;

let leftShoulderPivot = null;
let rightShoulderPivot = null;
let leftElbow = null;
let rightElbow = null;
let leftPalm = null;
let rightPalm = null;

let bird = null;
let birdWings = [];
let birdAngle = 0;

let leftEyeBase = null;
let rightEyeBase = null;
let mouthBase = null;

let mouthAnimation = 0;

// ==========================================
// BEHAVIOUR
// ==========================================

const behaviour = {
    state: "idle",
    mood: "neutral",
    gesture: "auto",

    thinking: false,
    speaking: false,
    audioLevel: 0,
    gestureEnabled: true,
    online: navigator.onLine,

    eyeX: 0,
    eyeY: 0,
    nextEyeMove: 0,

    blinking: false,
    blinkStart: 0,
    nextBlink: 0
};

// ==========================================
// HELPERS
// ==========================================

function smooth(current, target, speed, delta) {
    return THREE.MathUtils.lerp(
        current,
        target,
        1 - Math.exp(-speed * delta)
    );
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function findPart(names) {
    for (const name of names) {
        if (parts[name]) return parts[name];
    }
    return null;
}

function remember(object) {
    if (!object) return;

    baseTransforms.set(object.uuid, {
        position: object.position.clone(),
        rotation: object.rotation.clone(),
        scale: object.scale.clone()
    });
}

function getBase(object) {
    return object
        ? baseTransforms.get(object.uuid) || null
        : null;
}

// ==========================================
// MODEL PART DETECTION
// ==========================================

function setupParts(model) {
    facialMorphs.length = 0;

    model.traverse(object => {
        if (!object.name) return;

        parts[object.name] = object;
        remember(object);

        if (
            object.isMesh &&
            object.morphTargetDictionary &&
            object.morphTargetInfluences
        ) {
            const dictionary = object.morphTargetDictionary;

            for (const [name, index] of Object.entries(dictionary)) {
                const key = name.toLowerCase();

                let type = null;

                if (/jawopen|mouthopen|viseme_aa|viseme_oh|viseme_ah|mouth_open/.test(key)) {
                    type = "open";
                } else if (/smile|happy/.test(key)) {
                    type = "happy";
                } else if (/sad|frown/.test(key)) {
                    type = "sad";
                } else if (/surprise/.test(key)) {
                    type = "surprised";
                } else if (/blink/.test(key)) {
                    type = "blink";
                }

                if (type) {
                    facialMorphs.push({
                        mesh: object,
                        index,
                        name: key,
                        type
                    });
                }
            }
        }
    });

    leftEye = findPart(["Eye_L", "LeftEye", "eye_left"]);
    rightEye = findPart(["Eye_R", "RightEye", "eye_right"]);

    mouth = findPart([
        "Mouth",
        "mouth",
        "Smile",
        "Mouth_Mesh",
        "Face_Mouth"
    ]);

    helmet = findPart(["Helmet", "Head", "head"]);
    neck = findPart(["Neck_Ribbed", "Neck", "neck"]);

    leftShoulderPivot = findPart([
        "Shoulder_Joint_L",
        "LeftShoulderJoint"
    ]);

    rightShoulderPivot = findPart([
        "Shoulder_Joint_R",
        "RightShoulderJoint"
    ]);

    leftElbow = findPart(["Elbow_L", "LeftElbow"]);
    rightElbow = findPart(["Elbow_R", "RightElbow"]);

    leftPalm = findPart(["Palm_L", "LeftPalm"]);
    rightPalm = findPart(["Palm_R", "RightPalm"]);

    if (leftEye) leftEyeBase = leftEye.scale.clone();
    if (rightEye) rightEyeBase = rightEye.scale.clone();
    if (mouth) mouthBase = mouth.scale.clone();

    console.log("DHARON model parts:", Object.keys(parts));
    console.log("Eyes:", !!leftEye, !!rightEye);
    console.log("Separate mouth mesh:", !!mouth);
    console.log("Facial morph targets:", facialMorphs);
    console.log("Head:", !!helmet);
    console.log("Neck:", !!neck);
    console.log("Shoulders:", !!leftShoulderPivot, !!rightShoulderPivot);
    console.log("Elbows:", !!leftElbow, !!rightElbow);
    console.log("Palms:", !!leftPalm, !!rightPalm);
}


function inspectJoint(name) {
    const object = parts[name];

    if (!object) {
        console.log(name, "NOT FOUND");
        return;
    }

    console.log("JOINT:", name);
    console.log("Position:", object.position);
    console.log("Rotation:", object.rotation);
    console.log("Parent:", object.parent?.name);
    console.log("Children:", object.children.map(child => child.name));
}

[
    "Shoulder_Joint_L",
    "Shoulder_Joint_R",
    "Elbow_L",
    "Elbow_R",
    "Palm_L",
    "Palm_R"
].forEach(inspectJoint);

// ==========================================
// FACIAL MORPH ANIMATION
// ==========================================

function updateMorphs(delta, time) {
    const talking = behaviour.speaking;

    // Small fallback movement when audio analyser is quiet.
    const fallback = talking
        ? 0.16 + Math.abs(Math.sin(time * 0.018)) * 0.20
        : 0;

    const mouthTarget = talking
        ? Math.max(behaviour.audioLevel, fallback)
        : 0;

    facialMorphs.forEach(item => {
        const influences = item.mesh.morphTargetInfluences;
        if (!influences) return;

        const current = influences[item.index];
        let target = 0;

        if (item.type === "open") {
            target = mouthTarget * 0.9;
        }

        if (item.type === "happy") {
            target =
                behaviour.mood === "happy" ||
                behaviour.mood === "excited" ? 0.65 : 0;
        }

        if (item.type === "sad") {
            target =
                behaviour.mood === "sad" ||
                behaviour.mood === "empathetic" ? 0.5 : 0;
        }

        if (item.type === "surprised") {
            target = behaviour.mood === "surprised" ? 0.7 : 0;
        }

        if (item.type === "blink") {
            target = behaviour.blinking ? 1 : 0;
        }

        influences[item.index] = smooth(
            current,
            target,
            item.type === "open" ? 20 : 8,
            delta
        );
    });
}

// ==========================================
// EYE MOVEMENT
// ==========================================

function updateEyes(delta, time) {
    if (!leftEye || !rightEye) return;

    if (time >= behaviour.nextEyeMove && !behaviour.thinking) {
        behaviour.eyeX = (Math.random() - 0.5) * 0.14;
        behaviour.eyeY = (Math.random() - 0.5) * 0.08;

        behaviour.nextEyeMove =
            time + 1300 + Math.random() * 2500;
    }

    if (behaviour.thinking) {
        behaviour.eyeX =
            0.10 + Math.sin(time * 0.0015) * 0.035;

        behaviour.eyeY =
            0.06 + Math.sin(time * 0.001) * 0.025;
    }

    if (
        behaviour.mood === "curious" ||
        behaviour.mood === "confused"
    ) {
        behaviour.eyeY =
            0.045 + Math.sin(time * 0.0012) * 0.018;
    }

    if (behaviour.mood === "surprised") behaviour.eyeY = 0.075;
    if (behaviour.mood === "sad") behaviour.eyeY = -0.025;

    [[leftEye, leftEyeBase], [rightEye, rightEyeBase]]
        .forEach(([eye, original]) => {
            if (!eye || !original) return;

            eye.scale.x = smooth(
                eye.scale.x,
                original.x + behaviour.eyeX,
                8,
                delta
            );

            if (!behaviour.blinking) {
                eye.scale.y = smooth(
                    eye.scale.y,
                    original.y + behaviour.eyeY,
                    8,
                    delta
                );
            }
        });
}

// ==========================================
// NATURAL BLINKING
// ==========================================

function updateBlink(time) {
    if (!leftEye || !rightEye) return;

    if (!behaviour.blinking && time >= behaviour.nextBlink) {
        behaviour.blinking = true;
        behaviour.blinkStart = time;
    }

    if (!behaviour.blinking) return;

    const progress = clamp(
        (time - behaviour.blinkStart) / 190,
        0,
        1
    );

    const amount = progress < 0.5
        ? 1 - progress * 2
        : (progress - 0.5) * 2;

    if (leftEyeBase) {
        leftEye.scale.y =
            leftEyeBase.y * Math.max(0.08, amount);
    }

    if (rightEyeBase) {
        rightEye.scale.y =
            rightEyeBase.y * Math.max(0.08, amount);
    }

    if (progress >= 1) {
        if (leftEyeBase) leftEye.scale.copy(leftEyeBase);
        if (rightEyeBase) rightEye.scale.copy(rightEyeBase);

        behaviour.blinking = false;
        behaviour.nextBlink =
            time + 2200 + Math.random() * 3500;
    }
}

// ==========================================
// LIP SYNC
// ==========================================

function updateMouth(time, delta) {
    if (!mouth || !mouthBase) return;

    const fallback = behaviour.speaking
        ? 0.12 + Math.abs(Math.sin(time * 0.022)) * 0.22
        : 0;

    const level = behaviour.speaking
        ? Math.max(behaviour.audioLevel, fallback)
        : 0;

    let targetY = mouthBase.y;
    let targetX = mouthBase.x;

    if (behaviour.speaking) {
        const opening = 1 + level * 2.8;

        targetY = mouthBase.y * opening;
        targetX = mouthBase.x * (1 + level * 0.25);

    } else if (
        behaviour.mood === "happy" ||
        behaviour.mood === "excited"
    ) {
        targetY = mouthBase.y * 1.22;
        targetX = mouthBase.x * 1.10;

    } else if (
        behaviour.mood === "sad" ||
        behaviour.mood === "empathetic"
    ) {
        targetY = mouthBase.y * 0.88;
        targetX = mouthBase.x * 0.96;

    } else if (behaviour.mood === "surprised") {
        targetY = mouthBase.y * 1.45;
        targetX = mouthBase.x * 0.92;
    }

    mouth.scale.x = smooth(mouth.scale.x, targetX, 20, delta);

    mouth.scale.y = smooth(
        mouth.scale.y,
        targetY,
        behaviour.speaking ? 30 : 12,
        delta
    );

    mouth.scale.z = smooth(
        mouth.scale.z,
        mouthBase.z,
        20,
        delta
    );
}

// ==========================================
// HEAD EXPRESSIONS
// ==========================================

function updateHead(time, delta) {
    if (!helmet) return;

    const original = getBase(helmet);
    if (!original) return;

    let x = original.rotation.x;
    let y = original.rotation.y;
    let z = original.rotation.z;

    if (behaviour.thinking) {
        x += 0.055;
        z += 0.12;
        y += Math.sin(time * 0.0015) * 0.025;
    }

    if (behaviour.speaking) {
        x += Math.sin(time * 0.003) * 0.025;
        y += Math.sin(time * 0.0018) * 0.025;
    }

    switch (behaviour.mood) {
        case "happy":
        case "excited":
            x -= 0.035;
            break;

        case "confused":
            z += 0.12;
            break;

        case "curious":
            z += 0.075;
            y += Math.sin(time * 0.0011) * 0.025;
            break;

        case "sad":
        case "empathetic":
            x += 0.08;
            break;

        case "serious":
            x += 0.025;
            break;

        case "surprised":
            x -= 0.07;
            break;
    }

    helmet.rotation.x = smooth(helmet.rotation.x, x, 3, delta);
    helmet.rotation.y = smooth(helmet.rotation.y, y, 3, delta);
    helmet.rotation.z = smooth(helmet.rotation.z, z, 3, delta);
}

// ==========================================
// NECK
// ==========================================

function updateNeck(delta) {
    if (!neck) return;

    const original = getBase(neck);
    if (!original) return;

    const target = original.rotation.z +
        (behaviour.thinking ? 0.045 : 0);

    neck.rotation.z = smooth(
        neck.rotation.z,
        target,
        3,
        delta
    );
}

// ==========================================
// HUMAN HAND GESTURES + THINKING POSE
// ==========================================

function updateArmGestures(time, delta) {
    const speaking = behaviour.speaking;
    const thinking = behaviour.thinking;
    const explaining = behaviour.state === "explaining";
    const greeting = behaviour.state === "greeting";
    const listening = behaviour.state === "listening";

    const enabled = behaviour.gestureEnabled;

    const wave = Math.sin(time * 0.0027);
    const wave2 = Math.sin(time * 0.0038);

    let leftShoulder = 0;
    let rightShoulder = 0;
    let leftElbowAngle = 0;
    let rightElbowAngle = 0;

    // THINKING: left hand moves toward face.
    if (thinking && enabled) {
        leftShoulder = -0.85;
        leftElbowAngle = -1.25;

        rightShoulder = 0.08;
        rightElbowAngle = -0.15;
    }

    // SPEAKING: both hands gesture independently.
    else if (speaking && enabled) {
        leftShoulder = -0.35 + wave * 0.20;
        rightShoulder = 0.35 + wave2 * 0.22;

        leftElbowAngle = -0.48 + wave2 * 0.16;
        rightElbowAngle = -0.45 + wave * 0.18;
    }

    // EXPLAINING: open-hand presentation gesture.
    else if (explaining && enabled) {
        leftShoulder = -0.40 + wave * 0.12;
        rightShoulder = 0.42 + wave2 * 0.14;

        leftElbowAngle = -0.55;
        rightElbowAngle = -0.55;
    }

    // GREETING: right hand wave.
    else if (greeting && enabled) {
        rightShoulder = 0.85 + Math.abs(wave) * 0.20;
        rightElbowAngle = -0.85 + wave * 0.35;

        leftShoulder = -0.10;
        leftElbowAngle = -0.10;
    }

    // LISTENING: relaxed attentive posture.
    else if (listening && enabled) {
        leftShoulder = -0.10;
        rightShoulder = 0.10;

        leftElbowAngle = -0.12;
        rightElbowAngle = -0.12;
    }

    const targets = [
        [leftShoulderPivot, leftShoulder],
        [rightShoulderPivot, rightShoulder],
        [leftElbow, leftElbowAngle],
        [rightElbow, rightElbowAngle]
    ];

    targets.forEach(([object, offset]) => {
        if (!object) return;

        const original = getBase(object);
        if (!original) return;

        object.rotation.z = smooth(
            object.rotation.z,
            original.rotation.z + offset,
            thinking ? 5 : 4,
            delta
        );
    });

    // Palm movement.
    [leftPalm, rightPalm].forEach((palm, index) => {
        if (!palm) return;

        const original = getBase(palm);
        if (!original) return;

        let offset = 0;

        if (thinking && enabled && index === 0) {
            offset = 0.35;
        } else if (speaking && enabled) {
            offset = Math.sin(time * 0.004 + index * 1.4) * 0.22;
        } else if (explaining && enabled) {
            offset = Math.sin(time * 0.003 + index) * 0.18;
        } else if (greeting && enabled && index === 1) {
            offset = Math.sin(time * 0.012) * 0.35;
        }

        palm.rotation.z = smooth(
            palm.rotation.z,
            original.rotation.z + offset,
            5,
            delta
        );
    });
}

// ==========================================
// OFFLINE BIRD
// ==========================================

function createBird() {
    bird = new THREE.Group();

    const brown = new THREE.MeshStandardMaterial({
        color: 0x9b8061
    });

    const dark = new THREE.MeshStandardMaterial({
        color: 0x66503d
    });

    const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 12, 12),
        brown
    );

    body.scale.set(1.4, 0.8, 0.8);
    bird.add(body);

    const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.025, 10, 10),
        brown
    );

    head.position.set(0.05, 0.025, 0);
    bird.add(head);

    const beak = new THREE.Mesh(
        new THREE.ConeGeometry(0.012, 0.035, 6),
        new THREE.MeshStandardMaterial({
            color: 0xf0b44d
        })
    );

    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.083, 0.025, 0);
    bird.add(beak);

    for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(
            new THREE.SphereGeometry(0.04, 10, 8),
            dark
        );

        wing.scale.set(1, 0.25, 0.8);
        wing.position.set(0, 0.025, side * 0.035);

        bird.add(wing);
        birdWings.push({ mesh: wing, side });
    }

    scene.add(bird);
}

function updateBird(time) {
    if (!bird) return;

    bird.visible = !behaviour.online;

    if (!bird.visible || !helmet) return;

    const headWorld = new THREE.Vector3();
    helmet.getWorldPosition(headWorld);

    birdAngle += 0.012;

    bird.position.set(
        headWorld.x + Math.cos(birdAngle) * robotSize * 0.3,
        headWorld.y + robotSize * 0.3 +
            Math.sin(time * 0.004) * 0.04,
        headWorld.z + Math.sin(birdAngle) * robotSize * 0.3
    );

    bird.lookAt(headWorld);

    birdWings.forEach(({ mesh, side }) => {
        mesh.rotation.x =
            Math.sin(time * 0.035) * 0.7 * side;
    });
}

// ==========================================
// PUBLIC DHARON API
// ==========================================

window.DHARON = {
    setState(state) {
        const allowed = [
            "idle",
            "thinking",
            "speaking",
            "listening",
            "greeting",
            "explaining",
            "excited",
            "empathetic"
        ];

        if (!allowed.includes(state)) return;

        behaviour.state = state;
        behaviour.thinking = state === "thinking";
        behaviour.speaking = state === "speaking";

        if (stateText) {
            stateText.textContent =
                "DHARON " + state.toUpperCase();
        }
    },

    setMood(mood) {
        const allowed = [
            "neutral",
            "happy",
            "excited",
            "curious",
            "sad",
            "confused",
            "surprised",
            "empathetic",
            "serious"
        ];

        if (allowed.includes(mood)) {
            behaviour.mood = mood;
        }
    },

    setGesture(gesture) {
        const allowed = ["auto", "wave", "explain", "none"];

        if (!allowed.includes(gesture)) return;

        behaviour.gesture = gesture;
        behaviour.gestureEnabled = gesture !== "none";
    },

    setThinking(active) {
        this.setState(active ? "thinking" : "idle");
    },

    setSpeaking(active) {
        this.setState(active ? "speaking" : "idle");
    },

    setNetworkStatus(online) {
        behaviour.online = Boolean(online);
    },

    setAudioLevel(level) {
        behaviour.audioLevel = clamp(
            Number(level) || 0,
            0,
            1
        );
    },

    setGestureEnabled(enabled) {
        behaviour.gestureEnabled = Boolean(enabled);
    },

    reset() {
        behaviour.audioLevel = 0;
        behaviour.mood = "neutral";
        behaviour.gesture = "auto";
        behaviour.gestureEnabled = true;
        this.setState("idle");
    }
};

// ==========================================
// NETWORK EVENTS
// ==========================================

window.addEventListener("online", () => {
    window.DHARON.setNetworkStatus(true);
});

window.addEventListener("offline", () => {
    window.DHARON.setNetworkStatus(false);
});

// ==========================================
// LOAD ROBOT
// ==========================================

const loader = new GLTFLoader();

loader.load(
    `${import.meta.env.BASE_URL}assets/robot/dharon-ai-robot-v6.glb`,

    gltf => {
        robot = gltf.scene;
        scene.add(robot);

        const bounds = new THREE.Box3().setFromObject(robot);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());

        robot.position.sub(center);
        robot.userData.originalPosition = robot.position.clone();

        robotSize = Math.max(size.x, size.y, size.z);

        camera.position.set(0, 0, robotSize * 1.8);
        camera.lookAt(0, 0, 0);

        camera.near = Math.max(robotSize / 100, 0.01);
        camera.far = robotSize * 100;
        camera.updateProjectionMatrix();

        setupParts(robot);
        createBird();

        if (gltf.animations.length) {
            mixer = new THREE.AnimationMixer(robot);

            gltf.animations.forEach(clip => {
                mixer.clipAction(clip).play();
            });
        }

        const time = performance.now();

        behaviour.nextBlink = time + 2000;
        behaviour.nextEyeMove = time + 1000;

        if (stateText) {
            stateText.textContent = "DHARON V6 ONLINE";
        }

        console.log("DHARON AI READY");
    },

    progress => {
        if (stateText && progress.total > 0) {
            stateText.textContent =
                "Loading DHARON " +
                Math.round(progress.loaded / progress.total * 100) +
                "%";
        }
    },

    error => {
        console.error("Robot loading failed:", error);

        if (stateText) {
            stateText.textContent = "ROBOT LOADING ERROR";
        }
    }
);

// ==========================================
// RESIZE
// ==========================================

function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;

    if (!width || !height) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
}

window.addEventListener("resize", resize);

// ==========================================
// ANIMATION LOOP
// ==========================================

const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);

    const delta = Math.min(clock.getDelta(), 0.05);
    const time = performance.now();

    if (mixer) mixer.update(delta);

    updateEyes(delta, time);
    updateBlink(time);
    updateMorphs(delta, time);
    updateMouth(time, delta);
    updateHead(time, delta);
    updateNeck(delta);
    updateArmGestures(time, delta);
    updateBird(time);

    renderer.render(scene, camera);
}

animate();

console.log("DHARON AI HUMAN INTERACTION ENGINE V6 STARTED");
