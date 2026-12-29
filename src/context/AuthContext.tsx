import React, { createContext, useContext, useEffect, useState } from 'react';
import { auth, db, PROFILE_KEY } from '../firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, onSnapshot, setDoc, getDoc, updateDoc } from 'firebase/firestore';
import { UserProfile } from '../types';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
}

/**
 * Último perfil visto neste aparelho. Permite abrir a agenda na hora, enquanto o
 * Firebase confirma o login por trás; os dados continuam protegidos pelas regras.
 */
export const readCachedProfile = (): UserProfile | null => {
  try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch { return null; }
};

const AuthContext = createContext<AuthContextType>({ user: null, profile: null, loading: true, error: null });

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(readCachedProfile);
  const [loading, setLoading] = useState(!profile);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch { /* só abre mais devagar */ }
  }, [profile]);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    // Failsafe: never let the app hang on the loading screen if Firebase/Firestore
    // is slow or unreachable. After 8s we stop blocking and render with whatever
    // auth state we have (routes fall back to the public pages when profile is null).
    const loadingTimeout = setTimeout(() => {
      console.warn('[AuthContext] Auth/profile timeout — proceeding without blocking.');
      setLoading(false);
    }, 8000);

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      try {
        setError(null);
        setUser(currentUser);
        
        if (unsubProfile) {
          unsubProfile();
          unsubProfile = null;
        }

        if (currentUser) {
          const isAdminEmail = currentUser.email === 'tennisffc2@gmail.com';
          const userDocRef = doc(db, 'users', currentUser.uid);

          // Subscribe to profile changes
          unsubProfile = onSnapshot(userDocRef, (docSnap) => {
            if (docSnap.exists()) {
              const newData = docSnap.data() as UserProfile;
              setProfile(prev => {
                if (JSON.stringify(prev) === JSON.stringify(newData)) return prev;
                return newData;
              });
              setLoading(false);
            }
          }, (err) => {
            console.error('Profile Snapshot Error:', err);
            setError('Erro ao sincronizar perfil em tempo real.');
            setLoading(false);
          });

          // Initial check and auto-creation
          try {
            const docSnap = await getDoc(userDocRef);
            
            if (docSnap.exists()) {
              const profileData = docSnap.data() as UserProfile;
              // Ensure admin email always has admin role
              if (isAdminEmail && profileData.role !== 'admin') {
                await updateDoc(userDocRef, { role: 'admin' });
              }
              setProfile(prev => {
                if (JSON.stringify(prev) === JSON.stringify(profileData)) return prev;
                return profileData;
              });
              
              setLoading(false);
            } else {
              // If not found, auto-create profile
              const newProfile: UserProfile = {
                uid: currentUser.uid,
                fullName: currentUser.displayName || 'Sócio Tennis FFC',
                phone: currentUser.phoneNumber || '',
                role: isAdminEmail ? 'admin' : 'user',
                credits: 3,
                noShowCount: 0,
                created_at: new Date().toISOString(),
              };
              
              await setDoc(userDocRef, newProfile);
              setProfile(newProfile);
              setLoading(false);
            }
          } catch (err: any) {
            console.error('Error during profile check/creation:', err);
            setError(err.message || 'Erro ao carregar ou criar perfil.');
            setLoading(false);
          }
        } else {
          localStorage.removeItem(PROFILE_KEY);
          setProfile(null);
          setLoading(false);
        }
      } catch (err: any) {
        console.error('Auth Context Error:', err);
        setError(err.message || 'Erro ao carregar perfil do usuário.');
        setLoading(false);
      }
    });

    return () => {
      clearTimeout(loadingTimeout);
      unsubscribe();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, profile, loading, error }}>
      {children}
    </AuthContext.Provider>
  );
};
