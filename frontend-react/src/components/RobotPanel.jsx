import { useEffect, useRef, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";
import {
  initRobotOnce,
  setRobotNetworkStatus,
  triggerRobotResize,
} from "../services/robotBridge.js";

export default function RobotPanel({
  isOnline,
  robotAnimationState = "idle",
  mobileExpanded = true,
}) {
  const containerRef = useRef(null);
  const stateRef = useRef(null);
  const [loadError, setLoadError] = useState("");
  const [badgeLabel, setBadgeLabel] = useState("INITIALIZING");

  useEffect(() => {
    let cancelled = false;
    let rafId = 0;

    const tryInit = () => {
      if (cancelled) return;
      const el = containerRef.current;
      if (!el || el.clientWidth === 0 || el.clientHeight === 0) {
        rafId = requestAnimationFrame(tryInit);
        return;
      }

      initRobotOnce().catch((error) => {
        if (!cancelled) {
          console.error("Robot initialization error:", error);
          setLoadError(error.message || "Unable to initialize 3D robot.");
        }
      });
    };

    rafId = requestAnimationFrame(tryInit);

    const resizeObserver = new ResizeObserver(() => {
      triggerRobotResize();
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    let stateObserver = null;
    if (stateRef.current) {
      stateObserver = new MutationObserver(() => {
        const text = stateRef.current?.textContent?.trim();
        if (text) {
          setBadgeLabel(text);
        }
      });
      stateObserver.observe(stateRef.current, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      stateObserver?.disconnect();
    };
  }, []);

  useEffect(() => {
    setRobotNetworkStatus(isOnline);
  }, [isOnline]);

  const activeModeLabel =
    robotAnimationState === "thinking"
      ? "Thinking"
      : robotAnimationState === "speaking"
      ? "Speaking"
      : robotAnimationState === "listening"
      ? "Listening"
      : "Idle";

  return (
    <section
      className={`robot-area ${mobileExpanded ? "mobile-expanded" : "mobile-compact"}`}
      aria-label="DHARON 3D Robot Assistant"
    >
      <div className="robot-panel-top">
        <div className={`robot-status-pill state-${robotAnimationState}`}>
          <span className="status-dot" aria-hidden="true" />
          <span id="robot-state" ref={stateRef} />
          {!badgeLabel && <span>DHARON</span>}
        </div>

        <div className={`network-pill ${isOnline ? "online" : "offline"}`}>
          {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
          <span>{isOnline ? activeModeLabel : "Offline • Sparrow"}</span>
        </div>
      </div>

      <div id="robot-container" ref={containerRef} />

      {loadError && (
        <div className="robot-error-banner" role="alert">
          {loadError}
        </div>
      )}

      <div className="robot-information">
        <h2>DHARON</h2>
        <p>Your Personal AI Intelligence System</p>
      </div>
    </section>
  );
}
