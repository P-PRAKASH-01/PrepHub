import { createContext, useContext, useEffect, useState } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from "firebase/auth";
import { auth, provider } from "../firebase";
import {
  applyAuthStateChange,
  performSafeSignOut,
} from "../utils/authLifecycle";

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      applyAuthStateChange(currentUser, { setUser, setLoading });
    });
    return unsubscribe;
  }, []);

  const loginWithGoogle = () => signInWithPopup(auth, provider);
  const loginWithEmail = (email, password) =>
    signInWithEmailAndPassword(auth, email, password);
  const registerWithEmail = (email, password) =>
    createUserWithEmailAndPassword(auth, email, password);
  const resetPassword = (email) => sendPasswordResetEmail(auth, email);
  const logout = () =>
    performSafeSignOut(() => signOut(auth), { setUser });

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        resetPassword,
        logout,
      }}
    >
      {!loading && children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
