<script setup lang="ts">
import { ref, watch } from 'vue';
import { useUiStore } from '../../stores/ui';
import { useCatalogStore } from '../../stores/catalog';
import { useAulasStore } from '../../stores/aulas';
import { useFinanceStore } from '../../stores/finance';
import { useAuthStore } from '../../stores/auth';
import { useSettingsStore } from '../../stores/settings';
import { importBackupToSupabase } from '../../lib/migration';
import { importBackupToLocalDatabase } from '../../lib/localDatabase';
import { dataHojeISO } from '../../lib/helpers';
import type { Backup } from '../../types/domain';

const ui = useUiStore();
const catalog = useCatalogStore();
const aulasStore = useAulasStore();
const finance = useFinanceStore();
const auth = useAuthStore();
const settings = useSettingsStore();
const importInput = ref<HTMLInputElement | null>(null);
const importando = ref(false);
const chavePixForm = ref('');
const nomeRecebedorForm = ref('');

watch(() => ui.modals.dados, aberto => {
  if (!aberto) return;
  chavePixForm.value = settings.chavePix;
  nomeRecebedorForm.value = settings.nomeRecebedor;
});

async function salvarConfig(): Promise<void> {
  try {
    const ok = await settings.setConfig(chavePixForm.value.trim(), nomeRecebedorForm.value.trim());
    ui.showToast(ok ? 'Configuração salva.' : 'Erro ao salvar configuração.');
  } catch (error) {
    ui.showToast(error instanceof Error ? error.message : 'Erro ao salvar configuração.');
  }
}

async function togglePermitirCadastro(event: Event): Promise<void> {
  const checked = (event.target as HTMLInputElement).checked;
  const ok = await settings.setPermitirCadastro(checked);
  ui.showToast(ok ? (checked ? 'Criação de conta ativada.' : 'Criação de conta desativada.') : 'Erro ao salvar configuração.');
}

async function alterarCacheTtl(event: Event): Promise<void> {
  const valor = parseInt((event.target as HTMLInputElement).value, 10);
  if (isNaN(valor) || valor < 0) return;
  const ok = await settings.setCacheTtlMinutos(valor);
  ui.showToast(ok ? 'Tempo de cache atualizado.' : 'Erro ao salvar configuração.');
}

function closeDadosModal(): void {
  ui.modals.dados = false;
}

