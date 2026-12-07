import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { AppMode, BuyerDetails, Workspace, WorkspaceKind } from '../types';

/**
 * Le mode choisi à l'entrée détermine le type de conteneur manipulé :
 *   - création  -> donneurs d'ordre (acheteur)
 *   - réponse   -> entreprises clientes (candidat)
 * Un seul conteneur est actif à la fois ; tous les écrans et tout le contexte IA
 * sont filtrés dessus, ce qui garantit que les contextes ne se mélangent pas.
 */
export const KIND_BY_MODE: Record<AppMode, WorkspaceKind> = {
  creation: 'acheteur',
  reponse: 'candidat',
};

interface WorkspaceInput {
  name: string;
  sector?: string;
  details?: BuyerDetails;
}

interface WorkspaceContextValue {
  mode: AppMode | null;
  setMode: (mode: AppMode | null) => void;
  /** Conteneurs du mode courant uniquement. */
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  setActiveWorkspaceId: (id: string) => void;
  loading: boolean;
  error: string | null;
  createWorkspace: (input: WorkspaceInput) => Promise<Workspace | null>;
  updateWorkspace: (id: string, input: WorkspaceInput) => Promise<boolean>;
  deleteWorkspace: (id: string) => Promise<boolean>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const modeKey = (userId: string) => `lmp-mode-${userId}`;
const activeKey = (userId: string, kind: WorkspaceKind) => `lmp-active-workspace-${userId}-${kind}`;

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id;

  const [mode, setModeState] = useState<AppMode | null>(null);
  const [allWorkspaces, setAllWorkspaces] = useState<Workspace[]>([]);
  const [activeIds, setActiveIds] = useState<Partial<Record<WorkspaceKind, string>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      setModeState(null);
      setAllWorkspaces([]);
      setActiveIds({});
      return;
    }

    // Le choix « créer / répondre » est proposé à chaque connexion : il ne survit qu'à un rechargement de page.
    localStorage.removeItem(modeKey(userId));
    const savedMode = sessionStorage.getItem(modeKey(userId));
    setModeState(savedMode === 'creation' || savedMode === 'reponse' ? savedMode : null);
    setActiveIds({
      acheteur: localStorage.getItem(activeKey(userId, 'acheteur')) || undefined,
      candidat: localStorage.getItem(activeKey(userId, 'candidat')) || undefined,
    });

    let cancelled = false;
    setLoading(true);
    supabase
      .from('workspaces')
      .select('*')
      .eq('user_id', userId)
      .order('name')
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) {
          console.error('[Workspace] Erreur chargement:', loadError);
          setError(loadError.message);
          setAllWorkspaces([]);
        } else {
          setError(null);
          setAllWorkspaces((data as Workspace[]) || []);
        }
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setMode = useCallback((next: AppMode | null) => {
    setModeState(next);
    if (!userId) return;
    if (next) sessionStorage.setItem(modeKey(userId), next);
    else sessionStorage.removeItem(modeKey(userId));
  }, [userId]);

  const kind = mode ? KIND_BY_MODE[mode] : null;

  const workspaces = useMemo(
    () => (kind ? allWorkspaces.filter(w => w.kind === kind) : []),
    [allWorkspaces, kind]
  );

  const activeWorkspace = useMemo(() => {
    if (!kind || workspaces.length === 0) return null;
    return workspaces.find(w => w.id === activeIds[kind]) || workspaces[0];
  }, [workspaces, activeIds, kind]);

  const rememberActive = useCallback((targetKind: WorkspaceKind, id: string) => {
    setActiveIds(prev => ({ ...prev, [targetKind]: id }));
    if (userId) localStorage.setItem(activeKey(userId, targetKind), id);
  }, [userId]);

  const setActiveWorkspaceId = useCallback((id: string) => {
    if (kind) rememberActive(kind, id);
  }, [kind, rememberActive]);

  const createWorkspace = useCallback(async (input: WorkspaceInput) => {
    if (!userId || !kind) return null;
    const { data, error: insertError } = await supabase
      .from('workspaces')
      .insert({
        user_id: userId,
        kind,
        name: input.name.trim(),
        sector: input.sector?.trim() || null,
        details: input.details || {},
      })
      .select()
      .single();

    if (insertError || !data) {
      setError(insertError?.message || 'Création impossible');
      return null;
    }
    setError(null);
    setAllWorkspaces(prev => [...prev, data as Workspace].sort((a, b) => a.name.localeCompare(b.name)));
    rememberActive(kind, data.id);
    return data as Workspace;
  }, [userId, kind, rememberActive]);

  const updateWorkspace = useCallback(async (id: string, input: WorkspaceInput) => {
    const { data, error: updateError } = await supabase
      .from('workspaces')
      .update({
        name: input.name.trim(),
        sector: input.sector?.trim() || null,
        details: input.details || {},
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (updateError || !data) {
      setError(updateError?.message || 'Mise à jour impossible');
      return false;
    }
    setError(null);
    setAllWorkspaces(prev => prev.map(w => (w.id === id ? (data as Workspace) : w)));
    return true;
  }, []);

  const deleteWorkspace = useCallback(async (id: string) => {
    const { error: deleteError } = await supabase.from('workspaces').delete().eq('id', id);
    if (deleteError) {
      setError(deleteError.message);
      return false;
    }
    setError(null);
    setAllWorkspaces(prev => prev.filter(w => w.id !== id));
    return true;
  }, []);

  const value: WorkspaceContextValue = {
    mode,
    setMode,
    workspaces,
    activeWorkspace,
    setActiveWorkspaceId,
    loading,
    error,
    createWorkspace,
    updateWorkspace,
    deleteWorkspace,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export const useWorkspace = (): WorkspaceContextValue => {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace doit être utilisé dans un WorkspaceProvider');
  return ctx;
};
