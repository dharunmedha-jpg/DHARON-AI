import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

export default function CameraModal({ isOpen, onClose, onCapture }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const [cameraError, setCameraError] = useState("");
  const [ready, setReady] = useState(false);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setReady(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopTracks();
      setCameraError("");
      return undefined;
    }

    let cancelled = false;

    async function startCamera() {
      try {
        setCameraError("");
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera access requires localhost or HTTPS.");
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch (error) {
        if (!cancelled) {
          setCameraError(error.message || "Unable to access camera.");
          stopTracks();
        }
      }
    }

    startCamera();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      cancelled = true;
      window.removeEventListener("keydown", handleKeyDown);
      stopTracks();
    };
  }, [isOpen, onClose, stopTracks]);

  const handleCapture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      setCameraError("Camera is still initializing. Please wait a moment.");
      return;
    }

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, width, height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError("Unable to capture photo.");
          return;
        }
        const file = new File([blob], "dharon-photo.jpg", { type: "image/jpeg" });
        stopTracks();
        onCapture(file);
      },
      "image/jpeg",
      0.92
    );
  };

  return (
    <div
      id="camera-modal"
      className="camera-modal"
      hidden={!isOpen}
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="camera-box">
        <div className="camera-box-header">
          <h2 id="camera-modal-title">DHARON AI CAMERA</h2>
          <button
            type="button"
            className="camera-icon-close"
            onClick={onClose}
            aria-label="Close camera"
          >
            <X size={18} />
          </button>
        </div>

        {cameraError ? (
          <div className="camera-error-box">{cameraError}</div>
        ) : (
          <video id="camera-preview" ref={videoRef} autoPlay playsInline muted />
        )}

        <div className="camera-actions">
          <button
            id="capture-photo"
            type="button"
            disabled={!ready || Boolean(cameraError)}
            onClick={handleCapture}
          >
            <Camera size={16} />
            <span>Capture Photo</span>
          </button>
          <button id="close-camera" type="button" className="secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <canvas id="camera-canvas" ref={canvasRef} hidden />
      </div>
    </div>
  );
}
