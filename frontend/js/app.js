
import {
    startRecording,
    stopRecording,
    speakText,
    stopSpeaking
} from "./voice.js";

import { setRobotState, setRobotMood } from "./animation.js";

const API = "http://127.0.0.1:5000";

// ==========================================
// ELEMENTS
// ==========================================

const messageInput = document.getElementById("message-input");
const sendButton = document.getElementById("send-button");
const chatMessages = document.getElementById("chat-messages");

const voiceButton = document.getElementById("voice-button");
const imageButton = document.getElementById("image-button");
const attachmentMenu = document.getElementById("attachment-menu");

const fileInput = document.getElementById("file-input");
const imageInput = document.getElementById("image-input");
const selectedFiles = document.getElementById("selected-files");

const imagePreview = document.getElementById("image-preview");
const imagePreviewArea = document.getElementById("image-preview-area");

const scrollButton = document.getElementById("scroll-bottom-button");

let pendingFiles = [];
let busy = false;
let recordingActive = false;
let cameraStream = null;

// ==========================================
// ROBOT
// ==========================================

function robotState(state) {
    try {
        setRobotState(state);
    } catch (error) {
        console.error("Robot animation error:", error);
    }
}

// ==========================================
// CHAT DISPLAY
// ==========================================

function addMessage(text, sender) {
    const message = document.createElement("div");
    message.className = `message ${sender}-message`;

    const content = document.createElement("div");
    content.className = "message-content";
    content.textContent = text;

    message.appendChild(content);

    if (sender === "bot" && text !== "DHARON is thinking...") {
        addReadAloudButton(message, text);
    }

    chatMessages.appendChild(message);

    if (isNearBottom()) {
        scrollToLatest(false);
    }

    return message;
}

// ==========================================
// READ ALOUD
// ==========================================

function addReadAloudButton(message, text) {
    if (message.querySelector(".read-aloud-button")) return;

    const actions = document.createElement("div");
    actions.className = "message-actions";

    const button = document.createElement("button");
    button.className = "read-aloud-button";
    button.type = "button";
    button.textContent = "🔊 Read Aloud";

    button.addEventListener("click", () => {
        speak(text);
    });

    actions.appendChild(button);
    message.appendChild(actions);
}

async function speak(text) {
    try {
        stopSpeaking();
        await speakText(text);
    } catch (error) {
        console.error("Read aloud error:", error);
    }
}

// ==========================================
// SEND CHAT + DOCUMENTS
// ==========================================

async function sendMessage() {
    if (busy) return;

    const message = messageInput.value.trim();

    if (!message && pendingFiles.length === 0) return;

    busy = true;

    if (sendButton) sendButton.disabled = true;

    const filesToSend = [...pendingFiles];

    const formData = new FormData();

    formData.append("message", message);

    filesToSend.forEach(file => {
        formData.append("files", file, file.name);

        console.log(
            "Uploading:",
            file.name,
            (file.size / 1024 / 1024).toFixed(2) + " MB"
        );
    });

    addMessage(
        message || "Please read the attached document.",
        "user"
    );

    filesToSend.forEach(file => {
        addMessage("📎 " + file.name, "user");
    });

    messageInput.value = "";

    const loading = addMessage("DHARON is thinking...", "bot");

    robotState("thinking");

    try {
        const response = await fetch(`${API}/api/chat`, {
            method: "POST",
            body: formData
        });

        const contentType = response.headers.get("content-type") || "";

        if (!contentType.includes("application/json")) {
            throw new Error(
                "Invalid server response. Check the Flask terminal."
            );
        }

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error ||
                data.message ||
                `Server error: ${response.status}`
            );
        }

        const answer =
            data.response ||
            data.message ||
            "I couldn't generate a response.";

        // Lightweight expression selection from the assistant's wording.
        const lowerAnswer = answer.toLowerCase();
        let emotion = "neutral";
        if (/great|wonderful|congrat|happy|glad|excellent|awesome/.test(lowerAnswer)) emotion = "happy";
        else if (/sorry|difficult|unfortunately|sad|understand how/.test(lowerAnswer)) emotion = "empathetic";
        else if (/why|wonder|curious|interesting|what if/.test(lowerAnswer)) emotion = "curious";
        else if (/careful|warning|important|must not|safety/.test(lowerAnswer)) emotion = "serious";
        setRobotMood(emotion);

        loading.querySelector(".message-content").textContent = answer;

        addReadAloudButton(loading, answer);

        // Clear files only after successful upload
        pendingFiles = [];
        renderSelectedFiles();

    } catch (error) {
        console.error("Chat error:", error);

        loading.querySelector(".message-content").textContent =
            "Error: " + error.message;

        messageInput.value = message;

    } finally {
        busy = false;

        if (sendButton) sendButton.disabled = false;

        robotState("idle");
        messageInput.focus();
    }
}

