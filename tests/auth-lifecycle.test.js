import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  applyAuthStateChange,
  performSafeSignOut,
} from "../src/utils/authLifecycle.js";
import {
  clearStorageScope,
  getData,
  getStorageScope,
  saveData,
} from "../src/utils/storage.js";

function createMockLocalStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key(i) {
      return Array.from(store.keys())[i] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(String(k), String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };
}

/**
 * Minimal mock Firebase Auth subscriber harness mimicking onAuthStateChanged.
 */
function createMockAuthHarness() {
  let listener = null;
  let state = { user: null, loading: true };
  return {
    subscribe() {
      listener = (currentUser) => {
        applyAuthStateChange(currentUser, {
          setUser: (u) => {
            state.user = u;
          },
          setLoading: (l) => {
            state.loading = l;
          },
        });
      };
    },
    emit(currentUser) {
      listener(currentUser);
    },
    getState() {
      return { ...state };
    },
    async logout(signOutFn) {
      return performSafeSignOut(signOutFn, {
        setUser: (u) => {
          state.user = u;
        },
      });
    },
  };
}

beforeEach(() => {
  globalThis.localStorage = createMockLocalStorage();
  clearStorageScope();
});

test("initial unauthenticated state keeps loading resolved, user null, and scope cleared", () => {
  const harness = createMockAuthHarness();
  harness.subscribe();
  assert.equal(harness.getState().loading, true);
  assert.equal(getStorageScope(), null);

  harness.emit(null);
  assert.equal(harness.getState().loading, false);
  assert.equal(harness.getState().user, null);
  assert.equal(getStorageScope(), null);
  assert.equal(getData("skillTracker"), null);
});

test("successful authentication assigns UID scope before exposing user", () => {
  let scopeWhenUserSet = null;
  applyAuthStateChange(
    { uid: "uid_student_1", email: "s1@example.edu" },
    {
      setUser: () => {
        scopeWhenUserSet = getStorageScope();
      },
      setLoading: () => {},
    }
  );
  assert.equal(scopeWhenUserSet, "uid_student_1");
  assert.equal(getStorageScope(), "uid_student_1");
});

test("logout clears storage scope and prevents access to previous user's data", async () => {
  const harness = createMockAuthHarness();
  harness.subscribe();

  harness.emit({ uid: "uid_alice", email: "alice@example.edu" });
  saveData("skillTracker", [{ name: "TypeScript", learned: true }]);
  assert.deepEqual(getData("skillTracker"), [{ name: "TypeScript", learned: true }]);

  let remoteSignOutCalled = false;
  const result = await harness.logout(async () => {
    remoteSignOutCalled = true;
    // Storage scope must already be cleared before remote call completes
    assert.equal(getStorageScope(), null);
  });

  assert.equal(remoteSignOutCalled, true);
  assert.equal(result.ok, true);
  assert.equal(harness.getState().user, null);
  assert.equal(getStorageScope(), null);
  assert.equal(getData("skillTracker"), null);
});

test("switching from User A to User B isolates data and changes UID boundary", () => {
  const harness = createMockAuthHarness();
  harness.subscribe();

  harness.emit({ uid: "uid_user_a", email: "a@example.edu" });
  const keyA = harness.getState().user.uid;
  saveData("savedJobs", [{ id: "1", title: "User A Secret Job" }]);

  harness.emit({ uid: "uid_user_b", email: "b@example.edu" });
  const keyB = harness.getState().user.uid;

  // ProtectedRoute keys protected subtree by user.uid to reset component state
  assert.notEqual(keyA, keyB);
  assert.equal(getStorageScope(), "uid_user_b");
  assert.equal(getData("savedJobs"), null);
});

test("sign-out error keeps user state and storage scope consistently cleared", async () => {
  const harness = createMockAuthHarness();
  harness.subscribe();

  harness.emit({ uid: "uid_alice", email: "alice@example.edu" });
  saveData("lastJD", "Sensitive draft");

  const result = await harness.logout(async () => {
    throw new Error("Network failure during signOut");
  });

  assert.equal(result.ok, false);
  assert.match(result.error.message, /Network failure/);
  assert.equal(harness.getState().user, null);
  assert.equal(getStorageScope(), null);
  assert.equal(getData("lastJD"), null);
});
