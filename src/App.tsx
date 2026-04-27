/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Printer, Plus, Trash2, ChevronLeft,
  FileText, LogIn, LogOut, PlusCircle,
  MapPin, Lock, Unlock
} from 'lucide-react';
import extenso from 'extenso';
import { format, subMonths, lastDayOfMonth, isWeekend, subDays, startOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { 
  auth, db, googleProvider, signInWithPopup, signOut, onAuthStateChanged, 
  collection, doc, setDoc, getDoc, getDocs, query, where, orderBy, onSnapshot, 
  addDoc, updateDoc, deleteDoc, Timestamp, User 
} from './firebase';

// Types
interface Expense {
  id: string;
  reportId: string;
  categoryId: string;
  receiptNumber: string;
  value: number;
  createdAt: any;
}

interface Report {
  id: string;
  name: string;
  localSaida: string;
  localDestino: string;
  motivoViagem: string;
  role: string;
  noRecibo: string;
  nomePorExtenso: string;
  nomeIgreja: string;
  cnpjCod: string;
  cidadeUf: string;
  data: string;
  assinatura: 'valdir' | 'edu' | 'none';
  total?: number;
  locked?: boolean;
  createdAt: any;
  updatedAt: any;
}

const CATEGORIES = [
  { id: 'hospedagem', label: 'Hospedagem' },
  { id: 'alimentacao', label: 'Alimentação' },
  { id: 'transporte', label: 'Transporte' },
  { id: 'pedagio', label: 'Pedágio' },
  { id: 'combustivel', label: 'Combustível' },
  { id: 'estacionamento', label: 'Estacionamento' },
];

// Helper to get last business day of previous month
const getLastBusinessDayOfPrevMonth = () => {
  let date = lastDayOfMonth(subMonths(new Date(), 1));
  while (isWeekend(date)) {
    date = subDays(date, 1);
  }
  return format(date, 'yyyy-MM-dd');
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [view, setView] = useState<'list' | 'edit' | 'preview'>('list');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Auth
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Fetch Reports
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'reports'), orderBy('data', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const r = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Report));
      setReports(r);
    });
    return unsubscribe;
  }, [user]);

  // Fetch Expenses for selected report
  useEffect(() => {
    if (!user || !selectedReportId) {
      setExpenses([]);
      return;
    }
    const q = query(collection(db, `reports/${selectedReportId}/expenses`), orderBy('createdAt', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const e = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Expense));
      setExpenses(e);
    });
    return unsubscribe;
  }, [user, selectedReportId]);

  const selectedReport = useMemo(() => {
    return reports.find(r => r.id === selectedReportId) || null;
  }, [reports, selectedReportId]);

  const totalsByCategory = useMemo(() => {
    return CATEGORIES.reduce((acc, cat) => {
      acc[cat.id] = expenses
        .filter(e => e.categoryId === cat.id)
        .reduce((sum, e) => sum + e.value, 0);
      return acc;
    }, {} as Record<string, number>);
  }, [expenses]);

  const totalGeral = useMemo(() => {
    return (Object.values(totalsByCategory) as number[]).reduce((sum, val) => sum + val, 0);
  }, [totalsByCategory]);

  const totalExtenso = useMemo(() => {
    if (totalGeral === 0) return '';
    try {
      return extenso(totalGeral.toFixed(2).replace('.', ','), { mode: 'currency', currency: { type: 'BRL' } });
    } catch (e) {
      return '';
    }
  }, [totalGeral]);

  useEffect(() => {
    if (!selectedReportId || !user) return;
    updateDoc(doc(db, 'reports', selectedReportId), { total: totalGeral, updatedAt: Timestamp.now() });
  }, [totalGeral, selectedReportId]);

  // Handlers
  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e) {
      console.error('Login error', e);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setView('list');
  };

  const generateNoRecibo = () => {
    const yyyymm = format(new Date(), 'yyyyMM');
    const existing = reports.filter(r => r.noRecibo?.startsWith(yyyymm)).length;
    return `${yyyymm}-${String(existing + 1).padStart(2, '0')}`;
  };

  const createNewReport = async () => {
    if (!user) return;
    setError(null);
    const newReport: Partial<Report> = {
      name: `Relatório ${format(new Date(), 'MM/yyyy')} - Região 655 - 01`,
      localSaida: 'LONDRINA',
      localDestino: 'LONDRINA, CAMBÉ, IBIPORÃ E REGIÃO METROPOLITANA',
      motivoViagem: 'REUNIÕES, CONVOCAÇÕES E VISITAS PASTORAIS',
      role: 'Pastor',
      noRecibo: generateNoRecibo(),
      nomePorExtenso: user.displayName || '',
      nomeIgreja: 'IEQ CENTRAL',
      cnpjCod: '',
      cidadeUf: 'LONDRINA/PR',
      data: getLastBusinessDayOfPrevMonth(),
      assinatura: 'none',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    try {
      const docRef = await addDoc(collection(db, 'reports'), newReport);
      setSelectedReportId(docRef.id);
      setView('edit');
    } catch (e: any) {
      console.error('Erro ao criar relatório:', e);
      setError(`Erro ao criar relatório: ${e?.message || e}`);
    }
  };

  const updateReport = async (data: Partial<Report>) => {
    if (!selectedReportId) return;
    await updateDoc(doc(db, 'reports', selectedReportId), { ...data, updatedAt: Timestamp.now() });
  };

  const addExpense = async (categoryId: string) => {
    if (!selectedReportId) return;
    await addDoc(collection(db, `reports/${selectedReportId}/expenses`), {
      reportId: selectedReportId,
      categoryId,
      receiptNumber: '',
      value: 0,
      createdAt: Timestamp.now(),
    });
  };

  const deleteExpense = async (expenseId: string) => {
    if (!selectedReportId) return;
    await deleteDoc(doc(db, `reports/${selectedReportId}/expenses`, expenseId));
  };

  const updateExpense = async (expenseId: string, data: Partial<Expense>) => {
    if (!selectedReportId) return;
    await updateDoc(doc(db, `reports/${selectedReportId}/expenses`, expenseId), data);
  };

  const deleteReport = async (reportId: string) => {
    if (!window.confirm('Tem certeza que deseja excluir este relatório e todos os seus lançamentos?')) return;
    await deleteDoc(doc(db, 'reports', reportId));
    if (selectedReportId === reportId) {
      setSelectedReportId(null);
      setView('list');
    }
  };

  const toggleLock = async () => {
    if (!selectedReportId || !selectedReport) return;
    if (selectedReport.locked) {
      const ok = window.confirm('Deseja realmente desbloquear este relatório para edição?');
      if (!ok) return;
    }
    await updateDoc(doc(db, 'reports', selectedReportId), {
      locked: !selectedReport.locked,
      updatedAt: Timestamp.now(),
    });
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50">
        <div className="bg-white p-10 rounded-3xl shadow-xl border border-stone-200 max-w-md w-full text-center space-y-6">
          <div className="h-20 mx-auto flex items-center justify-center mb-4">
            <img src="/logo.png" alt="IEQ Logo" className="max-h-full object-contain" referrerPolicy="no-referrer" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight">Gerador de Recibo IEQ</h1>
            <p className="text-stone-500 text-sm">Faça login para gerenciar seus relatórios de viagem.</p>
          </div>
          <button 
            onClick={handleLogin}
            className="w-full flex items-center justify-center gap-3 bg-white border-2 border-stone-100 hover:border-blue-600 hover:bg-blue-50 text-stone-700 font-bold py-4 rounded-2xl transition-all shadow-sm"
          >
            <LogIn size={20} className="text-blue-600" />
            Entrar com Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 font-sans text-stone-900">
      {/* Header */}
      <header className="bg-white border-b border-stone-200 sticky top-0 z-50 print:hidden">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setView('list')}
              className="h-10 flex items-center justify-center hover:scale-105 transition-transform"
            >
              <img src="/logo.png" alt="IEQ Logo" className="max-h-full object-contain" referrerPolicy="no-referrer" />
            </button>
            <div className="hidden md:block">
              <h1 className="text-sm font-bold uppercase tracking-widest text-stone-400">Relatórios de Viagem</h1>
              <p className="text-xs font-medium text-stone-600">Igreja do Evangelho Quadrangular</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {view !== 'list' && (
              <button 
                onClick={() => setView('list')}
                className="flex items-center gap-2 text-stone-500 hover:text-stone-900 text-sm font-bold uppercase tracking-wider transition-colors"
              >
                <ChevronLeft size={18} /> Voltar
              </button>
            )}
            <div className="h-8 w-px bg-stone-200 mx-2"></div>
            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block">
                <p className="text-xs font-bold text-stone-900">{user.displayName}</p>
                <p className="text-[10px] text-stone-500">{user.email}</p>
              </div>
              <button onClick={handleLogout} className="text-stone-400 hover:text-red-500 transition-colors">
                <LogOut size={20} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {error && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-3 text-sm text-red-700 font-medium print:hidden">
          {error}
          <button onClick={() => setError(null)} className="ml-4 underline text-red-500">fechar</button>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 py-8">
        {view === 'list' && (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-3xl font-black tracking-tight text-stone-900">Meus Relatórios</h2>
                <p className="text-stone-500">Gerencie seus relatórios de viagem.</p>
              </div>
              <button 
                onClick={createNewReport}
                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-2xl font-bold shadow-lg shadow-blue-200 transition-all hover:-translate-y-1"
              >
                <PlusCircle size={20} /> Novo Relatório
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {reports.length === 0 ? (
                <div className="col-span-full py-20 text-center space-y-4 bg-white rounded-3xl border-2 border-dashed border-stone-200">
                  <div className="w-16 h-16 bg-stone-100 rounded-full mx-auto flex items-center justify-center text-stone-300">
                    <FileText size={32} />
                  </div>
                  <p className="text-stone-400 font-medium">Nenhum relatório encontrado. Comece criando um novo!</p>
                </div>
              ) : (
                reports.map(report => (
                  <div
                    key={report.id}
                    className={`group p-6 rounded-3xl border shadow-sm hover:shadow-xl transition-all cursor-pointer relative overflow-hidden ${
                      report.locked
                        ? 'bg-green-50 border-green-200 hover:border-green-400'
                        : 'bg-yellow-50 border-yellow-200 hover:border-yellow-400'
                    }`}
                    onClick={() => {
                      setSelectedReportId(report.id);
                      setView('edit');
                    }}
                  >
                    <div className="absolute top-0 right-0 p-4 flex items-center gap-2">
                      {report.locked && (
                        <Lock size={14} className="text-green-500" />
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteReport(report.id);
                        }}
                        className="text-stone-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                    <div className="space-y-4">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${report.locked ? 'bg-green-100 text-green-600' : 'bg-yellow-100 text-yellow-600'}`}>
                        <FileText size={24} />
                      </div>
                      <div>
                        <h3 className="font-bold text-stone-900 line-clamp-1">{report.name}</h3>
                        <p className="text-xs text-stone-400 uppercase tracking-widest font-bold mt-1">
                          {format(new Date(report.data + 'T12:00:00'), "MMMM yyyy", { locale: ptBR })}
                        </p>
                        {report.noRecibo && (
                          <p className="text-[10px] text-stone-400 font-mono mt-0.5">Recibo #{report.noRecibo}</p>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-4 border-t border-stone-100">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2 text-stone-500">
                            <MapPin size={14} />
                            <span className="text-[10px] font-bold uppercase">{report.cidadeUf}</span>
                          </div>
                          {report.createdAt?.toDate && (
                            <span className="text-[10px] text-stone-400">
                              Criado em {format(report.createdAt.toDate(), "dd/MM/yyyy", { locale: ptBR })}
                            </span>
                          )}
                          {report.updatedAt?.toDate && (
                            <span className="text-[10px] text-stone-400">
                              Alterado em {format(report.updatedAt.toDate(), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="text-sm font-black text-blue-600">
                            {report.total !== undefined
                              ? `R$ ${report.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                              : 'R$ —'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {view === 'edit' && selectedReport && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Sidebar Editor */}
            <div className="lg:col-span-4 space-y-6">

              {/* Consolidated banner */}
              {selectedReport.locked ? (
                <div className="bg-green-50 border border-green-300 rounded-2xl px-5 py-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Lock size={20} className="text-green-600" />
                    <div>
                      <p className="text-sm font-bold text-green-800">Relatório consolidado</p>
                      <p className="text-[10px] text-green-600">Desbloqueie para editar</p>
                    </div>
                  </div>
                  <button
                    onClick={toggleLock}
                    className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white text-sm font-bold px-4 py-2.5 rounded-xl transition-colors"
                  >
                    <Unlock size={16} /> Desbloquear
                  </button>
                </div>
              ) : (
                <button
                  onClick={toggleLock}
                  className="w-full flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold py-4 rounded-2xl shadow-lg shadow-green-100 transition-all hover:-translate-y-0.5"
                >
                  <Lock size={18} /> Consolidar Relatório
                </button>
              )}

              <div className="bg-white p-6 rounded-3xl border border-stone-200 shadow-sm space-y-6">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Nome do Relatório</label>
                </div>
                <input
                  type="text"
                  value={selectedReport.name}
                  onChange={(e) => updateReport({ name: e.target.value })}
                  disabled={!!selectedReport.locked}
                  className="w-full border-b-2 border-stone-100 focus:border-blue-600 py-2 text-sm font-bold outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  placeholder="Ex: Relatório 03/2026 - Região 655"
                />

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">No. Recibo</label>
                    <input
                      type="text"
                      value={selectedReport.noRecibo}
                      onChange={(e) => updateReport({ noRecibo: e.target.value })}
                      disabled={!!selectedReport.locked}
                      className="w-full border-b-2 border-stone-100 focus:border-blue-600 py-2 text-sm font-bold outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Data</label>
                    <input
                      type="date"
                      value={selectedReport.data}
                      onChange={(e) => updateReport({ data: e.target.value })}
                      disabled={!!selectedReport.locked}
                      className="w-full border-b-2 border-stone-100 focus:border-blue-600 py-2 text-sm font-bold outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Local de Origem</label>
                    <input
                      type="text"
                      value={selectedReport.localSaida}
                      onChange={(e) => updateReport({ localSaida: e.target.value.toUpperCase() })}
                      disabled={!!selectedReport.locked}
                      className="w-full border-b-2 border-stone-100 focus:border-blue-600 py-2 text-sm font-bold outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      placeholder="Ex: LONDRINA"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Cidade/UF</label>
                    <input
                      type="text"
                      value={selectedReport.cidadeUf}
                      onChange={(e) => updateReport({ cidadeUf: e.target.value.toUpperCase() })}
                      disabled={!!selectedReport.locked}
                      className="w-full border-b-2 border-stone-100 focus:border-blue-600 py-2 text-sm font-bold outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      placeholder="Ex: LONDRINA/PR"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Local de Destino</label>
                  <input
                    type="text"
                    value={selectedReport.localDestino}
                    onChange={(e) => updateReport({ localDestino: e.target.value.toUpperCase() })}
                    disabled={!!selectedReport.locked}
                    className="w-full border-b-2 border-stone-100 focus:border-blue-600 py-2 text-sm font-bold outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    placeholder="Ex: LONDRINA, CAMBÉ, IBIPORÃ E REGIÃO METROPOLITANA"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Motivo da Viagem</label>
                  <input
                    type="text"
                    value={selectedReport.motivoViagem}
                    onChange={(e) => updateReport({ motivoViagem: e.target.value.toUpperCase() })}
                    disabled={!!selectedReport.locked}
                    className="w-full border-b-2 border-stone-100 focus:border-blue-600 py-2 text-sm font-bold outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    placeholder="Ex: REUNIÕES, CONVOCAÇÕES E VISITAS PASTORAIS"
                  />
                </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Cargo / Função</label>
                <select
                  value={selectedReport.role || 'Pastor'}
                  onChange={(e) => updateReport({ role: e.target.value })}
                  disabled={!!selectedReport.locked}
                  className="w-full border-b-2 border-stone-100 focus:border-blue-600 py-2 text-sm font-bold outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-transparent cursor-pointer"
                >
                  <option value="Supervisor">Supervisor</option>
                  <option value="Superintendente/Diretor de Campo">Superintendente/Diretor de Campo</option>
                  <option value="Coordenador">Coordenador</option>
                  <option value="Pastor">Pastor</option>
                  <option value="Funcionário">Funcionário</option>
                </select>
              </div>

                <div className="space-y-4 pt-4 border-t border-stone-50">
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-stone-400">Assinatura</h4>
                  <div className="grid grid-cols-3 gap-2">
                    {['none', 'valdir', 'edu'].map(sig => (
                      <button
                        key={sig}
                        onClick={() => !selectedReport.locked && updateReport({ assinatura: sig as any })}
                        disabled={!!selectedReport.locked}
                        className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed ${selectedReport.assinatura === sig ? 'border-blue-600 bg-blue-50' : 'border-stone-100 hover:border-stone-200'}`}
                      >
                        <div className="h-8 flex items-center justify-center overflow-hidden">
                          {sig === 'none' ? <div className="w-4 h-4 border border-dashed border-stone-300"></div> : <img src={`/${sig}.png`} alt={sig} className="max-h-full object-contain" referrerPolicy="no-referrer" />}
                        </div>
                        <span className="text-[8px] font-bold uppercase">{sig}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <button 
                  onClick={() => setView('preview')}
                  className="w-full bg-blue-600 text-white font-bold py-4 rounded-2xl shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all flex items-center justify-center gap-2"
                >
                  <Printer size={18} /> Visualizar Impressão
                </button>
              </div>

              {/* Summary Card */}
              <div className="bg-stone-900 text-white p-8 rounded-3xl shadow-xl space-y-6">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest opacity-50 block mb-1">Total Consolidado</span>
                  <span className="text-4xl font-black">R$ {totalGeral.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="space-y-2 pt-6 border-t border-white/10">
                  {CATEGORIES.map(cat => (
                    totalsByCategory[cat.id] > 0 && (
                      <div key={cat.id} className="flex justify-between items-center">
                        <span className="text-[10px] font-bold uppercase opacity-50">{cat.label}</span>
                        <span className="text-xs font-bold">R$ {totalsByCategory[cat.id].toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                    )
                  ))}
                </div>
              </div>
            </div>

            {/* Main Expense Editor */}
            <div className="lg:col-span-8 space-y-8">
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-black tracking-tight">Lançamentos Individuais</h2>
                {!selectedReport.locked && (
                  <div className="flex gap-2">
                    {CATEGORIES.slice(0, 3).map(cat => (
                      <button
                        key={cat.id}
                        onClick={() => addExpense(cat.id)}
                        className="bg-white border border-stone-200 hover:border-blue-600 hover:text-blue-600 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all"
                      >
                        + {cat.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-6">
                {CATEGORIES.map(category => (
                  <div key={category.id} className="bg-white rounded-3xl border border-stone-200 shadow-sm overflow-hidden">
                    <div className="bg-stone-50 px-6 py-4 flex items-center justify-between border-b border-stone-200">
                      <div className="flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-blue-600"></div>
                        <h3 className="font-bold text-stone-900 uppercase tracking-wider text-xs">{category.label}</h3>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="text-xs font-black text-stone-400">R$ {totalsByCategory[category.id].toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                        {!selectedReport.locked && (
                          <button
                            onClick={() => addExpense(category.id)}
                            className="w-8 h-8 bg-white border border-stone-200 rounded-lg flex items-center justify-center text-blue-600 hover:bg-blue-600 hover:text-white transition-all"
                          >
                            <Plus size={18} />
                          </button>
                        )}
                      </div>
                    </div>
                    
                    <div className="p-4 space-y-2">
                      {expenses.filter(e => e.categoryId === category.id).length === 0 ? (
                        <p className="text-[10px] text-stone-400 italic text-center py-4">Nenhum lançamento nesta categoria.</p>
                      ) : (
                        expenses.filter(e => e.categoryId === category.id).map(expense => (
                          <div key={expense.id} className="flex items-center gap-4 p-2 hover:bg-stone-50 rounded-xl transition-colors group">
                            <div className="flex-1">
                              <input
                                type="text"
                                value={expense.receiptNumber}
                                onChange={(e) => updateExpense(expense.id, { receiptNumber: e.target.value })}
                                disabled={!!selectedReport.locked}
                                className="w-full bg-transparent border-b border-stone-100 focus:border-blue-600 py-1 text-sm outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                placeholder="No. Nota / Recibo"
                              />
                            </div>
                            <div className="w-32 relative">
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400">R$</span>
                              <input
                                type="number"
                                step="0.01"
                                value={expense.value || ''}
                                onChange={(e) => updateExpense(expense.id, { value: parseFloat(e.target.value) || 0 })}
                                disabled={!!selectedReport.locked}
                                className="w-full bg-transparent border-b border-stone-100 focus:border-blue-600 py-1 pl-6 text-sm font-bold text-right outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                placeholder="0,00"
                              />
                            </div>
                            {!selectedReport.locked && (
                              <button
                                onClick={() => deleteExpense(expense.id)}
                                className="text-stone-200 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {view === 'preview' && selectedReport && (
          <div className="flex flex-col items-center gap-8 pb-20 print:p-0">
            <div className="bg-white shadow-2xl w-[210mm] min-h-[297mm] p-[15mm] print:shadow-none print:w-full print:min-h-0 print:p-0">
              {/* PDF Mockup Layout */}
              <div className="border-[1.5px] border-black h-full flex flex-col">
                {/* Header */}
                <div className="flex border-b-[1.5px] border-black">
                  <div className="w-32 p-2 border-r-[1.5px] border-black flex items-center justify-center">
                    <img src="/logo.png" alt="IEQ Logo" className="max-h-16 object-contain" referrerPolicy="no-referrer" />
                  </div>
                  <div className="flex-1 flex flex-col">
                    <div className="flex-1 flex items-center justify-center border-b-[1.5px] border-black py-1">
                      <h1 className="text-sm italic font-bold">Igreja do Evangelho Quadrangular</h1>
                    </div>
                    <div className="flex-1 flex items-center justify-center">
                      <h2 className="text-xl font-black tracking-tighter uppercase">Relatório de Viagens</h2>
                    </div>
                  </div>
                  <div className="w-24 flex flex-col border-l-[1.5px] border-black">
                    <div className="text-[10px] p-1 border-b-[1.5px] border-black text-center">Nº do Recibo</div>
                    <div className="flex-1 flex items-center justify-center font-bold">{selectedReport.noRecibo}</div>
                  </div>
                </div>

                {/* Travel Details */}
                <div className="grid grid-cols-[150px_1fr] border-b-[1.5px] border-black text-xs">
                  <div className="border-r-[1.5px] border-black p-1 text-right font-bold bg-stone-50">Local de Origem:</div>
                  <div className="p-1 px-3 uppercase font-bold">{selectedReport.localSaida}</div>
                  <div className="border-r-[1.5px] border-black p-1 text-right font-bold bg-stone-50 border-t-[1.5px] border-black">Local de Destino:</div>
                  <div className="p-1 px-3 uppercase font-bold border-t-[1.5px] border-black">{selectedReport.localDestino}</div>
                  <div className="border-r-[1.5px] border-black p-1 text-right font-bold bg-stone-50 border-t-[1.5px] border-black">Motivo da Viagem:</div>
                  <div className="p-1 px-3 uppercase font-bold border-t-[1.5px] border-black">{selectedReport.motivoViagem}</div>
                </div>

                {/* Middle Section: Roles and Expenses */}
                <div className="flex flex-1 border-b-[1.5px] border-black">
                  {/* Roles */}
                  <div className="w-1/3 border-r-[1.5px] border-black p-4 space-y-3">
                    {['Supervisor', 'Superintendente/Diretor de Campo', 'Coordenador', 'Pastor', 'Funcionário'].map(role => (
                      <div key={role} className="flex items-center gap-3">
                        <div className={`w-5 h-5 border-[1.5px] border-black flex items-center justify-center ${selectedReport.role === role ? 'bg-stone-200' : ''}`}>
                          {selectedReport.role === role && <div className="w-3 h-3 bg-black"></div>}
                        </div>
                        <span className="text-[11px] font-bold uppercase">{role}</span>
                      </div>
                    ))}
                  </div>

                  {/* Expenses Table */}
                  <div className="flex-1 flex flex-col">
                    <div className="grid grid-cols-[1fr_150px_100px] text-[10px] font-bold text-center border-b-[1.5px] border-black bg-stone-50">
                      <div className="p-1 border-r-[1.5px] border-black">Descrição</div>
                      <div className="p-1 border-r-[1.5px] border-black">No. Nota Fiscal / Recibo</div>
                      <div className="p-1">Total R$</div>
                    </div>
                    <div className="flex-1">
                      {CATEGORIES.map((cat, idx) => (
                        <div key={cat.id} className={`grid grid-cols-[1fr_150px_100px] text-[10px] ${idx !== CATEGORIES.length - 1 ? 'border-b border-black' : ''}`}>
                          <div className="p-1 border-r-[1.5px] border-black font-bold uppercase flex items-center gap-2">
                            <div className="w-3 h-3 border border-black flex items-center justify-center">
                              {totalsByCategory[cat.id] > 0 && <div className="w-1.5 h-1.5 bg-black"></div>}
                            </div>
                            {cat.label}
                          </div>
                          <div className="p-1 border-r-[1.5px] border-black text-center flex flex-col justify-center overflow-hidden">
                            <div className="truncate">
                              {expenses.filter(e => e.categoryId === cat.id).map(e => e.receiptNumber).filter(Boolean).join(', ')}
                            </div>
                          </div>
                          <div className="p-1 text-right font-bold flex flex-col justify-center">
                            {totalsByCategory[cat.id] > 0 ? totalsByCategory[cat.id].toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                    {/* Total Geral Row */}
                    <div className="grid grid-cols-[1fr_100px] border-t-[1.5px] border-black">
                      <div className="p-2 text-right font-bold text-xs bg-stone-50 border-r-[1.5px] border-black uppercase italic">Total Geral</div>
                      <div className="p-2 text-right font-black text-sm flex items-center justify-end">
                        {totalGeral.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Extenso */}
                <div className="p-2 border-b-[1.5px] border-black">
                  <div className="text-[9px] font-bold uppercase text-stone-500 mb-1">Valor por Extenso</div>
                  <div className="text-xs font-bold italic min-h-[1.5rem] uppercase underline decoration-dotted underline-offset-4">
                    {totalExtenso ? `(${totalExtenso})` : ''}
                  </div>
                </div>

                {/* Declaration */}
                <div className="p-6 space-y-6 text-[12px] leading-relaxed">
                  <p className="text-justify">
                    Eu, <span className="font-bold uppercase border-b border-black px-4 inline-block min-w-[300px] text-center">{selectedReport.nomePorExtenso}</span>, 
                    declaro ter recebido da IEQ em <span className="font-bold uppercase border-b border-black px-4 inline-block min-w-[150px] text-center">{selectedReport.nomeIgreja}</span>, 
                    CNPJ/COD. <span className="font-bold uppercase border-b border-black px-4 inline-block min-w-[150px] text-center">{selectedReport.cnpjCod}</span>, 
                    o valor acima, do qual dou plena quitação.
                  </p>
                </div>

                {/* Footer: Local, Data, Assinatura */}
                <div className="mt-auto p-8 grid grid-cols-3 gap-12 text-[10px] font-bold text-center">
                  <div className="space-y-1">
                    <div className="border-b border-black h-8 flex items-end justify-center uppercase">{selectedReport.cidadeUf}</div>
                    <div>Local</div>
                  </div>
                  <div className="space-y-1">
                    <div className="border-b border-black h-8 flex items-end justify-center uppercase">
                      {selectedReport.data ? format(new Date(selectedReport.data + 'T12:00:00'), "dd 'de' MMMM 'de' yyyy", { locale: ptBR }) : ''}
                    </div>
                    <div>Data</div>
                  </div>
                  <div className="space-y-1 relative flex flex-col items-center">
                    <div className="border-b border-black h-8 w-full flex items-end justify-center">
                      {selectedReport.assinatura !== 'none' && (
                        <img 
                          src={`/${selectedReport.assinatura}.png`} 
                          alt="Assinatura" 
                          className="absolute bottom-6 max-h-16 object-contain"
                          referrerPolicy="no-referrer"
                        />
                      )}
                    </div>
                    <div>Assinatura</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-4 print:hidden">
              <button 
                onClick={() => setView('edit')}
                className="bg-stone-200 text-stone-700 font-bold py-3 px-8 rounded-2xl hover:bg-stone-300 transition-all"
              >
                Voltar para Edição
              </button>
              <button 
                onClick={handlePrint}
                className="bg-blue-600 text-white font-bold py-3 px-8 rounded-2xl shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all"
              >
                Imprimir Agora
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Print Styles */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          @page {
            size: A4;
            margin: 0;
          }
          body {
            background-color: white;
            padding: 0;
            margin: 0;
          }
          .print\\:hidden {
            display: none !important;
          }
          .print\\:p-0 {
            padding: 0 !important;
          }
          .print\\:shadow-none {
            box-shadow: none !important;
          }
          .print\\:w-full {
            width: 100% !important;
          }
          .print\\:min-h-0 {
            min-height: 0 !important;
          }
        }
      `}} />
    </div>
  );
}
