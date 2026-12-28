import type { Aula, AulaProfessor } from '../types/domain';

export function valorEmCentavos(valor: number): number {
  return Math.round((Number.isFinite(valor) ? valor : 0) * 100);
}

export function moedaEmCentavos(centavos: number): number {
  return centavos / 100;
}

export interface RateioProfessor {
  professorId: string;
  professorNome: string;
  peso: number;
  valor: number;
}

export function ratearRecebido(aula: Aula, recebido: number): RateioProfessor[] {
  const elegiveis = aula.professores.filter(professor => Number.isFinite(professor.pesoAplicado) && professor.pesoAplicado > 0);
  const pesoTotal = elegiveis.reduce((total, professor) => total + professor.pesoAplicado, 0);
  const recebidoCentavos = valorEmCentavos(recebido);
  if (pesoTotal <= 0 || recebidoCentavos <= 0) {
    return aula.professores.map(professor => ({
      professorId: professor.professorId,
      professorNome: professor.professorNome ?? '',
      peso: professor.pesoAplicado,
      valor: 0,
    }));
  }

  let restante = recebidoCentavos;
  let elegiveisRestantes = elegiveis.length;
  return aula.professores.map((professor: AulaProfessor) => {
    if (professor.pesoAplicado <= 0 || !Number.isFinite(professor.pesoAplicado)) {
      return { professorId: professor.professorId, professorNome: professor.professorNome ?? '', peso: professor.pesoAplicado, valor: 0 };
    }
    elegiveisRestantes--;
    const centavos = elegiveisRestantes === 0
      ? restante
      : Math.min(restante, Math.max(0, Math.round(recebidoCentavos * professor.pesoAplicado / pesoTotal)));
    restante -= centavos;
    return { professorId: professor.professorId, professorNome: professor.professorNome ?? '', peso: professor.pesoAplicado, valor: moedaEmCentavos(centavos) };
  });
}
