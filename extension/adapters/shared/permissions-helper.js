import {
  addListenerSafe,
  getRuntimeLastError,
  isThenable,
  resolvePromiseNative,
} from "./content-adapter.js";

function normalizeOrigins(origins) {
  return Array.isArray(origins)
    ? origins.filter(
        (origin) => typeof origin === "string" && origin.trim().length > 0,
      )
    : [];
}

/**
 * Builds the optional host-permission adapter domain for extension runtimes
 * that expose a WebExtension `permissions` API. Returns `undefined` when the
 * API is absent so lightweight test mocks keep their legacy adapter shape.
 */
export function createWebExtensionPermissions(
  api,
  manifest,
  { apiFlavor = "chrome", promiseNative = false } = {},
) {
  const permissionsApi = api?.permissions;
  if (!permissionsApi || typeof permissionsApi !== "object") {
    return undefined;
  }

  const usePromiseNative = resolvePromiseNative(api, apiFlavor, promiseNative);

  const requiredOrigins = Object.freeze(
    Array.isArray(manifest?.host_permissions)
      ? manifest.host_permissions.filter(
          (origin) => typeof origin === "string" && origin.trim().length > 0,
        )
      : [],
  );

  function contains(origins = requiredOrigins) {
    const list = normalizeOrigins(origins);
    if (list.length === 0 || typeof permissionsApi.contains !== "function") {
      return Promise.resolve(true);
    }
    const payload = { origins: list };

    if (usePromiseNative) {
      try {
        return Promise.resolve(permissionsApi.contains(payload)).then(
          (granted) => Boolean(granted),
          () => true,
        );
      } catch {
        return Promise.resolve(true);
      }
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(Boolean(value));
      };

      let returned;
      try {
        returned = permissionsApi.contains(payload, (granted) => {
          const lastError = getRuntimeLastError(api);
          if (lastError) {
            finish(true);
            return;
          }
          finish(granted);
        });
      } catch {
        finish(true);
        return;
      }

      if (isThenable(returned)) {
        Promise.resolve(returned).then(
          (granted) => finish(granted),
          () => finish(true),
        );
      } else if (typeof returned === "boolean") {
        finish(returned);
      }
    });
  }

  function request(origins = requiredOrigins) {
    const list = normalizeOrigins(origins);
    if (list.length === 0 || typeof permissionsApi.request !== "function") {
      return Promise.resolve(false);
    }
    const payload = { origins: list };

    if (usePromiseNative) {
      try {
        // Invoke synchronously before returning the Promise so browsers keep
        // the user-gesture activation from the grant button click.
        return Promise.resolve(permissionsApi.request(payload)).then(
          (granted) => Boolean(granted),
          () => false,
        );
      } catch {
        return Promise.resolve(false);
      }
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(Boolean(value));
      };

      let returned;
      try {
        // Invoke synchronously inside the Promise executor to preserve the
        // click gesture in callback-based runtimes.
        returned = permissionsApi.request(payload, (granted) => {
          const lastError = getRuntimeLastError(api);
          if (lastError) {
            finish(false);
            return;
          }
          finish(granted);
        });
      } catch {
        finish(false);
        return;
      }

      if (isThenable(returned)) {
        Promise.resolve(returned).then(
          (granted) => finish(granted),
          () => finish(false),
        );
      } else if (typeof returned === "boolean") {
        finish(returned);
      }
    });
  }

  function onChanged(callback) {
    if (typeof callback !== "function") {
      return () => {};
    }
    const invoke = () => {
      try {
        callback();
      } catch {
        // Ignore permission listener failures.
      }
    };
    const offAdded = addListenerSafe(permissionsApi.onAdded, invoke);
    const offRemoved = addListenerSafe(permissionsApi.onRemoved, invoke);
    return () => {
      offAdded();
      offRemoved();
    };
  }

  return {
    requiredOrigins,
    contains,
    request,
    onChanged,
  };
}