function exportarJSON(): void {
  const dados: Backup = {
    professores: [...catalog.professores],
    alunos: [...catalog.alunos],
    nucleos: [...catalog.nucleos],
    aulas: aulasStore.exportSnapshot(),
    responsaveis: [...catalog.responsaveis],
    recebimentos: [...finance.recebimentos],
    repasses: [...finance.repasses],
    config: { chavePix: settings.chavePix, nomeRecebedor: settings.nomeRecebedor },
  };
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `xadrez-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  ui.showToast('Backup exportado!');
}

async function executarImportacao(dados: Partial<Backup>): Promise<void> {
  importando.value = true;
  try {
    let mensagem: string;
    if (auth.localMode) {
      const importado = importBackupToLocalDatabase(dados, true);
      mensagem = `Importado: ${importado.aulas} aulas, ${importado.professores} profs.`;
    } else {
      await Promise.all([finance.limparTudo(), catalog.limparTudo(), aulasStore.limparTudo()]);
      const resumo = await importBackupToSupabase(dados);
      mensagem = `Importado: ${resumo.aulas} aulas, ${resumo.professores} profs, ${resumo.recebimentos} recebimentos e ${resumo.repasses} repasses.`;
    }
    if (dados.config) {
      const configSalva = await settings.setConfig(dados.config.chavePix ?? '', dados.config.nomeRecebedor ?? '');
      if (!configSalva) throw new Error('Não foi possível salvar as configurações do backup.');
    }
    await Promise.all([catalog.fetchAll(), aulasStore.fetchAll(), finance.fetchAll()]);
    ui.modals.dados = false;
    ui.showToast(mensagem);
  } catch (error) {
    const detalhe = error instanceof Error ? ` ${error.message}` : '';
    ui.showToast(`Erro ao importar o arquivo.${detalhe}`);
  } finally {
    importando.value = false;
  }
}

function importarJSON(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    let dados: Partial<Backup>;
    try {
      dados = JSON.parse(e.target?.result as string) as Partial<Backup>;
    } catch (error) {
      const detalhe = error instanceof Error ? ` ${error.message}` : '';
      ui.showToast(`Arquivo JSON inválido.${detalhe}`);
      (event.target as HTMLInputElement).value = '';
      return;
    }
    if (!Array.isArray(dados.professores) || !Array.isArray(dados.alunos) || !Array.isArray(dados.nucleos) || !Array.isArray(dados.aulas)) {
      ui.showToast('Arquivo inválido: faltam listas de professores, alunos, núcleos ou aulas.');
      (event.target as HTMLInputElement).value = '';
      return;
    }
    ui.askConfirm(() => executarImportacao(dados), {
      title: 'Substituir todos os dados?',
      message: 'A importação apagará os dados atuais e os substituirá pelo conteúdo do backup.',
      confirmLabel: 'Substituir',
    });
    (event.target as HTMLInputElement).value = '';
  };
  reader.onerror = () => ui.showToast('Não foi possível ler o arquivo selecionado.');
  reader.readAsText(file);
}

function abrirCompartilharMes(): void {
  ui.modals.dados = false;
  ui.modals.compartilhar = true;
}

async function carregarExemplo(): Promise<void> {
  const suffix = Date.now().toString().slice(-5);
  try {
    await catalog.salvarProf({ id: '', nome: `Professor Exemplo ${suffix}`, nivel: 'principal', peso: 2, ativo: true });
    await catalog.salvarNucleo({ id: '', nome: `Núcleo Exemplo ${suffix}`, endereco: '', observacoes: 'Cadastro de exemplo', ativo: true });
    await catalog.salvarResp({
      id: '', nome: `Responsável Exemplo ${suffix}`, parentesco: 'responsavel', telefone: '', email: '',
      observacoes: '', ativo: true,
    });
    const professor = catalog.professores.find(item => item.nome === `Professor Exemplo ${suffix}`);
    const nucleo = catalog.nucleos.find(item => item.nome === `Núcleo Exemplo ${suffix}`);
    const responsavel = catalog.responsaveis.find(item => item.nome === `Responsável Exemplo ${suffix}`);
    if (!professor || !nucleo || !responsavel) throw new Error('Não foi possível recuperar os cadastros de exemplo.');
    await catalog.salvarAluno({
      id: '', nome: `Aluno Exemplo ${suffix}`, telefone: '', responsavelId: responsavel.id,
      valorPadrao: 15, observacoes: 'Cadastro de exemplo', ativo: true,
    });
    const aluno = catalog.alunos.find(item => item.nome === `Aluno Exemplo ${suffix}`);
    if (!aluno) throw new Error('Não foi possível recuperar o aluno de exemplo.');
    aulasStore.openNovaAula();
    Object.assign(aulasStore.form, {
      data: dataHojeISO(),
      nucleoId: nucleo.id,
      professores: [{ professorId: professor.id, professorNome: professor.nome, pesoAplicado: professor.peso }],
      alunos: [{ alunoId: aluno.id, alunoNome: aluno.nome, valorPago: aluno.valorPadrao, presente: true }],
      observacoes: 'Aula de exemplo',
    });
    const resultado = await aulasStore.salvarAula();
    if (!resultado.ok) throw new Error(resultado.msg ?? 'Não foi possível criar a aula de exemplo.');
    ui.showToast('Dados de exemplo carregados.');
  } catch (error) {
    const detalhe = error instanceof Error ? ` ${error.message}` : '';
    ui.showToast(`Erro ao carregar dados de exemplo.${detalhe}`);
  }
}

function apagarTodosDados(): void {
  ui.askConfirm(async () => {
    try {
      await Promise.all([finance.limparTudo(), aulasStore.limparTudo(), catalog.limparTudo()]);
      const configSalva = await settings.setConfig('', '');
      if (!configSalva) throw new Error('Não foi possível limpar as configurações Pix.');
      ui.showToast('Todos os dados foram apagados.');
    } catch (error) {
      ui.showToast(error instanceof Error ? error.message : 'Erro ao apagar os dados.');
    }
  }, {
    title: 'Apagar todos os dados?',
    message: 'Esta ação não tem volta. Exporte um backup antes de continuar.',
    confirmLabel: 'Apagar tudo',
  });
}

async function sair(): Promise<void> {
  ui.modals.dados = false;
  await auth.signOut();
}
</script>

<template>
  <div class="modal-backdrop-custom modal" v-if="ui.modals.dados" @click.self="closeDadosModal">
    <div class="modal-sheet modal-content">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <div class="modal-title"><i class="bi bi-database-fill"></i> Configuração e dados</div>
      </div>
      <div class="modal-body">
      <div v-if="auth.user" class="mb-3" style="font-size:.75rem;color:var(--text-muted);margin-top:-8px">
        <template v-if="auth.localMode">
          <i class="bi bi-hdd-fill" style="color:var(--chess-green)"></i> Banco local deste navegador (modo dev)
        </template>
        <template v-else>
          <i class="bi bi-cloud-check-fill" style="color:var(--chess-green)"></i> Sincronizado com {{ auth.user.email }}
        </template>
      </div>
      <div class="d-flex flex-wrap gap-2 mb-4">
        <div class="text-center p-2" style="flex:1 1 64px;min-width:64px;background:var(--surface-2);border:1px solid var(--border);border-radius:8px">
          <div style="font-family:'DM Serif Display',serif;font-size:1.3rem;color:var(--chess-dark-brown)">{{ aulasStore.aulas.length }}</div>
          <div style="font-size:.68rem;color:var(--text-muted);text-transform:uppercase">Aulas</div>
        </div>
        <div class="text-center p-2" style="flex:1 1 64px;min-width:64px;background:var(--surface-2);border:1px solid var(--border);border-radius:8px">
          <div style="font-family:'DM Serif Display',serif;font-size:1.3rem;color:var(--chess-dark-brown)">{{ catalog.professores.length }}</div>
          <div style="font-size:.68rem;color:var(--text-muted);text-transform:uppercase">Profs</div>
        </div>
        <div class="text-center p-2" style="flex:1 1 64px;min-width:64px;background:var(--surface-2);border:1px solid var(--border);border-radius:8px">
          <div style="font-family:'DM Serif Display',serif;font-size:1.3rem;color:var(--chess-dark-brown)">{{ catalog.alunos.length }}</div>
          <div style="font-size:.68rem;color:var(--text-muted);text-transform:uppercase">Alunos</div>
        </div>
        <div class="text-center p-2" style="flex:1 1 64px;min-width:64px;background:var(--surface-2);border:1px solid var(--border);border-radius:8px">
          <div style="font-family:'DM Serif Display',serif;font-size:1.3rem;color:var(--chess-dark-brown)">{{ catalog.responsaveis.length }}</div>
          <div style="font-size:.68rem;color:var(--text-muted);text-transform:uppercase">Resp.</div>
        </div>
      </div>
      <div class="card mb-3">
        <div class="card-header"><i class="bi bi-qr-code"></i> Pix para cobranças e fechamentos</div>
        <div class="card-body">
          <div class="mb-2">
            <label class="form-label">Chave Pix</label>
            <input v-model="chavePixForm" class="form-control" placeholder="Chave Pix" />
          </div>
          <div class="mb-3">
            <label class="form-label">Nome do recebedor</label>
            <input v-model="nomeRecebedorForm" class="form-control" placeholder="Nome exibido nas mensagens" />
          </div>
          <button class="btn-gold justify-content-center w-100" :disabled="settings.saving" @click="salvarConfig">Salvar configuração</button>
        </div>
      </div>
      <button class="dados-option" @click="exportarJSON">
        <div class="do-icon green"><i class="bi bi-download"></i></div>
        <div>
          <div class="do-title">Exportar backup (.json)</div>
          <div class="do-sub">Salva todos os dados para restauração posterior</div>
        </div>
      </button>
      <button class="dados-option" @click="importInput?.click()" :disabled="importando">
        <div class="do-icon blue"><i class="bi" :class="importando ? 'bi-hourglass-split' : 'bi-upload'"></i></div>
        <div>
          <div class="do-title">{{ importando ? 'Importando...' : 'Importar backup (.json)' }}</div>
          <div class="do-sub">Substitui os dados atuais após confirmação; aceita backups antigos</div>
        </div>
      </button>
      <input ref="importInput" type="file" accept=".json,application/json" class="d-none" @change="importarJSON($event)" />
      <button class="dados-option" :disabled="importando" @click="carregarExemplo">
        <div class="do-icon gold"><i class="bi bi-magic"></i></div>
        <div><div class="do-title">Carregar dados de exemplo</div><div class="do-sub">Cria cadastros e uma aula para testar o aplicativo</div></div>
      </button>
      <button class="dados-option" :disabled="importando" @click="apagarTodosDados">
        <div class="do-icon"><i class="bi bi-trash text-danger"></i></div>
        <div><div class="do-title text-danger">Apagar todos os dados</div><div class="do-sub">Remove cadastros, aulas, recebimentos e repasses após confirmação</div></div>
      </button>
      <button class="dados-option" @click="abrirCompartilharMes">
        <div class="do-icon gold"><i class="bi bi-share"></i></div>
        <div>
          <div class="do-title">Compartilhar fechamento</div>
          <div class="do-sub">Gera texto do mês atual para WhatsApp / e-mail</div>
        </div>
      </button>
      <div v-if="!auth.localMode" class="d-flex align-items-center justify-content-between gap-3 mb-3" style="background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:12px 14px">
        <div>
          <div style="font-size:.85rem;font-weight:600;color:var(--text-primary)"><i class="bi bi-person-plus-fill"></i> Permitir criação de conta</div>
          <div style="font-size:.72rem;color:var(--text-muted);margin-top:2px">Quando desligado, a tela de login não oferece mais "Criar conta"</div>
        </div>
        <div class="form-check form-switch mb-0 flex-shrink-0">
          <input class="form-check-input" type="checkbox" role="switch" style="width:2.5em;height:1.4em"
            :checked="settings.permitirCadastro" :disabled="settings.saving" @change="togglePermitirCadastro" />
        </div>
      </div>
      <div v-if="!auth.localMode" class="d-flex align-items-center justify-content-between gap-3 mb-3" style="background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:12px 14px">
        <div>
          <div style="font-size:.85rem;font-weight:600;color:var(--text-primary)"><i class="bi bi-clock-history"></i> Validade do cache</div>
          <div style="font-size:.72rem;color:var(--text-muted);margin-top:2px">Minutos que os dados ficam salvos neste aparelho antes de consultar o Supabase de novo. Use 0 para desativar o cache.</div>
        </div>
        <input type="number" min="0" step="1" class="form-control text-center flex-shrink-0" style="width:70px"
          :value="settings.cacheTtlMinutos" :disabled="settings.saving" @change="alterarCacheTtl" />
      </div>
      <button v-if="!auth.localMode" class="dados-option" @click="sair">
        <div class="do-icon"><i class="bi bi-box-arrow-right"></i></div>
        <div>
          <div class="do-title">Sair</div>
          <div class="do-sub">Encerra a sessão de {{ auth.user?.email }}</div>
        </div>
      </button>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline-secondary w-100" @click="closeDadosModal">Fechar</button>
      </div>
    </div>
  </div>
</template>
