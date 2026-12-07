import React, { useEffect, useMemo, useRef, useState } from 'react';
import { UploadCloud, FileText, Pin, PinOff, Trash2, Loader2, Search, FolderOpen, AlertTriangle, RefreshCw, ChevronDown, ChevronRight, Link2, ExternalLink } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { AppMode, ContextDocument, ContextScope } from '../../types';
import { LIBRARY_CATEGORIES, ingestFile, ingestUrl, listLibrary, refreshFiche } from '../../agents/contextLibrary';

const ACCEPTED = ['pdf', 'doc', 'docx', 'txt', 'xlsx'];
const MAX_SIZE_MB = 50;

interface UploadState {
  name: string;
  status: 'lecture' | 'fiche' | 'erreur';
  error?: string;
}

const MODE_ACCENT: Record<AppMode, { button: string; soft: string; text: string; ring: string }> = {
  creation: { button: 'bg-emerald-600 hover:bg-emerald-700', soft: 'bg-emerald-50 border-emerald-300', text: 'text-emerald-700', ring: 'focus:ring-emerald-500' },
  reponse: { button: 'bg-blue-600 hover:bg-blue-700', soft: 'bg-blue-50 border-blue-300', text: 'text-blue-700', ring: 'focus:ring-blue-500' },
};

