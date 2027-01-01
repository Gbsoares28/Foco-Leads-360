import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Building2, ExternalLink, Pencil, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface Business {
  id: number;
  name: string;
  category: string;
  city: string;
  neighborhood: string;
  state: string;
  address: string;
  phone: string;
  whatsapp: string;
  website: string;
  instagram: string;
  googleMapsUrl: string | null;
  googlePlaceId?: string | null;
  isDemo: boolean;
  createdAt: string;
}

export function BusinessesView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { apiFetch, showDemoData, isDemoSession, profile } = useAuth();
  const effectiveDemo = isDemoSession || showDemoData;

  const [items, setItems] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingBusiness, setEditingBusiness] = useState<Business | null>(null);
  const [deletingBusiness, setDeletingBusiness] = useState<Business | null>(null);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [undoIds, setUndoIds] = useState<number[]>([]);

  // Manual form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [stateUf, setStateUf] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [website, setWebsite] = useState('');
  const [instagram, setInstagram] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creatingForId, setCreatingForId] = useState<number | null>(null);
  const [googlePlaceId, setGooglePlaceId] = useState('');
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<Array<{ source: string; label: string; form: Record<string, string> }>>([]);
  const [lookupNotes, setLookupNotes] = useState<string[]>([]);
  const [lookingUp, setLookingUp] = useState(false);
  const searchBusinessOnline = async () => {
    setLookingUp(true); setFormError(null);
    try {
      const res = await apiFetch<{ results: typeof lookupResults; notes: string[] }>('/api/businesses/search', { method: 'POST', body: JSON.stringify({ query: lookupQuery }) });
      setLookupResults(res.results || []); setLookupNotes(res.notes || []);
    } catch (err) { setFormError(err instanceof Error ? err.message : 'Erro ao buscar empresa.'); }
    finally { setLookingUp(false); }
  };
  const applyLookup = (form: Record<string, string>) => {
    setName(form.name || ''); setCategory(form.category || ''); setCity(form.city || ''); setNeighborhood(form.neighborhood || '');
    setStateUf((form.state || '').slice(0, 2).toUpperCase()); setAddress(form.address || ''); setPhone(form.phone || '');
    setWhatsapp(form.whatsapp || ''); setWebsite(form.website || ''); setInstagram(form.instagram || '');
    setGoogleMapsUrl(form.googleMapsUrl || ''); setGooglePlaceId(form.googlePlaceId || '');
    setLookupNotes(['Campos preenchidos automaticamente — confira os dados antes de salvar.']);
  };
  const canEdit = Boolean(profile && !isDemoSession && profile.role !== 'operacional');
  const canDelete = Boolean(profile && !isDemoSession && profile.role === 'administrador');

  const resetForm = () => {
    setEditingBusiness(null);
    setName(''); setCategory(''); setCity(''); setNeighborhood(''); setStateUf(''); setAddress('');
    setPhone(''); setWhatsapp(''); setWebsite(''); setInstagram(''); setGoogleMapsUrl(''); setFormError(null);
  };

  const openEdit = (biz: Business) => {
    setEditingBusiness(biz);
    setName(biz.name); setCategory(biz.category); setCity(biz.city); setNeighborhood(biz.neighborhood); setStateUf(biz.state);
    setAddress(biz.address); setPhone(biz.phone); setWhatsapp(biz.whatsapp); setWebsite(biz.website); setInstagram(biz.instagram); setGoogleMapsUrl(biz.googleMapsUrl || '');
    setFormError(null); setShowForm(true);
  };

  const loadBusinesses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        demo: effectiveDemo ? 'true' : 'false',
        search,
      });
      const res = await apiFetch<{ items: Business[] }>(`/api/businesses?${qs.toString()}`);
      setItems(res.items);
      setSelected((prev) => new Set([...prev].filter((id) => res.items.some((i) => i.id === id))));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar empresas.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, effectiveDemo, search]);

  useEffect(() => {
    loadBusinesses();
  }, [loadBusinesses]);

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!canEdit) {
      setFormError('Entre com sua conta Google corporativa para cadastrar empresas.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch(editingBusiness ? `/api/businesses/${editingBusiness.id}` : '/api/businesses', {
        method: editingBusiness ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name,
          category,
          city,
          neighborhood,
          state: stateUf,
          address,
          phone,
          whatsapp,
          website,
          instagram,
          googleMapsUrl,
          googlePlaceId: googlePlaceId || undefined,
          isDemo: editingBusiness?.isDemo ?? effectiveDemo,
        }),
      });
      resetForm();
      setShowForm(false);
      await loadBusinesses();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Falha ao salvar empresa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingBusiness || !deleteConfirmed || !canDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/businesses/${deletingBusiness.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirm: true, cascadeConfirmed: true }),
      });
      setDeletingBusiness(null);
      setDeleteConfirmed(false);
      await loadBusinesses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao excluir empresa.');
    } finally {
      setDeleting(false);
    }
  };

  const selectedItems = items.filter((i) => selected.has(i.id));
  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id));
  const toggleSelected = (id: number) => setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const toggleSelectAll = () => setSelected(allSelected ? new Set() : new Set(items.map((i) => i.id)));

  const handleBulkDelete = async () => {
    if (!canDelete || selectedItems.length === 0) return;
    setBulkDeleting(true); setError(null);
    try {
      const res = await apiFetch<{ results: Array<{ id: number; name: string; ok: boolean; error?: string }>; deleted: number; failed: number }>(
        '/api/businesses/bulk-delete',
        { method: 'POST', body: JSON.stringify({ ids: selectedItems.map((i) => i.id), isDemo: effectiveDemo, confirm: true }) },
      );
      const okIds = res.results.filter((r) => r.ok).map((r) => r.id);
      const failures = res.results.filter((r) => !r.ok);
      setUndoIds(okIds);
      setNotice(`${res.deleted} empresa(s) excluída(s). Minisites e QR Codes vinculados foram preservados.${failures.length ? ` Não excluídas: ${failures.map((f) => `${f.name} (${f.error || 'erro'})`).join('; ')}` : ''}`);
      setSelected(new Set(failures.map((f) => f.id)));
      setBulkConfirmOpen(false);
      await loadBusinesses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao excluir empresas selecionadas.');
    } finally { setBulkDeleting(false); }
  };

  const handleUndoBulk = async () => {
    try {
      await apiFetch('/api/businesses/bulk-restore', { method: 'POST', body: JSON.stringify({ ids: undoIds, isDemo: effectiveDemo, confirm: true }) });
      setUndoIds([]); setNotice('Exclusão desfeita: empresas restauradas.');
      await loadBusinesses();
    } catch (err) { setError(err instanceof Error ? err.message : 'Falha ao desfazer.'); }
  };

  const handleGenerateFromBusiness = async (biz: Business) => {
    if (isDemoSession || !profile) {
      setError('Entre com sua conta Google corporativa para gerar um minisite.');
      return;
    }
    setCreatingForId(biz.id);
    setError(null);
    try {
      const res = await apiFetch<{ minisite: { id: number } }>('/api/minisites', {
        method: 'POST',
        body: JSON.stringify({
          businessId: biz.id,
          googlePlaceId: biz.googlePlaceId || '',
          confirmedName: biz.name,
          confirmedCategory: biz.category,
          confirmedCity: biz.city,
          confirmedAddress: biz.address,
          confirmedPhone: biz.phone,
          confirmedWhatsapp: biz.whatsapp,
          confirmedInstagram: biz.instagram,
          resolvedMapsUrl: biz.googleMapsUrl || '',
          description: `${biz.name} - ${biz.category}${biz.city ? ` em ${biz.city}` : ''}`,
          useAi: true,
          isDemo: biz.isDemo,
        }),
      });
      onNavigate(`/minisites/${res.minisite.id}/editar`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao gerar minisite.');
    } finally {
      setCreatingForId(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
      <div className="rounded-3xl border border-slate-200 bg-gradient-to-br from-white to-blue-50/70 p-5 sm:p-7 shadow-[0_18px_45px_-34px_rgba(15,23,42,0.38)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#1677F2]">Base comercial</div>
          <h1 className="text-2xl font-extrabold text-[#10253D] tracking-tight">Empresas e oportunidades</h1>
          <p className="mt-1 text-sm text-slate-600">
            Cadastro manual e gerenciamento de empresas vinculadas aos minisites e projetos.
          </p>
        </div>

        <button
          type="button"
          onClick={() => { if (showForm) { setShowForm(false); resetForm(); } else { resetForm(); setShowForm(true); } }}
          disabled={!canEdit}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#1677F2] hover:bg-[#1262CA] active:scale-[.98] text-white text-sm font-bold transition-all shadow-lg shadow-blue-500/20 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{showForm ? 'Cancelar cadastro' : 'Cadastrar empresa manualmente'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSaveBusiness}
          className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-[0_18px_45px_-34px_rgba(15,23,42,0.32)]"
        >
          <div className="sm:col-span-2 rounded-2xl border border-blue-200 bg-blue-50 p-3 space-y-2">
            <label className="block text-xs font-extrabold text-[#10253D]">Buscar empresa no Google ou Instagram</label>
            <div className="flex gap-2">
              <input type="text" value={lookupQuery} onChange={(e) => setLookupQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); searchBusinessOnline(); } }} placeholder="Nome da empresa + cidade, ou @doinstagram" className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm" />
              <button type="button" disabled={lookingUp || lookupQuery.trim().length < 2} onClick={searchBusinessOnline} className="px-4 py-2 rounded-lg bg-[#1677F2] text-white text-sm font-bold disabled:opacity-50 cursor-pointer">{lookingUp ? 'Buscando…' : 'Buscar e preencher'}</button>
            </div>
            {lookupResults.map((r, i) => (
              <button key={i} type="button" onClick={() => applyLookup(r.form)} className="block w-full text-left px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm hover:border-[#1677F2] cursor-pointer">
                <b>{r.label}</b> <span className="text-xs text-slate-500">· {r.source === 'google' ? 'Google' : 'Instagram'} — clique para preencher o formulário</span>
                <span className="block text-xs text-slate-500">{[r.form.category, r.form.address, r.form.instagram, r.form.website].filter(Boolean).join(' · ')}</span>
              </button>
            ))}
            {lookupNotes.map((n) => <p key={n} className="text-[11px] text-slate-600">{n}</p>)}
          </div>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#10253D]">
              {editingBusiness ? `Editar: ${editingBusiness.name}` : 'Novo cadastro manual de empresa'}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nome da empresa *
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Clínica Vet Tijuca"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Segmento / Categoria *
              </label>
              <input
                required
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Ex: Clínica veterinária"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">WhatsApp</label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="Ex: 5521999990000"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Telefone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(21) 3333-0000"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Cidade</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Rio de Janeiro"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Bairro</label>
                <input
                  type="text"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Tijuca"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">UF</label>
                <input
                  type="text"
                  maxLength={2}
                  value={stateUf}
                  onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                  placeholder="RJ"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Endereço completo
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, número e complemento"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Instagram</label>
              <input
                type="text"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@empresa"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Site atual</label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Link do Google Maps
              </label>
              <input
                type="text"
                value={googleMapsUrl}
                onChange={(e) => setGoogleMapsUrl(e.target.value)}
                placeholder="https://maps.google.com/..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => { setShowForm(false); resetForm(); }}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#1677F2] hover:bg-[#1262CA] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Salvando...' : editingBusiness ? 'Salvar alterações' : 'Salvar empresa'}
            </button>
          </div>
        </form>
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, segmento ou cidade..."
          className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 bg-white text-sm"
        />
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          <span>{notice}</span>
          {undoIds.length > 0 && <button type="button" onClick={handleUndoBulk} className="font-bold underline cursor-pointer">Desfazer exclusão</button>}
          <button type="button" onClick={() => setNotice(null)} className="ml-auto text-emerald-600 cursor-pointer">Fechar</button>
        </div>
      )}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
          <b>{selected.size} empresa(s) selecionada(s)</b>
          <button type="button" onClick={() => setSelected(new Set())} className="text-slate-600 underline cursor-pointer">Limpar seleção</button>
          <button type="button" disabled={!canDelete} onClick={() => setBulkConfirmOpen(true)} className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700 disabled:opacity-40 cursor-pointer">
            <Trash2 className="w-4 h-4" /> Excluir selecionadas ({selected.size})
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-[0_18px_45px_-34px_rgba(15,23,42,0.32)]">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="mt-2 text-sm text-slate-600">Nenhuma empresa cadastrada nesta base.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 w-10"><input type="checkbox" aria-label="Selecionar todas as empresas exibidas" title="Selecionar todas as empresas exibidas nesta lista/filtro" checked={allSelected} onChange={toggleSelectAll} disabled={!canDelete} className="h-4 w-4 accent-[#1677F2]" /></th>
                  <th className="py-3 px-4">Empresa</th>
                  <th className="py-3 px-4">Segmento</th>
                  <th className="py-3 px-4">Localidade</th>
                  <th className="py-3 px-4">Contato</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {items.map((biz) => (
                  <tr key={biz.id} className={`group hover:bg-blue-50/35 transition-colors ${selected.has(biz.id) ? 'bg-blue-50/70' : ''}`}>
                    <td className="py-3 px-4"><input type="checkbox" aria-label={`Selecionar ${biz.name}`} checked={selected.has(biz.id)} onChange={() => toggleSelected(biz.id)} disabled={!canDelete} className="h-4 w-4 accent-[#1677F2]" /></td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#10253D]">{biz.name}</div>
                      {biz.instagram && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">{biz.instagram}{biz.googleMapsUrl && <a href={biz.googleMapsUrl} target="_blank" rel="noreferrer" className="text-[#1677F2]" title="Abrir Google Maps"><ExternalLink className="w-3.5 h-3.5" /></a>}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{biz.category}</td>
                    <td className="py-3 px-4 text-slate-600">
                      {[biz.neighborhood, biz.city, biz.state].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {biz.whatsapp || biz.phone || 'Não informado'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={creatingForId === biz.id}
                        onClick={() => handleGenerateFromBusiness(biz)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#1677F2] text-xs font-semibold text-[#1677F2] cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{creatingForId === biz.id ? 'Gerando...' : 'Criar minisite'}</span>
                      </button>
                      <button type="button" onClick={() => openEdit(biz)} disabled={!canEdit} title="Editar empresa" className="ml-2 inline-flex rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-[#1677F2] hover:bg-blue-50 hover:text-[#1677F2] active:scale-95 disabled:opacity-40"><Pencil className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => { setDeletingBusiness(biz); setDeleteConfirmed(false); }} disabled={!canDelete} title="Excluir empresa" className="ml-1 inline-flex rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 active:scale-95 disabled:opacity-40"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {deletingBusiness && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-5 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-red-600"><AlertTriangle className="h-5 w-5" /></div>
            <h2 className="mt-4 text-xl font-extrabold text-[#10253D]">Excluir “{deletingBusiness.name}”?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">A empresa sai das listas e do CRM. Minisites (inclusive publicados), QR Codes e acessos são preservados, e a exclusão pode ser desfeita.</p>
            <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 p-3 text-sm text-slate-700"><input type="checkbox" checked={deleteConfirmed} onChange={(e) => setDeleteConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#1677F2]" /><span>Confirmo a exclusão desta empresa.</span></label>
            <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setDeletingBusiness(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600">Cancelar</button><button type="button" disabled={!deleteConfirmed || deleting} onClick={handleDelete} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-40">{deleting ? 'Excluindo...' : 'Excluir empresa'}</button></div>
          </div>
        </div>
      )}
      {bulkConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-5 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-red-600"><AlertTriangle className="h-5 w-5" /></div>
            <h2 className="mt-4 text-xl font-extrabold text-[#10253D]">Excluir {selectedItems.length} empresa(s) de uma vez?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Elas saem das listas e do CRM. Minisites (inclusive publicados), QR Codes e acessos de clientes são <b>preservados</b>. Você pode desfazer logo depois.</p>
            <ul className="mt-4 space-y-1 rounded-2xl border border-slate-200 p-3 text-sm text-slate-700 max-h-48 overflow-y-auto">
              {selectedItems.map((i) => <li key={i.id}>• {i.name}</li>)}
            </ul>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setBulkConfirmOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 cursor-pointer">Cancelar</button>
              <button type="button" disabled={bulkDeleting} onClick={handleBulkDelete} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-40 cursor-pointer">{bulkDeleting ? 'Excluindo...' : `Excluir ${selectedItems.length} empresa(s)`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
