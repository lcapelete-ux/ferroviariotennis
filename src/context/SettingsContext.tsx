import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';

interface ClubSettings {
  clubName?: string;
  logoUrl?: string | null;
  requireRegisteredPartner?: boolean;
  lastCreditsReset?: string;
  updated_at?: string;
}

interface SettingsContextType {
  settings: ClubSettings | null;
  loading: boolean;
  /** Buscar de novo depois que o admin salva uma mudança. */
  refresh: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextType>({ settings: null, loading: true, refresh: async () => {} });

export const useSettings = () => useContext(SettingsContext);

// O logo fica dentro deste documento e pesa centenas de KB. Por isso ele é lido
// por fora do canal da agenda, guardado no aparelho e só baixado de novo quando
// muda: a cada abertura perguntamos apenas a data da última alteração.
const CACHE_KEY = 'ffc_settings';
const DOC_URL = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/settings/club_profile?key=${firebaseConfig.apiKey}`;

interface Cached { version: string; settings: ClubSettings }

const readCache = (): Cached | null => {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
};

const get = async (url: string) => {
  const res = await fetch(url);
  if (res.status === 404) return null; // clube ainda sem configurações salvas
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<{ updateTime: string; fields?: Record<string, Record<string, unknown>> }>;
};

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<ClubSettings | null>(() => readCache()?.settings ?? null);
  const [loading, setLoading] = useState(!settings);

  const refresh = useCallback(async () => {
    try {
      const cached = readCache();
      if (cached) {
        const head = await get(`${DOC_URL}&mask.fieldPaths=updated_at`);
        if (head?.updateTime === cached.version) return;
      }
      const doc = await get(DOC_URL);
      const next = Object.fromEntries(
        Object.entries(doc?.fields ?? {}).map(([key, value]) => [key, Object.values(value)[0]]),
      ) as ClubSettings;
      setSettings(next);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ version: doc?.updateTime ?? '', settings: next }));
      } catch { /* sem espaço no aparelho: só baixa de novo na próxima vez */ }
    } catch (err) {
      console.warn('[Settings] usando as configurações guardadas:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <SettingsContext.Provider value={{ settings, loading, refresh }}>
      {children}
    </SettingsContext.Provider>
  );
};
