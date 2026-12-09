function safeParseStorage(key, fallback = []) {
  try {
    const value = localStorage.getItem(key);

    if (value === null) {
      return fallback;
    }

    const parsed = JSON.parse(value);

    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

// localStorage.setItem and removeItem throw when storage is full
// (QuotaExceededError) or turned off (SecurityError, as in some private
// modes). These return false then, so the page carries on.
function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveStorage(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

// localStorage.getItem can throw too (SecurityError in strict privacy
// modes or sandboxed iframes). Return the stored value, or the fallback
// when the read throws or the key is missing.
function safeGetStorage(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}