export const LibraryPanel: React.FC<{ mode: AppMode }> = ({ mode }) => {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const accent = MODE_ACCENT[mode];
  const categories = LIBRARY_CATEGORIES[mode];

  const [documents, setDocuments] = useState<ContextDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState(categories[0].id);
  const [folder, setFolder] = useState('');
  const [scope, setScope] = useState<ContextScope>(mode);
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const [dragging, setDragging] = useState(false);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    if (!user) return;
    try {
      setDocuments(await listLibrary(user.id, mode));
      setError(null);
    } catch (e) {
      setError(`Bibliothèque illisible : ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCategory(LIBRARY_CATEGORIES[mode][0].id);
    setScope(mode);
    refresh();
  }, [user?.id, mode]);

  const upsertLocal = (doc: ContextDocument) =>
    setDocuments(prev => (prev.some(d => d.id === doc.id) ? prev.map(d => (d.id === doc.id ? doc : d)) : [doc, ...prev]));

  const handleFiles = async (list: FileList | File[]) => {
    if (!user) return;
    const files = Array.from(list);
    const setUpload = (name: string, patch: Partial<UploadState> | null) =>
      setUploads(prev => (patch === null ? prev.filter(u => u.name !== name) : prev.map(u => (u.name === name ? { ...u, ...patch } : u))));
    setUploads(prev => [...prev.filter(u => u.status === 'erreur'), ...files.map(f => ({ name: f.name, status: 'lecture' as const }))]);

    // Deux fichiers à la fois : l'extraction et la fiche sont coûteuses.
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const file = files[next++];
        const extension = file.name.split('.').pop()?.toLowerCase() || '';
        try {
          if (!ACCEPTED.includes(extension)) throw new Error('format non pris en charge');
          if (file.size > MAX_SIZE_MB * 1024 * 1024) throw new Error(`fichier de plus de ${MAX_SIZE_MB} Mo`);
          const doc = await ingestFile(file, { userId: user.id, scope, category, folder }, saved => {
            upsertLocal(saved);
            setUpload(file.name, { status: 'fiche' });
          });
          upsertLocal(doc);
          setUpload(file.name, null);
        } catch (e) {
          setUpload(file.name, { status: 'erreur', error: (e as Error).message });
        }
      }
    };
    await Promise.all([worker(), worker()]);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleLink = async () => {
    const url = link.trim();
    if (!user || !url) return;
    const setUpload = (patch: Partial<UploadState> | null) =>
      setUploads(prev => (patch === null ? prev.filter(u => u.name !== url) : prev.map(u => (u.name === url ? { ...u, ...patch } : u))));
    setUploads(prev => [...prev.filter(u => u.status === 'erreur' && u.name !== url), { name: url, status: 'lecture' }]);
    setLink('');
    try {
      const doc = await ingestUrl(url, { userId: user.id, scope, category, folder }, saved => {
        upsertLocal(saved);
        setUpload({ status: 'fiche' });
      });
      upsertLocal(doc);
      setUpload(null);
    } catch (e) {
      setUpload({ status: 'erreur', error: (e as Error).message });
    }
  };

  const togglePin = async (doc: ContextDocument) => {
    upsertLocal({ ...doc, pinned: !doc.pinned });
    const { error: updateError } = await supabase.from('context_documents').update({ pinned: !doc.pinned }).eq('id', doc.id);
    if (updateError) {
      upsertLocal(doc);
      setError(updateError.message);
    }
  };

  const remove = async (doc: ContextDocument) => {
    if (!confirm(`Retirer « ${doc.title} » de la bibliothèque ?`)) return;
    const { error: deleteError } = await supabase.from('context_documents').delete().eq('id', doc.id);
    if (deleteError) setError(deleteError.message);
    else setDocuments(prev => prev.filter(d => d.id !== doc.id));
  };

  const redoFiche = async (doc: ContextDocument) => {
    upsertLocal({ ...doc, status: 'fiche_en_cours' });
    try {
      upsertLocal(await refreshFiche(doc.id, doc.title));
    } catch (e) {
      upsertLocal(doc);
      setError((e as Error).message);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(d => `${d.title} ${d.folder} ${d.summary} ${d.keywords.join(' ')}`.toLowerCase().includes(q));
  }, [documents, query]);

  const folders = useMemo(() => [...new Set(documents.map(d => d.folder).filter(Boolean))].sort(), [documents]);
  const totalChars = documents.reduce((sum, d) => sum + d.char_count, 0);

  const card = `rounded-xl border ${isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`;
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const strong = isDark ? 'text-white' : 'text-gray-900';
  const input = `px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${accent.ring} ${isDark ? 'bg-gray-900 border-gray-600 text-white' : 'bg-white border-gray-300 text-gray-900'}`;

  return (
    <div className="space-y-6">
      <div className={`${card} p-5`}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div>
            <label className={`block text-xs font-semibold uppercase tracking-wide mb-1 ${muted}`}>1. Type de document</label>
            <select className={`${input} w-full`} value={category} onChange={e => setCategory(e.target.value)}>
              {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <p className={`text-xs mt-1 ${muted}`}>{categories.find(c => c.id === category)?.hint}</p>
          </div>
          <div>
            <label className={`block text-xs font-semibold uppercase tracking-wide mb-1 ${muted}`}>2. Dossier (facultatif)</label>
            <input className={`${input} w-full`} value={folder} onChange={e => setFolder(e.target.value)} list="library-folders" placeholder="Ex : Voirie Saint-Paul 2025" maxLength={80} />
            <datalist id="library-folders">{folders.map(f => <option key={f} value={f} />)}</datalist>
            <p className={`text-xs mt-1 ${muted}`}>Regroupe les pièces d'un même exemple.</p>
          </div>
          <div>
            <label className={`block text-xs font-semibold uppercase tracking-wide mb-1 ${muted}`}>3. Utilisable</label>
            <select className={`${input} w-full`} value={scope} onChange={e => setScope(e.target.value as ContextScope)}>
              <option value={mode}>{mode === 'creation' ? 'En création de marché' : 'En réponse aux appels d\'offres'}</option>
              <option value="general">Dans les deux modes</option>
            </select>
          </div>
        </div>

        <div
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
            dragging ? accent.soft : isDark ? 'border-gray-600 hover:border-gray-500' : 'border-gray-300 hover:border-gray-400'
          }`}
        >
          <UploadCloud className={`w-10 h-10 mx-auto mb-2 ${accent.text}`} />
          <p className={`font-medium ${strong}`}>Déposez vos fichiers ici, ou cliquez pour les choisir</p>
          <p className={`text-sm mt-1 ${muted}`}>Plusieurs fichiers à la fois — PDF, Word, Excel, texte. L'IA lit chaque document et rédige sa fiche.</p>
          <input ref={inputRef} type="file" multiple className="hidden" accept={ACCEPTED.map(e => `.${e}`).join(',')} onChange={e => e.target.files && handleFiles(e.target.files)} />
        </div>

        <div className="mt-4">
          <label className={`block text-sm font-medium mb-1 ${strong}`}>Ou collez le lien d'un article</label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Link2 className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
              <input
                type="url"
                className={`${input} w-full pl-9`}
                value={link}
                onChange={e => setLink(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleLink(); }}
                placeholder="https://…"
                maxLength={2000}
              />
            </div>
            <button
              onClick={handleLink}
              disabled={!link.trim()}
              className={`px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed ${accent.button}`}
            >
              Extraire l'article
            </button>
          </div>
          <p className={`text-xs mt-1 ${muted}`}>Le texte de la page est extrait et rangé avec le type, le dossier et l'usage choisis ci-dessus.</p>
        </div>

        {uploads.length > 0 && (
          <ul className="mt-4 space-y-1.5">
            {uploads.map(u => (
              <li key={u.name} className={`flex items-center gap-2 text-sm ${u.status === 'erreur' ? 'text-red-600' : muted}`}>
                {u.status === 'erreur' ? <AlertTriangle className="w-4 h-4 flex-shrink-0" /> : <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />}
                <span className="truncate">{u.name}</span>
                <span className="flex-shrink-0">
                  — {u.status === 'lecture' ? 'lecture du document…' : u.status === 'fiche' ? 'rédaction de la fiche…' : `non importé : ${u.error}`}
                </span>
                {u.status === 'erreur' && (
                  <button className="underline flex-shrink-0" onClick={() => setUploads(prev => prev.filter(x => x.name !== u.name))}>masquer</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className={`text-sm ${muted}`}>
          <strong className={strong}>{documents.length}</strong> document(s) · {Math.round(totalChars / 1000).toLocaleString('fr-FR')} k caractères.
          {' '}Les documents <Pin className="inline w-3.5 h-3.5" /> épinglés sont toujours fournis aux agents ; les autres sont choisis par le documentaliste selon la tâche.
        </p>
        <div className="relative">
          <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
          <input className={`${input} pl-9 w-64`} value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un document…" />
        </div>
      </div>

      {loading ? (
        <div className={`h-32 rounded-xl animate-pulse ${isDark ? 'bg-gray-800' : 'bg-gray-200'}`} />
      ) : documents.length === 0 ? (
        <div className={`${card} p-10 text-center`}>
          <FolderOpen className={`w-10 h-10 mx-auto mb-3 ${muted}`} />
          <p className={`font-medium ${strong}`}>La bibliothèque est vide</p>
          <p className={`text-sm mt-1 ${muted}`}>
            {mode === 'creation'
              ? 'Ajoutez des marchés déjà publiés et vos modèles de pièces : les agents s\'en serviront comme référence.'
              : 'Ajoutez des mémoires techniques gagnants et vos bonnes pratiques : les agents s\'en serviront comme référence.'}
          </p>
        </div>
      ) : (
        categories.map(cat => {
          const docs = filtered.filter(d => (categories.some(c => c.id === d.category) ? d.category : 'autre') === cat.id);
          if (docs.length === 0) return null;
          const isOpen = !open.has(cat.id);
          const byFolder = new Map<string, ContextDocument[]>();
          docs.forEach(d => byFolder.set(d.folder || '', [...(byFolder.get(d.folder || '') || []), d]));
          return (
            <section key={cat.id} className={card}>
              <button
                className="w-full flex items-center gap-3 px-5 py-4 text-left"
                onClick={() => setOpen(prev => { const n = new Set(prev); n.has(cat.id) ? n.delete(cat.id) : n.add(cat.id); return n; })}
              >
                {isOpen ? <ChevronDown className={`w-4 h-4 ${muted}`} /> : <ChevronRight className={`w-4 h-4 ${muted}`} />}
                <span className={`font-semibold ${strong}`}>{cat.label}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${isDark ? 'bg-gray-700 text-gray-300' : 'bg-gray-100 text-gray-600'}`}>{docs.length}</span>
              </button>
              {isOpen && (
                <div className="px-5 pb-5 space-y-4">
                  {[...byFolder.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, items]) => (
                    <div key={name || '-'}>
                      {name && (
                        <p className={`flex items-center gap-2 text-sm font-medium mb-2 ${muted}`}>
                          <FolderOpen className="w-4 h-4" /> {name}
                        </p>
                      )}
                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                        {items.map(doc => (
                          <article key={doc.id} className={`rounded-lg border p-4 ${doc.pinned ? accent.soft : isDark ? 'border-gray-700 bg-gray-900/40' : 'border-gray-200 bg-gray-50'}`}>
                            <div className="flex items-start gap-3">
                              <FileText className={`w-5 h-5 mt-0.5 flex-shrink-0 ${accent.text}`} />
                              <div className="min-w-0 flex-1">
                                <h4 className={`font-medium text-sm truncate ${doc.pinned && !isDark ? 'text-gray-900' : strong}`} title={doc.title}>{doc.title}</h4>
                                <p className={`text-xs ${doc.pinned ? 'text-gray-600' : muted}`}>
                                  {Math.max(1, Math.round(doc.char_count / 1000))} k caractères
                                  {doc.scope === 'general' && ' · deux modes'}
                                  {/^https?:\/\//.test(doc.file_name || '') && (
                                    <>
                                      {' · '}
                                      <a href={doc.file_name!} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-0.5" title={doc.file_name!}>
                                        article en ligne <ExternalLink className="w-3 h-3" />
                                      </a>
                                    </>
                                  )}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <button onClick={() => togglePin(doc)} title={doc.pinned ? 'Ne plus fournir systématiquement' : 'Toujours fournir aux agents'} className={`p-1.5 rounded ${doc.pinned ? accent.text : 'text-gray-400 hover:text-gray-600'}`}>
                                  {doc.pinned ? <Pin className="w-4 h-4" /> : <PinOff className="w-4 h-4" />}
                                </button>
                                <button onClick={() => redoFiche(doc)} title="Refaire la fiche" className="p-1.5 rounded text-gray-400 hover:text-gray-600">
                                  <RefreshCw className="w-4 h-4" />
                                </button>
                                <button onClick={() => remove(doc)} title="Retirer" className="p-1.5 rounded text-gray-400 hover:text-red-600">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                            {doc.status === 'fiche_en_cours' ? (
                              <p className={`mt-3 text-xs flex items-center gap-2 ${muted}`}><Loader2 className="w-3.5 h-3.5 animate-spin" /> L'IA rédige la fiche…</p>
                            ) : (
                              <>
                                <p
                                  onClick={() => setExpanded(expanded === doc.id ? null : doc.id)}
                                  className={`mt-3 text-xs leading-relaxed cursor-pointer ${expanded === doc.id ? '' : 'line-clamp-3'} ${doc.pinned ? 'text-gray-700' : isDark ? 'text-gray-300' : 'text-gray-700'}`}
                                >
                                  {doc.summary || 'Pas de fiche.'}
                                </p>
                                {doc.keywords.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-1">
                                    {doc.keywords.slice(0, expanded === doc.id ? 15 : 6).map(k => (
                                      <span key={k} className={`text-[11px] px-1.5 py-0.5 rounded ${isDark && !doc.pinned ? 'bg-gray-700 text-gray-300' : 'bg-white border border-gray-200 text-gray-600'}`}>{k}</span>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </article>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
};
