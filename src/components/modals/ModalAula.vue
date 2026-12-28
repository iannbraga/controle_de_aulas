<script setup lang="ts">
import { computed } from 'vue';
import { useUiStore } from '../../stores/ui';
import { useCatalogStore } from '../../stores/catalog';
import { useAulasStore } from '../../stores/aulas';
import { formatarMoeda } from '../../lib/helpers';

const ui = useUiStore();
const catalog = useCatalogStore();
const aulasStore = useAulasStore();

// Núcleos ativos + o núcleo já selecionado nesta aula, mesmo que tenha sido
// desativado depois (pra não sumir a opção ao editar uma aula antiga).
const nucleosForm = computed(() => {
  const atual = catalog.nucleos.find(n => n.id === aulasStore.form.nucleoId && !n.ativo);
  return atual ? [...catalog.nucleosAtivos, atual] : catalog.nucleosAtivos;
});

// Alunos a mostrar na lista de presença:
// alunos inativos que já constavam nesta aula também podem ser editados.
const alunosAtivosForm = computed(() => {
  const idsNaAula = aulasStore.form.alunos.map(a => a.alunoId);
  const extras = catalog.alunos.filter(a => !a.ativo && idsNaAula.includes(a.id));
  return [...catalog.alunosAtivos, ...extras];
});
const professoresForm = computed(() => {
  const selecionados = aulasStore.form.professores
    .map(item => catalog.professores.find(professor => professor.id === item.professorId))
    .filter((professor): professor is NonNullable<typeof professor> => !!professor && !professor.ativo);
  return [...catalog.professoresAtivos, ...selecionados];
});

function onCheckAluno(alunoId: string, valorPadrao: number, event: Event): void {
  const checked = (event.target as HTMLInputElement).checked;
  aulasStore.toggleAlunoAula(alunoId, valorPadrao, checked);
}
function onValorInput(alunoId: string, event: Event): void {
  aulasStore.setAlunoValor(alunoId, (event.target as HTMLInputElement).value);
}
function onPesoInput(professorId: string, event: Event): void {
  aulasStore.setPesoProfessor(professorId, (event.target as HTMLInputElement).value);
}
function marcarTodosPresentes(): void {
  for (const aluno of catalog.alunosAtivos) aulasStore.toggleAlunoAula(aluno.id, aluno.valorPadrao, true);
}

async function salvar(): Promise<void> {
  const res = await aulasStore.salvarAula();
  if (!res.ok) { ui.showToast(res.msg!); return; }
  ui.modals.aula = false;
  ui.showToast('Aula registrada!');
}
</script>

<template>
  <div class="modal-backdrop-custom modal" v-if="ui.modals.aula" @click.self="ui.modals.aula = false">
    <div class="modal-sheet modal-content">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <div class="modal-title"><i class="bi bi-journal-plus"></i> {{ aulasStore.form.id ? 'Editar' : 'Registrar' }} Aula</div>
      </div>
      <div class="modal-body">
      <div class="mb-3">
        <label class="form-label">Data</label>
        <input class="form-control" type="date" v-model="aulasStore.form.data" />
      </div>
      <div class="mb-3">
        <label class="form-label">Núcleo</label>
        <select class="form-select" v-model="aulasStore.form.nucleoId">
          <option value="">Selecionar núcleo...</option>
          <option v-for="n in nucleosForm" :key="n.id" :value="n.id">{{ n.nome }}{{ !n.ativo ? ' (inativo)' : '' }}</option>
        </select>
      </div>
      <div class="mb-3">
        <label class="form-label d-block">Professores presentes</label>
        <div class="toggle-group">
          <span v-for="prof in professoresForm" :key="prof.id" class="toggle-pill" :class="{selected: aulasStore.aulaHasProf(prof.id)}" @click="aulasStore.toggleProfAula(prof.id, prof.peso)">{{ prof.nome }}{{ !prof.ativo ? ' (inativo)' : '' }}</span>
        </div>
        <div class="mt-2" v-if="aulasStore.form.professores.length > 0">
          <div v-for="ap in aulasStore.form.professores" :key="ap.professorId" class="d-flex align-items-center gap-2 mt-1" style="font-size:.78rem;color:var(--text-secondary)">
            <strong class="flex-fill">{{ ap.professorNome || catalog.getProfNome(ap.professorId) }}</strong>
            <span>Peso</span>
            <input class="form-control form-control-sm text-center" type="number" min="0" step="0.25" style="width:76px" :value="ap.pesoAplicado" @input="onPesoInput(ap.professorId, $event)" />
          </div>
        </div>
      </div>
      <div class="mb-3">
        <div class="d-flex align-items-center justify-content-between mb-2">
          <label class="form-label mb-0">Alunos — presença e valor</label>
          <button type="button" class="btn btn-sm btn-outline-secondary" @click="marcarTodosPresentes">Marcar todos presentes</button>
        </div>
        <div v-if="catalog.alunosAtivos.length === 0" style="font-size:.82rem;color:var(--text-muted)">Nenhum aluno ativo cadastrado.</div>
        <div v-for="al in alunosAtivosForm" :key="al.id" class="aluno-check-item">
          <input type="checkbox" class="form-check-input" style="width:20px;height:20px" :id="'al-' + al.id" :checked="aulasStore.aulaAlunoPresente(al.id)" @change="onCheckAluno(al.id, al.valorPadrao, $event)" />
          <label :for="'al-' + al.id" class="nome">{{ al.nome }}</label>
          <input class="valor-input" type="number" min="0" step="0.01" :value="aulasStore.getAlunoValor(al.id)" @input="onValorInput(al.id, $event)" :disabled="!aulasStore.aulaAlunoPresente(al.id)" placeholder="R$" />
        </div>
      </div>
      <div class="total-box mb-3" v-if="aulasStore.form.alunos.some(a => a.presente)">
        <div>
          <div style="font-size:.7rem;color:#aaa">Previsto / recebido</div>
          <div class="t-valor">{{ formatarMoeda(aulasStore.calcTotalForm()) }}</div>
          <div style="font-size:.75rem;color:#ccc">Recebido: {{ formatarMoeda(aulasStore.calcRecebidoForm()) }}</div>
        </div>
        <div class="text-end" style="font-size:.75rem;color:#ccc" v-if="aulasStore.form.professores.length">
          Peso total: {{ aulasStore.calcPesoTotalForm().toFixed(2) }}<br>
          Por peso: {{ formatarMoeda(aulasStore.calcPesoTotalForm() > 0 ? aulasStore.calcTotalForm() / aulasStore.calcPesoTotalForm() : 0) }}
          <div v-for="ap in aulasStore.form.professores" :key="ap.professorId">
            {{ ap.professorNome || catalog.getProfNome(ap.professorId) }}: {{ formatarMoeda(aulasStore.calcPesoTotalForm() > 0 ? ap.pesoAplicado * aulasStore.calcTotalForm() / aulasStore.calcPesoTotalForm() : 0) }}
          </div>
        </div>
      </div>
      <div class="mb-4">
        <label class="form-label">Observações</label>
        <textarea class="form-control" v-model="aulasStore.form.observacoes" rows="2"></textarea>
      </div>
      </div>
      <div class="modal-footer">
        <div class="d-flex gap-2">
          <button class="btn btn-outline-secondary flex-fill" @click="ui.modals.aula = false">Cancelar</button>
          <button class="btn-gold flex-fill justify-content-center" @click="salvar"><i class="bi bi-check-lg"></i> Salvar Aula</button>
        </div>
      </div>
    </div>
  </div>
</template>
