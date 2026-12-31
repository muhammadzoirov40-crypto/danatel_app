import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const STORAGE_KEY = "admin.simpleMode";

type AdminSimpleModeValue = {
  simpleMode: boolean;
  setSimpleMode: (value: boolean) => void;
};

const AdminSimpleModeContext = createContext<AdminSimpleModeValue | null>(null);

export function AdminSimpleModeProvider({ children }: { children: ReactNode }) {
  const [simpleMode, setSimpleModeState] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem(STORAGE_KEY) !== "false";
    } catch {
      return true;
    }
  });

  const setSimpleMode = (value: boolean) => {
    setSimpleModeState(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // Агар storage баста бошад, ҳолат танҳо барои ҳамин ҷаласа нигоҳ дошта мешавад.
    }
  };

  useEffect(() => {
    document.documentElement.dataset.adminSimpleMode = simpleMode ? "true" : "false";
    return () => {
      delete document.documentElement.dataset.adminSimpleMode;
    };
  }, [simpleMode]);

  return (
    <AdminSimpleModeContext.Provider value={{ simpleMode, setSimpleMode }}>
      {children}
    </AdminSimpleModeContext.Provider>
  );
}

export function useAdminSimpleMode() {
  const value = useContext(AdminSimpleModeContext);
  if (!value) {
    return { simpleMode: true, setSimpleMode: () => undefined } satisfies AdminSimpleModeValue;
  }
  return value;
}

export { STORAGE_KEY as ADMIN_SIMPLE_MODE_KEY };
