import {
  resetRobot,
  setRobotMood,
  setRobotNetworkStatus,
  setRobotState,
} from "../../../frontend/js/animation.js";

let robotLoadPromise = null;

export function initRobotOnce() {
  if (robotLoadPromise) {
    return robotLoadPromise;
  }

  const container = document.getElementById("robot-container");
  if (!container) {
    return Promise.reject(new Error("Robot container element (#robot-container) not found."));
  }

  if (container.clientWidth === 0 || container.clientHeight === 0) {
    return Promise.reject(new Error("Robot container has zero layout size."));
  }

  robotLoadPromise = import("../../../frontend/js/robot.js").catch((error) => {
    robotLoadPromise = null;
    throw error;
  });

  return robotLoadPromise;
}

export function triggerRobotResize() {
  window.dispatchEvent(new Event("resize"));
}

export {
  resetRobot,
  setRobotMood,
  setRobotNetworkStatus,
  setRobotState,
};
