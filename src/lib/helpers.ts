import type { Aula, MonthRef, Responsavel } from '../types/domain';

const currencyFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function getMonthRef(offset: number): MonthRef {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function aulaInMonth(aula: Aula, year: number, month: number): boolean {
  if (!aula.data) return false;
  const [y, m] = aula.data.split('-').map(Number);
  return y === year && m - 1 === month;
}

export function formatDate(d: string): string {
  if (!d) return '';
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${y}`;
}

export function dataHojeISO(): string {
  const data = new Date();
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

export function monthLabel(ref: MonthRef): string {
  const d = new Date(ref.year, ref.month, 1);
  const mes = d.toLocaleDateString('pt-BR', { month: 'long' });
  return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${ref.year}`;
}

export function formatarMoeda(valor: number): string {
  return currencyFormatter.format(valor);
}

// Mês encerrado = estritamente anterior ao mês atual
export function mesEncerrado(aulaData: string): boolean {
  if (!aulaData) return false;
  const now = new Date();
  const [y, m] = aulaData.split('-').map(Number);
  return y < now.getFullYear() || (y === now.getFullYear() && m - 1 < now.getMonth());
}

// ── Cálculo financeiro ──
export function calcTotal(aula: Aula): number {
  const centavos = aula.alunos.filter(a => a.presente)
    .reduce((total, aluno) => total + Math.round((aluno.valorPago || 0) * 100), 0);
  return centavos / 100;
}

export function calcPesoTotal(aula: Aula): number {
  return aula.professores.reduce((s, p) => s + p.pesoAplicado, 0);
}

export function calcValorPorPeso(aula: Aula): number {
  const pt = calcPesoTotal(aula);
  return pt > 0 ? calcTotal(aula) / pt : 0;
}

export function alunosPresentes(aula: Aula): number {
  return aula.alunos.filter(a => a.presente).length;
}

// ── Responsável (Pai/Mãe) ──
// Um responsável pode ter pai e mãe cadastrados juntos; estas funções
// decidem o que exibir/usar em cada caso (nome combinado, telefone e
// e-mail "principais" pra ações como WhatsApp e cobrança).
export function nomeResponsavel(r: Responsavel): string {
  const nomes = [r.nome, r.nomePai, r.nomeMae].map(n => (n || '').trim()).filter(Boolean);
  return nomes.length ? nomes.join(' e ') : 'Responsável sem nome';
}

export function telefoneResponsavel(r: Responsavel): string {
  return (r.telefone || '').trim() || (r.telefonePai || '').trim() || (r.telefoneMae || '').trim() || '';
}

export function emailResponsavel(r: Responsavel): string {
  return (r.email || '').trim() || (r.emailPai || '').trim() || (r.emailMae || '').trim() || '';
}

export const NUCLEO_COLORS = ['#c9a84c', '#2e7d32', '#1565c0', '#7b1fa2', '#e65100', '#00838f', '#558b2f', '#d84315'];

export const PESO_SUGERIDO: Record<string, number> = { principal: 2, professor: 1.5, auxiliar: 1, trainee: 0.5, observador: 0 };
