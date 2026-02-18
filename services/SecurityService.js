import { Platform } from 'react-native';
import * as Device from 'expo-device';

const CACHE_DURATION_MS = 2 * 60 * 1000; // 2 minutes

let cachedStatus = null;
let lastCheck = 0;

const isDebuggerAttached = () => {
  if (typeof global === 'undefined') {
    return false;
  }

  const remoteDebug =
    !!global.__REMOTEDEV__ ||
    !!global.__remoteDevToolsActive ||
    !!global.__REACT_DEVTOOLS_GLOBAL_HOOK__;

  const inspectorAttached =
    !!global.__inspectorIsActive ||
    !!global.__IS_FLOW_RUNNING__ ||
    !!global.__nativeInspectorDevServerAddress;

  return remoteDebug || inspectorAttached;
};

async function evaluateIntegrity() {
  const now = Date.now();
  if (cachedStatus && now - lastCheck < CACHE_DURATION_MS) {
    return cachedStatus;
  }

  let rooted = false;
  try {
    if (typeof Device.isRootedExperimentalAsync === 'function') {
      rooted = await Device.isRootedExperimentalAsync();
    }
  } catch (error) {
    console.warn('SecurityService: root detection failed', error);
  }

  const debuggerDetected = isDebuggerAttached();

  cachedStatus = {
    rooted: !!rooted,
    debuggerDetected,
    platform: Platform.OS,
    checkedAt: new Date().toISOString(),
  };
  lastCheck = now;
  return cachedStatus;
}

async function assertDeviceIntegrity(context = 'operation') {
  const status = await evaluateIntegrity();

  // During development (__DEV__ === true) we often use the debugger and emulators.
  // Blocking the app when a debugger is attached makes development hard. Only
  // enforce strict device security checks for production builds by throwing
  // on debugger or root detection. In DEV mode, log warnings and return the
  // evaluated status so the app flow can continue unblocked.
  if (__DEV__) {
    if (status.rooted) {
      console.warn(`SecurityService (DEV): rooted/jailbroken device detected during ${context}. Continuing anyway.`);
    }
    if (status.debuggerDetected) {
      console.warn(`SecurityService (DEV): debugger detected during ${context}. Continuing anyway.`);
    }
    return status;
  }

  if (status.rooted) {
    throw new Error(`Security check failed (${context}): rooted/jailbroken device detected.`);
  }

  if (status.debuggerDetected) {
    throw new Error(`Security check failed (${context}): debugger detected.`);
  }

  return status;
}

export default {
  evaluateIntegrity,
  assertDeviceIntegrity,
  getCachedStatus: () => cachedStatus,
};