// SEND BUTTON

sendButton?.addEventListener("click", sendMessage);

// ENTER TO SEND

messageInput?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }
});

// ==========================================
// DOCUMENT UPLOAD
// ==========================================

fileInput?.addEventListener("change", event => {
    const newFiles = Array.from(event.target.files || []);

    newFiles.forEach(file => {
        const exists = pendingFiles.some(existing =>
            existing.name === file.name &&
            existing.size === file.size &&
            existing.lastModified === file.lastModified
        );

        if (!exists) {
            pendingFiles.push(file);
        }
    });

    console.log("Selected documents:", pendingFiles);

    renderSelectedFiles();

    fileInput.value = "";
});

function renderSelectedFiles() {
    if (!selectedFiles) return;

    selectedFiles.innerHTML = "";

    pendingFiles.forEach((file, index) => {
        const item = document.createElement("div");
        item.className = "selected-file-item";

        const name = document.createElement("span");

        name.textContent =
            `📄 ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;

        const remove = document.createElement("button");

        remove.type = "button";
        remove.textContent = "✕";

        remove.addEventListener("click", () => {
            pendingFiles.splice(index, 1);
            renderSelectedFiles();
        });

        item.appendChild(name);
        item.appendChild(remove);

        selectedFiles.appendChild(item);
    });
}

// ==========================================
// VOICE INPUT
// ==========================================

voiceButton?.addEventListener("click", async () => {
    if (!recordingActive) {
        try {
            recordingActive = true;

            voiceButton.classList.add("recording");
            voiceButton.textContent = "⏹";

            await startRecording();

        } catch (error) {
            recordingActive = false;

            voiceButton.classList.remove("recording");
            voiceButton.textContent = "🎙";

            console.error("Recording error:", error);
            alert("Voice recording error: " + error.message);
        }

    } else {
        recordingActive = false;

        voiceButton.classList.remove("recording");
        voiceButton.textContent = "🎙";

        stopRecording();
    }
});

// VOICE TRANSCRIPT

window.addEventListener("dharon-voice-transcript", event => {
    const transcript = event.detail;

    if (!transcript?.trim()) return;

    messageInput.value = transcript;

    sendMessage();
});

// VOICE STATUS

window.addEventListener("dharon-voice-status", event => {
    console.log("DHARON Voice:", event.detail);

    if (event.detail === "Voice recognized.") {
        recordingActive = false;

        voiceButton?.classList.remove("recording");

        if (voiceButton) {
            voiceButton.textContent = "🎙";
        }
    }
});

// ==========================================
// ATTACHMENT MENU
// ==========================================

imageButton?.addEventListener("click", () => {
    if (!attachmentMenu) return;

    attachmentMenu.hidden = !attachmentMenu.hidden;

    imageButton.classList.toggle(
        "menu-open",
        !attachmentMenu.hidden
    );

    imageButton.setAttribute(
        "aria-expanded",
        String(!attachmentMenu.hidden)
    );
});

function closeAttachmentMenu() {
    if (attachmentMenu) {
        attachmentMenu.hidden = true;
    }

    imageButton?.classList.remove("menu-open");

    imageButton?.setAttribute("aria-expanded", "false");
}

// UPLOAD DOCUMENT

document.getElementById("upload-file-option")?.addEventListener(
    "click",
    () => {
        closeAttachmentMenu();
        fileInput?.click();
    }
);

// UPLOAD IMAGE

document.getElementById("upload-image-option")?.addEventListener(
    "click",
    () => {
        closeAttachmentMenu();
        imageInput?.click();
    }
);

// ==========================================
// IMAGE GENERATION
// ==========================================

document.getElementById("create-image-option")?.addEventListener(
    "click",
    async () => {
        closeAttachmentMenu();

        const prompt = window.prompt(
            "Describe the image you want DHARON to create:"
        );

        if (!prompt?.trim()) return;

        addMessage("Create an image: " + prompt, "user");

        const loading = addMessage(
            "DHARON is creating your image...",
            "bot"
        );

        robotState("thinking");

        try {
            const response = await fetch(
                `${API}/api/generate-image`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ prompt })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || data.message || "Image generation failed."
                );
            }

            const imageMessage =
                data.message || "Here is your generated image.";

            loading.querySelector(".message-content").textContent =
                imageMessage;

            if (data.image_url) {
                const image = document.createElement("img");

                image.src = new URL(data.image_url, API).href;
                image.alt = "Generated by DHARON AI";

                image.style.maxWidth = "100%";
                image.style.borderRadius = "12px";
                image.style.marginTop = "10px";

                loading.appendChild(image);

                const download = document.createElement("a");

                download.href = image.src;
                download.download = "dharon-ai-image.jpg";
                download.textContent = "⬇ Download Image";
                download.className = "download-image-button";

                download.style.display = "block";
                download.style.marginTop = "10px";

                loading.appendChild(download);
            }

            addReadAloudButton(loading, imageMessage);

        } catch (error) {
            loading.querySelector(".message-content").textContent =
                "Image error: " + error.message;

            console.error("Image generation error:", error);

        } finally {
            robotState("idle");
        }
    }
);

// ==========================================
// IMAGE ANALYSIS
// ==========================================

async function analyzeUploadedImage(file) {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
        addMessage("Please select a valid image.", "bot");
        return;
    }

    if (imagePreview && imagePreviewArea) {
        if (imagePreview.src.startsWith("blob:")) {
            URL.revokeObjectURL(imagePreview.src);
        }

        imagePreview.src = URL.createObjectURL(file);
        imagePreviewArea.hidden = false;
    }

    const prompt = window.prompt(
        "What should DHARON analyse about this image?",
        "Describe this image."
    ) || "Describe this image.";

    const formData = new FormData();

    formData.append("image", file);
    formData.append("prompt", prompt);

    addMessage("Please analyse this image.", "user");

    const loading = addMessage(
        "DHARON is analysing the image...",
        "bot"
    );

    robotState("thinking");

    try {
        const response = await fetch(
            `${API}/api/analyze-image`,
            {
                method: "POST",
                body: formData
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error || data.message || "Image analysis failed."
            );
        }

        const answer =
            data.response ||
            data.message ||
            "Image analysis completed.";

        loading.querySelector(".message-content").textContent = answer;

        addReadAloudButton(loading, answer);

    } catch (error) {
        loading.querySelector(".message-content").textContent =
            "Image error: " + error.message;

        console.error("Image analysis error:", error);

    } finally {
        robotState("idle");
    }
}

// IMAGE INPUT

imageInput?.addEventListener("change", event => {
    const file = event.target.files?.[0];

    if (file) {
        analyzeUploadedImage(file);
    }

    imageInput.value = "";
});

// ==========================================
// CAMERA
// ==========================================

const cameraOption = document.getElementById("camera-option");
const cameraModal = document.getElementById("camera-modal");
const cameraPreview = document.getElementById("camera-preview");
const cameraCanvas = document.getElementById("camera-canvas");

const captureButton = document.getElementById("capture-photo");
const closeButton = document.getElementById("close-camera");

async function openCamera() {
    if (!cameraModal || !cameraPreview) {
        alert("Camera HTML elements are missing.");
        return;
    }

    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Camera requires localhost or HTTPS.");
        }

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: "user"
            },
            audio: false
        });

        cameraPreview.srcObject = cameraStream;

        cameraModal.hidden = false;

        await cameraPreview.play();

    } catch (error) {
        stopCamera();

        alert("Camera error: " + error.message);

        console.error("Camera error:", error);
    }
}

function stopCamera() {
    cameraStream?.getTracks().forEach(track => {
        track.stop();
    });

    cameraStream = null;

    if (cameraPreview) {
        cameraPreview.srcObject = null;
    }

    if (cameraModal) {
        cameraModal.hidden = true;
    }
}

// OPEN CAMERA

cameraOption?.addEventListener("click", () => {
    closeAttachmentMenu();
    openCamera();
});

// CAPTURE PHOTO

captureButton?.addEventListener("click", () => {
    if (!cameraPreview || !cameraCanvas) return;

    const width = cameraPreview.videoWidth;
    const height = cameraPreview.videoHeight;

    if (!width || !height) {
        alert("Camera is not ready. Please wait.");
        return;
    }

    cameraCanvas.width = width;
    cameraCanvas.height = height;

    const context = cameraCanvas.getContext("2d");

    context.drawImage(
        cameraPreview,
        0,
        0,
        width,
        height
    );

    cameraCanvas.toBlob(blob => {
        if (!blob) {
            alert("Unable to capture photo.");
            return;
        }

        const file = new File(
            [blob],
            "dharon-photo.jpg",
            {
                type: "image/jpeg"
            }
        );

        stopCamera();

        analyzeUploadedImage(file);

    }, "image/jpeg", 0.9);
});

// CLOSE CAMERA

closeButton?.addEventListener("click", stopCamera);

cameraModal?.addEventListener("click", event => {
    if (event.target === cameraModal) {
        stopCamera();
    }
});

window.addEventListener("beforeunload", stopCamera);

// ==========================================
// REMOVE IMAGE PREVIEW
// ==========================================

document.getElementById("remove-image")?.addEventListener(
    "click",
    () => {
        if (imagePreviewArea) {
            imagePreviewArea.hidden = true;
        }

        if (imagePreview) {
            if (imagePreview.src.startsWith("blob:")) {
                URL.revokeObjectURL(imagePreview.src);
            }

            imagePreview.src = "";
        }
    }
);

// ==========================================
// CHAT SCROLL
// ==========================================

function isNearBottom() {
    if (!chatMessages) return true;

    return (
        chatMessages.scrollHeight -
        chatMessages.scrollTop -
        chatMessages.clientHeight
    ) < 100;
}

function updateScrollButton() {
    if (!scrollButton || !chatMessages) return;

    const distance =
        chatMessages.scrollHeight -
        chatMessages.scrollTop -
        chatMessages.clientHeight;

    const hasOverflow =
        chatMessages.scrollHeight >
        chatMessages.clientHeight + 20;

    scrollButton.hidden =
        !hasOverflow || distance < 100;
}

function scrollToLatest(smooth = true) {
    if (!chatMessages) return;

    chatMessages.scrollTo({
        top: chatMessages.scrollHeight,
        behavior: smooth ? "smooth" : "auto"
    });

    updateScrollButton();
}

scrollButton?.addEventListener("click", () => {
    scrollToLatest(true);
});

chatMessages?.addEventListener("scroll", updateScrollButton);

if (chatMessages) {
    const scrollObserver = new MutationObserver(() => {
        if (isNearBottom()) {
            requestAnimationFrame(() => {
                scrollToLatest(false);
            });
        } else {
            updateScrollButton();
        }
    });

    scrollObserver.observe(chatMessages, {
        childList: true,
        subtree: true,
        characterData: true
    });
}

window.addEventListener("resize", updateScrollButton);

// ==========================================
// INITIALIZATION
// ==========================================

console.log("DHARON AI frontend initialized.");

robotState("idle");

requestAnimationFrame(() => {
    scrollToLatest(false);
});
