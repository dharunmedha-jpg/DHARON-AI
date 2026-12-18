export const API_BASE =
  typeof window !== "undefined" && window.location.port === "5000"
    ? ""
    : import.meta.env.vite_api_url || "http://127.0.0.1:5000";

export function resolveBackendUrl(path) {
  if (!path) return "";
  if (
    path.startsWith("http://") ||
    path.startsWith("https://") ||
    path.startsWith("blob:") ||
    path.startsWith("data:")
  ) {
    return path;
  }
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

async function parseJsonResponse(response, fallbackError) {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error("Invalid server response. Please verify the Flask backend is running.");
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || data.message || `${fallbackError} (${response.status})`);
  }
  return data;
}

export async function checkStatus() {
  const response = await fetch(`${API_BASE}/api/status`);
  return parseJsonResponse(response, "Server status check failed");
}

export async function listConversations() {
  const response = await fetch(`${API_BASE}/api/conversations`);
  return parseJsonResponse(response, "Failed to load conversations");
}

export async function createConversation(title = "New Chat") {
  const response = await fetch(`${API_BASE}/api/conversations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  return parseJsonResponse(response, "Failed to create conversation");
}

export async function getConversation(conversationId) {
  const response = await fetch(
    `${API_BASE}/api/conversations/${encodeURIComponent(conversationId)}`
  );
  return parseJsonResponse(response, "Failed to load conversation");
}

export async function renameConversation(conversationId, title) {
  const response = await fetch(
    `${API_BASE}/api/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }
  );
  return parseJsonResponse(response, "Failed to rename conversation");
}

export async function deleteConversation(conversationId) {
  const response = await fetch(
    `${API_BASE}/api/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(response, "Failed to delete conversation");
}

export async function sendChatMessage({ message, files = [], conversationId = null }) {
  if (files && files.length > 0) {
    const formData = new FormData();
    formData.append("message", message || "");
    if (conversationId) {
      formData.append("conversation_id", conversationId);
    }
    files.forEach((file) => {
      formData.append("files", file, file.name);
    });

    const response = await fetch(`${API_BASE}/api/chat`, {
      method: "POST",
      body: formData,
    });
    return parseJsonResponse(response, "Chat request failed");
  }

  const response = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: message || "",
      conversation_id: conversationId,
    }),
  });
  return parseJsonResponse(response, "Chat request failed");
}

export async function analyzeImage({ imageFile, prompt, conversationId = null }) {
  const formData = new FormData();
  formData.append("image", imageFile, imageFile.name || "image.jpg");
  formData.append("prompt", prompt || "Describe this image.");
  if (conversationId) {
    formData.append("conversation_id", conversationId);
  }

  const response = await fetch(`${API_BASE}/api/analyze-image`, {
    method: "POST",
    body: formData,
  });
  return parseJsonResponse(response, "Image analysis failed");
}

export async function generateImage({ prompt, conversationId = null }) {
  const response = await fetch(`${API_BASE}/api/generate-image`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt,
      conversation_id: conversationId,
    }),
  });
  return parseJsonResponse(response, "Image generation failed");
}

export async function transcribeAudio({ audioBlob, language = "en-IN" }) {
  const formData = new FormData();
  formData.append("audio", audioBlob, "recording.wav");
  formData.append("language", language);

  const response = await fetch(`${API_BASE}/api/speech-to-text`, {
    method: "POST",
    body: formData,
  });
  return parseJsonResponse(response, "Speech recognition failed");
}

export async function requestTextToSpeech({ text, language = "en" }) {
  const response = await fetch(`${API_BASE}/api/text-to-speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language }),
  });
  return parseJsonResponse(response, "Text-to-speech failed");
}
